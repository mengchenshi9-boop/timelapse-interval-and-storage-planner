# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
_(none yet)_

## Never do
_(none yet)_

## Product decisions
- 2026-12-26 · Count shots at 0 ≤ t < T. Ideal interval is T/target, not T/(target−1); only target mode rounds to a camera step. — why: Owner requires actual counts after rounding: 90 s at 10 s gives 9 photos, not the 12 requested. (from run_ac128035-278)

## Open issues
- 2026-12-27 · QA keeps finding: site-outcome:contact-not-stored: QA sent a message through the contact form on /contact/ and the preview Worker's database (bound as DB) holds no row of it in shipsite_contact_messages after 18s. The fo — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_7774fea0-e02-infra-qa)
- 2026-12-26 · Contact inbox fix is code-complete (backend/site.mjs inserts msg_+16hex/path/payload JSON/created_at; migrations/0002_contact_inbox.sql recreates shipsite_contact_messages) but ships nowhere until a D1 database exists an — why: Owner's Cloudflare account is at the Workers Free 10-D1 limit (create fails, all 10 DBs belong to five other sites, verified 2026-12-26); owner must upgrade or free one, then apply 0002 to preview and production remotely and curl-test a contact POST. (from run_80d06cd3-c90)
- 2026-12-26 · Event/contact writer /api/_site/events is correct but unbound: owner's Cloudflare account (b6896d041e003c093abc360f5c3a612e) is at the Workers Free 10-D1-database limit; all 10 databases belong to five other sites, so th — why: Verified live 2026-12-26: wrangler d1 list shows 10 DBs all owned by other sites; wrangler d1 create fails "maximum number of D1 databases"; check_site_setup(databaseMap=true) says database_map_unverified. Fix is owner-only: upgrade plan or delete one of the o (from run_8083c0d4-330)
- 2026-12-26 · 成片输入框显示秒，公式参数 clip_minutes 必须先除以 60。理想间隔与相机档位分开。 — why: 20 秒 × 24 帧/秒为 480 张，7200/479 秒不等于 15 秒；首末帧跨度公式与冻结说明严格排除终点的说法矛盾。 (from run_a982ae90-37f-design)

## Lessons
_(none yet)_
