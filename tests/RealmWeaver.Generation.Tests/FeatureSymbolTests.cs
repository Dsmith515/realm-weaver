using System.Globalization;
using System.Text.RegularExpressions;
using System.Xml.Linq;
using RealmWeaver.Generation.Content;
using RealmWeaver.Generation.Export;
using RealmWeaver.Generation.Model;

namespace RealmWeaver.Generation.Tests;

/// <summary>The map's markers, event labels and legend: every one can be found and read.</summary>
public class FeatureSymbolTests
{
    private const int Tile = 20;
    private static readonly XNamespace Ns = "http://www.w3.org/2000/svg";

    [Fact]
    public void Event_labels_clear_every_marker_and_stay_in_their_box()
    {
        var moved = 0;
        foreach (var (area, svg) in Maps())
        {
            var layer = Group(svg, "event-labels");
            Assert.Equal(area.Events.Select(e => e.Id), layer.Elements(Ns + "text").Select(t => t.Value));

            var markers = area.Features.Select(f => f.Position).ToList();
            if (area.Spawn is { } spawn) markers.Add(spawn);
            foreach (var (e, text) in area.Events.Zip(layer.Elements(Ns + "text")))
            {
                var box = e.Footprint;
                var x = Number(text, "x");
                var y = Number(text, "y") - 4; // the baseline sits 4px below the label's middle
                var middle = (box.Y * Tile) + (box.Height * Tile / 2);
                Assert.InRange(y, box.Y * Tile, (box.Y + box.Height) * Tile);
                if (y != middle) moved++;

                // Only a one-row box may leave its label on a marker.
                if (box.Height >= 2 && markers.Count(m => Inside(box, m)) == 1)
                {
                    Assert.DoesNotContain(markers, m => Math.Abs((m.X * Tile) + 10 - x) < 8 && Math.Abs((m.Y * Tile) + 10 - y) < 13); // half a badge and half a label
                }
            }
        }

        Assert.True(moved > 0, "no label had to move, so this test proved nothing");
    }

    [Fact]
    public void A_dungeon_entrance_does_not_hide_its_events_label()
    {
        var checkedHosts = 0;
        foreach (var (area, svg) in Maps().Where(m => m.Area.Kind == AreaKind.Field))
        {
            var entrance = area.Features.Single(f => f.Kind == FeatureKind.DungeonEntrance).Position;
            var host = area.Events.Single(e => e.Footprint.Center == entrance && e.Category == EventCategory.Structure);
            var label = Group(svg, "event-labels").Elements(Ns + "text").Single(t => t.Value == host.Id);
            Assert.True(Math.Abs(Number(label, "y") - 4 - ((entrance.Y * Tile) + 10)) >= 13, $"{host.Id} is still under its entrance");
            checkedHosts++;
        }

        Assert.True(checkedHosts > 0);
    }

    [Theory]
    [InlineData(2, 4, 110)] // Codex's case: a cave mouth on V5-X6 with its entrance on W5, so the label takes row 6
    [InlineData(2, 5, 90)]
    [InlineData(3, 5, 90)]
    [InlineData(4, 5, 130)]
    public void A_label_takes_the_nearest_clear_row(int height, int markerRow, int expectedMiddle)
    {
        var realm = RealmGenerator.Generate(new GenerationRequest { Seed = 3, Width = 40, Height = 40, EventCount = 5, Biome = Biome.Swamp, MobTags = ["beast"] });
        var area = realm.Areas[0];
        var e = area.Events[0] with { Footprint = new Grid.GridRect(21, 4, 3, height) };
        var entrance = new PlacedFeature("X1", FeatureKind.DungeonEntrance, new Grid.GridPoint(22, markerRow), "Way down");
        realm = realm with { Areas = [area with { Spawn = null, Events = [e], Features = [entrance] }] };

        var label = Group(XDocument.Parse(SvgExporter.Render(realm)), "event-labels").Elements(Ns + "text").Single();

        Assert.Equal(expectedMiddle, Number(label, "y") - 4);
    }

    [Fact]
    public void Event_labels_are_drawn_after_every_marker()
    {
        foreach (var (_, svg) in Maps())
        {
            var groups = svg.Descendants(Ns + "g").ToList();
            var labels = groups.IndexOf(Group(svg, "event-labels"));
            Assert.True(groups.FindLastIndex(g => g.Attribute("data-feature-id") is not null) < labels);
        }
    }

    [Fact]
    public void On_a_floor_the_spawn_shares_the_way_ins_badge()
    {
        foreach (var (area, svg) in Maps().Where(m => m.Area.Kind != AreaKind.Field))
        {
            var spawn = Group(svg, "spawn");
            var wayIn = area.Features.Single(f => f.Position == area.Spawn);
            Assert.Contains(wayIn.Kind, new[] { FeatureKind.DungeonEntrance, FeatureKind.StairsUp });

            // Its own box covers the same tile (so highlighting either shows the same place) without hiding the stairs.
            var box = spawn.Element(Ns + "rect")!;
            var stairs = svg.Descendants(Ns + "g").Single(g => (string?)g.Attribute("data-feature-id") == wayIn.Id).Element(Ns + "rect")!;
            Assert.Equal((string?)stairs.Attribute("x"), (string?)box.Attribute("x"));
            Assert.Equal((string?)stairs.Attribute("y"), (string?)box.Attribute("y"));
            Assert.Equal("none", (string?)box.Attribute("fill"));
            Assert.Single(spawn.Elements(Ns + "circle"));
        }
    }

    [Fact]
    public void The_entrance_points_down_on_the_field_and_up_on_a_floor()
    {
        var field = FeatureSymbols.For(FeatureKind.DungeonEntrance, AreaKind.Field);
        var floor = FeatureSymbols.For(FeatureKind.DungeonEntrance, AreaKind.DungeonFloor);

        Assert.Equal(FeatureSymbols.For(FeatureKind.StairsDown, AreaKind.DungeonFloor).Path, field.Path);
        Assert.Equal(FeatureSymbols.For(FeatureKind.StairsUp, AreaKind.DungeonFloor).Path, floor.Path);
        Assert.Equal(field.Color, floor.Color);
    }

    [Fact]
    public void The_legend_names_features_in_plain_words()
    {
        foreach (var (area, svg) in Maps())
        {
            var legend = Group(svg, "legend").Elements(Ns + "text").Select(t => t.Value).ToList();
            Assert.All(area.Features, f => Assert.Contains(legend, l => l.StartsWith($"{f.Id} {FeatureSymbols.For(f.Kind, area.Kind).Name} ({f.Location})", StringComparison.Ordinal)));
            Assert.DoesNotContain(legend, l => l.Contains("DungeonEntrance", StringComparison.Ordinal));
        }
    }

    [Theory]
    [InlineData(EventCategory.Encounter)]
    [InlineData(EventCategory.Settlement)]
    [InlineData(EventCategory.Social)]
    [InlineData(EventCategory.Landmark)]
    [InlineData(EventCategory.Hazard)]
    [InlineData(EventCategory.Structure)]
    public void Legend_colours_are_readable_on_the_paper(EventCategory category)
    {
        var contrast = Contrast(SvgExporter.CategoryTextColor(category), "#fbf8f1");
        Assert.True(contrast >= 4.5, $"{category} is {contrast:0.00}:1");
    }

    [Fact]
    public void The_app_can_recolour_the_paper_and_legend_and_downloads_stay_light()
    {
        foreach (var (area, svg) in Maps())
        {
            var paper = svg.Root!.Elements(Ns + "rect").Single(r => (string?)r.Attribute("id") == "paper");
            Assert.Equal("#fbf8f1", (string?)paper.Attribute("fill"));

            var legend = Group(svg, "legend");
            Assert.Single(legend.Elements(Ns + "text"), t => (string?)t.Attribute("class") == "legend-title");
            foreach (var e in area.Events)
            {
                var id = legend.Descendants(Ns + "tspan").Single(t => t.Value == e.Id);
                Assert.Equal(SvgExporter.CategoryClass(e.Category), (string?)id.Attribute("class"));
                Assert.Equal(SvgExporter.CategoryTextColor(e.Category), (string?)id.Attribute("fill"));
            }
        }
    }

    [Fact]
    public void The_app_colours_every_event_category()
    {
        var css = File.ReadAllText(Path.Combine(RepositoryRoot(), "src", "frontend", "src", "pages.css"));
        Assert.All(Enum.GetValues<EventCategory>(), c => Assert.Contains($".{SvgExporter.CategoryClass(c)} {{", css, StringComparison.Ordinal));
    }

    [Fact]
    public void The_key_draws_the_same_symbols_as_the_map()
    {
        var expected = Enum.GetValues<FeatureKind>()
            .Select(kind => (Key: char.ToLowerInvariant(kind.ToString()[0]) + kind.ToString()[1..], Symbol: FeatureSymbols.For(kind, AreaKind.Field)))
            .Append(("dungeonEntranceUp", FeatureSymbols.For(FeatureKind.DungeonEntrance, AreaKind.DungeonFloor)))
            .Append(("spawn", FeatureSymbols.Spawn))
            .Select(s => $"{s.Item1}: {{ name: '{s.Item2.Name}', color: '{s.Item2.Color}', ink: '{s.Item2.Ink}', path: '{s.Item2.Path}' }},")
            .Order(StringComparer.Ordinal);

        var source = File.ReadAllLines(Path.Combine(RepositoryRoot(), "src", "frontend", "src", "realms", "featureSymbols.ts"));
        var actual = source.Select(l => l.Trim()).Where(l => Regex.IsMatch(l, @"^\w+: \{ name:")).Order(StringComparer.Ordinal);

        Assert.Equal(expected, actual);
    }

    /// <summary>Every area of a range of realms with a dungeon, drawn.</summary>
    private static IEnumerable<(RealmArea Area, XDocument Svg)> Maps()
    {
        for (var seed = 1UL; seed <= 12; seed++)
        {
            var realm = RealmGenerator.Generate(new GenerationRequest
            {
                Seed = seed,
                Kind = RealmKind.FieldWithDungeon,
                Width = 40,
                Height = 40,
                FloorCount = 2,
                EventCount = 10,
                Biome = Biome.Mountains,
                MobTags = ["beast"],
            });
            foreach (var area in realm.Areas)
            {
                yield return (area, XDocument.Parse(SvgExporter.Render(realm, area.Id)));
            }
        }
    }

    private static XElement Group(XDocument svg, string id) => svg.Descendants(Ns + "g").Single(g => (string?)g.Attribute("id") == id);

    private static double Number(XElement element, string attribute) => double.Parse((string)element.Attribute(attribute)!, CultureInfo.InvariantCulture);

    private static bool Inside(Grid.GridRect box, Grid.GridPoint p) => p.X >= box.X && p.X < box.X + box.Width && p.Y >= box.Y && p.Y < box.Y + box.Height;

    /// <summary>The WCAG contrast ratio between two #rrggbb colors.</summary>
    private static double Contrast(string a, string b)
    {
        var (x, y) = (Luminance(a), Luminance(b));
        return (Math.Max(x, y) + 0.05) / (Math.Min(x, y) + 0.05);
    }

    private static double Luminance(string hex)
    {
        double Channel(int start)
        {
            var c = int.Parse(hex.AsSpan(start, 2), NumberStyles.HexNumber, CultureInfo.InvariantCulture) / 255.0;
            return c <= 0.03928 ? c / 12.92 : Math.Pow((c + 0.055) / 1.055, 2.4);
        }

        return (0.2126 * Channel(1)) + (0.7152 * Channel(3)) + (0.0722 * Channel(5));
    }

    private static string RepositoryRoot()
    {
        var directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory is not null && !File.Exists(Path.Combine(directory.FullName, "RealmWeaver.slnx")))
        {
            directory = directory.Parent;
        }

        return directory?.FullName ?? throw new InvalidOperationException("Couldn't find the repository root (RealmWeaver.slnx).");
    }
}
