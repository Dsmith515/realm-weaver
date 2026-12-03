# OpenTelemetry and the Aspire dashboard

Introduced in **9a**. The agent's example is `RealmWeaver.ServiceDefaults` and the AppHost. **Your piece** is a custom span on realm generation (below), and later a "slow ritual" troubleshooting exercise.

## 1. What problem does it solve?

Today, when a ritual feels slow or fails, the API gives you one log line per request and a status code. You can't see *where* the time went: the catalog reads, the inventory spend, realm generation or the insert of the realm document. You also can't connect a log line to the request that wrote it.

That's tolerable in one process. Milestone 9 splits the API into four services joined by RabbitMQ, so one ritual becomes a saga that hops between processes, and a failure in step four shows up as a timeout in step one. Without tracing, every distributed bug becomes guesswork.

OpenTelemetry (OTel) is the vendor-neutral standard for three signals:
- **Traces**: a tree of timed **spans** for one piece of work. A request span has child spans for each SQL command, each outgoing HTTP call and (soon) each message. The **trace id** travels across processes in a `traceparent` header, so a saga's spans join one tree.
- **Metrics**: counters and histograms, such as request duration, GC pauses and connection-pool use.
- **Logs**: your existing `ILogger` calls, sent as structured records that carry the trace id and span id of the request they came from.

The app emits these through the **OTLP** protocol to whatever backend you choose. Here that's the free **Aspire dashboard**.

## 2. How is it implemented here?

| File | What it does |
|---|---|
| `src/backend/RealmWeaver.ServiceDefaults/ServiceDefaultsExtensions.cs` | `AddServiceDefaults()` turns on OTel (traces, metrics, logs), the liveness check and resilient `HttpClient`s; `MapDefaultEndpoints()` maps `/health/live`, `/health/ready` and `/health`. |
| `src/backend/RealmWeaver.Api/Program.cs` | Two lines: `builder.AddServiceDefaults()` and `app.MapDefaultEndpoints()`. Every service extracted later makes the same two calls. |
| `src/backend/RealmWeaver.AppHost/AppHost.cs` | Local orchestration: Postgres, the API and the Vite app, plus the dashboard. |
| `docker-compose.yml` | An `aspire-dashboard` service; the `api` container sends to it. |
| `tests/RealmWeaver.Api.IntegrationTests/TelemetryTests.cs` | Reads spans back from an in-memory exporter, so the setup is tested like any other behaviour. |

Why it's shaped this way:
- **Instrumentation libraries do most of the work.** ASP.NET Core makes the request span; Npgsql (which EF Core runs through) makes one span per SQL command. We subscribe by source name (`AddSource("Npgsql")`) instead of adding a package for it.
- **A naming convention instead of a registry.** ServiceDefaults subscribes to `RealmWeaver.*`. Any `ActivitySource` or `Meter` named `RealmWeaver.Something` is exported with no further wiring. That's how your span will appear.
- **Export only when told to.** The OTLP exporter is added only if `OTEL_EXPORTER_OTLP_ENDPOINT` is set. The AppHost and compose set it; a plain `dotnet run` and the tests don't, so nothing tries to reach a missing collector.
- **Health probes are invisible.** Probes arrive every few seconds. ServiceDefaults filters their request spans and suppresses instrumentation for the probe (otherwise the readiness check's `SELECT 1` would be a stray trace each time). `TelemetryTests.Health_probes_leave_no_traces` pins this.
- **Liveness and readiness stay separate.** Liveness runs only a "self" check, so a database outage never gets the API restarted; readiness (tagged `ready`) includes Postgres, so the AppHost and nginx wait for it.
- **Structured console logs in production.** Outside Development the console writes JSON lines (one object per log record, with its fields), which `docker logs` and the VM's log driver can keep and search. Development keeps the readable format.
- **Resilience is set now, used later.** Every `HttpClient` gets a timeout, retries and a circuit breaker. Nothing calls out yet; the typed clients between services (9g onwards) inherit it.
- **`RealmWeaver.Generation` stays pure.** Spans are I/O-adjacent infrastructure, so they go *around* the call into the generator, in the module that calls it, never inside the library (`ArchitectureTests`).

## 3. How is it deployed?

- **Locally, the AppHost:** `dotnet run --project src/backend/RealmWeaver.AppHost`. It starts a Postgres 17 container (with its own volume, `realm-weaver-apphost-pgdata`), the API on 5080 once Postgres is up, and Vite once the API's `/health/ready` passes, after an `npm install`. The dashboard is at http://localhost:15080; use the login link printed in the console. The AppHost injects `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_SERVICE_NAME` and the connection string into the API.
- **Locally, with compose:** `docker compose --profile full up -d --build` adds the dashboard at http://localhost:18888 (anonymous, bound to 127.0.0.1). For an API you run from your IDE, use `docker compose --profile observability up -d` and set `OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4317` on the API.
- **In CI:** nothing is exported. The integration tests add an in-memory exporter in `RealmWeaverApiFactory` and assert on spans directly.
- **On the VM (D1):** the same `aspire-dashboard` service in the staging compose project, with a memory limit, reachable only over Tailscale, never through Cloudflare. It keeps telemetry in memory, so a restart clears it; that's acceptable for a learning deployment.

## 4. How do you diagnose it when it fails?

| Symptom | Where to look |
|---|---|
| The dashboard shows no `api` traces | Is `OTEL_EXPORTER_OTLP_ENDPOINT` set on the API (`docker compose exec api env`, or the resource's environment tab in the dashboard)? Inside compose it must be `http://aspire-dashboard:18889`; from the host it's `http://localhost:4317`. |
| Traces appear but your span doesn't | Is the source name under `RealmWeaver.`? A source nobody subscribes to returns `null` from `StartActivity`, which is why the calls use `?.`. |
| Spans have no SQL children | Was the SQL run outside a request (startup migrations, a background job)? Then it's its own root trace, which is expected. |
| A resource in the AppHost shows *Failed to start* | Open its console log in the dashboard. During 9a, `web` failed because `npm install` couldn't read the npm cache; running `npm ci` in `src/frontend` once fixed it. |
| Logs lack a trace id | The log was written outside any span (for example at startup). |

**Practised failure:** with the compose stack up, `docker compose stop aspire-dashboard`, then use the app. The API keeps serving: telemetry is fire-and-forget, the exporter drops what it can't send, and nothing blocks a request. Start the dashboard again and new traces appear, but the gap is lost. That's the trade you accept for an in-memory dashboard (see below).

## 5. What are the trade-offs?

- **Aspire dashboard vs. Jaeger, Grafana Tempo/Loki or Seq.** The dashboard is free, one container, and shows all three signals, but it keeps everything in memory with no retention, alerting or sharing. Prometheus and Grafana are out of scope for Milestone 9. The Azure sprint swaps the exporter target for Azure Monitor with no code change, which is the point of OTLP.
- **Always sampling.** Every trace is kept. On the public demo, volume may call for a parent-based ratio sampler (for example 10%) set in ServiceDefaults; decide that from real numbers after launch.
- **Aspire 13.6 vs. 17.** 9a pins Aspire 13.6.5 because 17.0 was two weeks old and also targets .NET 11. Upgrading is its own small PR.
- **No Aspire CLI yet.** The AppHost runs with `dotnet run` and takes its orchestrator and dashboard from NuGet. Turning on the CLI bundle (`AspireUseCliBundle=true`) would make every build, CI included, find or download the Aspire CLI, so the AppHost project silences the `ASPIRE010` reminder instead. The CLI earns its place at the Azure sprint, where `aspire publish` and `aspire deploy` generate the deployment; install it and revisit then.
- **Npgsql by source name vs. the `Npgsql.OpenTelemetry` package.** The package adds options (filtering, statement text controls) we don't need yet.

## Your piece: a span on realm generation

Generation is the one step in a ritual that is pure CPU, and the one most likely to grow (bigger maps, more floors). Right now it's hidden inside the request span. Give it its own span so you can see its share of a ritual.

**Steps**
1. **Create an `ActivitySource` for the Rituals module.** Add a small `internal static class RitualsTelemetry` in `src/backend/RealmWeaver.Modules.Rituals/` holding one `static readonly ActivitySource` named `"RealmWeaver.Rituals"` (from `System.Diagnostics`). The name is the whole wiring: ServiceDefaults already listens to `RealmWeaver.*`.
2. **Wrap the generator call in `RitualService`.** Around `document = RealmGenerator.Generate(request);` (`RitualService.cs`, near line 85), start a span with `using var span = RitualsTelemetry.Source.StartActivity("realm.generate");`. Before the call, tag the inputs: the seed (as a string, since 64-bit numbers don't survive JavaScript), the realm kind, biome, width and height, and the difficulty. Use `span?.SetTag("realm.seed", ...)`; `span` is `null` when nobody listens.
3. **Tag the outcome.** After the call, tag the generator version, threat and the number of events from the `RealmDocument`. In the `catch (RealmGenerationException ex)` block, call `span?.SetStatus(ActivityStatusCode.Error, ex.Message)`.
4. **Do the same in `QuickWeaveService`** (`QuickWeaveService.cs`, near line 211), with the same span name and tags, plus a tag that says it was a quick weave. Consider a tiny shared helper so the two can't drift.
5. **Write the test.** In `TelemetryTests`, add `A_ritual_traces_realm_generation_as_a_child_span`: clear `factory.ExportedSpans`, perform a ritual (borrow the setup from `RitualEndpointTests`), then find the span whose `Source.Name` is `"RealmWeaver.Rituals"`. Assert its `DisplayName`, its seed tag, and that its `TraceId` matches the server span's.
6. **Look at it.** Run the AppHost, perform a ritual in the web app, open *Traces* in the dashboard and find `realm.generate` nested under `POST /api/rituals/`, between the SQL spans.

**Acceptance criteria**
- A ritual and a quick weave each produce one `realm.generate` span, a child of the request span, with seed, kind, biome, size and difficulty tags, plus version, threat and event count on success.
- A generation failure marks the span as an error with the message.
- No change to `RealmWeaver.Generation`; `ArchitectureTests` still pass.
- The new test passes, and `dotnet build` shows no new warnings (CA rules included).
- PR description: a *Concept practised* note on spans, attributes and trace context.

**Hints:** the tag names follow OTel's lowercase dotted style (`realm.seed`, `realm.biome`). Don't tag player names or anything a user typed. Traces end up in places with weaker access control than the database.

**Next exercise (after your span lands): the slow ritual.** An agent will add a test-only delay switch to one step of a ritual. Without reading the code, you find which step is slow using only the dashboard (trace waterfall, then metrics, then the logs for that trace) and write down how you found it. A guide comes with that exercise.
