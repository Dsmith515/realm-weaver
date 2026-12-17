# Deploying Realm Weaver

This is how Realm Weaver is hosted during Milestone 9: a public demo and a private staging environment on one free Oracle VM, on a $0 infrastructure budget. The reasoning lives in [ADR 0014](../adr/0014-hosting-and-environments.md) (hosting and environments) and [ADR 0015](../adr/0015-public-demo-mode.md) (the demo's rules). This guide is the practical side: guardrails, steps and checklists.

> **Status:** the runbooks for D1, D2 and D3 are written; D4 is an outline, to be filled in by the step that builds it (see the [roadmap](../roadmap.md)).

## Cost guardrails
These hold for every step. Breaking one needs the maintainer's explicit permission and an amendment to ADR 0014.
- **The domain is the only spend.** `realmweavernexus.com` costs about $13 a year. Check the renewal price at the registrar each year.
- **Never upgrade a cloud account.** That means Azure "Upgrade" or removing the spending limit, and AWS "Upgrade plan". On AWS, never join Organizations or set up Control Tower, which upgrades the account automatically.
- **The Oracle account is the one exception:** it's on Pay As You Go (ADR 0014, 2026-12-05 amendment), and a quota policy makes anything beyond the Always Free allowance impossible to create. Never edit or delete the quota policy `realm-weaver-free-only` without the maintainer's permission.
- **A budget alert is not a spending limit.** It only tells you after the money is spent. Set one anyway.
- **Every cloud resource is defined in code** and has a teardown step below.
- **Recheck free-tier terms before acting.** Providers change them; see ADR 0014's context for what was checked and when.

## The setup at a glance

```mermaid
flowchart LR
  user[Visitors] -->|HTTPS| cf[Cloudflare: DNS and Tunnel]
  you[Maintainer] -->|Access login| cf
  you -->|Tailscale| vm
  gh[GitHub Actions] -->|Tailscale, OIDC| vm
  cf -->|outbound tunnel| vm
  subgraph vm[Oracle A1 VM, Ubuntu arm64]
    demo[compose project: demo<br/>pinned release]
    staging[compose project: staging<br/>latest main]
  end
  gh -->|images by digest| ghcr[GHCR]
  ghcr --> vm
```

| Hostname | Goes to | Who can reach it |
|---|---|---|
| `realmweavernexus.com` | demo | During the invite period, emails on the Access allow-list. After launch, everyone. |
| `staging.realmweavernexus.com` | staging | The maintainer, through Cloudflare Access |
| The VM's Tailscale name | SSH, the Aspire dashboard | The maintainer, and CI with `tag:ci` (SSH only) |

No ports are open on the VM's public IP. Postgres is never published.

## The pieces and why each one is there
Every piece exists to make one of three journeys work safely: **a visitor using the demo**, **the maintainer managing the server**, and **new code reaching the server**.

### A visitor opens `realmweavernexus.com`

| Piece | What it is | Why it's needed |
|---|---|---|
| **Porkbun** | The registrar: where the name `realmweavernexus.com` is rented, yearly. | Someone has to own the name. Its only remaining job is telling the internet "for this name, ask Cloudflare's nameservers". |
| **Cloudflare DNS** | The internet's phone-book entry for the name. | Answers "where is `realmweavernexus.com`?" with "come to Cloudflare", which the next three pieces need. |
| **Cloudflare's edge** | Cloudflare's servers, which the visitor actually connects to. | HTTPS and certificates for free, junk traffic absorbed, and the VM's address never revealed. |
| **Cloudflare Access** | A login gate in front of a hostname. | The invite list during the invite period, and staging for the maintainer only. A *Bypass* policy for *Everyone* on the apex opens the demo with no code change. |
| **Cloudflare Tunnel** (`cloudflared` on the VM) | A connection the VM makes *outwards* to Cloudflare; requests come back down it. | The VM never accepts a connection from the internet: no open ports, nothing for scanners to find. |
| **Oracle Cloud** | The rented computer (the A1 VM), its network (the VCN) and a storage bucket. | Somewhere always on. Always Free is the only free offer big enough for the demo and staging. |
| **Ubuntu** | The VM's operating system. | Runs everything else; kept patched (unattended upgrades) and locked down (SSH keys only, firewall). |
| **Docker and Compose** | The app as containers, each with limits. | The images CI tested run unchanged; demo and staging stay separate, each with its own database. |
| **The containers** | `web` (nginx: the React app, and `/api` passed on), `api` (.NET), `postgres`, and on staging the Aspire dashboard. | Realm Weaver itself. |

```
browser → Cloudflare DNS ("go to Cloudflare") → Cloudflare edge (HTTPS)
        → Access ("are you on the list?") → the tunnel → cloudflared on the VM
        → web (nginx) → api → postgres
```

### The maintainer manages the server

| Piece | What it is | Why it's needed |
|---|---|---|
| **Tailscale** | A private network of only the maintainer's devices (the PC, the VM, later the deploy job). | The tunnel carries visitors' web traffic only. Tailscale is the private door for SSH and the dashboard, so port 22 can be closed to the internet. |
| **The SSH key** | Proof of identity for SSH. | Only for the first login, before Tailscale works. |
| **Oracle's serial console** | A keyboard on the VM, through the Oracle website. | The emergency door if networking breaks. That's why `ubuntu` has a password. |

### New code reaches the server

| Piece | What it is | Why it's needed |
|---|---|---|
| **GitHub** | The code and the PRs. | Where every change starts. |
| **GitHub Actions** | CI: the tests, then the image builds. | Only tested code becomes images. |
| **GHCR** | The registry: a warehouse of built images, amd64 and arm64. | The VM never builds. It pulls an image by its exact digest, so what runs is what CI built. |
| **A person, then D3's pipeline** | Updating the digests and running `demo up`. | By hand in D1, so it's understood; a GitHub Actions job over Tailscale from D3. |

### Keeping it safe and cheap

| Piece | Why it's needed |
|---|---|
| **Cloudflare R2** | Nightly backups live with a different provider from the VM, so losing the server, or its cloud account, doesn't lose them. Any S3-compatible store works; an Oracle bucket is the alternative. |
| **The budget alert** | An alarm if anything ever starts costing money (not a limit). |
| **Terraform (D4)** | The Oracle setup written as code, so the VM can be rebuilt from scratch. |

### What each piece saves
- Without the **tunnel**, ports 80 and 443 would be open on the VM, and HTTPS certificates would be ours to manage.
- Without **Tailscale**, SSH would stay open to the internet.
- Without **Access**, there'd be no invite period.
- Without **GHCR**, the VM would build images itself, slowly, with no guarantee they match what CI tested.
- Without **Oracle's free tier**, a VM this size costs money every month.

Everything but the domain is on a free tier ([cost guardrails](#cost-guardrails)). Paid upgrades for when the demo becomes a real service (a managed database, a second VM, a paid broker) are named in ADR 0014's consequences; each needs the maintainer's permission and an amendment to that ADR.

## The four layers
| Layer | Tool | What it owns | Changed by |
|---|---|---|---|
| 1. Provisioning | Terraform (from D4; by hand in D1) | Network, security lists, instances, volumes, the state and backup bucket | A person, after reading `terraform plan` |
| 2. Server configuration | cloud-init | Docker, tailscaled, cloudflared, the deploy user, unattended upgrades | A new instance, or by hand and recorded |
| 3. Application configuration | GitHub environment secrets → env files | Database passwords, Data Protection key path, `DemoMode` settings | The deploy workflow |
| 4. Deployment | docker compose, images by digest | The containers that run | The deploy workflow |

## Capacity
The free A1 shape is assumed to be 2 OCPU and 12 GB after Oracle's reported 2026 reduction; check the live allowance before provisioning.

| Area | Containers | Memory (GB) |
|---|---|---|
| Host | OS, Docker, cloudflared, tailscaled | 1.0 |
| Demo, monolith phase | API 1.0, web 0.15, Postgres 1.0 | 2.15 |
| Staging, services phase | 4 services × 0.4, gateway 0.25, RabbitMQ 0.5, Postgres 1.0, dashboard 0.5 | 3.85 |
| **Total** | | **about 7 of 12** |

- Every container has `mem_limit`, `cpus`, log rotation (`json-file`, `max-size: 10m`, `max-file: 3`) and a health check.
- The demo also has memory reservations and a higher `cpu_shares`.
- Staging can be stopped at any time with `staging stop` (the `deploy` user's shortcut for its compose command; see the [D1 runbook](d1-first-deploy.md#6-compose-the-demo-and-staging-projects)).
- When the services stack is promoted to the demo, staging is stopped for the switch.

### Load-test gate (k6)
Run from the maintainer's PC against staging, never against the live demo.

| Gate | Scenario | Passes when |
|---|---|---|
| Before public launch | 10 virtual users browsing (realms list, realm page, catalog) plus 2 Quick Weaves a minute, for 10 minutes | p95 reads under 500 ms; no 5xx; every container under 80% of its memory limit; extra generations get 429, not errors |
| Before the services stack reaches the demo | The same, plus rituals | Also: rituals complete within an agreed p95; no dead-lettered messages |

The script is in [`deploy/load-test/`](../../deploy/load-test/). How it works: [`k6.md`](../learning/k6.md).

#### Running the gate
**Before you start:**
- The load-test files are merged, and staging runs the release you mean to launch.
- Nothing gets merged to `main` until the run is over: a merge redeploys staging and turns demo mode off.
- It isn't close to 09:00 UTC, when the demo resets on the same VM.
- k6 is on your PC (`winget install GrafanaLabs.k6`), and nothing on it uses port 8082.
- Staging has at least 5 realms. If not, Quick Weave some at `staging.realmweavernexus.com`.

You need three terminals: one on the VM and two on your PC.

1. **On the VM, as `deploy`, turn demo mode on for staging:**
   ```bash
   git -C /srv/realm-weaver/repo pull
   docker compose -p staging -f /srv/realm-weaver/staging/compose.yml \
     -f /srv/realm-weaver/repo/deploy/load-test/compose.demo-mode.yml \
     --env-file /srv/realm-weaver/staging/staging.env up -d --wait
   ```
2. **On your PC, open the tunnel** and leave it running. It prints nothing once it's connected, though Tailscale may first ask you to approve the login in a browser.
   ```powershell
   ssh -N -L 8082:127.0.0.1:8082 deploy@realm-weaver-vm
   ```
   Both numbers are **8082**, staging's port. The live demo is 8081.
3. **On your PC, check the target and do a one-minute try,** from the repo root:
   ```powershell
   curl.exe -s http://localhost:8082/api/demo
   k6 run --no-usage-report -e MINUTES=1 deploy/load-test/gate.js
   ```
   The first must show `"enabled":true` and `load-test=staging`.

   **To cover long completion histories,** run this on the VM before the try. It adds 50,000 completions, so reset staging afterwards.
   ```bash
   staging exec -T postgres psql -q -v ON_ERROR_STOP=1 -U realmweaver -d realmweaver \
     < /srv/realm-weaver/repo/deploy/load-test/long-history.sql
   ```
4. **On the VM, start the memory check:**
   ```bash
   bash /srv/realm-weaver/repo/deploy/load-test/container-memory.sh staging
   ```
5. **On your PC, run the gate.** It takes about 11 minutes.
   ```powershell
   k6 run --no-usage-report deploy/load-test/gate.js
   ```
   Open the live demo in a browser now and then. If it's struggling, stop the test with Ctrl+C.
6. **On the VM, press Ctrl+C** on the memory check once k6 has finished.

   **Pass:** every k6 threshold has a `✓`, every container says `ok`, and no container restarted.
7. **Put staging back:** `staging up -d --wait` on the VM, then Ctrl+C on the tunnel. `staging.realmweavernexus.com/api/demo` shows `"enabled":false`. The test's realms stay; `sudo systemctl start realm-weaver-reset@staging.service` (as `ubuntu`) clears them, along with everything else on staging.
8. **Record the result** below, and tick the launch checklist.

#### Load-test results
**Before the public launch (2026-12-16): passed,** on release `c030485`, from the maintainer's PC through the tunnel.

| Check | Result | Limit |
|---|---|---|
| p95 reads | 124 ms (p99 177 ms, slowest 1.31 s, 3,690 reads) | 500 ms |
| 5xx or no answer | 0 | 0 |
| Burst of 40 weaves | 24 got 429, each with `Retry-After` | at least 1 |
| Steady weaves | 21, all 201 | all 201 |
| Peak memory: API | 20.8% | 80% |
| Peak memory: Postgres | 5.8% | 80% |
| Peak memory: web | 2.9% | 80% |
| Peak memory: Aspire dashboard | 36.1% | 80% |

- No container restarted, and the live demo felt normal to click around in during the run.
- The times include the trip from the PC to the VM: 36 to 94 ms for `/health` beforehand.
- The runbook worked as written, the SSH tunnel through Tailscale SSH included.
- The realms were bigger than the demo means to allow: a weave that leaves its size out isn't held to the 60-tile cap (#100). So the run was harder than it needed to be, not easier.
- It didn't cover maps with a long completion history (#101). The second run does.

**Again with long histories (2026-12-16): passed,** on release `fdcecbe`, after the fixes for #100 and #101. Five maps had 10,000 completions each, by parties of 20 ([`long-history.sql`](../../deploy/load-test/long-history.sql)).

| Check | Result | Limit |
|---|---|---|
| p95 reads | 122 ms (p99 306 ms, slowest 863 ms, 3,670 reads) | 500 ms |
| p95 completion history | 168 ms | - |
| p95 roster | 174 ms | - |
| 5xx or no answer | 0 | 0 |
| Burst of 40 weaves | 24 got 429, each with `Retry-After` | at least 1 |
| Steady weaves | 21, all 201 | all 201 |
| Peak memory: API | 18.7% | 80% |
| Peak memory: Postgres | 24.5% | 80% |
| Peak memory: web | 2.9% | 80% |
| Peak memory: Aspire dashboard | 13.6% | 80% |

No container restarted.

## Runbooks
### D1: the first manual deploy
The step-by-step runbook is [`d1-first-deploy.md`](d1-first-deploy.md). It's done by hand, deliberately, before anything is automated:
1. **Cloudflare:** the domain's DNS moves to Cloudflare.
2. **Oracle:** the account (Pay As You Go, under quotas), the home region, and the A1 VM with Ubuntu 24.04 arm64.
3. **SSH and Linux basics:** key-based login only, a non-root `deploy` user, unattended upgrades.
4. **Tailscale:** the VM joins as `tag:server` with Tailscale SSH, then port 22 closes in Oracle's security list *and* the instance's iptables.
5. **Docker:** the engine and compose plugin, and multi-arch images from GHCR.
6. **Compose:** the agent's [`deploy/compose.demo.yml`](../../deploy/compose.demo.yml) and the maintainer's `deploy/compose.staging.yml`, each with its own database and an env file kept outside the repo.
7. **Tunnel:** Access applications first, then a named tunnel ([`deploy/cloudflared/config.yml`](../../deploy/cloudflared/config.yml)) routing the apex and `staging.` to the two web containers. The apex starts in the invite period.
8. **Backups:** a nightly `pg_dump` of staging (the demo's too until 2026-12-09; see ADR 0014's amendment) to a Cloudflare R2 bucket over the S3 API ([`deploy/backup/`](../../deploy/backup/)), with a 14-day lifecycle rule and a 7-day bucket lock, and a restore into staging tested once.

### D2: demo mode
`DemoMode` as ADR 0015 describes it, plus the nightly reset job and the pause switch. The banner is the maintainer's React piece.

What's in the repo (D2c):
- [`deploy/compose.demo.yml`](../../deploy/compose.demo.yml) turns `DemoMode` on with a Data Protection keys volume, the reset time, the feedback link, and a pinned network (`10.89.81.0/24`) listed in `TrustedProxyNetworks`. [`compose.staging.yml`](../../deploy/compose.staging.yml) has the same lines commented out for a rehearsal, on `10.89.82.0/24`.
- [`deploy/demo-reset/`](../../deploy/demo-reset/): `realm-weaver-reset.sh <demo|staging>` and its systemd units. The timer resets the demo at **09:00 UTC** (3 am CST, 4 am CDT): it pauses the API, lets requests in flight finish, runs `down --volumes`, then `up -d --wait`. The site is down for about a minute.
- [`.github/ISSUE_TEMPLATE/demo-feedback.yml`](../../.github/ISSUE_TEMPLATE/demo-feedback.yml), the "Demo feedback" form for people who prefer GitHub. The banner links to a [Tally form](https://tally.so/r/xVQQpo) that needs no account (since 2026-12-16).

The limits (D2b) are `DemoMode` settings with these defaults, each changeable on the VM through an environment variable such as `DemoMode__WritesPerMinute`. How they work: [`rate-limiting.md`](../learning/rate-limiting.md).

| Setting | Default | What it limits |
|---|---|---|
| `Paused` | `false` | When on, every API write gets 503; reads keep working |
| `MaxRealmSize`, `MaxEventCount` | 60, 27 | The width, height and events of a realm: 400 past them, and sizes left out are chosen within them. `MaxEventCount` must cover what the generator may roll at `MaxRealmSize` (25 at 60), or the API won't start; 27 is the most a 60×60 realm holds |
| `MaxNotesLength` | 280 | An inventory note, in characters |
| `MaxRequestBodyBytes` | 16384 | Kestrel's request body limit |
| `WritesPerVisitorPerMinute` | 30 | Writes per session, or per IP without one (429 past it) |
| `WritesPerMinute` | 300 | Writes from everyone together |
| `GenerationConcurrency`, `GenerationQueue` | 2, 4 | Quick Weaves, rituals and previews running at once, and waiting |
| `ExportConcurrency`, `ExportQueue` | 4, 16 | Exports rendering at once, and waiting (the realm page's map is one); a pool separate from generation |
| `NewVisitorsPerIpPerHour` | 10 | New players per IP an hour; past it, a new visitor gets no player (`full: true`) |
| `MaxPlayers` | 500 | Players in total; past it, every new visitor gets no player (`full: true`) |
| `TrustedProxyNetworks` | none | The compose network whose `CF-Connecting-IP` is trusted; without it, every visitor shares the web container's address |

#### Turning demo mode on
**Before you start:** D2a to D2c are merged and the release workflow (now `pipeline.yml`) has pushed images from a commit that includes them (D2c's API image creates the keys folder the volume needs). The `demo-feedback` label exists on GitHub (`gh label create demo-feedback`), so the form can apply it. Everything below runs on the VM as `deploy` (`sudo -iu deploy`), except the lines with `sudo`.

**1. Rehearse on staging.** Staging runs the same release with demo mode on for a day, so a mistake costs nothing. (These are the steps as run in December 2026. Since D3, staging runs from its own pinned `compose.yml`, so for another rehearsal replace steps 1.1 to 1.3 and 1.8 with steps 1 and 7 of [Running the gate](#running-the-gate).)
1. `cd /srv/realm-weaver/repo && git pull`, then put the new digests in `/srv/realm-weaver/staging/staging.env`.
2. Recreate staging, because its network now has a pinned subnet: `staging down`, then `staging up -d --wait` (no `-v`, so the data stays).
3. Uncomment the demo-mode lines in `deploy/compose.staging.yml` (the `DemoMode__` settings, the API's `dpkeys` volume and `dpkeys:` at the end), check what changed, and start it:
   ```bash
   sed -i -E 's/^(\s*)# (DemoMode__|volumes:|  - dpkeys|dpkeys:)/\1\2/' deploy/compose.staging.yml
   git diff --stat        # 1 file changed, 9 insertions(+), 9 deletions(-)
   staging up -d --wait
   ```
4. Check it in a private browser window at `staging.realmweavernexus.com`: the realms list loads, `/api/demo` shows `"enabled":true` with a "Wanderer" player, and the catalog's edit controls are disabled.
5. **Check the client IP.** `docker network inspect staging_default --format '{{(index .IPAM.Config 0).Subnet}}'` prints `10.89.82.0/24`. Then make new visitors through the web container, like real requests, and count the players each run adds:
   ```bash
   players() { docker exec staging-postgres-1 psql -U realmweaver -d realmweaver -tAc 'select count(*) from inventory.players'; }
   before=$(players)
   docker exec staging-web-1 sh -c 'for i in $(seq 11); do wget -qO /dev/null --header "CF-Connecting-IP: 203.0.113.$i" http://api:8080/api/demo; done'
   echo "eleven addresses: $(( $(players) - before )) new players"    # must be 11
   before=$(players)
   docker exec staging-web-1 sh -c 'for i in $(seq 11); do wget -qO /dev/null --header "CF-Connecting-IP: 198.51.100.7" http://api:8080/api/demo; done'
   echo "one address: $(( $(players) - before )) new players"         # must be 10
   ```
   **11** from eleven addresses means each got its own quota, so the API read the address from the header. If it ignored the header, every request would count against the web container's own address, and past `NewVisitorsPerIpPerHour` (10) the rest would get no player: 10 or fewer. **10** from one address shows the cap works: the eleventh visitor gets `full: true` and no player. Run it once, on a fresh or freshly reset staging: the per-address quotas last an hour, so a second run within the hour adds fewer, and the 21 players count towards `MaxPlayers` (500).
6. **Test the pause switch.** Add `DEMO_PAUSED=true` to `staging.env` and run `staging up -d --wait`. Pages still load, but a Quick Weave gets the maintenance message (a 503). Set it back to `false` and `staging up -d --wait`; the weave works, and you're still the same Wanderer (the keys volume kept your session).
7. **Test the reset.** Install the script and units, then run the reset once by hand:
   ```bash
   sudo install -m 755 /srv/realm-weaver/repo/deploy/demo-reset/realm-weaver-reset.sh /usr/local/bin/
   sudo cp /srv/realm-weaver/repo/deploy/demo-reset/realm-weaver-reset@.service \
           /srv/realm-weaver/repo/deploy/demo-reset/realm-weaver-reset@.timer /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl start realm-weaver-reset@staging.service     # returns when staging is back up
   journalctl -u realm-weaver-reset@staging.service -n 20
   ```
   The journal ends with `Reset done`. A realm you wove before is gone, and reloading the page makes you a new Wanderer.
8. Put staging back: `git checkout -- deploy/compose.staging.yml`, then `staging up -d --wait`. (Or keep demo mode on staging a while longer; the reset script works either way.)

**2. Turn it on for the demo.**
1. `cd /srv/realm-weaver/repo && git pull`, put the same digests in `/srv/realm-weaver/demo/demo.env`, and add `DEMO_PAUSED=false` (see [`demo.env.example`](../../deploy/demo.env.example)).
2. `demo down`, then `demo up -d --wait` (the network changed). Check `realmweavernexus.com` as in step 1.4.
3. Start the nightly reset: `sudo systemctl enable --now realm-weaver-reset@demo.timer`. `systemctl list-timers 'realm-weaver-reset@*'` shows the next run at 09:00 UTC.
4. The morning after, `journalctl -u realm-weaver-reset@demo.service --since today` ends with `Reset done`, and the demo shows none of the day before's realms.

**Day to day:**
- **Pause the demo** (for maintenance, or if someone is misusing it): `DEMO_PAUSED=true` in `demo.env`, then `demo up -d --wait`. Writes return 503 and reads work. The stronger switch is disabling the apex route in Cloudflare. A paused demo stays paused through the nightly reset.
- **Reset now:** `sudo systemctl start realm-weaver-reset@demo.service`.
- **A reset failed** (`systemctl status realm-weaver-reset@demo.service` shows `failed`): `demo ps` and `demo logs --tail 50` say which service didn't come up, as in the [recovery checklist](#recovery-checklist). Running the reset again is always safe: it starts from `down --volumes`.
- **Changing the reset time:** change `DemoMode__ResetTimeUtc` in `compose.demo.yml` and `OnCalendar` in the timer together, then `demo up -d` and reinstall the timer (`daemon-reload`, `restart` it). The banner shows the compose value.

#### D2 results
**Staging rehearsal (2026-12-08), step 1:** every check passed on release `c886472`, and nothing differed from the runbook.
- The keys volume is owned by `app`, and a reload through Cloudflare kept the same Wanderer.
- Client IP: eleven addresses added **11** players and one address added **10**.
- Pause switch: a Quick Weave got the 503 maintenance message while pages loaded. After switching back, the weave worked and the session was kept.
- Reset by hand: the journal ended with `Reset done`. Realms, sessions and keys were wiped, and demo mode stayed on.
- Staging was then put back with demo mode off. Its `staging_dpkeys` volume and `DEMO_PAUSED=false` in `staging.env` are left in place on purpose, ready for the next rehearsal.

**The demo (2026-12-09), step 2:** release `0fcd34a`, the first with the banner, with the same `deploy/` files as the rehearsal.
- The network is `10.89.81.0/24` and the keys folder is owned by `app`.
- The banner shows the reset time, the privacy warning and the feedback link.
- A reload keeps the same Wanderer, the catalog's edit controls are disabled, and a Quick Weave works.
- `realm-weaver-reset@demo.timer` is enabled, with its first run at 2026-12-10 09:00 UTC.

Two notes from the turn-on:
- Step 2.1 needs `git pull` in `/srv/realm-weaver/repo` first, as in step 1.1. Here it changed nothing, because the rehearsal had already pulled the same `deploy/` files.
- The timer has no `Persistent=true` on purpose: a reset missed while the VM is off waits for the next 09:00 rather than wiping the demo at a time the banner doesn't show.

**First nightly reset (step 2.4):** passed, 2026-12-10 09:00 UTC. The timer started it on time and it finished in 28 seconds (`Reset done`), recreating the database and keys volumes. Afterwards the realms woven the day before were gone and the browser got a new Wanderer.

### D3: continuous delivery
Every push to `main` ends on staging, and the demo gets the same release after the maintainer's approval (ADR 0014). How it works, and the maintainer's piece: [`github-actions.md`](../learning/github-actions.md).

What's in the repo:
- [`.github/workflows/pipeline.yml`](../../.github/workflows/pipeline.yml): tests → images (pushed by digest, untagged, then scanned) → e2e on those digests → publish (the tags) → `deploy-staging`, each stage waiting for the one before (part 1, #124).
- [`.github/workflows/deploy.yml`](../../.github/workflows/deploy.yml): one deploy of a commit and its two digests to `staging` or `demo`. The job joins the tailnet as an ephemeral `tag:ci` node through workload identity federation (no stored secret), streams the release's own `deploy.sh` and compose file over Tailscale SSH, and runs them as `deploy`. After a successful deploy it moves the `:staging` or `:demo` tag in GHCR to the deployed digests. It can also be run by hand (Actions → Deploy → Run workflow): to redeploy an earlier release, or with *drill-fail* to rehearse a rollback.
- [`deploy/scripts/deploy.sh`](../../deploy/scripts/deploy.sh), on the VM: saves the current compose and env files, counts the applied migrations, installs the new compose file and digests, runs `up -d --wait` and asks the API for `/health/ready`. If either fails, it puts the previous files back and starts them, after `down -v` if the migration count changed. Exit codes: 0 deployed, 10 rolled back, 11 the rollback failed too, 12 another deploy or reset held the lock (nothing changed).
- `promote-demo.yml`, the maintainer's piece (#130): puts the `:staging` release on the demo, after approval in the `demo` environment. To update the demo: **Actions → Promote to demo → Run workflow**, check the commit and digests in the run's summary, then **Review deployments → demo → Approve and deploy**. Rejecting leaves the demo as it is.

Each environment's folder now holds the compose file of the release it runs (`/srv/realm-weaver/<env>/compose.yml`), so a newer `compose.demo.yml` on `main` never meets an older demo image. The `demo` and `staging` shortcuts and the nightly reset use that file. The reset and `deploy.sh` share a lock, so they never overlap.

#### Setting up D3
Done once, on 2026-12-15 ([D3 results](#d3-results)); kept for rebuilding the VM, the tailnet or the repository's settings.

**Before you start:** if you're rebuilding, don't merge to `main` until step 4 is done: every push to `main` deploys staging, and that needs everything below. You're signed in to the Tailscale admin console and to GitHub as the repository's admin. Nothing here costs money: Tailscale's Personal plan includes tags, Tailscale SSH and workload identity federation, and GitHub environments are free on public repositories.

1. **Tailscale: the `tag:ci` tag and its rules.** In the admin console, **Access controls**, *add* these entries to the policy file. Don't replace the policy: keep your own `tag:server`, grant and `check` rule.
   ```json
   "tagOwners": {
     "tag:server": ["autogroup:admin"],
     "tag:ci": ["autogroup:admin"]
   },
   "grants": [
     { "src": ["autogroup:member"], "dst": ["*"], "ip": ["*"] },
     { "src": ["tag:ci"], "dst": ["tag:server"], "ip": ["tcp:22"] }
   ],
   "ssh": [
     { "action": "check", "src": ["autogroup:member"], "dst": ["tag:server"], "users": ["ubuntu", "deploy"] },
     { "action": "accept", "src": ["tag:ci"], "dst": ["tag:server"], "users": ["deploy"] }
   ],
   "tests": [
     { "src": "tag:ci", "accept": ["tag:server:22"], "deny": ["tag:server:8081", "tag:server:8082", "tag:server:18888"] }
   ]
   ```
   `tag:ci` reaches only port 22 on the VM, and logs in only as `deploy`. The rule is `accept`, not `check`: a pipeline can't open a browser. The `tests` block makes Tailscale refuse to save a policy that would let `tag:ci` reach the web ports. **Check:** the policy saves without errors.
2. **Tailscale: two trust credentials,** one per GitHub environment, so a job can only get on the tailnet from `staging` or `demo`. Go to **Settings → Trust credentials → Credential → OpenID Connect**, with issuer **GitHub Actions**, then:
   - Subject `repo:Dsmith515@7904217/realm-weaver@1454394946:environment:staging`;
   - Scope **Auth Keys: Write**, tag `tag:ci`;
   - **Generate**, and keep the **Client ID** and **Audience** open for step 3. They aren't secrets.

   Repeat with subject `repo:Dsmith515@7904217/realm-weaver@1454394946:environment:demo`. The subjects are exact on purpose. A wildcard such as `environment:*` would also trust an environment that a branch's workflow makes up.

   The numbers are the account's and the repository's GitHub IDs. This repository uses GitHub's *immutable* OIDC subjects, so the token's subject carries them. If the account or the repository were ever deleted and the name taken again, the new one would have different IDs, so it couldn't use these credentials. To read the prefix for another repository: `gh api repos/<owner>/<repo>/actions/oidc/customization/sub --jq .sub_claim_prefix`. A subject without the IDs is refused with *token exchange failed with status 403* (that happened on the first deploy: see [D3 results](#d3-results)).
3. **GitHub: the environments.** Go to **Settings → Environments**.
   - **New environment** `staging`:
     - **Deployment branches and tags** → *Selected branches and tags* → add `main`.
     - **Environment variables:** `TS_OAUTH_CLIENT_ID` and `TS_AUDIENCE` from the staging credential.
   - **New environment** `demo`:
     - **Required reviewers:** yourself. Leave *Prevent self-review* off.
     - **Deployment branches and tags:** `main`.
     - **Environment variables:** `TS_OAUTH_CLIENT_ID` and `TS_AUDIENCE` from the demo credential.

   **Check:** both environments are listed, each with two variables.
4. **The VM: pin each environment's compose file.** Log in as `deploy` (`tailscale ssh deploy@realm-weaver-vm`):
   ```bash
   cd /srv/realm-weaver && git -C repo pull
   cp repo/deploy/compose.staging.yml staging/compose.yml
   cp repo/deploy/compose.demo.yml demo/compose.yml
   sed -i 's#/srv/realm-weaver/repo/deploy/compose\.\(demo\|staging\)\.yml#/srv/realm-weaver/\1/compose.yml#' ~/.bash_aliases
   source ~/.bash_aliases && alias demo staging
   ```
   **Check:** both aliases name `/srv/realm-weaver/<env>/compose.yml`. `demo ps` and `staging ps` show the same containers as before, all still running.
5. **Deploy staging.** The first time, this was merging #127. On a rebuild, push to `main` or run **Actions → Pipeline → Run workflow** on `main`. The run ends with *Deploy to staging*. **Check:**
   - the job is green;
   - its summary names the merge commit;
   - `cat /srv/realm-weaver/staging/deployed.env` on the VM shows the same digests;
   - staging works in the browser.
6. **The VM: reinstall the reset script,** so the nightly reset uses the pinned file and the lock. Do it before the next 09:00 UTC. First, as `deploy`:
   ```bash
   git -C /srv/realm-weaver/repo pull
   ```
   Then, as `ubuntu` (a separate login from your PC, `tailscale ssh ubuntu@realm-weaver-vm`):
   ```bash
   sudo install -m 755 /srv/realm-weaver/repo/deploy/demo-reset/realm-weaver-reset.sh /usr/local/bin/
   ```
   **Check:** `grep compose_file= /usr/local/bin/realm-weaver-reset.sh` shows `$root/$project/compose.yml`.

#### The D3 drills (the launch checklist's item)
1. **A failing test blocks the deploy.** Go to Actions → **Pipeline** → Run workflow, on `main`, with *drill-failing-test* ticked. **Pass:** *Backend* fails at "Drill: a failing test", and *images*, *e2e*, *publish* and *Deploy to staging* show as skipped.
2. **A bad deploy rolls back.** Go to Actions → **Deploy** → Run workflow, with:
   - environment `staging`;
   - the commit and digests from `/srv/realm-weaver/staging/deployed.env`;
   - *drill-fail* ticked.

   **Pass:**
   - the run is green and says "Drill passed";
   - the log shows "Rolled back: staging runs the previous release again";
   - staging works in the browser;
   - `deployed.env` hasn't changed.

   Locally, `deploy.sh` was also tested with a release that added a migration (the database was reset, then the old release came back), with a deploy that timed out, and with bad input (see the D3 PR).

#### D3 results
**Setup and the first deploy (2026-12-15):** the setup steps passed as written, apart from the two corrections below, which this runbook now includes.
- The Tailscale policy, with its `tests` block, saved without errors.
- Both environments were checked through the GitHub API: `main` only, two variables each, and the demo's required reviewer with self-review allowed.
- After pinning, the aliases named the pinned files, and `demo ps` and `staging ps` showed the same containers running.
- #127's merge (`6e72a24`) deployed staging by itself, in 27 seconds on the VM: 24 migrations before, readiness passed. `deployed.env`, `staging ps` and the `:staging` tags all showed api `d178bcf0…` and web `25002456…`. In the browser, a Quick Weave worked and its data showed. The demo was untouched.
- The reset script was reinstalled and uses `$root/$project/compose.yml` and `.deploy.lock`.

Two corrections from the setup:
- **The trust-credential subjects.** The first deploy failed at *Join the tailnet* with *token exchange failed with status 403*: the repository uses immutable OIDC subjects, which carry the account and repository IDs. Changing both credentials' subjects fixed it, and re-running the failed job deployed. Step 2 now gives the right subjects.
- **Pulling the repo for step 6.** `sudo git pull` stops with *dubious ownership*, because the checkout belongs to `deploy`. Don't add the `safe.directory` exception it suggests: root running git in a folder another user can write would run any hook or config planted there. Step 6 now pulls as `deploy` and installs as `ubuntu`.

**The drills (2026-12-15):** both passed.
1. **A failing test blocks the deploy:** *Backend* failed at "Drill: a failing test"; *Image*, *E2E*, *Publish images* and *Deploy to staging* were skipped. `edge` and `:staging` didn't move.
2. **A bad deploy rolls back:** the run was green with "Drill passed". The log showed "Deploy failed: a drill", 24 migrations before and after (so no database reset), then "Rolled back: staging runs the previous release again". *Tag the deployed release* was skipped, and `:staging` didn't move. The drill redeployed the release staging already ran, so it proved the path from GitHub to the VM and back; the containers swapping and a migration reset were proved locally before #127.

**The first promotion (2026-12-15):** `promote-demo.yml` (#130) found staging's release from the `:staging` tags (`1efc35c`, api `41c8356b…`, web `f74aaea5…`), waited for the maintainer's approval in the `demo` environment, then deployed it in 18 seconds, with readiness passed. That moved the demo from the 2026-12-10 release to `1efc35c`. `:demo` now matches what staging ran, and in the browser the banner showed, a new Wanderer was made and a ritual worked. #130's own merge then deployed `83ea599` to staging (the same app code, rebuilt), after the promotion had read `:staging`. A promotion takes the release staging runs when it starts.

#### When a deploy fails
- **Exit 10, "rolled back":** the environment runs the previous release. Read the job log: `deploy.sh` prints `ps` and the API's last 40 log lines before rolling back.
- **Exit 11, the rollback failed too:** follow the [recovery checklist](#recovery-checklist). To redeploy the last good release by hand, run the Deploy workflow with the commit and digests from `deployed.env`. That file only changes on a successful deploy.
- **Exit 12, the lock was held:** nothing changed. The nightly reset or a deploy by hand was running for over 10 minutes; run the deploy again once it's done.
- **"Join the tailnet" fails:** check the environment's variables, and that the credential's subject is exactly the one in setup step 2, IDs included. A 403 on the token exchange means the subject doesn't match.
- **"No pinned compose.yml":** setup step 4 wasn't done for that environment.

### D4: Terraform and recovery
1. Practise on the two Always Free AMD micro instances: create, change, destroy. **First, with the maintainer's approval,** add an allowance for two `VM.Standard.E2.1.Micro` instances to the quota policy `realm-weaver-free-only` (ADR 0014, 2026-12-05 amendment): look up the exact quota names on Oracle's Compute quotas page, condition them on `request.region = 'us-chicago-1'` like the A1 lines, and confirm them on the Limits page before the first `terraform apply`. Remove the allowance again if the micros aren't kept.
2. Write the network and VM in Terraform, then **import** the hand-built A1 VM (`import` blocks). The first plan must show no changes. Add `prevent_destroy` to the instance and its boot volume.
3. State goes in an Object Storage bucket. `*.tfstate` and `.terraform/` never enter Git.
4. CI runs `terraform plan` only; applies are by hand.
5. **Recovery drill:** rebuild staging on a fresh instance from code, and record the time it took and what broke. The A1 allowance is fully used by the VM, so decide before the drill which shape the fresh instance uses and how the quota policy allows it, with the maintainer's approval.

## Launch checklist
**Mandatory before the invite period:**
- [x] No public ports. Postgres is unpublished, and port 22 is reachable only over Tailscale (check with `nmap` from outside).
- [x] Separate database credentials per environment, kept outside the repo.
- [x] Resource limits, reservations, log rotation and health checks on every container.
- [x] Access policies on the apex (allow-list) and on staging.
- [x] A backup restore tested once, and again on staging after the `completers` table was added (2026-12-16: 42 realms, 50,000 completions, 2,400 completers and 16 players came back from the bucket after a reset).

**Mandatory before the public launch:**
- [x] `DemoMode`: generated visitor names, the per-visitor player filter on `/api/players/{id}` routes, the session player substituted on ritual and preview requests, `POST /api/players` blocked, and catalog and settings writes blocked.
- [x] Rate limits per session/IP and globally, the generation concurrency limiter, request body limits, and the real client IP read from `CF-Connecting-IP` (in the API, D2b; `TrustedProxyNetworks` set in the demo's compose file, D2c).
- [x] The pause switch tested on the VM ([D2 runbook](#turning-demo-mode-on), step 1.6, on staging 2026-12-08; [results](#d2-results)).
- [x] The nightly reset tested end to end on the VM (step 1.7, then the demo's first night; tested locally in D2c).
- [x] The "Demo feedback" issue form (D2c).
- [x] The Tally feedback form tested from a private window: no sign-in, the CAPTCHA shows, and a test answer arrives (2026-12-16).
- [x] The banner (temporary data, reset time, no personal information) and its feedback link (D2d).
- [x] The load-test gate passed ([results](#load-test-results), 2026-12-16), and again with long completion histories.
- [x] D3 delivery working: a failing test blocks the deploy, and a bad deploy rolls back ([D3 results](#d3-results), 2026-12-15).

**Optional:**
- Cloudflare WAF and rate-limit rules.
- An external uptime check.
- A Caddy + Let's Encrypt exercise.

## Recovery checklist
- **The demo is down:**
  1. Check `demo ps` and `demo logs --tail 50`.
  2. Stop staging to free resources.
  3. Redeploy the last good release: the Deploy workflow with the commit and digests from `/srv/realm-weaver/demo/deployed.env` (D3).
  4. Reset the database if a migration ran.
- **The VM is lost** (reclaimed or broken): rebuild it from Terraform and cloud-init, restore the secrets from GitHub environments and the password manager, run the deploy workflow, and restore the backup if staging data matters (demo data doesn't).
- **No A1 capacity:** try other availability domains, and rerun the retry script. If none work, revisit ADR 0014.

## Cloud sprints
Both sprints are prepared fully (code, guide, objectives) before the account is created, so the trial clock isn't wasted. Neither hosts the demo.

### Azure: 30 days, on the monolith (between 9e and D4)
- **Objectives:**
  - resource groups and RBAC;
  - an Entra ID app with a federated credential (GitHub OIDC, no stored secrets);
  - a Container Apps environment, revisions and ingress;
  - managed identity and Key Vault;
  - Log Analytics and one KQL query;
  - Azure Database for PostgreSQL Flexible Server at the smallest burstable size;
  - the OpenTelemetry → Azure Monitor exporter, compared with the Aspire dashboard;
  - optionally `azure.realmweavernexus.com` with a free managed certificate.
- **Deployed with:** `azd` and Bicep. The agent writes the environment and the API; the maintainer adds the web and Postgres modules and fixes a deliberately broken deploy.
- **Estimated credit:** under about $40 of the $200. The Container Apps monthly free grant covers compute; Postgres and log ingestion are the main costs.
- **Restrictions:** credit lasts 30 days; continuing needs an upgrade, which is not allowed. One free account per person, and some quotas and sizes are limited.
- **Teardown:**
  - `azd down --purge`;
  - delete the federated credential and the app registration;
  - confirm the resource groups are gone;
  - check Cost analysis.
- **Success:**
  - deployed through OIDC with no stored secrets;
  - a revision rollout and a traffic split shown;
  - logs queried;
  - a write-up in `docs/learning/azure.md`;
  - $0 charged.

### AWS: after Milestone 9, on the services stack
- **Objectives:**
  - IAM and GitHub's OIDC provider;
  - a VPC with **public subnets only**, because a NAT gateway is the classic credit drain;
  - ECS on Fargate for the services and gateway;
  - RDS PostgreSQL on a small instance;
  - RabbitMQ as a Fargate task, not Amazon MQ;
  - CloudWatch logs;
  - Terraform reused from D4.
- **Estimated credit:** under about $60 for a two-week sprint. The load balancer and Fargate tasks are the main costs.
- **Restrictions:** the free plan ends after six months or when the credits run out. Never touch Organizations or Control Tower. Some services aren't available on the free plan.
- **Teardown:**
  - `terraform destroy`;
  - check for leftover elastic IPs, snapshots and log groups;
  - check Cost Explorer;
  - close the account.
- **Success:**
  - the same pipeline shape deploys to a second cloud;
  - the differences from Azure written up in `docs/learning/aws.md`;
  - $0 charged.
