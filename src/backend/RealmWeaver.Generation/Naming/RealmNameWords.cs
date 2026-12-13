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
        [Biome.Forest] = new(
            PlaceStarts: ["Alder", "Ash", "Birch", "Cedar", "Elm", "Hazel", "Linden", "Rowan", "Willow", "Beech", "Yew", "Maple", "Aspen", "Fern", "Moss", "Oak"],
            PlaceEnds: ["mere", "holt", "wood", "grove", "glade", "copse", "bower", "dell", "shade", "brake"],
            Lands: ["Thicket", "Wildwood", "Timberland", "Canopy", "Underbrush", "Glens", "Woodlands", "Forest"]),
    };

    /// <summary>Flavour words, by the coating's mob type (lowercase, as the coating tags them).</summary>
    public static IReadOnlyDictionary<string, IReadOnlyList<string>> Flavours { get; } = new Dictionary<string, IReadOnlyList<string>>(StringComparer.Ordinal)
    {
        ["beast"] = ["Howling", "Prowling", "Gnashing", "Feral", "Stalking", "Ravenous", "Snarling", "Rending", "Clawed", "Untamed", "Hungry", "Frenzied", "Roused", "Predatory", "Fierce", "Watchful", "Furtive"],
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
