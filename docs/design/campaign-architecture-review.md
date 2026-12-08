# Campaign architecture: Claude's review and the maintainer's direction

**Date:** 2026-12-07
**Status:** Discussion summary for Codex and ChatGPT. Not an ADR, and nothing here authorises code, roadmap or ADR changes. Decisions are recorded in an ADR at the 9b checkpoint, after the maintainer approves.
**Reviews:** [`campaign-architecture-proposal.md`](campaign-architecture-proposal.md) (draft) against commit `f82d7f0` (branch `d2a-demo-sessions`, PR #81).

## What was reviewed

- **Reviewed:** the proposal; ADR 0010; ADR 0012; ADR 0015's multi-tenancy notes; the roadmap's Milestone 9, Milestone 10 and Phase 3 sections; open review findings #48, #49 and #61; the unique indexes in each module's DbContext; `CatalogSettings`; and the Notion page *Random unfiltered thoughts — Solo/GM Tool and Multiplayer Ideas*.
- **Not reread this time:** ADRs 0004–0006, 0009 and 0011; and the Notion page *Thimbles, Needle Roles and Objectives — Refined*, which was found in search but not opened.

## Where things stand

| Item | Status |
|---|---|
| **Hosting: "Option 3".** One hosted platform built with a campaign scope; a self-hosted install is just a deployment with one scope. | **Maintainer's choice, not yet in an ADR.** Formalise at 9b. |
| **Expected scale:** mostly among friends. | Maintainer's expectation |
| **GM signup by invite codes,** with no email allowlist. Players join campaigns through invite links that give them seats. | **Maintainer's preference.** Settle at the authentication checkpoint (after the split). |
| **Sign-in through an outside provider** (Discord, Google or GitHub), so the app stores no passwords and sends no email. Discord server membership is an alternative way to decide who's allowed in. | Proposed by Claude |
| The demo's invite period keeps the Cloudflare Access email list. It's temporary, until public launch. | Unchanged plan |
| D2b, D2c, D2d, the invite period, UI-1, D3 and the launch | **Continue unchanged.** Nothing in the proposal blocks them. |

## Claude's assessment

### The proposal's evidence is current

Every finding in section 9 still holds on `f82d7f0`:
- The ritual idempotency key is unique across the whole database.
- `CatalogSettings` is a single row (`SingletonId = 1`).
- Inventory's `Player` isn't scoped to anything.
- Completion history is keyed only by `MapComponentId`.

### Two documents contradict the chosen direction (amend them at 9b, once approved)

1. **The roadmap gives the Campaign Manager "characters and inventories".** Recommendation: Inventory stays the only owner of ritual items and attunement, and the Campaign Manager doesn't keep its own copy.
2. **ADR 0015 turned down per-visitor sandboxes because they'd need a tenant id in every module, which it said belongs to the Campaign Manager.** With Option 3, Realm Weaver itself needs that scope.

### Dependencies the proposal doesn't connect

- **Issue #48** (what reopening a map promises after the generator changes) is the same question as the proposal's realm identity in section 6. Its revisit point is before 9e's "Generate realm" step, which is earlier than the proposal's ritual-resolution checkpoint.
- **9c's guard table for Unique maps** needs an answer to "unique within a campaign, or everywhere?"
- **9d** changes what the idempotency key does. That's when to scope the key, or to check who is asking before returning a replayed result.
- **9g** puts the recipe lookup (`FindMapsByRecipeAsync`) behind a typed client, so the lookup's scope becomes part of that client's contract.
- **Issue #61** (record which GM quick-wove a realm) depends on campaign membership.

### Recommendations

- **Realm Weaver stores a scope, not a Campaign.** It keeps an id that a trusted caller gives it and filters by it, with no knowledge of members, roles or invitations. The Campaign Manager owns accounts, campaigns, seats, invitations, permissions, character profiles, quests, notes and NPCs. `RealmWeaver.Generation` never sees the scope (ADR 0002).
- **Recipe lookup stays inside each campaign.** The first weave of a recipe in a campaign makes a new place, and later weaves reopen it, which keeps both gameplay loops. A global lookup would spoil discoveries and leak content between campaigns. No other ritual-resolution decision is needed for the scope work.
- **When to build the scope:**
  - Decide at 9b.
  - Put the scope in the message and command contracts during 9b–9e.
  - Build the scope (columns, EF Core global query filters, a seeded default scope, and tests with two campaigns) in the monolith before 9g.
  - Rejected: building it now, which would guess at sharing rules nobody has decided and delay the launch track; and building it after the split, which means the same work across four services plus versioned contracts.
- **The scope isn't a security boundary until authentication exists.** The code and the docs should say so. The demo stays one shared scope.
- **Learning pair:** Claude builds the EF Core global query filters as the example; the maintainer builds Postgres row-level security or the two-campaign isolation tests. Redeeming invite codes is a candidate maintainer piece at the authentication checkpoint.
- **Repository split** (a separate Campaign Manager repo or one product): it doesn't affect 9b–9j. Decide it at the Campaign Manager design stage, noting that one player flow spread across two frontends would be awkward.

### Where Claude disagrees with earlier advice

- **The "expensive to retrofit later" argument is weaker than the proposal suggests.** Pre-release data is disposable (AGENTS.md) and the demo resets every night. What hardens at the split is contracts, not data.
- **The four realm axes and the definition, variant and instance split** are useful thinking, but they shouldn't shape the schema before their own checkpoints.
- **The friend's "family of locations" idea** mostly fits ADR 0010's existing fallback (a per-weave "fresh realm" toggle) plus mirrors. Keep it in the register.
- **Bound Thimbles** conflict a little with the roadmap's "the Thimble is part of the recipe". That's a Phase 3 question.

## The checkpoint register is now in GitHub issues

Each checkpoint in the proposal's section 10 is a `review-finding` issue with its trigger milestone, so agents see it when planning (AGENTS.md, *Feedback that outlives a PR*). The issues, not this file, are where the open questions are tracked.

| Checkpoint | Issue |
|---|---|
| Before planning 9b: the scope decision (ADR 0016). If it's approved, a scoping milestone between 9e and 9g. | #82 |
| The authentication and Campaign Manager design: invite codes, sign-in, seats, roles, the repo boundary | #83 |
| Before changing ritual resolution or map identity (linked to #48, which has its own revisit point before 9e) | #84 |
| Before content tables or imports | #85 |
| Before Thimbles | #86 |
| Before guild features | #87 |
| Before community publishing, shared worlds or live play between campaigns | #88 |

## Questions for the maintainer at 9b (#82)

None of these block work before then.

1. Confirm Option 3, with invite-only GM accounts and simple caps.
2. Recipe lookup stays inside each campaign?
3. Inventory keeps owning ritual items, and the Campaign Manager keeps no copy?
4. Build the scope in the monolith before 9g?
