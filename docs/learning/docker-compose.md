# Docker and Compose on a server

Introduced in **D1**. The agent's example is [`deploy/compose.demo.yml`](../../deploy/compose.demo.yml); your piece is the staging compose file, [at the end of this page](#your-piece-the-staging-compose-file).

## 1. What problem does it solve?
The repo's own `docker-compose.yml` is for a developer's machine: a public password, ports open to the PC, images built from source, no limits. Run that on a server and three things go wrong:
- **One container can take the machine down.** The demo and staging share one VM with 12 GB. A memory leak in staging's API, or a Quick Weave loop, would starve the demo's Postgres without limits.
- **Logs fill the disk.** Docker keeps every line a container prints, forever, unless told otherwise. A chatty API on a 50 GB boot volume eventually stops everything.
- **"Running" isn't "working".** Without health checks, compose starts the web app while the API is still migrating, and `docker ps` says *Up* for an API that answers every request with 500.

The server compose files are a second, stricter description of the same app, written for those problems.

## 2. How is it implemented here?
`deploy/compose.demo.yml` runs Postgres, the API and the web app from **released images**, never source:
- **Images by digest** (`ghcr.io/...@sha256:...`), from the env file. A tag like `edge` can move; a digest can't, so a deploy is exactly repeatable and a rollback is "put the old digest back".
- **Secrets outside the repo.** `${DB_PASSWORD:?...}` is filled from `/srv/realm-weaver/demo/demo.env` with `--env-file`. The `:?` makes compose refuse to start if it's missing, rather than starting with an empty password.
- **Limits** on every service: `mem_limit` is the hard ceiling (the kernel kills the process past it), `mem_reservation` is memory the demo keeps when the VM is short, `cpus` caps CPU time, and `cpu_shares: 2048` (double the default) gives the demo priority when staging competes for the CPU.
- **Log rotation** (`json-file`, 10 MB × 3) through an `x-logging` block merged into each service with `<<: *logging`. Blocks starting with `x-` are ignored by compose itself, which makes them a place for YAML anchors.
- **Health checks** that test the real thing: `pg_isready` for Postgres, `/health/live` for the API, and for the web app a request through nginx to the API's `/health`. `depends_on: condition: service_healthy` starts each layer only when the one below answers, and `up --wait` returns only when everything is healthy.
- **Nothing public.** Postgres and the API have no `ports:` at all; they talk over the project's own network. The web app publishes on `127.0.0.1:8081` only, where the host's cloudflared picks it up.
- **Hardening** on the app containers: `cap_drop: [ALL]` (they run as non-root users and need no Linux capabilities) and `no-new-privileges`. Postgres keeps its capabilities, because its entrypoint switches users.
- **One project per environment.** `name: demo` makes every container, network and volume `demo-*`, so staging's `staging_pgdata` can never be the demo's database.
- **Always name the file.** Without `-f`, Compose searches the current folder and its parents for a compose file, and on the VM it would find the repo's development `docker-compose.yml`. The runbook gives the `deploy` user two shortcuts, `demo` and `staging`, that always pass `-f` and `--env-file`.

**Demo mode (D2c)** added four details worth knowing:
- **A pinned subnet.** Compose normally picks a free range for a project's network, so its address can change. The API trusts `CF-Connecting-IP` only from its own network (`DemoMode__TrustedProxyNetworks__0`), so the demo's network is fixed at `10.89.81.0/24` under `networks: default: ipam:` (staging: `10.89.82.0/24`). The range is outside Docker's default pools and the Oracle VCN's, so nothing else is handed it. Compose won't change an existing network's subnet in place: it needs `down` then `up`.
- **A named volume's owner.** A new, empty named volume takes the owner and permissions of the folder it's mounted over in the image, and if the image has no such folder, Docker creates it owned by root. The API runs as `app`, so its Dockerfile makes `/home/app/data-protection-keys` as that user, and the keys volume mounted there is writable.
- **A shell variable beats the env file.** `DemoMode__Paused: ${DEMO_PAUSED:-false}` reads `DEMO_PAUSED` from `demo.env`, but a value set in the shell wins, so the reset script pauses with `DEMO_PAUSED=true docker compose ... up -d --no-deps api` without editing the file. `--no-deps` recreates only the API.
- **A graceful stop.** `docker stop` sends SIGTERM, waits `stop_grace_period` (10 s unless set), then kills the process. The API gets 30 s, so ASP.NET can finish the requests in flight; that's the reset's "let in-flight work finish" step.

The images themselves are **multi-arch** since D1: the Dockerfiles build on the CI machine's platform (`FROM --platform=$BUILDPLATFORM`) and cross-compile for the target (`dotnet publish -a $TARGETARCH`), so the arm64 image for the Oracle VM builds at full speed instead of under QEMU emulation.

## 3. How is it deployed?
- **Locally:** you can run the demo file on your PC to try it, with images built from source:
  ```powershell
  docker build -f src/backend/RealmWeaver.Api/Dockerfile -t realm-weaver-api:local .
  docker build -t realm-weaver-web:local src/frontend
  # an env file with DB_PASSWORD=..., API_IMAGE=realm-weaver-api:local, WEB_IMAGE=realm-weaver-web:local
  docker compose -p demo-test -f deploy/compose.demo.yml --env-file <that file> up -d --wait
  ```
  Then http://127.0.0.1:8081. `down -v` removes it, data included.
- **In CI:** `pipeline.yml` builds both images for `linux/amd64` and `linux/arm64`, scans them, runs the end-to-end tests on them, and tags them in GHCR on every push to main ([`github-actions.md`](github-actions.md)). D3 adds the deploy.
- **On the VM:** by hand in D1, following [the runbook](../deploy/d1-first-deploy.md#6-compose-the-demo-and-staging-projects).

## 4. How do you diagnose it when it fails?
| Symptom | Where to look |
|---|---|
| `up --wait` fails or hangs | `demo ps` shows which service is `unhealthy` or restarting; `demo logs --tail 50 <service>` says why. (`demo` and `staging` are the VM's shortcuts for the full compose command; see the runbook, step 6.) |
| A container keeps restarting | `docker inspect demo-api-1 --format '{{.State.OOMKilled}}'`: `true` means it hit `mem_limit`. Compare with `docker stats`. |
| The API is unhealthy | `docker inspect demo-api-1 --format '{{json .State.Health}}'` shows the last health check outputs. A wrong `DB_PASSWORD` shows up in the API's logs as an authentication failure. |
| The site shows a Cloudflare 502 | The tunnel is up but nothing answers on 8081: `curl -s http://127.0.0.1:8081/health` on the VM. |
| Every visitor is signed out after a restart | The keys aren't on the volume: `docker exec demo-api-1 ls -l /home/app/data-protection-keys` should list a `key-*.xml` owned by `app`. The API logs a warning at startup when `DataProtectionKeysPath` isn't set. |
| `up` says the network "needs to be recreated" | Its subnet changed: `demo down`, then `demo up -d`. |
| The disk fills up | `docker system df`, then `docker image prune` for old images. Container logs are capped, so they're rarely the cause. |

**Practise one:** set `mem_limit: 200m` on the API in a local test run and start it. Watch `docker compose ps` and find the `OOMKilled` flag. Put it back.

## 5. What are the trade-offs?
- **Compose instead of Kubernetes:** one VM, two small stacks. Kubernetes would cost most of the 12 GB in control plane and teach a different lesson (it's out of scope for M9). Compose has no rolling updates, so a deploy has a few seconds of downtime, which a demo can afford.
- **Two compose files instead of one with overrides:** demo and staging differ in ports, priority and the dashboard. Separate files are easier to read and to diff than `-f base.yml -f staging.yml`, at the cost of some repetition.
- **A digest in an env file instead of in the compose file:** the compose file stays the same for every release, and only the env file changes. D3 writes that env file from CI.
- **Session keys stored unencrypted on the volume:** the API logs "No XML encryptor configured" at startup. Encrypting them needs a certificate or a key vault to manage. The keys only sign a demo session that ends nightly, the volume is readable only from the VM, and the reset deletes it, so plain files are enough here. Real sign-in (Milestone 9) is the point to revisit it.
- **Postgres in a container instead of a managed database:** free, and its data is disposable. A managed database is the paid upgrade ADR 0014 names.

## Your piece: the staging compose file
Write `deploy/compose.staging.yml`. It runs **the latest main** for you to try before promoting it to the demo, so it's lower priority and can be stopped at any time. Start from a copy of the demo file and work through these steps; look up any setting in the [Compose file reference](https://docs.docker.com/reference/compose-file/services/).

1. **Copy and rename.** Copy `compose.demo.yml` to `compose.staging.yml` and set `name: staging`. Update the header comment (the env file path, the port).
2. **Its own port.** Publish the web app on `127.0.0.1:8082`, the port the tunnel sends `staging.realmweavernexus.com` to (`deploy/cloudflared/config.yml`).
3. **Lower priority than the demo.** Remove the `mem_reservation` lines (staging doesn't get guaranteed memory) and set `cpu_shares` to `512`. Keep `mem_limit` and `cpus`. Then check the memory against the [capacity table](../deploy/README.md#capacity): demo plus staging plus about 1 GB for the host must stay well under 12 GB.
4. **Add the Aspire dashboard,** so staging's traces and logs can be read (see `docker-compose.yml` in the repo root for the local version):
   - The `mcr.microsoft.com/dotnet/aspire-dashboard` image, at the same version as the root compose file, with `mem_limit: 512m`, log rotation and the hardening block.
   - Point the API at it with `OTEL_EXPORTER_OTLP_ENDPOINT: http://aspire-dashboard:18889` (the service name, over the project network).
   - Publish its UI port 18888 on `127.0.0.1` only. You'll reach it from your PC over Tailscale with `sudo tailscale serve --bg --https=18888 http://127.0.0.1:18888` on the VM, which serves it only to your tailnet.
   - The dashboard image has no shell, so it can't have a command health check. Say so in a comment rather than leaving it out silently.
5. **Its own env file.** `staging.env` (not in Git) with a **different** `DB_PASSWORD` from the demo's. Add `deploy/staging.env.example` like the demo's.
6. **Try it on your PC** with local images and `-p staging-test`, as in section 3 above, then deploy it on the VM (runbook step 6).

**Acceptance criteria:**
- [ ] `docker compose -f deploy/compose.staging.yml --env-file deploy/staging.env.example config --quiet` passes (with placeholder values filled in).
- [ ] `up -d --wait` brings every service to *healthy* (or *running* for the dashboard), and `curl -s http://127.0.0.1:8082/health` says `Healthy`.
- [ ] Every service has `mem_limit`, `cpus` and log rotation; nothing but the web app publishes a port, and that only on `127.0.0.1`.
- [ ] Staging's volume is `staging_pgdata`, and its password differs from the demo's.
- [ ] `staging stop` on the VM (or `-p staging-test stop` on your PC) frees staging's memory (`docker stats`) and the demo keeps answering.
- [ ] A Quick Weave on staging shows up as a trace in the dashboard.
- [ ] Commit the two files on a branch and ask Claude for a review ("review, don't rewrite").
