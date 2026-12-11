# Your piece: the realm name lists

New realms will get names like "The Unquiet Vaults of Aldermere" instead of a list of their components. Claude builds the part that picks; **the words are yours**, and they set the world's voice. The plan is in [`realms-list-plan.md`](../design/realms-list-plan.md).

Part 1 can be done now. Part 2 waits until Claude's name picker is merged.

## How a name is built
| Realm | Pattern | Example |
|---|---|---|
| Field | The {Flavour} {Land} | The Howling Steppe |
| Dungeon | The {Flavour} {Deep} of {Place} | The Unquiet Vaults of Aldermere |
| Field and dungeon | {Place} and the {Flavour} {Deep} | Reedholt and the Gnawed Stair |

- **Place** is a beginning and an ending from the realm's biome (Alder + mere).
- **Land** comes from the biome too.
- **Flavour** comes from the coating's mob types.
- **Deep** is any dungeon word.

The realm's seed picks the words, so the same seed always gives the same name.

## Why word lists
They're free, they work offline, and a seed can repeat them. An AI writing each name would cost money and couldn't be repeated. A published list would need its licence checked.

They start as lists in the code, like the monsters do today. When the content tables arrive (Milestone 10), they can move to the database with the monsters, and a GM could edit them on a page. Names are saved when a map is made, so changing a list never renames anything that exists.

## Part 1: draft the lists (now)
**1. Ask for a draft.** Paste this into ChatGPT:
```text
I'm building Realm Weaver, a tool for tabletop GMs that generates fantasy battle maps. I need word lists a program can combine into realm names. Please draft them; I'll edit.

How a name is built, by the kind of realm:
- Field: "The {Flavour} {Land}", e.g. "The Howling Steppe"
- Dungeon: "The {Flavour} {Deep} of {Place}", e.g. "The Unquiet Vaults of Aldermere"
- Field and dungeon: "{Place} and the {Flavour} {Deep}", e.g. "Reedholt and the Gnawed Stair"

Lists I need:
1. Place beginnings: 16 for each biome. Place endings: 10 for each biome. Any beginning must join any ending as one word (Alder + mere). Biomes: plains, forest, desert, tundra, swamp, volcanic, mountains, coast.
2. Land words: 8 for each biome (downs, thicket, waste).
3. Flavour words: 12 for each mob type. Types: beast, undead, bandit, humanoid, goblinoid, elemental, plant, insect, dragonkin, construct, fey. Plus 12 neutral ones for when there's no type.
4. Deep words: 16 for any dungeon (vaults, stair, warren).

Rules:
- Original. Nothing from D&D, Pathfinder, DC20, Tolkien, Warcraft, Elder Scrolls or any published setting.
- Easy to say aloud at a table. No apostrophes, no invented spelling.
- Grounded and a little eerie rather than epic. No "Doom", "Chaos", "Shadow" or "Blood".
- A finished name must stay under 45 characters.
- No word may appear in two lists.

Give me JSON only: { "places": { "forest": { "starts": [], "ends": [] }, ... }, "lands": { "forest": [], ... }, "flavours": { "beast": [], ..., "neutral": [] }, "deeps": [] }
Then, after the JSON, list 20 sample names so I can judge the tone.
```
**2. Read the samples aloud.** If they don't sound like your table, say what's off ("too grand", "too silly") and ask again.

**3. Trim.** For each list, cut anything you wouldn't say as a GM. Fewer good words beat many dull ones: 8 beginnings and 6 endings already make 48 places for a biome. Check:
- [ ] Any beginning joins any ending. Read a few odd pairs.
- [ ] A flavour word works in front of every land and deep word ("The Howling Vaults" is fine; "The Vaulted Vaults" isn't).
- [ ] Nothing you recognise from a game, book or film. Search for any you're unsure of.

**4. Save it** as `.local/realms-list/names.json` (that folder isn't committed). You're done until the picker is built.

## Part 2: add them to the app (after the picker merges)
Claude's pull request will include the forest lists as the example, and will update this section with the exact file and the lines to copy. In short:
1. Make a branch: `git switch main`, `git pull`, then `git switch -c realm-names`.
2. Open the word-list file and copy the forest block for your next biome. Change the words.
3. Run `dotnet test RealmWeaver.slnx`. The tests say if a word is in two lists, a list is missing or a name is too long.
4. Repeat for the other biomes, then the mob types and the dungeon words.
5. Run the app, weave a few realms, and see how they read.

**Done when:**
- [ ] All eight biomes and all eleven mob types have lists, plus neutral and dungeon words.
- [ ] The tests pass.
- [ ] You've woven at least five realms and would say every name at your table.
