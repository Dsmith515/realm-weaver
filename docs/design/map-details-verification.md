# Verification: mob breakdown and This realm (PR 1)

Branch `feature/map-details-breakdown`. Verify the branch's latest commit. The plan is [realm-map-viewer-plan.md](realm-map-viewer-plan.md), items 4 and 8. Delete this file once the review is finished.

## What changed
- **API** (`Export/RealmDigest.cs`): each `MobTally` carries its placements, one per event. `GET /api/realms/{id}` returns the realm's own digest (`RealmDto.Digest`). The OpenAPI contract and `schema.d.ts` are regenerated. No generator version bump: the realm document is unchanged.
- **Map details** (`MapDetailsView.tsx`): each mob opens to where it is, grouped by area, and *This realm* shows who opened the realm and when, its biome and element, its size and its generator version.
- **Mirrors:** from a realm page, Map details describes that realm: its own mobs, loot, resource nodes, settlements, objectives, threat and components. It used to show the original's on a mirror's page. The biome is marked as kept from the original, because the layout depends on it.
- **Realm page** (`RealmPages.tsx`, `SvgViewer.tsx`): choosing a placement changes area, centres and highlights the event, and shows *Back to Map details* on the map.
- **Modal** (`Modal.tsx`): it opens and closes in a layout effect, so content can take the focus when it opens. Every modal uses it.
- **Roadmap:** UI-2 moves to before 9b.

## Review findings addressed
- Jumps lost the row (P1): the jump is announced, focus moves to *Back to Map details*, and Back returns it to the row.
- Names drop count and location (P2): a placement button is named for its event and described by its count and place.

## Tests
New tests cover placement totals, two groups of one mob in an event, the jump and Back, a mirror's own contents (page and API), the Components page, and centring. Backend and frontend tests, lint and the build pass. The jump, Back and closing were driven by keyboard in Chrome at 1366px and 360px. A real mirror and its original were compared at both widths too: each showed its own mobs, and the jump landed on the right event. E2E wasn't run locally; CI runs it.

## Limitations and deviations
- Showing a mirror's own contents, and the biome and element, were added to the plan at the maintainer's request.
- The Components page and a player's inventory still describe the original realm, because they show the map itself. The Components page lists placements as plain text: it has no map to show them on.
- The element is shown but doesn't influence which mobs are placed, on any realm.
- Back shows on a desktop as well as a phone, because Map details covers the map on both.
- The jump keeps the current zoom. Zooming to the event comes with the new viewer in PR 2.
- The header still repeats what *This realm* shows, until PR 3 trims it.

## Check most closely
- A mirror next to its original: Map details matches each one's own Placements list, and the jump lands on the right event.
- Focus through jump, Back and close, with a keyboard and a screen reader.
- Other modals still take focus on opening and return it on closing (Mirrors, Image prompt, Supplies, an inventory item).
- Long event names and locations in the breakdown at 320px and 360px.

## Run it
`docker compose up -d`, the API, then `npm run dev` in `src/frontend`. Open a realm with a dungeon as GM, then Map details.
