using RealmWeaver.Generation.Content;
using RealmWeaver.Generation.Export;
using RealmWeaver.Generation.Model;

namespace RealmWeaver.Generation.Tests;

public class SettlementRuleTests
{
    private static readonly RealmKind[] Kinds = [RealmKind.Field, RealmKind.Dungeon, RealmKind.FieldWithDungeon];

    private static GenerationRequest Request(ulong seed, RealmKind kind, SettlementRule rule) => new()
    {
        Seed = seed,
        Kind = kind,
        Biome = Biome.Plains,
        Width = 40,
        Height = 30,
        FloorCount = kind == RealmKind.Field ? 1 : 3,
        EventCount = kind == RealmKind.Dungeon ? null : 6,
        Settlements = rule,
    };

    private static bool HasSettlement(RealmArea area) => area.Events.Any(e => e.Category == EventCategory.Settlement);

    public static TheoryData<RealmKind> AllKinds() => [.. Kinds];

    [Theory]
    [MemberData(nameof(AllKinds))]
    public void None_leaves_settlements_out_of_every_area(RealmKind kind)
    {
        for (ulong seed = 1; seed <= 40; seed++)
        {
            var realm = RealmGenerator.Generate(Request(seed * 7919, kind, SettlementRule.None));
            Assert.DoesNotContain(realm.Areas, HasSettlement);
        }
    }

    [Theory]
    [MemberData(nameof(AllKinds))]
    public void Anywhere_puts_at_least_one_settlement_in_the_realm(RealmKind kind)
    {
        var areasUsed = new HashSet<string>(StringComparer.Ordinal);
        for (ulong seed = 1; seed <= 40; seed++)
        {
            var realm = RealmGenerator.Generate(Request(seed * 7919, kind, SettlementRule.Anywhere));
            Assert.Contains(realm.Areas, HasSettlement);
            areasUsed.UnionWith(realm.Areas.Where(HasSettlement).Select(a => a.Id));
        }

        // Anywhere means anywhere: over many seeds, more than one area ends up holding it.
        if (kind != RealmKind.Field)
        {
            Assert.True(areasUsed.Count > 1, $"Only {string.Join(", ", areasUsed)} held a settlement.");
        }
    }

    [Theory]
    [InlineData(RealmKind.Field)]
    [InlineData(RealmKind.FieldWithDungeon)]
    public void OnField_puts_at_least_one_settlement_on_the_field(RealmKind kind)
    {
        for (ulong seed = 1; seed <= 40; seed++)
        {
            var realm = RealmGenerator.Generate(Request(seed * 7919, kind, SettlementRule.OnField));
            Assert.True(HasSettlement(realm.Areas.Single(a => a.Kind == AreaKind.Field)), $"Seed {seed * 7919} has no settlement on its field.");
        }
    }

    [Fact]
    public void OnField_in_a_dungeon_only_realm_still_guarantees_one_on_a_floor()
    {
        var realm = RealmGenerator.Generate(Request(11, RealmKind.Dungeon, SettlementRule.OnField));
        Assert.Contains(realm.Areas, HasSettlement);
    }

    [Fact]
    public void A_guarantee_is_deterministic()
    {
        var request = Request(4242, RealmKind.FieldWithDungeon, SettlementRule.Anywhere);
        Assert.Equal(RealmJson.Serialize(RealmGenerator.Generate(request)), RealmJson.Serialize(RealmGenerator.Generate(request)));
    }
}
