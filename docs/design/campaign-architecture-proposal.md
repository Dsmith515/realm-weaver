# Realm Weaver Nexus — Campaign and Realm Architecture Proposal

**Date:** 2026-12-07  
**Status:** Draft for maintainer and Claude Code review; not an accepted ADR or implementation authorization.  
**Sources:** Maintainer discussions with ChatGPT, Claude Code's independent initial assessment, the maintainer's friend's game-design feedback, and ChatGPT's earlier read-only repository review (branch `d2a-demo-sessions`, commit `f82d7f0`). Revalidate against the current checkout, roadmap, open review-finding issues and relevant Notion design notes before planning changes.

## 1. How to use this document

- **Established:** the maintainer has clearly expressed this product direction.
- **Preferred:** the maintainer currently favors this approach; details can change.
- **Proposed:** an adviser suggestion to evaluate, not an approved requirement.
- **Open:** requires an explicit maintainer decision before dependent implementation.
- **Deferred:** a potential future feature, not a current delivery commitment.

Do not implement this proposal wholesale. Do not amend accepted ADRs, change the roadmap, add dependencies, or change code based on this draft alone. First review the proposal, identify the smallest useful changes and ask the maintainer for approval. Continue current approved work unless a concrete dependency makes that unsafe. Follow AGENTS.md, including the maintainer's hands-on learning tasks and existing budget constraints. Claude builds/plans, Codex independently reviews, ChatGPT advises, and the maintainer decides.

## 2. Product direction

**Established:** Realm Weaver is map generation first: a system-agnostic procedural realm/dungeon generator and GM/player resource-management tool that supplements existing VTTs. A GM should be able to generate or import a map and use/export it without having to adopt the entire campaign or ritual system. Campaigns, inventories, shared rituals and realm interaction add value; token movement is desirable later. Full VTT functionality (lighting, automated combat, ruleset automation, etc.) is far-future if ever, not a target for current architecture. Keep existing generation, GM and export workflows useful.

**Preferred:** one centrally hosted platform where an account holder creates campaigns, prepares player seats and assigns roles. Players join through an invitation issued by the campaign owner/authorized GM. Self-hosting is a possible future distribution option, not an approved requirement. Keep the $0 infrastructure objective and existing approved deployment plan; no new paid services or deployment commitments follow from this proposal.

**Established:** the maintainer likes both gameplay loops:
- Procedural expeditions: acquire components -> weave a new realm -> explore -> gain resources -> discover more realms.
- Persistent exploration: discover/record a realm -> revisit a familiar location -> explore further or develop ongoing relationships and discoveries.
Neither loop should become an accidental casualty of recipe-resolution changes.

The public demo remains a disposable shared showcase, not a production multi-tenant world. D2b/D2c/D2d and deployment can continue as approved; preserve existing launch safeguards. Do not market demo session identity or GM preview controls as production authorization.

## 3. Campaign identity, membership and authority

**Preferred:** Foundry-inspired campaign seats first, with optional platform accounts for players later. An account is required to create/own campaigns; ordinary players should not need to register. A campaign identifier locates a campaign but is not a credential. Invitations must establish authenticated, authorized access to a particular membership, not arbitrary selection of any player. Plan expiry, revocation, recovery/new-device access and safe optional account linking. Stronger identity requirements for privileged GM roles are proposed, not settled.

Conceptual model (not a schema mandate):

| Concept | Responsibility |
| --- | --- |
| Account | Platform identity, campaign ownership, optional personal library |
| Campaign | Private play and administrative boundary |
| CampaignMember | A guest or account-linked seat with campaign-scoped permissions |
| Character | Gameplay identity, progression and inventory association, distinct from member |
| Invitation / AccessSession | Credential exchange, session lifecycle, revocation |
| Ownership / control grants | Which members can control which characters or objects |

A nullable account reference is one possible representation. Do not equate Inventory's existing Player with a login account. It already carries gameplay concepts (inventory, attunement, trained skills). A GM may prepare characters before players join. One person may eventually be linked to multiple campaigns; roles vary by campaign.

Roles under consideration: Owner (administrative ownership relationship, distinct from game role), GM, Assistant GM, Player, optional Spectator/Trusted Player. Prefer permissions and resource-level checks over hard-coded role equality; settle role matrix and character-control/delegation rules before authentication implementation. Server-side authorization must enforce campaign and resource access; UI role previews are not authority. Consider invite redemption races, session revocation, CSRF, insecure direct object references and account-linking verification. These are future production requirements, not a request to implement auth now.

## 4. Content and gameplay data ownership

**Preferred:** campaigns are independent by default, including characters and inventories. Personal reusable libraries should support intentional imports into campaigns; do not automatically expose or synchronize every library item across campaigns. Copies/snapshots with provenance and deliberate updates are proposed. Character cloning/transfers/live references are open and deferred; avoid automatic shared progression.

Distinguish platform starter content, account-owned reusable definitions, campaign-local content definitions, and campaign gameplay state. A component definition is not an inventory holding. Importing a Legendary Needle definition must not grant any player a Legendary Needle. Global platform content should not be editable by arbitrary campaign GMs.

**Proposed:** Inventory remains the authoritative owner of ritual component holdings, consumption, attunement and associated invariants. Campaign Manager should not create a competing inventory for the same items. Campaign membership, quests and session notes could belong to Campaigns; character profile ownership and possible future ruleset-specific equipment need an explicit boundary decision. Whether to unify generic equipment and ritual holdings eventually is open. Preserve module-owned persistence and public contracts; avoid cross-module database foreign keys.

The roadmap currently proposes a separate Campaign Manager repository, database and external API consumer after the split. **Open:** whether to retain that portfolio boundary or use one product/repository with a distinct application/module and API boundary. Independent deployment and codebase boundaries need not coincide. Evaluate against portfolio learning, deployment cost, data ownership, and product coherence; do not reorganize repositories merely because of this draft.

## 5. Realm design: four independent axes

Do not collapse these into a single private/shared toggle.

1. **Generation:** does a recipe resolve to a canonical destination, a new compatible layout, or a known layout with varied encounters?
2. **Identity:** what identifies a specific destination/version independently of its recipe?
3. **Discovery and visibility:** who can know, browse, publish or import definitions?
4. **Gameplay state:** who shares the consequences of visits, rewards, discoveries and modifications?

Existing ADR 0010 treats the first map for a recipe as canonical, with owned map preference, otherwise oldest catalog match; advanced size options can create fresh maps. Existing mirrors reuse layout with off-recipe changes and encounter variation. The maintainer has NOT approved replacing that behavior.

Friend's perspective (design input, not a requirement): like the repeatable areas of .hack/PSO2, the same ingredients could specify a recognizable family of locations while each generated clone has its own identity/layout. Layout, mobs, loot, events and unique rooms could vary independently. Components could influence weights or guarantee particular structural features; spawn position might also be influenced. Inter-realm portals could link already-generated instances so independent parties can intentionally meet without a global shared hub. These analogies describe the intended experience, not verified exact mechanics of those games.

**Proposed:** treat the recipe as generation characteristics, and the recorded Map as an anchor to a specific destination. Candidate behavior:

| Action | Candidate outcome |
| --- | --- |
| Needle + Thread + Coating, no Map | New compatible destination, known canonical destination, or configurable preference (OPEN) |
| With a recorded Map | Revisit the anchored destination |
| With mismatched recipe and a Map | Mirror/variant consistent with existing map rules |
| With a catalyst Thimble | Seek a particular opportunity, subject to valid layout and rules |
| With a bound Thimble | Access an authorized persistent destination (future) |

Multiple destinations per recipe are attractive for replayability and importing realms; canonical lookup supports familiarity. The maintainer likes both loops but has not selected the default. Alternatives include campaign-scoped canonical recipes with explicit fresh generation, fresh-by-default with Map-based revisits, or choosing among known destinations. Configurable campaign policies could be a later option if justified, not mandatory now. Decide import participation in recipe lookup and compatibility with sealed/unique maps. Avoid accidentally rerouting a ritual to an imported or unauthorized realm.

## 6. Definitions, variants, instances and expeditions

**Proposed conceptual distinctions (not a request for four tables or services):**
- Recipe: component parameters and resolved snapshots.
- Realm definition: stable generated identity, seed, generator/content version, geometry, original placements and relevant immutable data.
- Variant: a version or alternate encounter/layout configuration derived from a definition.
- Realm instance: gameplay state for a campaign/world or explicitly shared adventure.
- Map component: an in-world item granting knowledge of or access to a destination; distinct from a reusable realm definition.
- Ritual: action that opens a realm.
- Expedition/run: a visit by a party, optionally recorded separately from realm state.
- Completion: outcomes of a visit; keep history, rewards and first-party semantics scoped appropriately.

Current Map, Realm, Ritual and Completion already cover parts of these ideas. Reuse their boundaries when possible. A stable seed alone does not guarantee exact historical regeneration if generator version, catalog, generation options or weights change. Preserve versioned generated documents and required resolved inputs; keep deterministic generation pure, with separate random streams. Do not introduce accounts, campaign IDs, authorization, I/O or multiplayer state into the generator. Follow ADR 0002's version-bump rule when generated output changes.

**Preferred direction, not fully approved:** private campaign gameplay by default, intentional sharing of realm definitions. A public/shared definition does not automatically expose campaign notes, secret discoveries, character names, live state, loot or access rights. Two campaigns can use the same layout while independently defeating bosses or modifying settlements. A campaign might eventually publish its original definition or a customized version, or separately invite another party to an active instance.

**Open:** whether any realm definitions are globally canonical; whether sharing is public, invitation-only or both; whether a persistent world is a distinct concept from Campaign; how persistent a realm's state is across visits vs expedition reset. Fully shared worlds have conflict, moderation, economy and authority implications. Do not create a World service or implement cross-campaign multiplayer speculatively. Guild/portal examples in section 8 are optional future paths.

## 7. Realm and dependency imports

**Preferred:** explicit imports, never implicit propagation or auto-granting inventory. **Proposed import modes:**
- Realm only: self-contained generated document or export, recipe snapshot and enough information to run/view it as a GM. Do not automatically add custom components to the usable catalog. If a dependency cannot legally or technically be bundled, clearly mark unavailable gameplay functionality; do not claim full fidelity.
- Realm plus dependencies: explicit import of required component definitions, monsters, abilities, event/ruleset data (as applicable) and optionally register a local Map definition. Validate transitive dependencies and availability before enabling rituals that require them.
- Template/adapt (later): preserve suitable geometry and substitute local ruleset/monsters/components as a new revision/variant.

Use a versioned manifest with origin IDs, revisions, resolved references, compatibility and permissions/licensing metadata as needed. Resolve dependency conflicts via verified identity/version or explicit remapping/cloning; never match by display name alone or silently overwrite existing content. Local copies should not change when the source changes or is removed (subject to applicable rights). Use snapshots for exact historical geometry; distinguish reference-only dependencies from runnable local content. Unresolved dependencies should fail clearly for affected operations, not silently change the realm.

Do not import players, holdings, completion history, live loot, notes or guild rights by default. Publishing a map/template is not granting live access. Private, invited/shared and public visibility levels are proposals; require explicit publish permissions and honor rights to third-party content. No shipped copied TTRPG content or unlicensed stat blocks.

**Open before import feature:** which artifact is shareable, which dependencies are required, whether to register Map automatically, identity/deduplication/versioning rules, conflict resolution, and what happens when imported maps share a recipe with local maps. This impacts future design; no community catalog or package infrastructure needs building now.

## 8. Thimbles, guilds and special destinations

**Preferred:** keep Thimbles optional for normal rituals, and keep their eventual design in scope without implementing them now. The maintainer likes the idea of differentiating expedition intent from persistent player archetypes. Existing Needle roles/boons/abilities and later trained skills are possible homes for persistent specialization. Thimbles could express what the party seeks rather than what a character permanently is. Do not require a Thimble to make an ordinary expedition worthwhile.

**Proposed:** two behavior categories, working names only:
- Catalyst Thimble: normally consumed; guarantees an eligible encounter category or significantly biases its weights, not a reward or successful outcome. Examples: Treasure Hunter, Explorer, Hunter, Merchant, Scholar, Guardian. Preserve naturally occurring opportunities, challenge, and layout feasibility. Decide exact guarantees, weighting, rarity, loot scaling, consumption and what happens when no eligible encounter fits. Avoid repeatable farming exploits and avoid inflating the normal ritual's resource cost.
- Bound Thimble: reusable connection or in-world key to an established destination, not an unlimited procedural loot modifier. An Unbound Thimble might be transformed into a bound item by a specialized ritual; don't conflate item possession with actual campaign or guild authorization.

Current roadmap Phase 3 already describes optional consumed Thimbles with tagged encounters, weights, rarity/loot effects and a guild realm possibility. Treat this document as exploration of that direction, not a replacement for those existing plans.

**Guild founding vs access:** keep these distinct operations. Three candidate founding models:
1. Dedicated founding ritual: acquire an unbound guild thimble; weave a suitable sanctuary realm using appropriate components; atomically establish guild destination/map and bind the thimble. This is a promising starting proposal, not approved.
2. Bind a suitable pre-existing recorded map to an unbound thimble.
3. Claim an ordinary adventuring realm, clear/develop it into a headquarters, then bind access. The maintainer currently leans against this; leave OPEN, do not implement or assume availability.

In the first model the unbound Thimble exists before the realm; the bound key comes into existence with or after the realm/map. The latter models create the destination first. A guild may issue further bound Thimbles that point to the same destination, with revocable membership/access. A Map answers where; the bound Thimble answers whether the character has the magical connection/key. Actual server authorization remains separate. Consider whether Thimble alone identifies the destination or a Map is also needed, and how invited guests may enter.

**Open:** regular guild return via a full ritual (Needle/Thread/Coating/Map/Thimble) vs lightweight recall (e.g., Needle + bound Thimble, no ordinary consumables). A free recall must not regenerate farming opportunities. Guild headquarters would be persistent rather than a fresh adventure on every entry. Whether to have guild facilities, settlement development, shared storage, crafting or economic rules is deferred.

The maintainer worries that claiming a shared realm could ruin another party's adventure. Sharing a definition while retaining independent instances avoids that conflict; actually shared live state requires explicit consent and rules. Do not use this technical possibility as approval to allow ordinary realm conversion. Dedicated guild realms remain a viable simpler option.

**Deferred:** portal rooms connecting independent campaigns to a specific authorized instance; joint expeditions, guild/alliance realms and shared hubs. These could make the Nexus feel alive without global shared gameplay. Before any such implementation, decide who controls the instance, which campaigns/characters may enter, reward attribution and return rules, moderation, resource ownership, and ruleset compatibility. Do not let cross-campaign references bypass isolation.

## 9. Architecture impact and findings from prior review

The inspected branch/commit is historical; verify current implementation and whether Claude has already addressed any finding. These are mostly single-world assumptions to revisit, not bugs in the accepted local/demo scope.

| Area / evidence | Risk or design question |
| --- | --- |
| Inventory/Persistence/InventoryDbContext.cs | Player and holdings are unscoped; identify character ownership and campaign-local membership, attunement and grants. |
| Catalog/Persistence/CatalogDbContext.cs; CatalogModule.cs | Singleton settings, unscoped catalog; distinguish platform content and campaign definitions/settings, recipe lookup and unique-map semantics. |
| ADR 0010; catalog recipe lookup | Canonical oldest-map matching may unexpectedly cross campaigns or choose imported maps. Keep accepted resolution until a change is approved. |
| Realms/Persistence/RealmsDbContext.cs | Realms and map-keyed completion histories lack campaign scope. Define what is shared content vs independent progression; scope first completions and GM visibility. |
| Rituals/Persistence/RitualsDbContext.cs | Idempotency key is globally unique; evaluate campaign/principal scope and authorize request/replay before returning any result. |
| ADR 0012; roleContext.ts | LocalStorage role switch is only a preview. Future authority comes from active membership and object permissions, not client claims. |
| Api/Demo/DemoSessions.cs; ADR 0015; DemoRules | D2a protected cookie ties a visitor to a player and offers useful lessons; not reusable as production access policy without revocation, membership and isolation. Demo shared-world/visitor-pool behavior must not carry into private campaign mode. |
| Roadmap 9c–9j; ADRs 0004–0006, 0009, 0011 | Upcoming messages, saga, reservation/compensation, map flags, completion grants, idempotency and service contracts must preserve ownership scope and domain invariants. |

Repository paths above are relative to the corresponding backend module directory unless otherwise noted. Preserve module-owned persistence, no cross-module DB access, pure generation and independent tests. Do not introduce an unnecessary service for every proposed concept. In particular, the roadmap's new service work is also a learning goal; do not cancel it just because a modular monolith might be sufficient commercially.

**Proposed:** before distributed contracts harden, evaluate a thin campaign boundary in the monolith (e.g., a seeded default campaign for existing workflows, with explicit ownership/context in modules that need it). It might be cheaper than retrofitting scope across extracted services. Compare against documenting a contract seam now and implementing actual scoping later. This is a recommendation to investigate, NOT a mandate to add CampaignId to everything. Avoid adding WorldId or speculative scope abstractions without a concrete requirement.

A real boundary means more than a column: scope list/detail queries, recipe matching, settings, uniqueness, grants, map/realm exports, completion history, requests and message handling. Validate referenced objects belong to authorized scope or have an explicit permitted shared reference. Handle retries, deduplication and compensation safely within that scope. Internal service messages should carry trusted context where needed; client-supplied IDs/roles are not authority. Preserve historical/demo behavior and distinguish a single default campaign seam from production security. Do not introduce public multi-tenant access until proper authorization/isolation is in place.

Test future boundaries with at least two campaigns: same recipe, different settings, attempted cross-campaign read/write/grant/ritual/replay/export, unique maps, completion history, concurrent requests, failure/compensation and allowed import cases. Existing generation/transaction/integration/Playwright suites and generated OpenAPI contracts should continue to pass when applicable. Tests, migrations, deployment and any actual code changes must follow AGENTS.md and explicit approval.

## 10. Decision checkpoints — ask the maintainer before dependent work

Do not ask all questions now. Bring the smallest relevant set to the maintainer at the indicated checkpoint, with concrete trade-offs, a recommendation, impact on existing code/ADRs, and which work can continue independently. Record approved decisions in the appropriate ADR/roadmap after approval; mark unresolved matters clearly. If the current roadmap has advanced past a named checkpoint, surface the issue before the next affected PR rather than silently treating it as decided.

| Checkpoint | Decisions to surface | Gate |
| --- | --- | --- |
| Now / current demo & deployment track | Any actual blockers from this proposal? None known from prior review. | Continue approved D2b, D2c, D2d and deployment safeguards. Do not introduce full auth or change demo scope for this proposal alone. |
| Before planning 9b / before 9c–9e contracts and certainly before 9f–9j extraction | Confirm hosted multi-campaign direction; isolation/data ownership; Inventory vs Campaign Manager; minimal scope migration vs deferred seam; repository/client boundary. Decide only recipe/state/visibility semantics needed to make scope correct. | Obtain approval for the smallest boundary/contract changes or a documented deferral with costs. Review impacted ADRs and tests. |
| Before modifying ritual resolution / map identity or uniqueness | Default no-Map behavior (canonical vs new vs selectable); Map anchoring; multiple destinations per recipe; mirrors; sealed maps and unique scope; imported maps in lookup; persistence across visits. | Keep ADR 0010/0009/0011 behavior until decisions are approved; do not use import speculation to force an immediate redesign. |
| Before Campaign Manager/auth design | Guest seats and invitation flow, recovery/revocation, optional linking, privileged roles, role/permission matrix, character control, account/campaign ownership, data isolation. | Approve security and ownership model before exposing private campaigns to multiple users. |
| Before content tables/library/import feature | Scope of platform/library/campaign content, import modes, dependency manifest, snapshots/revisions, ID conflicts, Map registration, legal sharing rights, visibility and update policy. | Approve import semantics before implementation; no silent propagation, no auto-grants. |
| Before Thimble/generation-modifier milestone | Player archetype vs expedition intent, catalyst consumption, eligible guarantees and fallback, weights/rarity, interaction with recorded maps and mirrors, balance/farming. | Approve gameplay and generation inputs, then update generator version/test expectations if needed. |
| Before guild features | Dedicated founding vs binding existing map vs ordinary realm conversion; what comes first; map vs key; recall costs, persistence, access/revocation, guest rules. | Explicitly ask about ordinary realm conversion (maintainer currently leans no); do not implement all alternatives. |
| Before community publishing or shared worlds | Private/public definitions, opt-in sharing, attribution, moderation, spoilers, GM authority, global vs local discoveries; whether World differs from Campaign. | Do not make all worlds shared or add World service by default. |
| Before live or cross-campaign play | Which live interactions actually matter (rituals, map reveals, tokens); invitations, authority, rewards, ruleset compatibility, isolation; need for SignalR or equivalent. | Approve limited use case first. Full VTT and character transfers remain deferred. |

**Questions for the maintainer now:** no additional answers are required to finish the currently approved demo work. Before the service split, the highest-value question is what the minimum campaign isolation boundary needs to be and whether to implement it in the monolith now or defer it deliberately. A related product choice only if it affects that boundary is whether unanchored recipes resolve locally or globally. Do not force a decision on guild mechanics, community sharing, exact ritual mechanics, or full VTT features just to progress the demo.

## 11. Requested response from Claude (review only)

1. Reconcile this draft with the current repository, ADRs, roadmap, relevant Notion design notes and any open review findings. Identify stale evidence, contradictions, genuine dependencies, and any concerns with the recommendations. State what sources were actually reviewed.
2. Distinguish agreed product direction from proposals and open questions; do not infer approval of the latter. Independently evaluate minimum required changes before service extraction vs what can wait. Compare costs of thin campaign scope now, contract seams only, or later migration; specify affected modules/contracts/ADRs and test impact.
3. Recommend who owns inventories, characters, membership, reusable content and generated state. Evaluate separate Campaign Manager repo/client vs cohesive platform without duplicating data.
4. Suggest a staged roadmap and PR-sized changes only where justified. Preserve the deployment/demo track, CI/CD and distributed systems learning plan, and maintainer exercises. Identify the earliest decision point for each genuinely blocking question.
5. Return a short prioritized decision list for the maintainer, including any disagreement with ChatGPT or the friend's ideas. Ask only questions necessary for the next affected milestone; leave the rest in the checkpoint register. Consider if a small ADR should be written after approval.
6. Do not implement, commit, modify existing docs or change environments as part of this review. Wait for maintainer approval of any proposed changes.

### Scope reminder

The desired first product is a useful generator and VTT supplement with campaign/resource management. The long-term design should leave room for both new discoveries and revisits, explicit imports, optional guest access, and opt-in shared adventures. None of that requires immediately implementing guilds, a public marketplace, global progression, shared live worlds, character transfers, full VTT automation, a new World service, or a general-purpose plugin system.

End of draft.
