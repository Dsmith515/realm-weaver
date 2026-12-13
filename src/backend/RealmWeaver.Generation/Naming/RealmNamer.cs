using System.Text.RegularExpressions;
using RealmWeaver.Generation.Model;
using RealmWeaver.Generation.Randomness;

namespace RealmWeaver.Generation.Naming;

/// <summary>
/// One way to build a realm's name, such as <c>[The] {Flavour} {Deep} of {Place}</c>. A leading <c>[The]</c> is the
/// optional article. The slots are Place, Land, Flavour, Deep, Essence and RealmFlavour.
/// </summary>
public sealed record NamePattern(string Id, RealmKind Kind, string Template, double Weight = 1);

/// <summary>
/// Picks a new map's name from its seed, biome, kind and mob types ("The Unquiet Vaults of Aldermere"). The same inputs
/// always give the same name. It draws from its own <c>Fork("name")</c> stream, so it never shifts the realm itself.
/// </summary>
/// <remarks>
/// The name isn't part of <see cref="RealmDocument"/>: it's chosen once, when the map is made, and saved on the map. So
/// changing the patterns or the words never renames an existing map, and never needs a
/// <see cref="GeneratorLimits.Version"/> bump. The design is in docs/design/realm-names-design.md.
/// </remarks>
public static partial class RealmNamer
{
    /// <summary>The longest a name can be. A test proves every pattern fits, using the longest word of each list.</summary>
    public const int MaxLength = 44;

    /// <summary>How often a pattern that allows it starts with "The".</summary>
    public const double ArticleChance = 0.35;

    /// <summary>The optional article at the start of a template.</summary>
    public const string OptionalArticle = "[The] ";

    /// <summary>The v1 patterns, four per kind, equally weighted until a few hundred names have been read.</summary>
    public static IReadOnlyList<NamePattern> Patterns { get; } =
    [
        new("F1", RealmKind.Field, "{Place} {Land}"),
        new("F2", RealmKind.Field, "[The] {Flavour} {Land}"),
        new("F3", RealmKind.Field, "{Place}, {Land} of {Essence}"),
        new("F4", RealmKind.Field, "{RealmFlavour} {Flavour} {Land}"),
        new("D1", RealmKind.Dungeon, "[The] {Flavour} {Deep} of {Place}"),
        new("D2", RealmKind.Dungeon, "{Place} {Deep}"),
        new("D3", RealmKind.Dungeon, "[The] {Flavour} {Deep} of {Essence}"),
        new("D4", RealmKind.Dungeon, "{RealmFlavour} {Flavour} {Deep}"),
        new("C1", RealmKind.FieldWithDungeon, "{Place} and the {Flavour} {Deep}"),
        new("C2", RealmKind.FieldWithDungeon, "{Flavour} {Deep} Beneath {Place}"),
        new("C3", RealmKind.FieldWithDungeon, "{Place} and the {Deep} of {Essence}"),
        new("C4", RealmKind.FieldWithDungeon, "{RealmFlavour} {Flavour} {Land}"),
    ];

    /// <summary>
    /// The name for a new map, or null while its biome has no words yet (the caller keeps the old name made from the
    /// components). Several mob types: the name stream picks one. A mob type with no words uses the neutral ones.
    /// </summary>
    public static string? NameFor(ulong seed, Biome biome, RealmKind kind, IReadOnlyList<string> mobTags)
    {
        ArgumentNullException.ThrowIfNull(mobTags);
        if (!RealmNameWords.Biomes.TryGetValue(biome, out var words))
        {
            return null;
        }

        var random = new SeededRandom(seed).Fork("name");
        var pattern = random.PickWeighted(PatternsFor(kind), p => p.Weight);
        var flavours = FlavourWordsFor(PickTag(random, mobTags));

        var template = pattern.Template;
        var withArticle = false;
        if (template.StartsWith(OptionalArticle, StringComparison.Ordinal))
        {
            template = template[OptionalArticle.Length..];
            withArticle = random.Chance(ArticleChance);
        }

        // Slots fill left to right, so the draws (and the name) are the same every time.
        var name = Slot().Replace(template, slot => slot.Groups[1].Value switch
        {
            "Place" => PlaceName(random, words),
            "Land" => random.Pick(words.Lands),
            "Flavour" => random.Pick(flavours),
            "Deep" => random.Pick(RealmNameWords.Deeps),
            "Essence" => random.Pick(RealmNameWords.Essences),
            "RealmFlavour" => random.Pick(RealmNameWords.RealmFlavours),
            var unknown => throw new InvalidOperationException($"Pattern {pattern.Id} has an unknown slot {{{unknown}}}."),
        });

        return withArticle ? "The " + name : name;
    }

    /// <summary>A mob type's flavour words, or the neutral ones when it has none.</summary>
    public static IReadOnlyList<string> FlavourWordsFor(string? mobTag) =>
        mobTag is not null && RealmNameWords.Flavours.TryGetValue(mobTag, out var words) ? words : RealmNameWords.Flavours[RealmNameWords.Neutral];

    /// <summary>
    /// A place name: <paramref name="start"/> and <paramref name="end"/> as one word ("Aldermere"). When the join would
    /// put three letters in a row, a hyphen keeps both parts readable ("Moss-shade"), as English does with "shell-less".
    /// </summary>
    public static string JoinPlace(string start, string end)
    {
        ArgumentNullException.ThrowIfNull(start);
        ArgumentNullException.ThrowIfNull(end);
        var joined = start + end;
        return TripleLetter().IsMatch(joined) ? $"{start}-{end}" : joined;
    }

    [GeneratedRegex(@"\{(\w+)\}", RegexOptions.CultureInvariant)]
    public static partial Regex Slot();

    [GeneratedRegex(@"(\p{L})\1\1", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase)]
    public static partial Regex TripleLetter();

    private static List<NamePattern> PatternsFor(RealmKind kind) => [.. Patterns.Where(p => p.Kind == kind)];

    private static string? PickTag(SeededRandom random, IReadOnlyList<string> mobTags)
    {
        var tags = mobTags.Select(t => t.Trim().ToLowerInvariant()).Where(t => t.Length > 0).Distinct().ToList();
        return tags.Count == 0 ? null : random.Pick(tags);
    }

    private static string PlaceName(SeededRandom random, BiomeWords words) =>
        JoinPlace(random.Pick(words.PlaceStarts), random.Pick(words.PlaceEnds));
}
