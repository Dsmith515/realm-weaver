# ADR 0017: Ingredients choose the kind of realm, a Map returns you to one

- **Status:** Accepted, not built yet
- **Date:** 2026-12-25
- **Supersedes, once built:** "Same ingredients, same realm" in ADR 0010
- **Settles, once built:** #84, and #48 for realms already woven

## Context
ADR 0010 made a recipe lead to one canonical realm: a ritual with the same Needle type, Thread and Coating reopens it, with or without its Map. That fixed recipes that didn't stick, but it has costs:
- **The Map is mostly redundant.** The ingredients alone reopen the realm, so there's little reason to earn or keep its Map.
- **Discovery runs out.** Each combination has one realm, ever.
- **Reopening makes copies.** A ritual on a known Map generates the realm again and stores another copy. After a generator update, that copy can differ from the realm the players remember (#48).

The maintainer's direction (2026-12-16, confirmed 2026-12-25) is that ingredients give a *kind* of realm and the Map is how you return to a particular one. Quick Weave already works this way.

## Decision
**1. No Map: a new realm.** The ingredients set its biome, shape, difficulty and monster types. The ritual records a new Map, as a first weave does today. A Map the player holds is never filled in for them; the page may point out that they have one that matches.

**2. With a Map: the realm already woven from it.**
- Matching ingredients open the original. Different ones open the mirror made with those components, or weave it if it's new.
- The stored realm is opened as it was saved. It isn't generated again or stored twice, so a generator update can't change a place someone has visited.
- Thread and Coating are still spent.

**3. A small chance to find a known realm.** With no Map, a ritual has a **3%** chance of leading to a realm already discovered with the same ingredients, when there is one.
- *Discovered* means a player has reached it by ritual or completed an objective there. A GM's unused Quick Weaves are never found.
- Realms whose Map is *Map required* or *Unique* are never found, so luck can't get around the GM's rules.
- The chance is rolled when the ritual is performed, not in the preview, and the result is stored on the ritual. Repeating a request with the same idempotency key gives the same answer.
- The result says it was found, not made. The player still doesn't get its Map.
- Quick Weave has no such chance: a GM who asks for something new gets it.

**4. Visits are recorded.** A realm is no longer stored once per ritual, so the Realms module keeps who has opened each realm and when. A player's *Woven* list uses it. The realm keeps the name of whoever wove it first.

## Consequences
- Maps become worth earning, keeping and trading. *Map required* matters less for ordinary realms, since ingredients no longer lead to a chosen place. It still limits who may use the Map.
- There will be more realms and Maps in the catalog, because each ritual without a Map makes one.
- A pinned objective belongs to the realm, so it's still pinned on the next visit until the GM changes it. Today each visit has its own copy.
- The size options no longer need their special case: a ritual without a Map always makes a new realm.
- Maps from imports would keep the same promise only if their stored realm comes with them (#85).
- With campaigns (9b), the search for a known realm stays inside the campaign (#82).

## Alternatives
- **Keep canonical realms and add a "fresh realm" switch** (ADR 0010's fallback). Cheaper, but the Map stays redundant.
- **Always let the player choose** between returning and discovering. Clear, but it makes every known place reachable without its Map.
- **A guaranteed return after several rituals.** More predictable than 3%, but it needs a counter per player and recipe for little gain.
