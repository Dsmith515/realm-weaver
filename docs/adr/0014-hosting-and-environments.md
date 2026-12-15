# ADR 0014: Hosting and environments on a $0 budget

- **Status:** Proposed
- **Date:** 2026-12-02

## Context
Milestone 9 splits the monolith into services (ADR 0001). The maintainer also wants:
- **A public demo** while that happens, so users can try Realm Weaver and give feedback. ADR 0015 covers what the demo allows.
- **Hands-on experience** with Linux, networking, CI/CD, infrastructure as code and two commercial clouds.
- **A strict $0 infrastructure budget.** The domain `realmweavernexus.com` (about $13 a year) is the only spend. No account is upgraded to a paid plan, and no paid service is turned on without the maintainer's explicit permission.

Today, CI builds and tests every push (`ci.yml`, `e2e.yml`). `release.yml` pushes amd64 images to GHCR on every push to `main`, independently of CI, so an image can be published even when tests fail. Nothing deploys anywhere.

The free offers checked on 2026-12-02 (recheck before acting):
- **Oracle Cloud Always Free:**
  - Ampere A1 Arm compute, reported as reduced in 2026 to 2 OCPU and 12 GB in total. The official page still showed the older figures when checked.
  - Two AMD micro instances (1/8 OCPU, 1 GB).
  - 200 GB of block storage and 20 GiB of Object Storage.
  - No charge unless the account is upgraded. Idle instances can be reclaimed.
- **Azure free account:** $200 of credit for 30 days, with a spending limit on by default. Keeping anything after that means upgrading to pay-as-you-go, and the free account is one per person.
- **AWS free plan:** credits, ending after six months or when the credits run out. It can't be charged unless upgraded. Joining AWS Organizations or Control Tower upgrades the account automatically.
- **Cloudflare free plan:** DNS, named Tunnels (a public hostname needs a domain on Cloudflare), and Zero Trust Access for under 50 users.
- **Tailscale personal plan:** a private network, Tailscale SSH, and a GitHub Action that can authenticate through GitHub OIDC (workload identity federation, labelled beta).
- **GitHub, for public repositories:** hosted runners, arm64 runners, environments and required reviewers are all free.

## Decision
**Host on one Oracle Always Free A1 VM** (Ubuntu 24.04, arm64), running two docker compose projects:
- **`demo`:** a pinned release, public, with its own database. It has priority for memory and CPU.
- **`staging`:** the latest `main`, private, with its own database. It can be stopped whenever it isn't needed.

The demo keeps running the monolith while the split is built on staging. A release reaches users only when it is promoted.

**Web traffic goes through Cloudflare. Admin traffic goes through Tailscale. No ports are open to the internet.**
- `realmweavernexus.com` → a Cloudflare Tunnel → the demo. The tunnel is an outbound connection from the VM.
- `staging.realmweavernexus.com` → the same tunnel, behind Cloudflare Access (email one-time code, maintainer only).
- During the invite period, the apex sits behind an Access email allow-list too. Removing that policy opens the demo, with no code change.
- SSH, the Aspire dashboard and CI deploys go only over Tailscale. Port 22 and Postgres are never exposed.

**Capacity.** Every container gets:
- `mem_limit` and `cpus`;
- a memory reservation, plus a higher `cpu_shares` for the demo;
- log rotation (`json-file`, 10 MB × 3);
- a health check.

The planned split comes to about 7 GB of 12 GB:

| Area | Allocation |
|---|---|
| Operating system and agents | about 1 GB |
| Demo, monolith phase | about 2.15 GB |
| Staging, services phase | about 3.85 GB |

When the services stack replaces the demo, staging is stopped for the switch.

Generation is CPU-bound, so a global concurrency limiter guards it (ADR 0015).

**Load-test gates** use k6 against staging, before the public launch and again before the services stack reaches the demo. The script and thresholds are in the [deploy guide](../deploy/README.md). Performance problems are solved within the free resources, never by paying for more.

**Separate the layers.** Each layer has its own tool, so a change in one can't silently undo another:
1. **Provisioning:** Terraform (network, security lists, instances, volumes, the state and backup bucket).
2. **Server configuration:** cloud-init (Docker, tailscaled, cloudflared, a deploy user, unattended upgrades). No Ansible.
3. **Application configuration:** environment files written at deploy time from GitHub environment secrets.
4. **Deployment:** compose, pulling images by digest, driven by CI.

**Manual first, then automated.** D1 builds all of this by hand. D3 automates the deploy. D4 brings the infrastructure under Terraform.

**Continuous delivery:**
- **One pipeline, no `workflow_run`.** `ci.yml` and `release.yml` merge into one push-to-`main` pipeline: test jobs → build and push multi-arch images, recording their digests → `deploy-staging`, linked by `needs:`. Pull requests run the tests and build images without pushing, and never deploy. `workflow_run` was rejected: on a public repository it runs with the base repository's secrets and can be set off by forks.
- **Multi-arch images:** built on GitHub's native arm64 runners, or by cross-compiling (`--platform=$BUILDPLATFORM`, `dotnet publish -a $TARGETARCH`), not under QEMU.
- **Promotion:** a `workflow_dispatch` (or a `v*` tag) deploys the **staging digest** to the `demo` environment. That environment accepts `main` and tags only, and the maintainer is its required reviewer. "Prevent self-review" stays off (the default), so a solo maintainer can approve.
- **Least privilege:** each job gets only the permissions it needs. `packages: write` goes only where images are pushed, and `id-token: write` only on deploy jobs.
- **Pinning:** third-party actions are pinned to a commit SHA, and Dependabot keeps them current.
- **Serialized deploys:** `concurrency: deploy-<env>`, never cancelled midway.
- **Tailscale access:** CI joins the tailnet through workload identity federation (GitHub OIDC, no stored secret), with an OAuth client as the fallback. Grants let `tag:ci` reach only the VM's SSH port. Tailscale SSH provides host identity; if plain OpenSSH is used instead, `known_hosts` is pinned.
- **No self-hosted runners** on this public repository.

**Rollback and data.** Demo and staging data is disposable (AGENTS.md). A rollback redeploys the previous digest, plus a database reset if a migration ran. A major promotion, such as monolith to services, is a fresh install.

**Terraform safety:**
- Practise on the throwaway AMD micro instances first. (Since the 2026-12-05 amendment, D4 begins by adding them to the quota policy.)
- Import the hand-built A1 VM with `import` blocks, and give it and its boot volume `prevent_destroy`.
- CI runs `terraform plan` only. A person applies, after reading the plan. A plan that would destroy anything stops for explicit approval.
- State lives in an Object Storage bucket and never in Git.

**Backups and recovery:**
- A nightly `pg_dump` goes to object storage with a different provider from the VM (Cloudflare R2; see *Amendments*), with a periodic copy on the maintainer's PC. (Staging only since the 2026-12-09 amendment: the demo's data is disposable.)
- The recovery-critical assets are the code and the secrets: GitHub environments plus a password manager. Recovery means rebuilding from code.
- A timed rebuild drill follows D4.

**Fallback.** If A1 capacity is unavailable, try other availability domains or regions at signup, then revisit this ADR. Never upgrade the account. (Superseded for Oracle: see the 2026-12-05 amendment.)

Hosting locally is allowed only inside an isolated Hyper-V VM with its own Docker and no shared folders, with only the web container tunnelled. Never the development machine itself.

**Cloud sprints.** Azure (30 days, on the monolith) and AWS (after Milestone 9, on the services stack) are time-boxed learning exercises. Each is fully prepared before its trial starts, deployed through GitHub OIDC with no stored secrets, and torn down afterwards. The deploy guide lists their objectives, estimated credit, restrictions, teardown and success criteria. Neither hosts the demo.

**Guardrails:**
- Never upgrade a cloud account. (The Oracle account was upgraded under quotas; see the 2026-12-05 amendment. Every other account stays unupgraded.)
- A budget alert is not a spending limit.
- Every cloud resource is defined in code and has a teardown step.
- On AWS, never touch Organizations or Control Tower.

## Consequences
- **The demo and staging share one machine.** A runaway staging deploy can starve the demo; the limits and reservations make that unlikely, not impossible. Stopping staging is the first response.
- **Oracle can reclaim idle instances, change its terms, or run out of capacity.** Rebuild-from-code, off-VM backups and the drill limit the damage. Terms are rechecked before any account change.
- **There is no high availability.** That's acceptable for a demo of disposable data.
- **A real-world learning path:** manual, then automated, then codified. The same pipeline later deploys a different architecture (the services stack) and, in the sprints, two other clouds.
- **Paid upgrades stay possible but deliberate:** a managed database, a second VM, a paid broker. Each needs the maintainer's explicit permission and an amendment to this ADR.
- **Merging `ci.yml` and `release.yml`** changes which checks GitHub branch protection references; update the required checks in the same PR.

## Amendments
### 2026-12-04: backups move to Cloudflare R2, and two free-tier findings
Approved by the maintainer during D1.

- **Backups go to Cloudflare R2, not Oracle Object Storage.** A backup at the same provider as the VM is lost with it if that account is suspended, terminated or locked, which is the main scenario backups exist for. R2 keeps them with a different provider, at $0 at our size (the free tier covers 10 GB-months; a nightly dump is under 1 MB). The script talks to any S3-compatible store (`deploy/backup/realm-weaver-backup.sh`), so moving providers later is a change of settings, not code. Oracle's write-only pre-authenticated URL stays supported as an alternative.
  - **The trade-off:** R2 keys can't be write-only, so the VM's key could delete backups if the VM were compromised. A **7-day bucket lock** prevents deleting or overwriting any dump in its first week, and a **14-day lifecycle rule** ages them out.
  - **Cost control:** R2 overage is billed rather than capped. At our volume it's far below the free tier; the account's payment method is the same one Zero Trust needs (below).
- **Cloudflare Zero Trust Free needs a payment method on file,** even at $0, and Cloudflare may bill usage beyond the free limits (50 Access users). The invite list and the maintainer stay far below that; after the public launch the apex has no Access policy, so visitors don't count. The seat count is checked now and then in Zero Trust's account settings.
- **The Always Free A1 allowance is confirmed** on Oracle's own page (2026-12-03) as 1,500 OCPU hours and 9,000 GB hours a month: 2 OCPUs and 12 GB running all month, as this ADR assumed.
- **Capacity:** free A1 capacity in `us-chicago-1` (the home region) was unavailable for hours of retries in every availability domain. `deploy/oracle/create-vm-retry.sh` retries from Cloud Shell. The alternatives (Oracle Pay As You Go with quotas, a paid VM elsewhere) were evaluated but not decided; any of them changes this ADR's budget and guardrails and needs its own amendment.

### 2026-12-05: the Oracle account moves to Pay As You Go, under quotas
Approved by the maintainer, who upgraded the account on 2026-12-05 after free A1 capacity stayed unavailable in every availability domain.

- **Why:** Pay As You Go accounts get A1 capacity far more reliably, and Oracle still doesn't charge for Always Free resources after an upgrade; it bills only usage above the Always Free limits. This keeps the plan unchanged (one arm64 A1 VM with 2 OCPUs and 12 GB) at an expected $0. The alternatives were a paid VM elsewhere (Lightsail, about $12 a month) and more waiting.
- **What changes:** the property this ADR leaned on, "no charge unless the account is upgraded", no longer holds for Oracle. An upgraded account can't be downgraded. The budget stays $0; what changes is how it's enforced.
- **The guardrails that replace it:**
  - **Compartment quotas are the limit.** A tenancy quota policy, `realm-weaver-free-only`, zeroes every compute, block storage, database, load balancer, Kubernetes and Object Storage quota, then allows only, in the home region, the A1 shape at 2 OCPUs and 12 GB (capped both per availability domain and region-wide), and block storage at 66 GB in each of the region's three availability domains (block storage quotas count per AD, and 3 × 66 stays within the free 200 GB). Object Storage gets 1 GiB, for the Terraform state D4 keeps there. Every allowance applies only in `us-chicago-1`, the home region, because Always Free doesn't cover other regions and a Pay As You Go account can subscribe to them. Quotas were confirmed to bind the administrator: a launch was refused while the regional A1 quota was still zero. The exact statements are in the D1 runbook, step 2.
  - **Budget alerts are the alarm:** the existing $1 budget alerts on actual spend at 1%, and a forecast alert at 100% is added.
  - **Cost Analysis** is checked a day after the VM starts, then monthly.
  - MFA is on for the Oracle account.
- **Remaining risks the quotas don't cover:** outbound data over the free 10 TB a month (Cloudflare carries most traffic), services without a quota family, and Oracle changing the Always Free terms while the account is chargeable. Terms are rechecked before any account change, as before.
- **Deferred to D4:** the quota policy allows no other compute shape, so D4's Terraform practice on the two Always Free AMD micro instances, and its recovery drill on a fresh instance, each start with a reviewed change to the policy, approved by the maintainer at that time. The policy stays as tight as possible until then.
- **Unchanged:** every other cloud account stays unupgraded (Azure, AWS), and any new paid service still needs the maintainer's explicit permission and an amendment.

### 2026-12-09: the demo is no longer backed up
- **Only staging is backed up.** The demo's data is wiped every night by design (ADR 0015), and a visitor who wants to keep a map exports it. Backing it up kept visitors' notes for up to 14 days after the reset the banner promises, in R2 and on the VM (a security review finding, RW-06).
- **The backup path is still tested:** staging's nightly dump goes through the same script, bucket and restore steps. Dumps already in R2 expire under the 14-day lifecycle rule; the 7-day lock means they can't be deleted sooner.
- **The backup service writes with `UMask=0077`,** so dumps on the VM are readable by root alone (RW-07).

### 2026-12-14: how D3 builds the pipeline
- **The end-to-end tests join the pipeline too.** `ci.yml`, `e2e.yml` and `release.yml` become one `pipeline.yml`: tests → images → e2e → publish (→ `deploy-staging`, next in D3).
- **Images are pushed by digest before they're tagged.** The images job builds each image once, for both platforms, pushes it with no tag and scans both platforms of that digest. The e2e job runs that digest, and only then does the publish job tag it (`edge`, `sha-*`, version tags). Tagging copies the manifest, so the digest stays the one that was tested; the job checks this. A digest that fails a later stage stays in GHCR, untagged and never deployed (#102).
- **No branch protection checks needed changing:** the repository's ruleset blocks deletion and force pushes only, with no required checks.
- **One reusable deploy workflow** (`deploy.yml`) serves `deploy-staging`, the maintainer's `promote-demo` and deploys by hand, so staging rehearses the demo's exact deploy steps. It streams the release's own `deploy/scripts/deploy.sh` and compose file to the VM over `tailscale ssh`, which checks the host key against the coordination server's, so no `known_hosts` is pinned.
- **One Tailscale trust credential per environment,** with an exact subject (`repo:Dsmith515@7904217/realm-weaver@1454394946:environment:staging`, and the same for `demo`; the repository uses GitHub's immutable subjects, which carry the account and repository IDs), not a wildcard: a workflow on a branch could otherwise name a new environment and match it.
- **Each environment pins its compose file** (`/srv/realm-weaver/<env>/compose.yml`), installed by `deploy.sh` from the release's commit, so `main`'s newer compose files never meet an older demo image. The nightly reset uses the pinned file and shares the deploy's lock.
- **The deploy job may also write packages:** after a successful deploy it moves a `:staging` or `:demo` tag to the deployed digests, so "the staging digest" that `promote-demo` reads is in GHCR, with the commit in the image's `revision` label. GitHub's deployment records name the triggering run's commit, which is wrong for a redeploy of an earlier release.
