# ADR 0015: A public demo without logins

- **Status:** Proposed
- **Date:** 2026-12-02

## Context
ADR 0014 hosts a public demo at `realmweavernexus.com` during Milestone 9, so users can try Realm Weaver and give feedback while the split is built.

There is no authentication. The GM/Player switch is a preview, not security (ADR 0012), and every API endpoint is open. Exposed as it is, any visitor could:
- archive or edit the catalog;
- change the player-sharing settings;
- act as any player;
- run expensive generations in a loop;
- leave personal or abusive text in player names and notes.

Several shapes were considered:
- **Read-only showcase.** Safe, but a GM tool with nothing to do is not a demo.
- **Everything open with a nightly reset.** Realistic, but one visitor can wreck the catalog for everyone until morning.
- **A sandbox per session**, with each visitor getting their own world. Every module and the realm store would need a tenant id, which is multi-tenancy. That is disproportionate for a demo, and it belongs to the Campaign Manager's authentication and roles.
- **Full authentication now.** Rejected for the same reason (ADR 0010, ADR 0012).

## Decision
A **`DemoMode`** configuration section, off by default and on only in the `demo` environment (and on staging when its rehearsal is needed). With it on, the demo is **a shared world with a player per visitor**.

**Visitors:**
- The first request creates an anonymous session: a signed, HttpOnly, SameSite cookie, using ASP.NET Data Protection keys persisted on the VM.
- The session also creates a player with a **generated name**, such as "Visitor Amber Fox", and the existing starter kit. There is no free-text player name.
- **Every request that acts *as* a player uses the session's player.** It's not authentication: clearing the cookie makes a new visitor. There are two kinds:
  - **The player in the route:** an endpoint filter on routes under `/api/players/{id}` (inventory, discard, notes, attunement, self-add) rejects an id that isn't the session's own.
  - **The player in the body:** rituals and their previews (`POST /api/rituals` and `/api/rituals/preview`) carry `playerId` in the request body, and a ritual spends that player's threads and coatings. In demo mode the server **replaces** that `playerId` with the session's player before the request reaches the module. Replacing it, rather than comparing it, means a client that sends a different id can't spend someone else's items, and the honest client needs no change.
- **Players come only from sessions.** `POST /api/players`, which creates a player with any name, returns 403 in demo mode. That keeps free-text names out and the visitor caps in force.
- **GM hand-outs stay open on purpose.** Completing objectives and assigning a component (`POST /api/components/{id}/assign`) name other players in the body too. They only *give* maps or items, never take them, and they are the GM workflow the demo exists to show. The write rate limits bound them, and the nightly reset clears them.
- **What's private and what's shared.** A visitor's inventory is theirs: items, quantities, acquisition times and notes are readable only through their own session, and a hand-out answers with a receipt that says nothing about what the recipient already held. A player's **name and attuned needle are shared**, as part of the GM view: the pickers list players, and each completion records the needle every party member brought (ADR 0008). (Decided 2026-12-09, #107, after a security review asked whether the needle should be private too.)
- The player picker is hidden; the role switch stays, so visitors can see both the GM and the player view.

**What visitors can do.**

| Kind of action | Examples | In the demo |
|---|---|---|
| **Adds data** | Quick Weave, rituals, completing objectives, assigning maps, pinning objectives, attunement, notes, self-add, and discarding their own items | Allowed |
| **Changes what everyone shares** | Creating, editing, cloning and archiving components (`/api/components` writes); the player-sharing settings (`PUT /api/settings`) | Returns 403 with a ProblemDetails reason saying the demo keeps the catalog fixed |

**Limits.** These are enforced in the API, never by changing `GeneratorLimits`, which would change generated output and need a version bump under ADR 0002:
- **Size caps:** realm size and event counts are capped below the generator's own limits. A size a visitor asks for is checked in request validation. (Amended 2026-12-16: a size they leave out used to be the generator's to choose, up to its own limit of 100. It's now chosen within the cap when the realm is woven, and a recorded map over the cap is refused.)
- **Text:** notes have a short maximum length. Request bodies are small (Kestrel `MaxRequestBodySize`).
- **Visitor caps:** a limit on new visitors per IP per hour and on visitor players in total. Past either cap, a new visitor gets no player and no session (`full: true`) until a place frees up or the reset comes. (Amended 2026-12-09: they used to share a random existing player, but a session can read and change its player's notes and items, so sharing handed one visitor's player to a stranger.)
- **Rate limiting** with ASP.NET Core's built-in rate limiter:
  - a per-session limiter on writes, partitioned by session and falling back to the client IP;
  - a global limiter on writes;
  - a **concurrency limiter on generation** (Quick Weave, rituals, previews), for example 2 at once with a short queue. Beyond that, requests get 429 with `Retry-After`.
- **The real client IP** comes from `CF-Connecting-IP`, trusted only when the request arrives through the web container (cloudflared reaches the API through nginx), through `ForwardedHeaders` with the compose network as its only known network (`DemoMode:TrustedProxyNetworks`; amended in D2b, which found the API's direct peer is nginx, not cloudflared). Without this, every request would look like it came from the tunnel and share one limit.
- **Bounded polling** once rituals are asynchronous (Milestone 9d): the client backs off and gives up after 60 seconds, and the server sends `Retry-After`.

**Pause switch.** `DemoMode:Paused=true`, set through an environment variable and a restart, makes every write return 503 with a maintenance message, while reads keep working. The second switch is disabling the Cloudflare route.

**Nightly reset:**
1. Pause the demo.
2. Let in-flight work finish or reach its timeout.
3. Stop the stack.
4. **Recreate the environment**: drop the demo's database volumes and, once messaging exists, its RabbitMQ volume.
5. Start it again, which migrates and seeds.

A full wipe is always consistent with outbox, inbox and saga state, where selective deletes might leave orphans. Its time is published in the banner.

**Telling visitors:**
- A banner says this is a demo, data resets nightly at a stated time, and visitors shouldn't enter personal information.
- ~~A footer link opens a "Demo feedback" GitHub issue template.~~ **Amended 2026-12-16:** the banner's link opens a Tally form, because the GitHub form needs an account that many visitors won't have. The form asks for no name or email, has a CAPTCHA against spam, and runs on Tally's free plan. Answers go to the maintainer's Tally account, so the nightly reset doesn't touch them. The GitHub form stays for anyone who prefers it. The footer and the phone's menu carry the same link, with demo mode on or off, because the banner can be closed.

**Invite period first.** The apex domain starts behind a Cloudflare Access email allow-list (ADR 0014). It opens to everyone when the launch checklist in the [deploy guide](../deploy/README.md) is complete.

## Consequences
- Visitors get the whole GM workflow and a player preview of their own. Shared realms show other visitors' work, which makes the demo look alive. The catalog stays intact, because only the maintainer edits it, through staging or a deploy.
- **This is not security for anything beyond a demo.** A determined visitor can make many sessions, which the caps and limits bound but don't prevent. The nightly reset puts an upper limit on how long any damage lasts.
- **Disposable data keeps this cheap.** There are no migrations to preserve and no backfills. A reset or a major promotion is a fresh install.
- **When authentication arrives** (Phase 3, or the Campaign Manager), the session player becomes a signed-in user's player, the endpoint filter becomes a real authorization check, and the blocked catalog writes become role checks (ADR 0012's consequence).
- `DemoMode` stays off locally and in tests, except for its own integration tests, so day-to-day development doesn't change.
