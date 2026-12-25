# Verification: map symbols and findable labels (PR 0)

Branch `feature/map-symbols-and-labels`, from `main` after #152. Verify the branch's latest commit. The plan is [realm-map-viewer-plan.md](realm-map-viewer-plan.md), under *Exporter fix*. Delete this file once the review is finished.

## What changed
- **Map and SVG download** (`Export/SvgExporter.cs`, new `Export/FeatureSymbols.cs`): drawn symbols replace the keyboard characters. Event labels sit in `#event-labels`, above every marker, and move inside their box when a marker covers them. The legend has the symbols and readable names, with darker gold and orange text.
- **Floors:** the spawn and the way in share one badge.
- **Placements list** (`RealmPages.tsx`, new `FeatureSymbol.tsx` and `featureSymbols.ts`): features and the spawn show their symbol, with the id beside the location. Events keep their id.

## Review findings addressed
- Stairs hid the spawn (P1): the combined badge.
- Parchment legend contrast (P1): the darker text is in the exporter, so downloads get it too. PR 2 adds the theme contrast check.

## Tests
`FeatureSymbolTests` covers labels clearing markers, layer order, the shared badge, legend names, legend contrast, and the frontend and backend symbol lists matching. Results: 785 backend and 577 frontend tests pass, and lint is clean. The realm page was checked in Chrome at 1366px and 390px. E2E wasn't run locally; CI runs it.

## Limitations and deviations
- A label may move more than one tile when the nearest tile is covered too (the plan says one).
- A label stays over its marker when its box has no free tile, such as a one-tile event.
- `Landmark`, a feature kind nothing generates yet, gets a plain diamond that wasn't in the mockup.
- The Markdown placement sheet still prints raw kinds such as `DungeonEntrance`; the plan only covers the legend.
- `GeneratorLimits.Version` is unchanged: only rendering changed.

## Check most closely
- Labels in small or crowded events, and next to the floor badge.
- The Placements buttons' accessible names ("Trap T1 · F6").
- The highlight on the shared badge, from both the Spawn and the stairs rows.

## Run it
`docker compose up -d`, the API, then `npm run dev` in `src/frontend`. Quick Weave a field with a dungeon and open it as GM. Tests: `dotnet test RealmWeaver.slnx` and `npm test`.
