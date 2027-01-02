// Platform-owned. The single server-side event-time writer for shipsite_events
// (rewritten on every build; never edited in a site). Every Worker-written
// money and funnel event — checkout_started once the provider checkout exists,
// purchase and refund after verified money movement, plus their expired,
// failed and error twins and paid_task — goes through recordServerEvent() and
// nowhere else. The site's /api/_site/events route refuses these names with a
// 400 and stores nothing, so an "evs_" row is always the Worker's own
// statement about money, never a page's claim.
//
// Contract (owner-accounts.md, "Events"):
// - id is "evs_" plus 16 lowercase hex characters — never "evt_" and never a
//   provider identifier. A caller may pass dedupeKey to derive the id from the
//   business fact (a provider event id, a checkout destination), so a
//   redelivered callback or a retried creation of the same checkout reuses the
//   id and stores one row. History is never retagged.
// - Build attribution comes only from validated deployment bindings:
//   env.SHIPSITE_EVENT_VERSION (kept as props.site_version_id) or the
//   deployment's own immutable commit of exactly 40 lowercase hex characters
//   (kept as props.site_commit_sha). The version wins when both validate;
//   with neither, the row carries no marker at all. Browser-supplied version
//   or commit claims are dropped wherever they appear — a request can never
//   label a server event, and nothing is inferred from time, branch or traffic.
// - props stay a few short, re-validated scalars from a fixed allowlist. Raw
//   URLs, query strings, provider responses, error text and visitor
//   identifiers never enter the table. probe: 1 marks Shipsite's own checks
//   (x-shipsite-probe, x-shipsite-qa-visit) and synthetic events; test: true
//   marks test-mode money.
// - The dedicated event storage is the D1 binding named DB, table
//   shipsite_events, whose schema the site's own migration already created.
//   This writer never migrates, provisions, backfills or falls back: without
//   that binding it returns the explicit failure
//   { ok: false, error: "event_storage_missing" }, and the caller's business
//   result — a checkout redirect, a verified webhook receipt — stays
//   successful and independent. No billing, order, preview or other site's
//   database is ever borrowed for events.

const EVENT_NAME = /^[a-z][a-z0-9_]{1,39}$/;
const EVENT_ID = /^evs_[0-9a-f]{16}$/;
const VERSION = /^ver_[a-zA-Z0-9_.-]{1,124}$/;
const COMMIT = /^[0-9a-f]{40}$/;
const TAG = /^[a-z0-9][a-z0-9_.-]{0,39}$/i;
const MOMENT = /^(?:wait|limit|result|export|return|page)$/;
const DIGEST = /^[A-Za-z0-9_-]{1,80}$/;
const ROUTE_PATH = /^\/[A-Za-z0-9\-._~!$&'()*+,;=:@%\/]{0,199}$/;
const SID = /^[0-9a-f]{16}$/;
const IDENTIFIER_KEY = /^(?:sid|shipsite_sid|session_?id|attempt_?id|user_?id|user_?sub|email|ip)$/i;

/** The names only the Worker's own code may write; the browser route refuses them. */
export const SERVER_ONLY_EVENTS = new Set([
  "checkout_started", "checkout_completed", "checkout_error", "checkout_expired",
  "payment_failed", "purchase", "refund", "paid_task",
]);

export function isServerOnlyEventName(name) {
  return SERVER_ONLY_EVENTS.has(name);
}

/** The only trusted build attribution: the deployment's own bindings, validated. */
export function trustedEventMarkers(env) {
  const version = typeof env?.SHIPSITE_EVENT_VERSION === "string" ? env.SHIPSITE_EVENT_VERSION.trim() : "";
  if (VERSION.test(version)) return { site_version_id: version };
  const commit = typeof env?.SHIPSITE_COMMIT_SHA === "string" ? env.SHIPSITE_COMMIT_SHA.trim() : "";
  if (COMMIT.test(commit)) return { site_commit_sha: commit };
  return {};
}

const PROP_VALIDATORS = {
  plan_id: (value) => (typeof value === "string" && TAG.test(value) ? value : undefined),
  plan: (value) => (typeof value === "string" && TAG.test(value) ? value : undefined),
  offer: (value) => (typeof value === "string" && TAG.test(value) ? value : undefined),
  offer_id: (value) => (typeof value === "string" && TAG.test(value) ? value : undefined),
  variant: (value) => (typeof value === "string" && value.length <= 80 && /^[a-z0-9][a-z0-9,_.:-]*$/i.test(value) ? value : undefined),
  moment: (value) => (typeof value === "string" && MOMENT.test(value) ? value : undefined),
  ref: (value) => (typeof value === "string" && /^[0-9a-f]{16}$/.test(value) ? value : undefined),
  order_id: (value) => (typeof value === "string" && DIGEST.test(value) ? value : undefined),
  task_id: (value) => (typeof value === "string" && DIGEST.test(value) ? value : undefined),
  debit_id: (value) => (typeof value === "string" && DIGEST.test(value) ? value : undefined),
  provider: (value) => (typeof value === "string" && /^(?:stripe|waffo)$/.test(value) ? value : undefined),
  amount_usd: (value) => (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1000000
    ? Math.round(value * 100) / 100 : undefined),
  reason: (value) => (typeof value === "string" && /^[a-z0-9_]{1,40}$/.test(value) ? value : undefined),
  state: (value) => (typeof value === "string" && /^(?:started|debited|failed|delivered|compensated|revoked)$/.test(value) ? value : undefined),
  landing: (value) => (typeof value === "string" && ROUTE_PATH.test(value) ? value : undefined),
};

// Everything a caller supplies is re-validated here. Unknown keys, identifier
// keys and any site_version_id / site_commit_sha claim are dropped before
// storage, so provenance is decided by this module alone.
function sanitizeProps(rawProps) {
  const props = {};
  if (!rawProps || typeof rawProps !== "object") return props;
  for (const [key, value] of Object.entries(rawProps)) {
    if (key === "__proto__" || key === "site_version_id" || key === "site_commit_sha") continue;
    if (IDENTIFIER_KEY.test(key)) continue;
    const validate = PROP_VALIDATORS[key];
    if (!validate) continue;
    const clean = validate(value);
    if (clean !== undefined) props[key] = clean;
  }
  return props;
}

function randomEventId() {
  return "evs_" + Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function derivedEventId(dedupeKey) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(dedupeKey));
  return "evs_" + Array.from(new Uint8Array(digest).slice(0, 8), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Write one server event at the moment it happens. Never throws for a
 * refused, missing-storage or failed write; returns an explicit result:
 *   { ok: true, id } | { ok: true, id, duplicate: true }
 *   { ok: false, error: "event_not_server_writable" | "event_storage_missing"
 *                      | "event_write_failed" }
 * The caller's business outcome is independent of this result by contract.
 */
export async function recordServerEvent(env, name, props = {}, options = {}) {
  if (typeof name !== "string" || !EVENT_NAME.test(name) || !SERVER_ONLY_EVENTS.has(name)) {
    return { ok: false, error: "event_not_server_writable" };
  }
  // The dedicated event store is the D1 binding named DB. Missing storage is
  // an explicit failed write; no other binding is ever borrowed.
  if (!env?.DB) return { ok: false, error: "event_storage_missing" };

  const clean = sanitizeProps(props);
  // Attribution is forced from the deployment: version before commit, never
  // both, never a caller's or a visitor's claim. Kept first in the stored JSON.
  const markers = trustedEventMarkers(env);
  const stored = {};
  if (markers.site_version_id) stored.site_version_id = markers.site_version_id;
  else if (markers.site_commit_sha) stored.site_commit_sha = markers.site_commit_sha;
  if (options.probe === true) stored.probe = 1;
  if (options.test === true) stored.test = true;
  for (const [key, value] of Object.entries(clean)) {
    if (!(key in stored)) stored[key] = value;
  }
  // landing is a session-mode fact tied to the visit id; aggregate rows stay anonymous.
  const sid = typeof options.sid === "string" && SID.test(options.sid) ? options.sid : "";
  if (stored.landing && !sid) delete stored.landing;

  let id = "";
  try {
    id = typeof options.dedupeKey === "string" && options.dedupeKey
      ? await derivedEventId(options.dedupeKey)
      : randomEventId();
    if (!EVENT_ID.test(id)) return { ok: false, error: "event_write_failed" };
    let path = typeof options.path === "string" ? options.path.split(/[?#]/)[0] : "";
    if (!ROUTE_PATH.test(path)) path = "/";
    const occurredAt = new Date().toISOString();
    await env.DB.prepare("INSERT INTO shipsite_events (id,name,path,props,occurred_at,sid) VALUES (?,?,?,?,?,?)")
      .bind(id, name, path, JSON.stringify(stored), occurredAt, sid).run();
  } catch (error) {
    // A derived id that already exists is the same fact stored once — a
    // redelivered callback or retried creation, not a second event.
    if (id && options.dedupeKey && /unique|primary\s+key/i.test(String(error?.message ?? error))) {
      return { ok: true, id, duplicate: true };
    }
    return { ok: false, error: "event_write_failed" };
  }
  return { ok: true, id };
}
