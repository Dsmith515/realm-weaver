# Verification handoff: the realm page's header, toolbar and panels (PR 3)

Branch `feature/realm-page-toolbar`. Plan: [realm-map-viewer-plan.md](realm-map-viewer-plan.md), items 3 and 5–7 of *What changes*. Delete this file once the review is finished.

## What changed
| Where | What |
|---|---|
| `src/frontend/src/realms/RealmView.tsx` | The GM's realm page, moved out of `RealmPages.tsx`: short header, toolbar, one panel (Objectives or Key) that's a sheet at 860px and below, jumps to the map and the way back. |
| `AreaTabs.tsx` | Folder tabs with the tabs pattern. The player's briefing uses them too. |
| `ObjectivesPanel.tsx`, `CompleteRealmCard.tsx`, `completionDraft.ts` | Each objective opens its completion form in place. The page holds the draft, so it outlives the form. Replaces `RealmObjectives.tsx`. |
| `KeyPanel.tsx` | Placements, renamed: objectives first, then the area. Choosing a row zooms to it. |
| `ExportMenu.tsx` | This area apart from the whole realm, with the shared structures switch. |
| `SvgViewer.tsx` | A target with no id fits the whole map. The `tools` slot is gone. |
| `useModalDialog.ts` | Opens in a layout effect, so a row inside a sheet can take the focus. The phone navigation and menu drawer use it too. |
| `RealmsEndpoints.cs` | `format=zip`: every area's SVG and image prompt. |
| `RealmsService.cs` | `objectiveCounts` on the completions response, for *Completed ×n* on each objective. |

## Review findings addressed
The draft surviving a trip to the map, focus held by the sheets and the Export menu, Back returning to the row, the tabs pattern, and names that don't repeat the location. See *Design review, reconciled* in the plan.

The first verification round (on `7411f67`) found focus hidden behind the sticky bars in the Key, Export and the header, a count test that failed when a realm rolled one objective, and mirrors told apart by variant alone. All are fixed: scroll clearance in `pages.css` and `nav.css`, `useFocusInView.ts` for Firefox, and the components compared in `RealmsService.cs`. `e2e/realm-focus.spec.ts` covers the focus at four sizes, in Chromium and Firefox.

## Differences from the plan and mockup
- `objectiveCounts` is new in the API: the mockup shows the count, and the history is paged. It counts runs with the same encounters, so a mirror's objectives aren't marked done by its original. The map-wide badge, firsts and roster are unchanged (#160).
- *Pin an objective* and *Unpin* sit under the list. The mockup doesn't show them.
- The Key keeps the mobs, settlement details and buildings under each row, and the *Objective* tag.
- Choosing a highlighted row again goes back to it; before, it cleared the highlight. Changing area clears it.
- The panel starts closed, as in the mockup. Placements used to start open.

## Tests
Backend 803, frontend unit 669, E2E 32 in Chromium: all pass. Lint and build are clean. The Firefox E2E specs weren't run locally (no matching browser installed); CI runs them.

## Please check most
- Focus on a real phone and with a screen reader: open a sheet, *Show on map*, *Back to …*, close. Only Chromium was tested.
- The phone menu and tab bar sheets, because of the `useModalDialog` change.
- The toolbar between 320 and 360px (it wraps at 320) and the panel between 861 and 1000px.

## How to test
`docker compose up -d`, run the API and `npm run dev`, then in `src/frontend`: `npm test` and `E2E_BASE_URL=http://localhost:5173 npx playwright test realm-map ritual`.
