using RealmWeaver.Generation.Content;
using RealmWeaver.Generation.Model;
using RealmWeaver.Generation.Naming;

namespace RealmWeaver.Generation.Tests;

/// <summary>
/// The realm name picker and its word lists. When you add a biome's or a mob type's words to RealmNameWords, remove it
/// from <see cref="BiomesStillToCome"/> or <see cref="MobTypesStillToCome"/> below.
/// </summary>
public class RealmNameTests
{
    /// <summary>Biomes whose words aren't in RealmNameWords yet. Their maps keep the old name made from the components.</summary>
    private static readonly Biome[] BiomesStillToCome =
        [Biome.Plains, Biome.Desert, Biome.Tundra, Biome.Swamp, Biome.Volcanic, Biome.Mountains, Biome.Coast];

    /// <summary>Mob types whose flavour words aren't in RealmNameWords yet. Until then they use the neutral words.</summary>
    private static readonly string[] MobTypesStillToCome =
        ["bandit", "construct", "dragonkin", "elemental", "fey", "goblinoid", "humanoid", "insect", "plant", "undead"];

    private static readonly RealmKind[] Kinds = Enum.GetValues<RealmKind>();

    [Fact]
    public void The_same_seed_and_inputs_always_give_the_same_name()
    {
        foreach (var kind in Kinds)
        {
            for (ulong seed = 0; seed < 200; seed++)
            {
                Assert.Equal(
                    RealmNamer.NameFor(seed, Biome.Forest, kind, ["beast", "undead"]),
                    RealmNamer.NameFor(seed, Biome.Forest, kind, ["beast", "undead"]));
            }
        }
    }

    [Fact]
    public void Different_seeds_give_varied_names()
    {
        foreach (var kind in Kinds)
        {
            var names = Enumerable.Range(0, 100).Select(seed => RealmNamer.NameFor((ulong)seed, Biome.Forest, kind, ["beast"])).ToHashSet();
            Assert.True(names.Count >= 90, $"{kind}: only {names.Count} different names from 100 seeds.");
        }
    }

    [Fact]
    public void A_biome_with_no_words_yet_gets_no_name_so_its_map_keeps_the_old_one()
    {
        foreach (var biome in BiomesStillToCome)
        {
            Assert.Null(RealmNamer.NameFor(42, biome, RealmKind.Field, []));
        }
    }

    [Fact]
    public void Every_biome_has_words_or_is_still_to_come()
    {
        foreach (var biome in Enum.GetValues<Biome>())
        {
            var hasWords = RealmNameWords.Biomes.ContainsKey(biome);
            var stillToCome = BiomesStillToCome.Contains(biome);
            Assert.True(hasWords != stillToCome, hasWords
                ? $"{biome} has words now: remove it from BiomesStillToCome in RealmNameTests."
                : $"{biome} has no words: add them to RealmNameWords.Biomes.");
        }
    }

    [Fact]
    public void Every_mob_type_in_the_content_has_flavour_words_or_is_still_to_come()
    {
        var mobTypes = StaticContentCatalog.Default.MobArchetypes.SelectMany(m => m.Tags).Distinct();
        foreach (var mobType in mobTypes)
        {
            var hasWords = RealmNameWords.Flavours.ContainsKey(mobType);
            var stillToCome = MobTypesStillToCome.Contains(mobType);
            Assert.True(hasWords != stillToCome, hasWords
                ? $"\"{mobType}\" has words now: remove it from MobTypesStillToCome in RealmNameTests."
                : $"\"{mobType}\" has no flavour words: add them to RealmNameWords.Flavours.");
        }
    }

    [Fact]
    public void A_mob_type_with_no_words_uses_the_neutral_ones()
    {
        var neutral = RealmNameWords.Flavours[RealmNameWords.Neutral];
        Assert.Same(neutral, RealmNamer.FlavourWordsFor("not-a-mob-type"));
        Assert.Same(neutral, RealmNamer.FlavourWordsFor(null));
        Assert.Same(RealmNameWords.Flavours["beast"], RealmNamer.FlavourWordsFor("beast"));
    }

    [Fact]
    public void Every_list_has_words()
    {
        foreach (var (biome, words) in RealmNameWords.Biomes)
        {
            Assert.True(words.PlaceStarts.Count > 0 && words.PlaceEnds.Count > 0 && words.Lands.Count > 0, $"{biome} has an empty list.");
        }

        Assert.All(RealmNameWords.Flavours, pair => Assert.NotEmpty(pair.Value));
        Assert.NotEmpty(RealmNameWords.Deeps);
        Assert.NotEmpty(RealmNameWords.Essences);
        Assert.NotEmpty(RealmNameWords.RealmFlavours);
    }

    [Fact]
    public void No_word_is_in_two_lists_counting_plurals_and_y_endings()
    {
        var seen = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var (list, word) in AllWords())
        {
            var key = Stem(word);
            Assert.False(seen.TryGetValue(key, out var first), $"\"{word}\" in {list} clashes with a word in {first}.");
            seen[key] = list;
        }

        // Thorn and Thorny, Secret and Secrets: drop a final "s" or "y" before comparing.
        static string Stem(string word)
        {
            var lower = word.ToLowerInvariant();
            return lower.Length > 3 && (lower.EndsWith('s') || lower.EndsWith('y')) ? lower[..^1] : lower;
        }
    }

    [Fact]
    public void No_name_can_be_longer_than_the_limit()
    {
        var longest = (IEnumerable<string> words) => words.Max(w => w.Length);
        var flavour = longest(RealmNameWords.Flavours.Values.SelectMany(w => w));

        foreach (var (biome, words) in RealmNameWords.Biomes)
        {
            var place = words.PlaceStarts.Max(start => words.PlaceEnds.Max(end => RealmNamer.JoinPlace(start, end).Length));
            foreach (var pattern in RealmNamer.Patterns)
            {
                var length = RealmNamer.Slot().Replace(pattern.Template.Replace(RealmNamer.OptionalArticle, "The ", StringComparison.Ordinal), slot => new string('x', slot.Groups[1].Value switch
                {
                    "Place" => place,
                    "Land" => longest(words.Lands),
                    "Flavour" => flavour,
                    "Deep" => longest(RealmNameWords.Deeps),
                    "Essence" => longest(RealmNameWords.Essences),
                    "RealmFlavour" => longest(RealmNameWords.RealmFlavours),
                    var unknown => throw new InvalidOperationException(unknown),
                })).Length;

                Assert.True(length <= RealmNamer.MaxLength, $"{pattern.Id} can be {length} characters in {biome}, over {RealmNamer.MaxLength}.");
            }
        }
    }

    [Fact]
    public void Every_pattern_uses_known_slots_and_puts_the_article_first()
    {
        string[] slots = ["Place", "Land", "Flavour", "Deep", "Essence", "RealmFlavour"];
        foreach (var pattern in RealmNamer.Patterns)
        {
            Assert.All(RealmNamer.Slot().Matches(pattern.Template), slot => Assert.Contains(slot.Groups[1].Value, slots));
            Assert.True(pattern.Weight > 0, $"{pattern.Id} has no weight.");
            var article = pattern.Template.IndexOf("[The]", StringComparison.Ordinal);
            Assert.True(article <= 0, $"{pattern.Id} has [The] somewhere other than the start.");
        }

        Assert.All(Kinds, kind => Assert.Contains(RealmNamer.Patterns, p => p.Kind == kind));
    }

    [Fact]
    public void At_most_one_name_in_six_starts_with_The()
    {
        var names = Kinds.SelectMany(kind => Enumerable.Range(0, 1000)
            .Select(seed => RealmNamer.NameFor((ulong)seed, Biome.Forest, kind, ["beast"])!)).ToList();

        var share = names.Count(n => n.StartsWith("The ", StringComparison.Ordinal)) / (double)names.Count;
        Assert.InRange(share, 0.01, 1 / 6.0);
    }

    [Theory]
    [InlineData("Alder", "mere", "Aldermere")]
    [InlineData("Willow", "wood", "Willowwood")]
    [InlineData("Moss", "shade", "Moss-shade")]
    [InlineData("Cypress", "slough", "Cypress-slough")]
    public void A_place_is_one_word_with_a_hyphen_only_where_three_letters_would_meet(string start, string end, string place)
    {
        Assert.Equal(place, RealmNamer.JoinPlace(start, end));
    }

    [Fact]
    public void Names_use_the_words_for_their_biome_and_mob_type()
    {
        var forest = RealmNameWords.Biomes[Biome.Forest];
        var names = Enumerable.Range(0, 300).Select(seed => RealmNamer.NameFor((ulong)seed, Biome.Forest, RealmKind.Field, ["beast"])!).ToList();

        Assert.All(names, name => Assert.Contains(forest.Lands, land => name.Contains(land, StringComparison.Ordinal)));
        Assert.Contains(names, name => RealmNameWords.Flavours["beast"].Any(word => name.Contains(word, StringComparison.Ordinal)));
        Assert.DoesNotContain(names, name => RealmNameWords.Flavours[RealmNameWords.Neutral].Any(word => name.Contains(word, StringComparison.Ordinal)));
    }

    private static IEnumerable<(string List, string Word)> AllWords()
    {
        foreach (var (biome, words) in RealmNameWords.Biomes)
        {
            foreach (var word in words.PlaceStarts)
            {
                yield return ($"{biome} place starts", word);
            }

            foreach (var word in words.PlaceEnds)
            {
                yield return ($"{biome} place ends", word);
            }

            foreach (var word in words.Lands)
            {
                yield return ($"{biome} lands", word);
            }
        }

        foreach (var (mobType, words) in RealmNameWords.Flavours)
        {
            foreach (var word in words)
            {
                yield return ($"{mobType} flavours", word);
            }
        }

        foreach (var word in RealmNameWords.Deeps)
        {
            yield return ("deeps", word);
        }

        foreach (var word in RealmNameWords.Essences)
        {
            yield return ("essences", word);
        }

        foreach (var word in RealmNameWords.RealmFlavours)
        {
            yield return ("realm flavours", word);
        }
    }
}
