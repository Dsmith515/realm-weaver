# Learning pages

Realm Weaver is also a hands-on learning project. Milestone 9 brings in a technology at a time. For each one, an agent builds one example and explains it, then the maintainer builds an equivalent piece with a guide. These are the "hands-on pairs" in the [roadmap](../roadmap.md).

Each technology gets a page here, written in the PR that introduces it. Every page answers the same five questions:
1. **What problem does it solve?** What goes wrong without it, shown on Realm Weaver's own code.
2. **How is it implemented here?** The files, the key code and why it's shaped that way.
3. **How is it deployed?** Locally (Aspire AppHost), in CI, and on the VM.
4. **How do you diagnose it when it fails?** Symptoms, where to look (logs, traces, the dashboard, `docker compose ps`) and one practised failure.
5. **What are the trade-offs?** The alternatives considered and what we'd switch to, and when.

| Technology | Page | Introduced in | Maintainer's piece |
|---|---|---|---|
| Docker and Compose | [`docker-compose.md`](docker-compose.md) | D1 | The staging compose file (limits, logging, health checks) |
| Linux, SSH and networking | [`linux-ssh-networking.md`](linux-ssh-networking.md) | D1 | Setting up the VM by hand |
| Rate limiting and the real client IP | [`rate-limiting.md`](rate-limiting.md) | D2b | None of its own: D2's piece is the demo banner ([`react-demo-banner.md`](react-demo-banner.md)) |
| CSS theme tokens | [`css-theme-tokens.md`](css-theme-tokens.md) | UI-1 | The realm-name, Completed, rarity and kind tokens |
| React components and props | [`react-rarity-dot.md`](react-rarity-dot.md) | UI-1 | The rarity dot, and kind edges on player cards |
| CSS layout and the whole-card link | [`css-realm-card.md`](css-realm-card.md) | Realms list | The realm card's CSS |
| Sticky bars and state in CSS | [`css-mirror-group.md`](css-mirror-group.md) | Mirrors with their original | The mirrors' gold bar and edge |
| Seeded word lists | [`realm-names.md`](realm-names.md) | Realms list | The realm name lists |
| GitHub Actions and delivery | [`github-actions.md`](github-actions.md) | D3 | The `promote-demo` job |
| Load testing with k6 | [`k6.md`](k6.md) | Load-test gate | The Quick Weave and burst scenarios |
| OpenTelemetry | [`opentelemetry.md`](opentelemetry.md) | 9a | A custom span on realm generation, and a "slow ritual" troubleshooting exercise |
| Wolverine (outbox and inbox) | `wolverine.md` | 9c | The idempotent `ReleaseReservation` handler |
| Sagas and failure injection | `sagas.md` | 9e | The StoreRealm failure test and the timeout test |
| Azure (Container Apps, Bicep, azd) | `azure.md` | Azure sprint | The web and Postgres Bicep modules, and fixing a broken deploy |
| Terraform | `terraform.md` | D4 | The network and VM, and importing the A1 |
| YARP gateway | `yarp.md` | 9f | The ritual route (9h) and the core routes (9j) |
| AWS (ECS, IAM, VPC) | `aws.md` | AWS sprint | To be decided at the sprint |

Pages without a link don't exist yet; each one arrives with its PR.
