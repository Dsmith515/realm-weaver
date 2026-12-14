using RealmWeaver.Generation.Model;

namespace RealmWeaver.Generation.Naming;

/// <summary>
/// A biome's words for realm names. A place is any beginning joined to any ending, as one word (Alder + mere); a land
/// is the biome's word for open country (Thicket).
/// </summary>
public sealed record BiomeWords(IReadOnlyList<string> PlaceStarts, IReadOnlyList<string> PlaceEnds, IReadOnlyList<string> Lands);

/// <summary>
/// The words <see cref="RealmNamer"/> builds realm names from. They're the maintainer's, drafted and trimmed by hand
/// (docs/learning/realm-names.md). The tests in RealmNameTests check every change: no word in two lists, no name over
/// <see cref="RealmNamer.MaxLength"/> characters, and every biome and mob type covered.
/// </summary>
/// <remarks>
/// A name is saved when its map is made, so changing these lists never renames an existing map. A biome with no words
/// yet keeps the old name made from the components; a mob type with no words uses <see cref="Neutral"/>.
/// </remarks>
public static class RealmNameWords
{
    /// <summary>The flavour list used when a realm's mob types have no words of their own, or it has none.</summary>
    public const string Neutral = "neutral";

    /// <summary>Places and lands, by the thread's biome.</summary>
    public static IReadOnlyDictionary<Biome, BiomeWords> Biomes { get; } = new Dictionary<Biome, BiomeWords>
    {
        [Biome.Coast] = new(
            PlaceStarts: ["Tide", "Brine", "Foam", "Gull", "Tern", "Shell", "Pearl", "Coral", "Kelp", "Beacon", "Seal", "Dory", "Spray", "Shoal", "Storm", "Whelk"],
            PlaceEnds: ["bay", "cove", "port", "mouth", "shore", "strand", "sound", "quay", "hook"],
            Lands: ["Beaches", "Headlands", "Estuary", "Deltas", "Reef", "Sandbars", "Shallows", "Tidelands"]),
        [Biome.Desert] = new(
            PlaceStarts: ["Saffron", "Copper", "Ochre", "Amber", "Sun", "Mirage", "Jackal", "Cactus", "Thorn", "Acacia", "Scarab", "Date", "Sable", "Sirocco", "Dust"],
            PlaceEnds: ["well", "spring", "reach", "rest", "gate", "watch", "span", "rim", "post", "haven"],
            Lands: ["Dunes", "Wastes", "Badlands", "Salt Pans", "Expanse", "Barrens", "Drylands", "Sand Sea"]),
        [Biome.Forest] = new(
            PlaceStarts: ["Alder", "Ash", "Birch", "Cedar", "Elm", "Hazel", "Linden", "Rowan", "Willow", "Beech", "Yew", "Maple", "Aspen", "Fern", "Moss", "Oak"],
            PlaceEnds: ["mere", "holt", "wood", "grove", "glade", "copse", "bower", "dell", "shade", "brake"],
            Lands: ["Thicket", "Wildwood", "Timberland", "Canopy", "Underbrush", "Glens", "Woodlands", "Forest"]),
        [Biome.Mountains] = new(
            PlaceStarts: ["Granite", "Slate", "Shale", "Mica", "Flint", "Jasper", "Agate", "Iron", "Eagle", "Hawk", "Ibex", "Pine", "Spruce", "Stone", "Cloud", "Garnet"],
            PlaceEnds: ["peak", "horn", "crest", "spire", "pass", "wall", "shelf", "tor", "knoll", "ridge"],
            Lands: ["Highlands", "Range", "Massif", "Gorges", "Foothills", "Escarpment", "Summits", "Cliffs"]),
        [Biome.Plains] = new(
            PlaceStarts: ["Lark", "Barley", "Brome", "Sorrel", "Clover", "Fallow", "Oat", "Hare", "Sundown", "Golden", "Rye", "Plover", "Tansy", "Hay", "Wheat", "Kestrel"],
            PlaceEnds: ["mead", "lea", "field", "dale", "croft", "wick", "stead", "fold", "vale", "heath"],
            Lands: ["Downs", "Steppe", "Grassland", "Prairie", "Pastures", "Meadows", "Uplands", "Heathland"]),
        [Biome.Swamp] = new(
            PlaceStarts: ["Reed", "Rush", "Sedge", "Mallow", "Cattail", "Bracken", "Peat", "Silt", "Mud", "Heron", "Crane", "Otter", "Eel", "Newt", "Cypress"],
            PlaceEnds: ["pool", "water", "mire", "wash", "slough", "brook", "fen", "marsh", "bend"],
            Lands: ["Wetlands", "Bayou", "Bogs", "Swampland", "Morass", "Quagmire", "Backwaters", "Floodplain"]),
        [Biome.Tundra] = new(
            PlaceStarts: ["Frost", "Rime", "Snow", "Ice", "Sleet", "Drift", "Pale", "White", "Hoar", "Hail", "Lichen", "Stoat", "Ermine", "Caribou", "North", "Silver"],
            PlaceEnds: ["fell", "hold", "mark", "run", "ward", "ledge", "cairn"],
            Lands: ["Tundra", "Icefields", "Snowfields", "Moorland", "Glacier", "Boulder Fields"]),
        [Biome.Volcanic] = new(
            PlaceStarts: ["Ember", "Cinder", "Scoria", "Basalt", "Flare", "Pyre", "Brim", "Soot", "Sulfur", "Fume", "Coal", "Smelt", "Brand", "Magma", "Pumice", "Char"],
            PlaceEnds: ["forge", "vent", "kiln", "crag", "hearth", "scar", "cleft", "tooth", "wake", "rock"],
            Lands: ["Caldera", "Lava Beds", "Crater", "Fumaroles", "Scablands", "Burnt Flats"]),
    };

    /// <summary>Flavour words, by the coating's mob type (lowercase, as the coating tags them).</summary>
    public static IReadOnlyDictionary<string, IReadOnlyList<string>> Flavours { get; } = new Dictionary<string, IReadOnlyList<string>>(StringComparer.Ordinal)
    {
        ["bandit"] = ["Lawless", "Ransacked", "Hidden", "Plundered", "Stolen", "Ambushed", "Masked", "Looted", "Waylaid", "Cutthroat", "Unmarked", "Raided", "Notorious", "Seized", "Nameless", "Ruthless", "Despoiled", "Pilfered"],
        ["beast"] = ["Howling", "Prowling", "Gnashing", "Feral", "Stalking", "Ravenous", "Snarling", "Rending", "Clawed", "Untamed", "Hungry", "Frenzied", "Roused", "Predatory", "Fierce", "Watchful", "Furtive"],
        ["construct"] = ["Clockwork", "Riveted", "Polished", "Engraved", "Forged", "Machined", "Tireless", "Jointed", "Hammered", "Animated", "Inlaid", "Bolted", "Perfected", "Artful", "Awakened", "Carved", "Unyielding", "Etched", "Calibrated"],
        ["dragonkin"] = ["Scaled", "Smoking", "Scorched", "Gilded", "Majestic", "Imperial", "Taloned", "Coiled", "Blazing", "Crowned", "Singed", "Jeweled", "Regal", "Burnished", "Exalted", "Venerable", "Resplendent", "Coveted", "Glorious"],
        ["elemental"] = ["Surging", "Crackling", "Roiling", "Shifting", "Searing", "Frigid", "Charged", "Seething", "Whirling", "Trembling", "Churning", "Scalding", "Radiant", "Volatile", "Primal", "Tempestuous", "Kindled", "Quaking", "Thundering", "Rippling"],
        ["fey"] = ["Gleaming", "Wistful", "Bewitched", "Enchanted", "Whimsical", "Dappled", "Luminous", "Twilit", "Dancing", "Mirthful", "Wayward", "Wondrous", "Ethereal", "Elusive", "Fleeting", "Moonlit", "Starbound"],
        ["goblinoid"] = ["Gnawed", "Crooked", "Cackling", "Scrappy", "Jumbled", "Notched", "Snared", "Ragged", "Scavenged", "Bickering", "Riddled", "Skulking", "Makeshift", "Muddled", "Pockmarked", "Crafty", "Tattered", "Battered", "Jagged", "Lopsided"],
        ["humanoid"] = ["Guarded", "Fortified", "Occupied", "Patrolled", "Warring", "Claimed", "Besieged", "Defended", "Exiled", "Divided", "Sovereign", "Resolute", "Unbroken"],
        ["insect"] = ["Buzzing", "Chirring", "Swarming", "Clicking", "Crawling", "Molting", "Winged", "Stinging", "Burrowed", "Humming", "Bristled", "Infested", "Hatching", "Nestbound", "Teeming", "Chitinous", "Serrated", "Honeyed", "Cocooned"],
        ["plant"] = ["Rootbound", "Twining", "Verdant", "Tangled", "Budding", "Blooming", "Overgrown", "Creeping", "Trailing", "Flowering", "Fragrant", "Fertile", "Sprouting", "Abundant", "Flourishing"],
        ["undead"] = ["Unquiet", "Hollow", "Rattling", "Deathless", "Restless", "Pallid", "Shrouded", "Wailing", "Bleached", "Waning", "Vacant", "Withered", "Haunted", "Grim", "Abandoned", "Cursed", "Spectral", "Ghastly", "Entombed"],
        [Neutral] = ["Silent", "Broken", "Lost", "Sunken", "Ancient", "Windswept", "Weathered", "Lonely", "Shattered", "Faded", "Timeless", "Distant", "Veiled", "Remote", "Boundless", "Still", "Uncharted", "Secluded", "Forsaken", "Forgotten"],
    };

    /// <summary>Words for the dungeon, used by any realm with one.</summary>
    public static IReadOnlyList<string> Deeps { get; } =
        ["Vaults", "Stair", "Warren", "Crypt", "Halls", "Tunnels", "Caverns", "Chambers", "Maze", "Ruins", "Keep", "Sanctum", "Catacomb", "Grotto", "Cellars", "Mines"];

    /// <summary>Mysterious words that follow "of". No peaceful ones: a realm "of Fortune" might hold none.</summary>
    public static IReadOnlyList<string> Essences { get; } =
        ["Echoes", "Secrets", "Whispers", "Sorrow", "Mystery", "Reverie", "Solitude", "Omens", "Memory", "Vigil", "Longing", "Discovery"];

    /// <summary>Weaving words for the .hack-style keyword names. Only for flavour: the rules never read them.</summary>
    public static IReadOnlyList<string> RealmFlavours { get; } =
        ["Frayed", "Unraveled", "Severed", "Knotted", "Entwined", "Fused", "Unbound", "Twisted", "Stitched", "Sundered", "Spun", "Unspun", "Warped", "Threaded", "Unsealed", "Unstable"];
}
