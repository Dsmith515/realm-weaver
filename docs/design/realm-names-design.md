# Realm names: the design

**From** Claude Code, **for** the maintainer and Codex. Decided with the maintainer on 2026-12-11, after reviewing a ChatGPT naming conversation (kept in `.local/realms-list/`). This fills in piece 3 of [`realms-list-plan.md`](realms-list-plan.md). The word lists are the maintainer's piece ([`realm-names.md`](../learning/realm-names.md)).

## What was decided
| Part | Decision |
|---|---|
| Where the name lives | On the **Map**, the lasting place. A realm is one weaving of a map. This holds under ADR 0010 and under the "family of locations" idea in #84, where a Map anchors one exact destination. |
| Renaming | Renaming a map shows on every realm and mirror woven from it. The map keeps its `GeneratedName`, so a GM can reset. No per-realm names, and no campaign aliases: each campaign gets its own maps (#82). Built later; see *Renaming* below. |
| Realm flavours | Words like Frayed and Severed are **cosmetic forever**. A future mechanic gets its own tag, like *Mirror*, and is never read from a name. |
| Patterns | 4 per kind in v1, each with its own weight. No "style" layer. |
| "The" | An optional article slot instead of a fixed "The". It's filled **35%** of the time. |
| .hack homage | A keyword pattern: three words with no article. The needle is the "server" (it sets difficulty), so it isn't a word in the name. The thread and the coating give the other words, and a realm flavour takes the free slot. |
| Essences | One shared pool of mysterious words (Echoes, Secrets, Silence...). No peaceful words: a realm called "...of Fortune" might hold none. |
| Length | Every name is 44 characters or fewer. A test proves it from the longest word in each list, so there's no reroll at runtime. |
| Several mob tags | The name stream picks one tag. A tag with no list uses the neutral words. |
| Duplicates | No word in two lists, and inflections count (Thorn and Thorny, Secret and Secrets). |

## The v1 patterns
`[The]` is the article slot. Each kind's four patterns start equally weighted. The weights get tuned after reading a few hundred names.

| Kind | # | Pattern | Example |
|---|---|---|---|
| Field | F1 | `{Place} {Land}` | Larkmead Downs |
| | F2 | `[The] {Flavour} {Land}` | Howling Steppe |
| | F3 | `{Place}, {Land} of {Essence}` | Heronmire, Morass of Secrets |
| | F4 | `{RealmFlavour} {Flavour} {Land}` | Knotted Howling Steppe |
| Dungeon | D1 | `[The] {Flavour} {Deep} of {Place}` | The Unquiet Vaults of Aldermere |
| | D2 | `{Place} {Deep}` | Aldermere Vaults |
| | D3 | `[The] {Flavour} {Deep} of {Essence}` | Dreaming Tunnels of Reverie |
| | D4 | `{RealmFlavour} {Flavour} {Deep}` | Severed Unquiet Vaults |
| Field and dungeon | C1 | `{Place} and the {Flavour} {Deep}` | Reedholt and the Gnawed Stair |
| | C2 | `{Flavour} {Deep} Beneath {Place}` | Gnawed Stair Beneath Reedfen |
| | C3 | `{Place} and the {Deep} of {Essence}` | Reedfen and the Halls of Silence |
| | C4 | `{RealmFlavour} {Flavour} {Land}` | Frayed Wailing Moorland |

- **C2 has no article slot.** With ChatGPT's draft lists, its longest name is 46 characters with "The" and 42 without.
- **About 1 name in 11** starts with "The" (3 of the 12 patterns, 35% of the time). A test generates 1,000 names and fails above 1 in 6, so new patterns can't bring the fatigue back.
- **C4 uses the land, not the deep.** The field is where the party arrives, and the card's top line already says "Field and dungeon".
- **Where the words come from:**
  - Place and Land come from the thread's biome.
  - Flavour comes from the coating's mob tags, or the neutral words.
  - Deep can be any dungeon word.
  - Essence and RealmFlavour are shared pools.

## The backlog
These are patterns for later, with Claude's recommendation for each. Adding a pattern never renames an existing map, so they can go in at any time. "Needs The" means the pattern reads wrong without it, which raises the share of names starting with "The".

| Kind | Pattern | Example | Recommendation |
|---|---|---|---|
| Field | `[The] {Land} of {Place}` | Downs of Larkmead | **Yes.** Short and grounded, and a good contrast with F1. |
| | `[The] {Land} Beyond {Place}` | Barrens Beyond Dustwatch | **Yes.** It suggests a journey, which suits places you return to. |
| | `[The] {Land} of {Essence}` | Highlands of Echoes | **Yes.** Short. |
| | `{RealmFlavour} {Place}` | Frayed Aldermere | **Yes.** The best woven form, and short. |
| | `[The] {Flavour} {Land} of {Essence}` | Wailing Thicket of Sorrow | Maybe. It overlaps F2 and F3; add it if essences feel rare. |
| | `{Place}` | Silvercairn | No. Bland on its own. A bare place name is what a GM's rename is for. |
| | `The {Flavour} {Place}` | The Verdant Willowdell | No. An article before a place name reads oddly. |
| Dungeon | `[The] {Flavour} {Deep}` | Crooked Stair | **Yes, first.** The shortest dungeon name, which helps if the lists grow long. |
| | `[The] {Deep} of {Essence}` | Sanctum of Wonder | **Yes.** Short. |
| | `The {Deep} at {Place}` | The Sanctum at Emberhearth | Maybe. Needs The. |
| | `{RealmFlavour} {Place} {Deep}` | Severed Aldermere Vaults | Maybe. It overlaps D4. |
| | `The {Deep} of {Place}` | The Keep of Ironcrest | No. It's D1 without the flavour and too close to D2, and it needs The. |
| | `[The] {Flavour} {Place} {Deep}` | Hollow Oakshade Halls | No. Three words before the noun read like a list. |
| Field and dungeon | `{Place} and the {Deep}` | Reedfen and the Warren | **Yes.** |
| | `[The] {Deep} Beneath {Place}` | Sanctum Beneath Pearlshore | **Yes.** |
| | `The {Deep} Below the {Land}` | The Crypt Below the Moorland | **Yes.** It's the only one that names both the land and the deep, so it's worth one "The". |
| | `The {Land} Above the {Deep}` | The Thicket Above the Caverns | Maybe. It says the same as the one above; pick one. |
| | `{RealmFlavour} {Place} and the {Deep}` | Entwined Reedfen and the Warren | Maybe. |
| | `The {Deep} of {Essence} Beneath {Place}` | The Halls of Echoes Beneath Rimefell | No. 37–42 characters; C3 says it shorter. |
| | `The {Flavour} {Deep} Below the {Land}` | The Wailing Crypt Below the Downs | No. Too long, and needs The. |
| | `The {Land} of {Essence} and the {Deep}` | The Glens of Wonder and the Grotto | No. Two articles, and clunky. |

## Renaming (later)
- The Map keeps `Name`, which the GM edits, and `GeneratedName`, which is set once by the picker and never changes. Reset copies `GeneratedName` back.
- Realms keep a copy of the map's name, because the Realms search matches on it (`RealmsService`, the `ILIKE` on `MapName`). A rename updates that copy on every realm from the map in one transaction. This **amends ADR 0006** for this field: it was a snapshot, and becomes a maintained copy. The ADR note lands with the rename work.
- At the Milestone 9 split, the update becomes a `MapRenamed` message that Realms handles. That's a good maintainer piece then.
- Imports and sharing (#85, #88) copy a map with a new id and keep both names. That's decided at those checkpoints.
- `GeneratedName` can land with the picker or with renaming. Local data is disposable, so either works.

## Deferred
- The needle's "server" mark before the name, shown on screen and never saved. The new component icons are a candidate. It needs a mockup.
- GM-selectable naming styles, perhaps a campaign setting.
- Mechanics for realm flavours (as tags, per the decision above).
- A name for players that's different from the GM's.
- Renaming the areas inside a realm ("Forest field"). Those names are in `RealmDocument`, so changing them bumps `GeneratorLimits.Version`.
