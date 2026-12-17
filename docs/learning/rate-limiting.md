# Rate limiting and the real client IP

D2b gives the public demo its limits (ADR 0015). It uses two pieces of ASP.NET Core that the project hadn't needed before: the **rate limiting middleware** (`System.Threading.RateLimiting`) and the **forwarded headers middleware**. Everything on this page is off unless `DemoMode:Enabled` is on.

## 1. What problem does it solve?
The demo is open to anyone with the link (after the invite period), on one small VM with a $0 budget (ADR 0014). Without limits:
- **One visitor can use up the machine.** A Quick Weave runs the generator, which is CPU work. A loop of `POST /api/gm/weave` requests would keep both OCPUs busy, and every other visitor would wait.
- **One visitor can fill the database.** Each write adds rows (realms, maps, completions). The nightly reset clears them, but a day is long enough to fill a disk.
- **Every visitor would look like the same person.** Requests reach the API through cloudflared and then nginx, so the socket address the API sees is always the web container's. A limit "per IP" would then be one limit for everyone, and one visitor could lock everybody out.

## 2. How is it implemented here?
All of it is in `src/backend/RealmWeaver.Api/Demo/`, and every number is a `DemoMode` setting (`DemoModeOptions.cs`), so the VM can change one without a release.

**The order of the pipeline** (`DemoLimits.UseDemoLimits`, called from `Program.cs` after CORS):
1. **Forwarded headers.** `ForwardedForHeaderName = "CF-Connecting-IP"`: Cloudflare puts the visitor's address in that header at its edge, replacing any the visitor sent. The middleware copies it into `HttpContext.Connection.RemoteIpAddress`, but **only for a request whose socket address is in `DemoMode:TrustedProxyNetworks`**, the compose network nginx proxies from. A request from anywhere else keeps its socket address, so a visitor can't pick their own IP by sending the header. With no networks listed the middleware isn't added at all: in .NET 10, empty `KnownProxies` and `KnownIPNetworks` lists would mean *trust everyone*.
2. **The pause switch.** With `DemoMode:Paused` on, any write to `/api` gets 503 with `Retry-After` and a ProblemDetails reason; reads carry on. It runs before the limiter, so a paused write costs no permits.
3. **The rate limiter**, one `GlobalLimiter` made of three limiters chained with `PartitionedRateLimiter.CreateChained`. A request has to get a permit from each, in order:
   - **Writes per visitor**, a fixed window a minute, partitioned by the session's player (`session:<id>`) or, without a session, by IP (`ip:<address>`). Reads get `GetNoLimiter`.
   - **Writes in total**, one fixed window for everyone.
   - **Generation**, a `ConcurrencyLimiter` (2 at once, a queue of 4) for the endpoints in `DemoLimits.GenerationEndpoints`: Quick Weave, rituals and both previews. It's keyed by endpoint name, like `DemoRules`, so the modules don't know about the demo.
   - **Exports**, a second `ConcurrencyLimiter` (4 at once, a queue of 16) for `DemoLimits.ExportEndpoints`. An export is a read, but it renders the whole realm in memory, and the realm page's map is one. It has its own pool, so viewing maps can't hold up weaving, or the other way round.

   A request that's turned away gets **429** with `Retry-After` (from the fixed window's metadata, or 2 seconds for the concurrency limiter, which has no window) and a ProblemDetails body (`OnRejected`).

**Size caps** (`DemoInputCaps.cs`) are an endpoint filter, next to `DemoRules`: a width, height or event count over the demo's cap, or a note over 280 characters, is a 400 validation problem, the same shape as the modules' own validation. A width or height left out is chosen within the cap instead (`RealmSizeCap`, in the Rituals module). That happens after a ritual's request is hashed for idempotency, so a retry still matches. `GeneratorLimits` doesn't change, so the generator's output doesn't either (ADR 0002). Kestrel's `MaxRequestBodySize` is 16 KB in the demo. `GET /api/demo` reports the caps, and the Ritual and Quick Weave pages lower their inputs' maximums to them (`useGeneratorLimits()`).

**Visitor caps** (`DemoVisitors.cs`): a new player per IP is allowed `NewVisitorsPerIpPerHour` times an hour, and only while there are fewer than `MaxPlayers` players. Past either cap, a new visitor gets no player and no session, and `/api/demo` says `full: true`. (Until 2026-12-09 they got an existing player picked at random, but whoever holds a session can read and change that player's notes and items, so that handed one visitor's player to a stranger.) The decision and the creation run under one lock, so two visitors can't both take the last place (the check-then-act rule in `AGENTS.md`).

## 3. How is it deployed?
- **Locally and in the tests**, demo mode is off, so none of this runs. `DemoLimitsTests` turns it on, with small limits, on a host of its own (`DemoApiFactory.With`). The test server has no sockets, so a startup filter gives each request the address in a test header.
- **On the VM** (D2c), `deploy/compose.demo.yml` sets `DemoMode__Enabled=true`, pins the compose network's subnet and lists it in `DemoMode__TrustedProxyNetworks__0`. nginx passes `CF-Connecting-IP` through unchanged (it forwards request headers by default).

## 4. How do you diagnose it when it fails?
- **Everyone gets 429 at once.** The visitors probably share one partition: the client IP isn't being read. Check that `TrustedProxyNetworks` matches the compose network (`docker network inspect demo_default`), and that the API sees the header: from the web container, `wget -qO- --header 'CF-Connecting-IP: 203.0.113.9' http://api:8080/api/demo` should start a player for that address.
- **Quick Weave is slow, then 429s.** The generation queue is full. ASP.NET Core publishes `aspnetcore.rate_limiting.*` metrics (active leases, queued requests, rejections), which `ServiceDefaults` exports through `AddAspNetCoreInstrumentation()` wherever an OTLP endpoint is set (the Aspire dashboard locally; the demo exports no telemetry). On the VM, the API's logs show the rejections' status codes: `docker compose -p demo logs api`.
- **Every write is 503.** The pause switch is on: `GET /api/demo` says `paused: true`. Set `DemoMode__Paused=false` and recreate the API container.
- **A practised failure:** set `DemoMode__WritesPerVisitorPerMinute=2` on staging, attune a needle three times and read the third response's `Retry-After`.

## 5. What are the trade-offs?
- **In the app or at the edge?** Cloudflare's WAF rate-limit rules would stop floods before they reach the VM, but the free plan allows only simple rules, and they can't see the session or which endpoints generate. The app knows both. Cloudflare rules remain an option for later (the deploy guide lists them).
- **In memory.** The limiters' counts live in the API process, so a restart forgets them and two API instances would each allow the full amount. That's right for one process; a shared store (Redis) would be needed before the demo runs more than one.
- **Fixed windows** are simple but allow a burst at a window's edge (up to twice the limit across two windows). A token bucket or sliding window smooths that out, at a little more cost; the demo doesn't need it yet.
- **The chain's order.** The visitor limit comes first, so one visitor's flood is turned away before it can fill the generation queue. The middleware tries without waiting first and then waits, so a generation that has to queue counts twice against the write limits. Generous write limits absorb that.
- **Sharing players past the caps** keeps the demo working for everyone, at the price that two visitors may act as the same player. ADR 0015 accepts that: it's a demo, and it resets nightly.
