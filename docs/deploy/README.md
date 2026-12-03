# Deploying Realm Weaver

This is how Realm Weaver is hosted during Milestone 9: a public demo and a private staging environment on one free Oracle VM, on a $0 infrastructure budget. The reasoning lives in [ADR 0014](../adr/0014-hosting-and-environments.md) (hosting and environments) and [ADR 0015](../adr/0015-public-demo-mode.md) (the demo's rules). This guide is the practical side: guardrails, steps and checklists.

> **Status:** planned. The runbook sections are outlines, and each one is filled in by the step that builds it: D1, D2, D3 or D4 in the [roadmap](../roadmap.md).

## Cost guardrails
These hold for every step. Breaking one needs the maintainer's explicit permission and an amendment to ADR 0014.
- **The domain is the only spend.** `realmweavernexus.com` costs about $13 a year. Check the renewal price at the registrar each year.
- **Never upgrade a cloud account.** That means Oracle "Upgrade to Pay As You Go", Azure "Upgrade" or removing the spending limit, and AWS "Upgrade plan". On AWS, never join Organizations or set up Control Tower, which upgrades the account automatically.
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
- Staging can be stopped at any time with `docker compose -p staging stop`.
- When the services stack is promoted to the demo, staging is stopped for the switch.

### Load-test gate (k6)
Run from the maintainer's PC against staging, never against the live demo.

| Gate | Scenario | Passes when |
|---|---|---|
| Before public launch | 10 virtual users browsing (realms list, realm page, catalog) plus 2 Quick Weaves a minute, for 10 minutes | p95 reads under 500 ms; no 5xx; every container under 80% of its memory limit; extra generations get 429, not errors |
| Before the services stack reaches the demo | The same, plus rituals | Also: rituals complete within an agreed p95; no dead-lettered messages |

## Runbooks (outlines)
### D1: the first manual deploy
These steps are done by hand, deliberately, before anything is automated. Each one is filled in during D1 with the exact commands.
1. **Cloudflare:** create a free account, add `realmweavernexus.com`, and change the nameservers at the registrar.
2. **Oracle:** create the account (never upgrade it), choose the home region carefully (it can't be changed later), and create the A1 VM with Ubuntu 24.04 arm64.
3. **SSH and Linux basics:** key-based login only, a non-root deploy user, unattended upgrades.
4. **Tailscale:** install it and join the VM, set up tags and grants, switch to Tailscale SSH, then close port 22 in Oracle's security list *and* in the instance's iptables (Oracle's Ubuntu images ship their own iptables rules).
5. **Docker:** install the engine and compose plugin, and pull the API and web images from GHCR (multi-arch from D1).
6. **Compose:** the agent writes `deploy/compose.demo.yml`; the maintainer writes `deploy/compose.staging.yml` (limits, logging, health checks). Each project gets its own database and credentials, and environment files are kept outside the repo.
7. **Tunnel:** create a named tunnel, route `realmweavernexus.com` and `staging.` to the two web containers, and put Access policies on both. That puts the apex in the invite period from the start.
8. **Backups:** schedule a nightly `pg_dump` to an Object Storage bucket, then test a restore into staging.

### D2: demo mode
`DemoMode` as ADR 0015 describes it, plus the nightly reset job and the pause switch. The banner is the maintainer's React piece.

### D3: continuous delivery
- One push-to-`main` pipeline: tests → multi-arch images and their digests → `deploy-staging`.
- `promote-demo` deploys the staging digest after the maintainer's approval in the `demo` environment.
- Least-privilege permissions, actions pinned by SHA, `concurrency` per environment, and Tailscale access through OIDC.
- A deploy waits for `/health/ready`. If the check fails, it redeploys the previous digest, plus a database reset if a migration ran.

### D4: Terraform and recovery
1. Practise on the two Always Free AMD micro instances: create, change, destroy.
2. Write the network and VM in Terraform, then **import** the hand-built A1 VM (`import` blocks). The first plan must show no changes. Add `prevent_destroy` to the instance and its boot volume.
3. State goes in an Object Storage bucket. `*.tfstate` and `.terraform/` never enter Git.
4. CI runs `terraform plan` only; applies are by hand.
5. **Recovery drill:** rebuild staging on a fresh instance from code, and record the time it took and what broke.

## Launch checklist
**Mandatory before the invite period:**
- [ ] No public ports. Postgres is unpublished, and port 22 is reachable only over Tailscale (check with `nmap` from outside).
- [ ] Separate database credentials per environment, kept outside the repo.
- [ ] Resource limits, reservations, log rotation and health checks on every container.
- [ ] Access policies on the apex (allow-list) and on staging.
- [ ] A backup restore tested once.

**Mandatory before the public launch:**
- [ ] `DemoMode`: generated visitor names, the per-visitor player filter on `/api/players/{id}` routes, the session player substituted on ritual and preview requests, `POST /api/players` blocked, and catalog and settings writes blocked.
- [ ] Rate limits per session/IP and globally, the generation concurrency limiter, request body limits, and the real client IP read from `CF-Connecting-IP`.
- [ ] The pause switch tested.
- [ ] The nightly reset tested end to end.
- [ ] The banner (temporary data, reset time, no personal information) and the feedback link.
- [ ] The load-test gate passed.
- [ ] D3 delivery working: a failing test blocks the deploy, and a bad deploy rolls back.

**Optional:**
- Cloudflare WAF and rate-limit rules.
- An external uptime check.
- A Caddy + Let's Encrypt exercise.

## Recovery checklist
- **The demo is down:**
  1. Check `docker compose -p demo ps` and the logs.
  2. Stop staging to free resources.
  3. Redeploy the last good digest.
  4. Reset the database if a migration ran.
- **The VM is lost** (reclaimed or broken): rebuild it from Terraform and cloud-init, restore the secrets from GitHub environments and the password manager, run the deploy workflow, and restore the backup if staging data matters (demo data doesn't).
- **No A1 capacity:** try other availability domains or regions. If none work, revisit ADR 0014. Never upgrade the account.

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
