# Your piece: the realm name lists

New realms will get names like "The Unquiet Vaults of Aldermere" instead of a list of their components. Claude builds the part that picks; **the words are yours**, and they set the world's voice. The plan is in [`realms-list-plan.md`](../design/realms-list-plan.md).

Part 1 is done. Part 2 can start once the name picker (Realms list piece 3) is merged.

## How a name is built
Each kind of realm has four patterns. The full list, with the backlog for later, is in [`realm-names-design.md`](../design/realm-names-design.md). `[The]` means "The" is added 35% of the time.

| Realm | Patterns | Examples |
|---|---|---|
| Field | {Place} {Land} · [The] {Flavour} {Land} · {Place}, {Land} of {Essence} · {RealmFlavour} {Flavour} {Land} | Larkmead Downs · Howling Steppe · Heronmire, Morass of Secrets · Knotted Howling Steppe |
| Dungeon | [The] {Flavour} {Deep} of {Place} · {Place} {Deep} · [The] {Flavour} {Deep} of {Essence} · {RealmFlavour} {Flavour} {Deep} | The Unquiet Vaults of Aldermere · Aldermere Vaults · Dreaming Tunnels of Reverie · Severed Unquiet Vaults |
| Field and dungeon | {Place} and the {Flavour} {Deep} · {Flavour} {Deep} Beneath {Place} · {Place} and the {Deep} of {Essence} · {RealmFlavour} {Flavour} {Land} | Reedholt and the Gnawed Stair · Gnawed Stair Beneath Reedfen · Reedfen and the Halls of Silence · Frayed Wailing Moorland |

- **Place** is a beginning and an ending from the realm's biome (Alder + mere).
- **Land** comes from the biome too.
- **Flavour** comes from one of the coating's mob types, or the neutral words.
- **Deep** is any dungeon word.
- **Essence** is one shared pool of mysterious words (Echoes, Secrets, Silence). No peaceful ones: a realm "of Fortune" might hold none.
- **RealmFlavour** is one shared pool of weaving words (Frayed, Knotted, Spun). They're only for flavour, and never mean anything in the rules.
- The three-word patterns with a RealmFlavour are a nod to .hack's keywords. The needle is the "server", so it isn't a word in the name.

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

**Since this guide was written** (2026-12-11), two more lists joined the four above:
- about 12 essences, the mysterious words only
- about 16 realm flavours

Trim them the same way. Two more checks:
- [ ] Every essence works after "of" with any flavour in front ("Wailing Thicket of Sorrow", not "Stalking Badlands of Tranquility").
- [ ] Inflections count as duplicates too: Thorn and Thorny can't both stay.

**4. Save it** as `.local/realms-list/names.json` (that folder isn't committed). You're done until the picker is built.

## Part 2: add them to the app (after the picker merges)
The picker is in `src/backend/RealmWeaver.Generation/Naming/`:
- **`RealmNamer.cs`** builds a name: the patterns, the 35% "The", and which list each slot draws from. You don't need to change it.
- **`RealmNameWords.cs`** holds the words, and it's your file. It already has the **forest** (places and lands), the **beast** and **neutral** flavours, and the shared **deep**, **essence** and **realm-flavour** words, all copied from your `names.json`.

A biome with no words yet keeps the old name made from the components ("Beginner's Sandspun Beastward Wax Desert Field Map"). A mob type with no words uses the neutral flavours. So the app works at every step, and each biome you add starts getting new names straight away.

The tests in `tests/RealmWeaver.Generation.Tests/RealmNameTests.cs` keep two lists, `BiomesStillToCome` and `MobTypesStillToCome`. Each time you add one, remove it from its list. If you forget, a test tells you.

### 1. A branch
```
git switch main
git pull
git switch -c realm-names
```

### 2. A biome
In `RealmNameWords.cs`, copy the forest block inside `Biomes` and paste it below, before the closing `};`:
```csharp
[Biome.Forest] = new(
    PlaceStarts: ["Alder", "Ash", ...],
    PlaceEnds: ["mere", "holt", ...],
    Lands: ["Thicket", "Wildwood", ...]),
```
Change `Biome.Forest` to the next biome (`Biome.Plains`, `Biome.Desert` and so on) and swap in its words from `names.json`: `places.<biome>.starts`, `places.<biome>.ends` and `lands.<biome>`. Keep the trailing comma after `)`.

Then in `RealmNameTests.cs`, remove that biome from `BiomesStillToCome`.

A beginning and an ending that would put three letters in a row get a hyphen: "Moss" + "shade" makes "Moss-shade", and "Cypress" + "slough" makes "Cypress-slough". You don't need to avoid those pairs.

**Heads-up for the desert:** "Dune" (a place start) and "Dunes" (a land) count as the same word, so the duplicate test fails until you drop one of them.

### 3. Test it
```
dotnet test tests/RealmWeaver.Generation.Tests --filter RealmNameTests
```
What a failure means:
- **"... clashes with a word in ..."**: one word is in two lists. Plurals and a final "y" count: Thorn and Thorny, Secret and Secrets. Keep it in the list where it reads best.
- **"... can be N characters in ..., over 44"**: the longest words in some lists make a name too long. The message names the pattern and the biome, so shorten the longest word in one of the lists that pattern uses.
- **"... has words now: remove it from ..."**: you added a list but didn't remove it from `BiomesStillToCome` or `MobTypesStillToCome`.

### 4. The other biomes, then the mob types
Repeat step 2 for each biome. Then add each mob type inside `Flavours`, like the `beast` line:
```csharp
["undead"] = ["Unquiet", "Hollow", ...],
```
Remove each one from `MobTypesStillToCome` as you go. The `_reserve` words in `names.json` (celestial, infernal) stay out until those monsters exist (#118).

Run the full suite at the end: `dotnet test RealmWeaver.slnx` (Docker must be running).

### 5. Read some names
Run the app, weave a few realms in different biomes, and read the names aloud. Only new maps get the new names: an existing map keeps its name, because a name is chosen once and saved.

**Done when:**
- [ ] All eight biomes and all eleven mob types have lists, and `BiomesStillToCome` and `MobTypesStillToCome` are empty.
- [ ] The tests pass.
- [ ] You've woven at least five realms and would say every name at your table.
