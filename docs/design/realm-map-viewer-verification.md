# Verification handoff: the map viewer and themed paper (PR 2)

Branch `feature/realm-map-viewer`. Plan: [realm-map-viewer-plan.md](realm-map-viewer-plan.md), items 1 and 2 of *What changes*. Delete this file once the review is finished.

## What changed
| Where | What |
|---|---|
| `src/frontend/src/realms/SvgViewer.tsx` | Rewritten: fits the width, zoom keeps its point, pinch, 48px of slack, keyboard, click to centre, zoom to a target, controls over the map. Stays mounted while an area is drawn. |
| `RealmPages.tsx`, `RealmBriefing.tsx`, `MapStatus.tsx` | The loading and error messages moved into the map's frame. The Placements button keeps a row above the map until PR 3's toolbar. |
| `index.css`, `pages.css` | `--map-paper` and `--event-*` tokens; the viewer's styles. |
| `SvgExporter.cs` | `#paper`, `.legend-title` and `.event-*` hooks. Colours in downloads are unchanged, and there's no `GeneratorLimits.Version` bump (rendering only). |

## Review findings addressed
Keyboard panning, zoom buttons covering markers, the clipped zoom focus ring, zoom lost on a floor's first load, and Parchment's legend contrast (in `themeContrast.test.ts`, all seven themes).

## Differences from the mockup
- The minimum zoom follows the fit. The mockup stops at 20%, but a 100×100 map needs about 14% to fit a phone.
- The map's focus ring is drawn over the map; the mockup's is hidden under it.
- Changing area keeps a zoom the GM chose, and fits the new area otherwise. The mockup always fits, but the plan asks for the zoom to be kept.
- The frame keeps today's tallest height (70vh, or 50dvh on a phone).

## Please check most
- Pinch, one-finger scrolling and the hint on a real iPhone (Safari) and Android phone. Only Chromium's emulated touch was tested.
- A screen reader on the map group, its description and the zoom level's live region. Not tested.
- The jump from Map details to an unvisited floor, and *Back to Map details*.

## How to test
`docker compose up -d`, run the API and `npm run dev`, then in `src/frontend`: `npm test` and `E2E_BASE_URL=http://localhost:5173 npx playwright test realm-map`.
