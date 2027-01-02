// Platform-owned. Wrap the site's existing fetch handler, not the provider client.
// Only advertise this on sites whose checkout returns a hosted redirect or sign-in.
import { recordServerEvent } from "./shipsite-event-writer.mjs";

export function checkoutHandoff(handle, unavailable = () => false) {
  return async function (request, env, ctx) {
    const url = new URL(request.url);
    if (request.method !== "GET") return handle.call(this, request, env, ctx);
    if (url.pathname === "/api/pay/status") {
      const response = await handle.call(this, request, env, ctx);
      if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) return response;
      const copy = new Response(response.body, response);
      copy.headers.set("X-Shipsite-Checkout", "inline-v1");
      return copy;
    }
    if (!/^\/api\/pay\/checkout\/?$/.test(url.pathname)) {
      return handle.call(this, request, env, ctx);
    }
    if (request.headers.get("X-Shipsite-Checkout") !== "inline-v1") {
      // A native handoff keeps the site's own response untouched; the provider
      // checkout it created is still recorded by the one event-time writer.
      const response = await handle.call(this, request, env, ctx);
      try { await recordCheckoutStarted(request, env, ctx, response); } catch { /* measurement never breaks checkout */ }
      return response;
    }
    const reply = (value, status) => Response.json(value, { status, headers: { "Cache-Control": "private, no-store" } });
    const failed = () => reply({ error: "checkout_unavailable" }, 503);
    try {
      // Only a fresh explicit refusal for the current live store should skip the provider.
      if (await unavailable(request, env) === true) return failed();
      const response = await handle.call(this, request, env, ctx);
      const destination = response.headers.get("Location");
      if (![301, 302, 303, 307, 308].includes(response.status) || !destination) return failed();
      const next = new URL(destination, url);
      if (next.protocol !== "https:" || next.username || next.password ||
          (next.origin === url.origin && /^\/api\/pay\/checkout\/?$/.test(next.pathname))) return failed();
      // The provider checkout exists: record checkout_started once, after
      // creation and before the visitor leaves, without touching the response.
      try { await recordCheckoutStarted(request, env, ctx, response); } catch { /* measurement never breaks checkout */ }
      // Preserve session cookies (including the sign-in state), never the provider's error body.
      const out = reply({ redirect: next.href }, 200);
      if (response.headers.has("Set-Cookie")) {
        const cookies = response.headers.getSetCookie?.() ?? response.headers.getAll("Set-Cookie");
        for (const cookie of cookies) out.headers.append("Set-Cookie", cookie);
      }
      return out;
    } catch {
      return failed();
    }
  };
}

// checkout_started is recorded here — once, at the moment the site's own
// handler has created the provider checkout and is sending the visitor to it
// (an external https redirect). An error page, an unavailable store, a
// same-origin redirect (sign-in) and a failed measurement all record nothing,
// and the checkout response is never changed by measurement. Provider and the
// order digest are derived on the server from that redirect; funnel tags come
// from the checkout's own query and are re-validated by the writer. Build
// attribution comes only from the deployment bindings inside the writer —
// never from this request.
function providerFromDestination(next) {
  const host = String(next.hostname || "").toLowerCase();
  if (host === "stripe.com" || host.endsWith(".stripe.com")) return "stripe";
  if (host.includes("waffo")) return "waffo";
  return "";
}

async function base64urlSha256(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  let binary = "";
  for (const byte of new Uint8Array(digest)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function recordCheckoutStarted(request, env, ctx, response) {
  if (![301, 302, 303, 307, 308].includes(response?.status)) return;
  const destination = response.headers.get("Location");
  if (!destination) return;
  const url = new URL(request.url);
  let next;
  try { next = new URL(destination, url); } catch { return; }
  if (next.protocol !== "https:" || next.username || next.password || next.origin === url.origin) return;
  const query = url.searchParams;
  const props = {
    plan_id: query.get("plan") || query.get("product") || undefined,
    offer_id: query.get("offer") || undefined,
    variant: query.get("variant") || undefined,
    moment: query.get("moment") || undefined,
    ref: query.get("sfr") || undefined,
    provider: providerFromDestination(next),
    order_id: await base64urlSha256(next.origin + next.pathname + next.search),
  };
  const probe = Boolean(request.headers.get("x-shipsite-probe") || request.headers.get("x-shipsite-qa-visit"));
  // One row per provider checkout: a retried creation of the same checkout
  // reuses the derived id, a different checkout writes its own.
  const write = recordServerEvent(env, "checkout_started", props, {
    path: url.pathname,
    probe,
    dedupeKey: `checkout_started|${next.origin}${next.pathname}${next.search}`,
  }).catch(() => ({ ok: false, error: "event_write_failed" }));
  if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(write);
  else await write;
}
