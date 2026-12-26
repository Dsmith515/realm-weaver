using RealmWeaver.Generation.Export;
using RealmWeaver.Generation.Model;

namespace RealmWeaver.Generation.Tests;

public class RealmDigestTests
{
    private static RealmDocument Realm(ulong seed) => RealmGenerator.Generate(new GenerationRequest
    {
        Seed = seed,
        Kind = RealmKind.FieldWithDungeon,
        FloorCount = 2,
        Biome = Biome.Forest,
        MobTags = ["beast", "bandit"],
        Difficulty = 4,
        Width = 50,
        Height = 40,
    });

    [Theory]
    [InlineData(1UL)]
    [InlineData(42UL)]
    [InlineData(9001UL)]
    public void Mob_totals_add_up_to_every_mob_in_every_area(ulong seed)
    {
        var realm = Realm(seed);

        var digest = RealmDigest.From(realm);

        var expected = realm.Areas.SelectMany(a => a.Events).SelectMany(e => e.Mobs).Sum(m => m.Count);
        Assert.Equal(expected, digest.Mobs.Sum(m => m.Count));
        Assert.Equal(digest.Mobs.Count, digest.Mobs.Select(m => m.ArchetypeId).Distinct().Count());
        Assert.Equal(digest.Mobs.OrderByDescending(m => m.Count).Select(m => m.Count), digest.Mobs.Select(m => m.Count));
    }

    [Theory]
    [InlineData(1UL)]
    [InlineData(42UL)]
    [InlineData(9001UL)]
    public void Every_mob_is_placed_in_its_event_and_the_placements_add_up(ulong seed)
    {
        var realm = Realm(seed);

        var digest = RealmDigest.From(realm);

        Assert.All(digest.Mobs, m => Assert.Equal(m.Count, m.Placements.Sum(p => p.Count)));
        foreach (var (mob, placement) in digest.Mobs.SelectMany(m => m.Placements.Select(p => (m, p))))
        {
            var area = realm.Areas.Single(a => a.Id == placement.AreaId);
            var e = area.Events.Single(e => e.Id == placement.EventId);
            Assert.Equal((area.Kind, area.FloorNumber, e.Name, e.Location), (placement.AreaKind, placement.FloorNumber, placement.EventName, placement.Location));
            Assert.Equal(e.Mobs.Where(m => m.ArchetypeId == mob.ArchetypeId).Sum(m => m.Count), placement.Count);
        }
    }

    [Fact]
    public void Two_groups_of_the_same_mob_in_one_event_are_one_placement()
    {
        var realm = Realm(1);
        var area = realm.Areas[0];
        var e = area.Events.First(e => e.Mobs.Count > 0);
        var mob = e.Mobs[0];
        var doubled = realm with { Areas = [area with { Events = [e with { Mobs = [mob with { Count = 2 }, mob with { Count = 3 }] }] }] };

        var tally = Assert.Single(RealmDigest.From(doubled).Mobs);

        Assert.Equal(5, tally.Count);
        Assert.Equal(5, Assert.Single(tally.Placements).Count);
    }

    [Theory]
    [InlineData(1UL)]
    [InlineData(42UL)]
    public void Loot_lists_every_chest_and_vault_and_resources_list_every_node(ulong seed)
    {
        var realm = Realm(seed);

        var digest = RealmDigest.From(realm);

        var chests = realm.Areas.Sum(a => a.Features.Count(f => f.Kind == FeatureKind.Chest));
        var vaults = realm.Areas.Sum(a => a.Events.Count(e => e.TemplateId == RealmDigest.TreasureVaultTemplateId));
        var nodes = realm.Areas.Sum(a => a.Events.Count(e => e.TemplateId == RealmDigest.ResourceNodeTemplateId));
        Assert.Equal(chests + vaults, digest.Loot.Count);
        Assert.Equal(nodes, digest.ResourceNodes.Count);
        Assert.All(digest.Loot.Concat(digest.ResourceNodes), e => Assert.False(string.IsNullOrEmpty(e.Location)));
    }

    [Fact]
    public void The_same_realm_always_gives_the_same_digest()
    {
        Assert.Equal(
            System.Text.Json.JsonSerializer.Serialize(RealmDigest.From(Realm(7))),
            System.Text.Json.JsonSerializer.Serialize(RealmDigest.From(Realm(7))));
    }
}
