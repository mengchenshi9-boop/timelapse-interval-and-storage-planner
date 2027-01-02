#!/usr/bin/env node
// Deterministic, offline regression coverage for the site's event record
// (POST /api/_site/events) and the shared server-side event writer.
//
// The real Worker is replayed: every scenario hands a constructed Request
// straight to worker.fetch, so the shipped dispatch (worker.mjs →
// backend/site.mjs → lib/shipsite-event-writer.mjs) is the code under test —
// no Pages Function, no static-asset fallback. Storage is an in-memory
// D1-compatible adapter and the origins are the exact hosted ones read from
// wrangler.toml. There is no network access and no production traffic: every
// assertion inspects the rows the handlers stored, not just response
// statuses.
//
//   node scripts/check-site-events.mjs
import { readFileSync } from "node:fs";

const here = new URL(".", import.meta.url);
const read = (relative) => readFileSync(new URL(relative, here), "utf8");
const importFrom = async (relative) => import(new URL(relative, here).href);

const wrangler = read("../wrangler.toml");
const hostedOrigins = [...wrangler.matchAll(/NEXT_PUBLIC_SITE_URL\s*=\s*"([^"]+)"/g)].map((match) => match[1]);
const PROD_ORIGIN = hostedOrigins[0] || "https://timelapse-interval-and-storage-planner.mengchenshi9.workers.dev";
const PREVIEW_ORIGIN = hostedOrigins[1] || "https://prj-f79f1d8a-4fb-timelapse-inter.shipsite-preview.dev";
const ROUTE = "/api/_site/events";
const TRUSTED_VERSION = "ver_qareplay2026a";
const TRUSTED_COMMIT = "84fe00ec0b3b87268aa4cd21217c9be3119cf141";
const FORGED_VERSION = "ver_browser_claim";
const FORGED_COMMIT = "0123456789abcdef0123456789abcdef01234567";

let passed = 0;
let failed = 0;
let sampleStoredRow = null;
function check(name, ok, detail = "") {
  if (ok) passed += 1;
  else failed += 1;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
}
const expect = (condition, message) => { if (!condition) throw new Error(message); };
async function verify(name, probe) {
  try { await probe(); check(name, true); }
  catch (error) { check(name, false, String((error && error.message) || error)); }
}

// In-memory D1-compatible adapter: INSERT statements over (id, …) tables,
// primary-key collisions thrown exactly like SQLite, so the writer's
// dedupe-on-derived-id path is exercised for real.
function memoryDb() {
  const tables = new Map();
  return {
    table: (name) => tables.get(name) ?? [],
    events: () => tables.get("shipsite_events") ?? [],
    prepare(sql) {
      const params = [];
      const statement = {
        bind(...args) { params.push(...args); return statement; },
        async run() {
          const match = /insert\s+into\s+([a-z_][a-z0-9_]*)\s*\(([^)]*)\)/i.exec(sql);
          if (!match) throw new Error(`adapter_unsupported: ${sql.slice(0, 80)}`);
          const table = match[1].toLowerCase();
          const columns = match[2].split(",").map((column) => column.trim().toLowerCase());
          if (!tables.has(table)) tables.set(table, []);
          const rows = tables.get(table);
          const row = Object.fromEntries(columns.map((column, index) => [column, params[index]]));
          if (row.id !== undefined && rows.some((existing) => existing.id === row.id)) {
            throw new Error(`UNIQUE constraint failed: ${table}.id`);
          }
          rows.push(row);
          return { meta: { changes: 1 } };
        },
        async first() { throw new Error("adapter_unsupported_select"); },
        async all() { throw new Error("adapter_unsupported_select"); },
      };
      return statement;
    },
  };
}

const propsOf = (row) => JSON.parse(row.props || "{}");
const ctx = { waitUntil() {} };
let worker;

function scenario({ origin = PROD_ORIGIN, environment = "production", version, commit, withDb = true, extras = {} } = {}) {
  const db = withDb ? memoryDb() : null;
  const assets = { calls: 0, fetch: async () => { assets.calls += 1; return new Response("static-asset", { status: 200 }); } };
  const env = {
    NEXT_PUBLIC_SITE_URL: origin,
    SHIPSITE_ENVIRONMENT: environment,
    ASSETS: assets,
    ...(version ? { SHIPSITE_EVENT_VERSION: version } : {}),
    ...(commit ? { SHIPSITE_COMMIT_SHA: commit } : {}),
    ...(db ? { DB: db } : {}),
    ...extras,
  };
  return {
    env, db, assets,
    post: (body, headers = {}, overrideOrigin) =>
      worker.fetch(new Request(`${overrideOrigin ?? origin}${ROUTE}`, {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify(body),
      }), env, ctx),
  };
}

const { recordServerEvent, trustedEventMarkers, SERVER_ONLY_EVENTS } = await importFrom("../lib/shipsite-event-writer.mjs");
worker = (await importFrom("../worker.mjs")).default;

console.log("site-events replay — exact hosted origins from wrangler.toml, in-memory storage, no network");
console.log(`  production ${PROD_ORIGIN}`);
console.log(`  preview    ${PREVIEW_ORIGIN}`);

await verify("wrangler pins one production origin plus the preview origin and keeps event storage unbound", async () => {
  expect(hostedOrigins.length >= 2, `origins found: ${hostedOrigins.length}`);
  expect(hostedOrigins[0] === hostedOrigins[hostedOrigins.length - 1], "root vars drifted from the production env");
  expect(!wrangler.includes("[[d1_databases]]") && !wrangler.includes('binding = "DB"'), "an event database binding appeared");
});

await verify("dispatch: POST /api/_site/events is served by the delegated handler, never static assets", async () => {
  const source = read("../worker.mjs");
  expect(source.includes('"/api/_site/contact"') && source.includes('"/api/_site/events"'), "dispatch list changed");
  expect(source.includes("receive(request,env,"), "delegated handler call changed");
  const run = scenario({ version: TRUSTED_VERSION });
  const response = await run.post({ name: "page_view", path: "/", props: {}, sid: "" }, { "x-shipsite-qa-visit": "qa-dispatch" });
  expect(response.status === 200, `status ${response.status}`);
  expect((await response.json()).ok === true, "body not ok");
  expect(run.assets.calls === 0, `assets fetched ${run.assets.calls} times`);
  const rows = run.db.events();
  expect(rows.length === 1, `rows ${rows.length}`);
  sampleStoredRow = rows[0];
});

await verify("isolated synthetic page_view persists exactly once with probe=1 and the trusted version", async () => {
  const run = scenario({ version: TRUSTED_VERSION });
  const response = await run.post({ name: "page_view", path: "/", props: {}, sid: "" }, { "x-shipsite-qa-visit": "qa-visit-1" });
  expect(response.status === 200, `status ${response.status}`);
  const rows = run.db.events();
  expect(rows.length === 1, `rows ${rows.length}`);
  const [row] = rows;
  expect(/^evt_[0-9a-f]{16}$/.test(row.id), `id ${row.id}`);
  expect(row.name === "page_view" && row.path === "/", `name/path ${row.name} ${row.path}`);
  expect(row.sid === "" && /^\d{4}-\d{2}-\d{2}T/.test(row.occurred_at), "sid/occurred_at wrong");
  const props = propsOf(row);
  expect(props.probe === 1, `probe ${JSON.stringify(props)}`);
  expect(props.site_version_id === TRUSTED_VERSION, `version ${props.site_version_id}`);
  expect(props.site_commit_sha === undefined, "commit stored beside version");
});

await verify("trusted commit fallback labels first-party rows when no version binding exists", async () => {
  const run = scenario({ commit: TRUSTED_COMMIT });
  const response = await run.post({ name: "task_complete", path: "/", props: {} }, { "x-shipsite-probe": "1" });
  expect(response.status === 200, `status ${response.status}`);
  const props = propsOf(run.db.events()[0]);
  expect(props.site_commit_sha === TRUSTED_COMMIT, `commit ${props.site_commit_sha}`);
  expect(props.site_version_id === undefined, "version stored without binding");
  expect(props.probe === 1, "probe missing");
});

await verify("rows carry no build marker when the deployment binds neither version nor commit", async () => {
  const run = scenario({});
  const response = await run.post({ name: "page_view", path: "/", props: {} }, { "x-shipsite-probe": "1" });
  expect(response.status === 200, `status ${response.status}`);
  const props = propsOf(run.db.events()[0]);
  expect(props.site_version_id === undefined && props.site_commit_sha === undefined, `markers inferred: ${JSON.stringify(props)}`);
});

await verify("forged browser build markers never label stored events (version bound)", async () => {
  const run = scenario({ version: TRUSTED_VERSION });
  await run.post({ name: "page_view", path: "/", props: { site_version_id: FORGED_VERSION, site_commit_sha: FORGED_COMMIT } }, { "x-shipsite-probe": "1" });
  const props = propsOf(run.db.events()[0]);
  expect(props.site_version_id === TRUSTED_VERSION, `version ${JSON.stringify(props)}`);
  expect(props.site_commit_sha === undefined, "forged commit stored");
});

await verify("forged browser build markers never label stored events (commit fallback bound)", async () => {
  const run = scenario({ commit: TRUSTED_COMMIT });
  await run.post({ name: "page_view", path: "/", props: { site_version_id: FORGED_VERSION, site_commit_sha: FORGED_COMMIT } }, { "x-shipsite-probe": "1" });
  const props = propsOf(run.db.events()[0]);
  expect(props.site_commit_sha === TRUSTED_COMMIT && props.site_version_id === undefined, `markers ${JSON.stringify(props)}`);
});

await verify("forged markers leave rows unmarked when the deployment binds neither", async () => {
  const run = scenario({});
  await run.post({ name: "page_view", path: "/", props: { site_version_id: FORGED_VERSION, site_commit_sha: FORGED_COMMIT } }, { "x-shipsite-probe": "1" });
  const props = propsOf(run.db.events()[0]);
  expect(props.site_version_id === undefined && props.site_commit_sha === undefined, `markers ${JSON.stringify(props)}`);
});

await verify("pages cannot create server-only events: 400 and nothing stored", async () => {
  const run = scenario({ version: TRUSTED_VERSION });
  const before = run.db.events().length;
  for (const name of SERVER_ONLY_EVENTS) {
    const response = await run.post({ name, path: "/", props: { site_version_id: FORGED_VERSION, plan_id: "pro", order_id: "order_1" } }, { "x-shipsite-probe": "1" });
    expect(response.status === 400, `${name} answered ${response.status}`);
  }
  expect(run.db.events().length === before, "rows stored for refused names");
});

await verify("the shared writer stores checkout_started once with an evs_ id and trusted attribution", async () => {
  const run = scenario({ version: TRUSTED_VERSION });
  const dedupeKey = "checkout_started|https://checkout.stripe.com/c/pay/cs_test_1";
  const first = await recordServerEvent(run.env, "checkout_started", { plan_id: "pro-monthly", order_id: "order_1", site_version_id: FORGED_VERSION }, { path: "/api/pay/checkout", dedupeKey });
  expect(first.ok === true && /^evs_[0-9a-f]{16}$/.test(first.id), `first write ${JSON.stringify(first)}`);
  const again = await recordServerEvent(run.env, "checkout_started", { plan_id: "pro-monthly", order_id: "order_1" }, { path: "/api/pay/checkout", dedupeKey });
  expect(again.ok === true && again.duplicate === true, `replay not deduped ${JSON.stringify(again)}`);
  const rows = run.db.events();
  expect(rows.length === 1, `rows ${rows.length}`);
  const props = propsOf(rows[0]);
  expect(props.site_version_id === TRUSTED_VERSION && props.site_commit_sha === undefined, `writer markers ${JSON.stringify(props)}`);
  expect(props.plan_id === "pro-monthly" && props.order_id === "order_1", "business props lost");
  expect(props.probe === undefined, "probe invented on a real checkout");
});

await verify("a forged client commit cannot label a server event (commit fallback active)", async () => {
  const run = scenario({ commit: TRUSTED_COMMIT });
  const result = await recordServerEvent(run.env, "purchase", { plan: "pro", amount_usd: 9, site_commit_sha: FORGED_COMMIT, site_version_id: FORGED_VERSION, email: "buyer@example.com" }, { dedupeKey: "order|1" });
  expect(result.ok === true, `write ${JSON.stringify(result)}`);
  const props = propsOf(run.db.events()[0]);
  expect(props.site_commit_sha === TRUSTED_COMMIT, `commit ${JSON.stringify(props)}`);
  expect(props.site_version_id === undefined && props.email === undefined, "claim or identifier stored");
  expect(props.plan === "pro" && props.amount_usd === 9, "business props lost");
});

await verify("missing event storage answers a genuine failure and borrows no other database", async () => {
  const billing = memoryDb();
  const orders = memoryDb();
  const run = scenario({ withDb: false, extras: { BILLING_DB: billing, ORDERS_DB: orders } });
  const response = await run.post({ name: "page_view", path: "/", props: {} }, { "x-shipsite-probe": "1" });
  expect(response.status === 503, `status ${response.status}`);
  const result = await recordServerEvent(run.env, "checkout_started", {});
  expect(result.ok === false && result.error === "event_storage_missing", `writer ${JSON.stringify(result)}`);
  expect(billing.table("shipsite_events").length === 0 && orders.table("shipsite_events").length === 0, "fallback database written");
});

await verify("events are accepted only from the exact configured origin — no wildcard or look-alike host", async () => {
  const run = scenario({ version: TRUSTED_VERSION });
  const foreign = new URL(PROD_ORIGIN);
  foreign.hostname = "evil.example";
  const lookalike = new URL(PROD_ORIGIN);
  lookalike.hostname = `${new URL(PROD_ORIGIN).hostname}.evil.example`;
  for (const hostile of [foreign.origin, lookalike.origin]) {
    const response = await run.post({ name: "page_view", path: "/", props: {} }, { "x-shipsite-probe": "1" }, hostile);
    expect(response.status >= 400 && response.status < 500, `${hostile} answered ${response.status}`);
  }
  expect(run.db.events().length === 0, "rows stored for foreign hosts");
});

await verify("preview keeps synthetic measurement and refuses every other visit", async () => {
  const run = scenario({ origin: PREVIEW_ORIGIN, environment: "preview", version: TRUSTED_VERSION });
  const synthetic = await run.post({ name: "page_view", path: "/", props: {} }, { "x-shipsite-qa-visit": "qa-preview" });
  expect(synthetic.status === 200, `synthetic preview answered ${synthetic.status}`);
  const props = propsOf(run.db.events()[0]);
  expect(props.probe === 1 && props.site_version_id === TRUSTED_VERSION, `synthetic row ${JSON.stringify(props)}`);
  const human = await run.post({ name: "page_view", path: "/", props: {} }, {});
  expect(human.status >= 400 && human.status < 500, `non-synthetic preview answered ${human.status}`);
  expect(run.db.events().length === 1, "non-synthetic preview stored");
});

await verify("x-shipsite-probe, x-shipsite-qa-visit and a props.probe claim all mark rows probe=1", async () => {
  const run = scenario({});
  await run.post({ name: "cta_click", path: "/", props: {} }, { "x-shipsite-probe": "1" });
  await run.post({ name: "cta_click", path: "/", props: {} }, { "x-shipsite-qa-visit": "qa-run-42" });
  await run.post({ name: "cta_click", path: "/", props: { probe: true } }, {});
  const rows = run.db.events();
  expect(rows.length === 3 && rows.every((row) => propsOf(row).probe === 1), `probe classification ${JSON.stringify(rows.map((row) => propsOf(row).probe))}`);
});

await verify("persisted attribution drops raw URLs, invalid campaigns and visitor identifiers", async () => {
  const run = scenario({});
  const response = await run.post({
    name: "page_view",
    path: "/?utm_source=should-not-leak",
    props: {
      entrance: true,
      referrer: "https://evil.example/landing?campaign=x",
      utm_source: "ChatGPT bot!",
      utm_medium: "-oversized-medium-".repeat(20),
      utm_campaign: "spring.launch",
      utm_content: "not-a-placement-code",
      email: "who@example.com",
      url: "https://evil.example/",
      user_id: "user-1",
      attempt_id: "deadbeefdeadbeef",
      ref: "0123456789abcdef",
      landing: "/landing/?q=1",
      moment: "over_limit",
      reason: "Too Much Space",
    },
    sid: "0123456789abcdef",
  }, {});
  expect(response.status === 200, `status ${response.status}`);
  const [row] = run.db.events();
  const props = propsOf(row);
  expect(row.path === "/", `query leaked via path ${row.path}`);
  expect(row.sid === "", "visit id stored in aggregate mode");
  expect(props.entrance === true, "entrance lost");
  expect(props.utm_campaign === "spring.launch", "valid campaign lost");
  expect(props.referrer === undefined && props.utm_source === undefined && props.utm_medium === undefined && props.utm_content === undefined, "unvalidated attribution stored");
  expect(props.email === undefined && props.url === undefined && props.user_id === undefined && props.attempt_id === undefined && props.ref === undefined && props.landing === undefined, "identifier or reference stored");
  expect(props.moment === undefined && props.reason === undefined, "invalid enum or code stored");
});

await verify("validated entrance attribution and Shipsite placement codes persist", async () => {
  const run = scenario({});
  await run.post({ name: "page_view", path: "/", props: { entrance: true, referrer: "chatgpt.com", utm_source: "chatgpt.com", utm_medium: "referral", utm_campaign: "ai.launch", utm_content: "bl_1234abcd-001" } }, {});
  const props = propsOf(run.db.events()[0]);
  expect(props.referrer === "chatgpt.com" && props.utm_source === "chatgpt.com" && props.utm_medium === "referral" && props.utm_campaign === "ai.launch" && props.utm_content === "bl_1234abcd-001", `valid attribution dropped ${JSON.stringify(props)}`);
});

await verify("aggregate mode keeps no visit id even when the request sends a well-formed one", async () => {
  const run = scenario({});
  await run.post({ name: "task_start", path: "/", props: { attempt_id: "deadbeefdeadbeef" }, sid: "0123456789abcdef" }, {});
  const [row] = run.db.events();
  expect(row.sid === "", `sid ${row.sid}`);
  expect(propsOf(row).attempt_id === undefined, "attempt id stored in aggregate mode");
});

await verify("names outside the kit's pattern are refused and store nothing", async () => {
  const run = scenario({});
  for (const name of ['Not-An-Event', '9start', '', 'has space']) {
    const response = await run.post({ name, path: "/", props: {} }, {});
    expect(response.status === 400, `"${name}" answered ${response.status}`);
  }
  expect(run.db.events().length === 0, "rows stored for invalid names");
});

await verify("the route never 404s and rate-limits per visitor with the QA header", async () => {
  const run = scenario({});
  const responses = [];
  for (let index = 0; index < 121; index += 1) {
    responses.push(await run.post({ name: "page_view", path: "/", props: {} }, { "x-shipsite-qa-visit": "flood-check" }));
  }
  expect(responses.every((response) => response.status !== 404), "route 404ed");
  expect(responses.slice(0, 120).every((response) => response.status === 200), "an early flood post failed");
  expect(responses[120].status === 429, `flood not limited (${responses[120].status})`);
  expect(run.db.events().length === 120, `stored ${run.db.events().length}`);
});

await verify("trustedEventMarkers: version wins, commit falls back, nothing is inferred", async () => {
  expect(JSON.stringify(trustedEventMarkers({ SHIPSITE_EVENT_VERSION: "ver_a.1", SHIPSITE_COMMIT_SHA: TRUSTED_COMMIT })) === JSON.stringify({ site_version_id: "ver_a.1" }), "version precedence");
  expect(JSON.stringify(trustedEventMarkers({ SHIPSITE_COMMIT_SHA: TRUSTED_COMMIT })) === JSON.stringify({ site_commit_sha: TRUSTED_COMMIT }), "commit fallback");
  expect(JSON.stringify(trustedEventMarkers({})) === "{}", "invented a marker from nothing");
  expect(JSON.stringify(trustedEventMarkers({ SHIPSITE_COMMIT_SHA: "nothex", SHIPSITE_EVENT_VERSION: "wrong prefix" })) === "{}", "accepted an unvalidated marker");
});

await verify("the writer is add-only: stored money-event history is never retagged", async () => {
  const source = read("../lib/shipsite-event-writer.mjs");
  expect(!/update\s+shipsite_events/i.test(source), "writer updates stored rows");
  expect(/INSERT INTO shipsite_events/i.test(source), "writer insert missing");
});

await verify("kit source keeps DNT/GPC and consent gates ahead of every send", async () => {
  const kit = read("../lib/shipsite-events.ts");
  expect(kit.includes('if (measurementMode === "none" || privacySignal()) return false;'), "DNT/GPC gate missing from mayReport");
  expect(kit.includes('return win()?.__shipsiteConsent === true;'), "session consent gate missing");
  expect(kit.includes('if (measurementMode === "session" && !mayReport()) return;'), "page_view not consent-gated");
  expect(kit.includes("site_commit_sha") && kit.includes("site_version_id"), "kit build markers removed");
  const mode = read("../lib/shipsite-measure-mode.js");
  expect(mode.includes('policy?.analytics === "none" ? "none"') && mode.includes('requiresConsent === true ? "session" : "aggregate"'), "measure-mode mapping changed");
  const config = JSON.parse(read("../lib/site-config.json"));
  expect(config?.runtimePrivacy?.analytics === "aggregate", "the site's measurement mode changed; re-verify this replay");
});

await verify("public tag loading stays production-only, config-driven and independent of the event store", async () => {
  const loader = read("../components/AnalyticsTags.tsx");
  expect(loader.includes('process.env.NEXT_PUBLIC_BUILD_ENV !== "production"'), "loader not production-gated");
  expect(loader.includes(".analyticsTags"), "loader does not read analyticsTags from the site config");
  expect(!loader.includes("/api/"), "loader reaches the event API");
  const config = JSON.parse(read("../lib/site-config.json"));
  expect(JSON.stringify(config.analyticsTags) === JSON.stringify({ ga4: "G-LLKDB3PLN7" }), `analyticsTags drifted: ${JSON.stringify(config.analyticsTags)}`);
});

await verify("dispatch preserves contact, relay, auth status, static assets and the method guard", async () => {
  const run = scenario({ version: TRUSTED_VERSION });
  const page = await worker.fetch(new Request(`${PROD_ORIGIN}/`, { method: "GET" }), run.env, ctx);
  expect(page.status === 200 && (await page.text()) === "static-asset" && run.assets.calls === 1, "home page not served from assets");
  const contact = await worker.fetch(new Request(`${PROD_ORIGIN}/api/_site/contact`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "hello@example.com", message: "Hello from the local replay." }) }), run.env, ctx);
  expect(contact.status === 200, `contact answered ${contact.status}`);
  expect(run.db.table("shipsite_contact_messages").length === 1, "contact row missing");
  const relay = await worker.fetch(new Request(`${PROD_ORIGIN}/api/pay/relay`, { method: "POST" }), run.env, ctx);
  expect(relay.status === 503, `relay answered ${relay.status}`);
  const status = await worker.fetch(new Request(`${PROD_ORIGIN}/api/_shipsite/unified-status`, { method: "GET" }), run.env, ctx);
  expect(status.status === 200 && (await status.json()).unified_broker === true, `auth status answered ${status.status}`);
  const probe = await worker.fetch(new Request(`${PROD_ORIGIN}${ROUTE}`, { method: "GET" }), run.env, ctx);
  expect(probe.status === 405, `GET events answered ${probe.status}`);
});

console.log(`\n${sampleStoredRow ? "stored synthetic page_view row: " + JSON.stringify(sampleStoredRow) + "\n" : ""}${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
