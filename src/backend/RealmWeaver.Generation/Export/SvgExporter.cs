using System.Globalization;
using System.Text;
using RealmWeaver.Generation.Content;
using RealmWeaver.Generation.Grid;
using RealmWeaver.Generation.Model;

namespace RealmWeaver.Generation.Export;

/// <summary>
/// Renders one area of a realm as a bird's-eye SVG with grid labels, events and a legend. The player view draws only the
/// terrain, grid and a terrain key, so a player holding the map sees its shape without the GM's placements.
/// The colors suit light paper, for printing. The app recolors the paper, labels and legend to its theme through their
/// ids and classes (<c>#paper</c>, <c>#labels</c>, <c>#legend</c>, <c>.legend-title</c>, <c>.event-*</c>; see pages.css).
/// </summary>
public static class SvgExporter
{
    private const int Tile = 20;
    private const int LeftGutter = 32;
    private const int TopGutter = 22;
    private const int LegendLine = 16;

    /// <summary>
    /// A generous average width (px) of one character of the legend's 12px text. The SVG is made at least as wide as its
    /// longest legend line by this measure, so a small map's legend isn't cut off at the map's edge.
    /// </summary>
    private const double LegendCharWidth = 7.2;

    /// <summary>The map's background, which event labels also use for their halo.</summary>
    private const string Paper = "#fbf8f1";

    /// <summary>Half the side (px) of a marker's square badge.</summary>
    private const int MarkerHalf = 8;

    /// <summary>The radius (px) of the small portal on a marker's top-right corner, when the party arrives there.</summary>
    private const double PipRadius = 6.5;

    public static string Render(RealmDocument realm, string? areaId = null, RenderOptions? options = null)
    {
        ArgumentNullException.ThrowIfNull(realm);
        options ??= RenderOptions.Default;
        realm = options.Apply(realm);
        var area = areaId is null ? realm.Areas[0] : realm.Areas.Single(a => a.Id == areaId);
        var gm = options.View == RenderView.Gm;

        var mapWidth = area.Width * Tile;
        var mapHeight = area.Height * Tile;
        var legendTop = TopGutter + mapHeight + 24;
        var terrains = area.TerrainRows.SelectMany(r => r).Distinct().Select(TerrainInfo.FromCode).OrderBy(t => t.Terrain).ToList();
        var materials = area.Rooms.Select(r => r.Material).Distinct().Order().Select(DungeonMaterials.Of).ToList();
        var legendLines = gm
            ? 2 + terrains.Count + materials.Count + area.Events.Count + area.Events.Sum(e => e.Structures.Count) + area.Features.Count + 4
            : 2 + terrains.Count + 1;
        var totalHeight = legendTop + (legendLines * LegendLine) + 16;

        // The legend is written first, so the SVG can be made wide enough for its longest line.
        var legend = new StringBuilder();
        var widest = RenderLegend(legend, realm, area, terrains, materials, legendTop, gm);
        var totalWidth = Math.Max(LeftGutter + mapWidth + 16, widest + 16);

        var svg = new StringBuilder();
        Append(svg, $"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"{totalWidth}\" height=\"{totalHeight}\" viewBox=\"0 0 {totalWidth} {totalHeight}\" font-family=\"Segoe UI, Roboto, sans-serif\">");
        Append(svg, $"<title>{Escape(area.Name)}{(gm ? $" - seed {realm.Seed}" : "")}</title>");
        Append(svg, $"<rect id=\"paper\" width=\"{totalWidth}\" height=\"{totalHeight}\" fill=\"{Paper}\"/>");

        // Terrain
        Append(svg, $"<g id=\"terrain\" transform=\"translate({LeftGutter},{TopGutter})\" shape-rendering=\"crispEdges\">");
        for (var y = 0; y < area.Height; y++)
        {
            var row = area.TerrainRows[y];
            var x = 0;
            while (x < area.Width)
            {
                // Merge runs of the same terrain into one rect to keep the file small.
                var start = x;
                while (x < area.Width && row[x] == row[start])
                {
                    x++;
                }

                var color = TerrainInfo.FromCode(row[start]).Color;
                Append(svg, $"<rect x=\"{start * Tile}\" y=\"{y * Tile}\" width=\"{(x - start) * Tile}\" height=\"{Tile}\" fill=\"{color}\"/>");
            }
        }

        // Grid lines
        AppendRaw(svg, "<g stroke=\"#000\" stroke-opacity=\"0.15\" stroke-width=\"1\">");
        for (var x = 0; x <= area.Width; x++)
        {
            Append(svg, $"<line x1=\"{x * Tile}\" y1=\"0\" x2=\"{x * Tile}\" y2=\"{mapHeight}\"/>");
        }

        for (var y = 0; y <= area.Height; y++)
        {
            Append(svg, $"<line x1=\"0\" y1=\"{y * Tile}\" x2=\"{mapWidth}\" y2=\"{y * Tile}\"/>");
        }

        AppendRaw(svg, "</g></g>");

        // Coordinate labels
        AppendRaw(svg, "<g id=\"labels\" font-size=\"9\" fill=\"#444\" text-anchor=\"middle\">");
        for (var x = 0; x < area.Width; x++)
        {
            Append(svg, $"<text x=\"{LeftGutter + (x * Tile) + (Tile / 2)}\" y=\"{TopGutter - 7}\">{TileLabels.Column(x)}</text>");
        }

        for (var y = 0; y < area.Height; y++)
        {
            Append(svg, $"<text x=\"{LeftGutter / 2}\" y=\"{TopGutter + (y * Tile) + 13}\">{TileLabels.Row(y)}</text>");
        }

        AppendRaw(svg, "</g>");

        if (!gm)
        {
            svg.Append(legend);
            AppendRaw(svg, "</svg>");
            return svg.ToString();
        }

        // Dungeon rooms: outlined in their material's color; transition rooms are dashed.
        if (area.Rooms.Count > 0)
        {
            Append(svg, $"<g id=\"rooms\" transform=\"translate({LeftGutter},{TopGutter})\" fill=\"none\">");
            foreach (var room in area.Rooms)
            {
                var b = room.Bounds;
                var color = DungeonMaterials.Of(room.Material).Color;
                var dash = room.IsTransition ? " stroke-dasharray=\"5 3\"" : "";
                var kind = room.IsTransition ? $" (transition from {DungeonMaterials.Of(room.TransitionFrom!.Value).Name})" : "";
                Append(svg, $"<g data-room-id=\"{room.Id}\" data-material=\"{room.Material}\"><title>{room.Id} {Escape(DungeonMaterials.Of(room.Material).Name)}{Escape(kind)}</title>");
                Append(svg, $"<rect x=\"{b.X * Tile}\" y=\"{b.Y * Tile}\" width=\"{b.Width * Tile}\" height=\"{b.Height * Tile}\" stroke=\"{color}\" stroke-width=\"2\"{dash}/>");
                Append(svg, $"<text x=\"{(b.X * Tile) + 2}\" y=\"{(b.Y * Tile) + 9}\" font-size=\"8\" fill=\"#fff\" stroke=\"#000\" stroke-width=\"0.3\">{room.Id}</text></g>");
            }

            AppendRaw(svg, "</g>");
        }

        // Events
        Append(svg, $"<g id=\"events\" transform=\"translate({LeftGutter},{TopGutter})\">");
        foreach (var e in area.Events)
        {
            var r = e.Footprint;
            var color = CategoryColor(e.Category);
            Append(svg, $"<g data-event-id=\"{e.Id}\" data-template=\"{Escape(e.TemplateId)}\">");
            Append(svg, $"<title>{e.Id} {Escape(e.Name)} ({e.Location})</title>");
            Append(svg, $"<rect x=\"{(r.X * Tile) + 1}\" y=\"{(r.Y * Tile) + 1}\" width=\"{(r.Width * Tile) - 2}\" height=\"{(r.Height * Tile) - 2}\" rx=\"3\" fill=\"{color}\" fill-opacity=\"0.35\" stroke=\"{color}\" stroke-width=\"2\"/>");
            foreach (var b in e.Structures)
            {
                var f = b.Footprint;
                var ruined = b.Ruined ? " stroke-dasharray=\"3 2\" fill-opacity=\"0.45\"" : "";
                Append(svg, $"<g data-structure-id=\"{b.Id}\" data-template=\"{Escape(b.TemplateId)}\"><title>{b.Id} {Escape(b.Name)}{(b.Ruined ? " (ruined)" : "")} ({b.Location})</title><rect x=\"{(f.X * Tile) + 3}\" y=\"{(f.Y * Tile) + 3}\" width=\"{(f.Width * Tile) - 6}\" height=\"{(f.Height * Tile) - 6}\" fill=\"#efe6d2\" stroke=\"#5b4636\" stroke-width=\"1.5\"{ruined}/><text x=\"{(f.X * Tile) + (f.Width * Tile / 2)}\" y=\"{(f.Y * Tile) + (f.Height * Tile / 2) + 3}\" font-size=\"8\" fill=\"#3b2f23\" text-anchor=\"middle\">{b.Id}</text></g>");
            }

            AppendRaw(svg, "</g>");
        }

        // On a dungeon floor the party arrives on the stairs, so the two share one badge: the stairs, with a small portal
        // on the corner.
        var arrival = area.Features.FirstOrDefault(f => f.Position == area.Spawn);
        if (area.Spawn is { } spawn && arrival is null)
        {
            Append(svg, $"<g id=\"spawn\" data-feature-id=\"S\"><title>Spawn ({spawn})</title>{Marker(FeatureSymbols.Spawn, Center(spawn))}</g>");
        }

        foreach (var f in area.Features)
        {
            var center = Center(f.Position);
            Append(svg, $"<g data-feature-id=\"{f.Id}\" data-kind=\"{f.Kind}\"><title>{f.Id} {Escape(f.Description)} ({f.Location})</title>{Marker(FeatureSymbols.For(f.Kind, area.Kind), center)}</g>");
            if (ReferenceEquals(f, arrival))
            {
                Append(svg, $"<g id=\"spawn\" data-feature-id=\"S\"><title>Spawn ({f.Location})</title>{ArrivalPip(center)}</g>");
            }
        }

        // Labels go above every marker, with a halo so they read on any tile. They ignore the pointer, so hovering one
        // still shows the title of what's under it.
        AppendRaw(svg, "<g id=\"event-labels\" font-size=\"10\" font-weight=\"700\" text-anchor=\"middle\" pointer-events=\"none\">");
        foreach (var e in area.Events)
        {
            var (x, y) = LabelCenter(e, area);
            Append(svg, $"<text data-event-label=\"{e.Id}\" x=\"{x}\" y=\"{y + 4}\" fill=\"#111\" stroke=\"{Paper}\" stroke-opacity=\".85\" stroke-width=\"3\" paint-order=\"stroke\">{e.Id}</text>");
        }

        AppendRaw(svg, "</g>");

        AppendRaw(svg, "</g>");

        svg.Append(legend);
        AppendRaw(svg, "</svg>");
        return svg.ToString();
    }

    /// <summary>Writes the legend group and returns the x (px) where its longest line ends.</summary>
    private static int RenderLegend(
        StringBuilder svg, RealmDocument realm, RealmArea area, List<TerrainInfo> terrains, List<DungeonMaterials> materials, int legendTop, bool gm)
    {
        var widest = 0.0;
        void Measure(int x, string text, double factor = 1) => widest = Math.Max(widest, x + (text.Length * LegendCharWidth * factor));

        // Legend
        var line = legendTop;
        AppendRaw(svg, "<g id=\"legend\" font-size=\"12\" fill=\"#222\">");
        var heading = gm ? $"{area.Name} - {area.Width}x{area.Height} - seed {realm.Seed} - threat {realm.Threat}" : $"{area.Name} - {area.Width}x{area.Height}";
        Measure(LeftGutter, heading, factor: 1.1); // bold
        Append(svg, $"<text x=\"{LeftGutter}\" y=\"{line}\" class=\"legend-title\" font-weight=\"700\">{Escape(heading)}</text>");
        line += LegendLine * 2;

        foreach (var t in terrains)
        {
            Measure(LeftGutter + 18, $"{t.Name}{(t.Passable ? "" : " (impassable)")}");
            Append(svg, $"<rect x=\"{LeftGutter}\" y=\"{line - 10}\" width=\"12\" height=\"12\" fill=\"{t.Color}\" stroke=\"#0003\"/><text x=\"{LeftGutter + 18}\" y=\"{line}\">{Escape(t.Name)}{(t.Passable ? "" : " (impassable)")}</text>");
            line += LegendLine;
        }

        if (!gm)
        {
            AppendRaw(svg, "</g>");
            return (int)Math.Ceiling(widest);
        }

        foreach (var m in materials)
        {
            Measure(LeftGutter + 18, $"{m.Name} rooms ({m.Style}){(materials.Count > 1 ? "; dashed outline = transition" : "")}");
            Append(svg, $"<rect x=\"{LeftGutter}\" y=\"{line - 10}\" width=\"12\" height=\"12\" fill=\"none\" stroke=\"{m.Color}\" stroke-width=\"2\"/><text x=\"{LeftGutter + 18}\" y=\"{line}\">{Escape(m.Name)} rooms ({m.Style}){(materials.Count > 1 ? "; dashed outline = transition" : "")}</text>");
            line += LegendLine;
        }

        if (area.Spawn is { } s)
        {
            Measure(LeftGutter + 18, $"Spawn point: {s}");
            Append(svg, $"{LegendSymbol(FeatureSymbols.Spawn, line)}<text x=\"{LeftGutter + 18}\" y=\"{line}\">Spawn point: {s}</text>");
            line += LegendLine;
        }

        foreach (var e in area.Events)
        {
            var mobs = e.Mobs.Count == 0 ? "" : " - " + string.Join(", ", e.Mobs.Select(m => $"{m.Count}x {m.Name}"));
            var population = e.Population is { } p ? $" [{p}]" : "";
            Measure(LeftGutter, $"{e.Id} {e.Name}{population} ({e.Location}){mobs}");
            Append(svg, $"<text x=\"{LeftGutter}\" y=\"{line}\"><tspan class=\"{CategoryClass(e.Category)}\" font-weight=\"700\" fill=\"{CategoryTextColor(e.Category)}\">{e.Id}</tspan> {Escape(e.Name)}{population} ({e.Location}){Escape(mobs)}</text>");
            line += LegendLine;
            foreach (var b in e.Structures)
            {
                Measure(LeftGutter + 24, $"{b.Id} {b.Name}{(b.Ruined ? " (ruined)" : "")} ({b.Location})");
                Append(svg, $"<text x=\"{LeftGutter + 24}\" y=\"{line}\">{b.Id} {Escape(b.Name)}{(b.Ruined ? " (ruined)" : "")} ({b.Location})</text>");
                line += LegendLine;
            }
        }

        foreach (var f in area.Features)
        {
            var symbol = FeatureSymbols.For(f.Kind, area.Kind);
            Measure(LeftGutter + 18, $"{f.Id} {symbol.Name} ({f.Location}) {f.Description}");
            Append(svg, $"{LegendSymbol(symbol, line)}<text x=\"{LeftGutter + 18}\" y=\"{line}\">{f.Id} {symbol.Name} ({f.Location}) {Escape(f.Description)}</text>");
            line += LegendLine;
        }

        AppendRaw(svg, "</g>");
        return (int)Math.Ceiling(widest);
    }

    public static string CategoryColor(EventCategory category) => category switch
    {
        EventCategory.Encounter => "#c0392b",
        EventCategory.Settlement => "#8e44ad",
        EventCategory.Social => "#2471a3",
        EventCategory.Landmark => "#b7950b",
        EventCategory.Hazard => "#d35400",
        EventCategory.Structure => "#34495e",
        _ => "#333333",
    };

    /// <summary>
    /// The category's color as legend text. Gold and orange are too faint to read on the light paper, so they're darkened
    /// here; the boxes on the map keep theirs.
    /// </summary>
    public static string CategoryTextColor(EventCategory category) => category switch
    {
        EventCategory.Landmark => "#7d6400",
        EventCategory.Hazard => "#a84300",
        _ => CategoryColor(category),
    };

    /// <summary>The class on a category's legend text, such as <c>event-encounter</c>.</summary>
    public static string CategoryClass(EventCategory category) => category switch
    {
        EventCategory.Encounter => "event-encounter",
        EventCategory.Settlement => "event-settlement",
        EventCategory.Social => "event-social",
        EventCategory.Landmark => "event-landmark",
        EventCategory.Hazard => "event-hazard",
        EventCategory.Structure => "event-structure",
        _ => "event-other",
    };

    private static (int X, int Y) Center(GridPoint tile) => ((tile.X * Tile) + (Tile / 2), (tile.Y * Tile) + (Tile / 2));

    private static string Marker(FeatureSymbol symbol, (int X, int Y) at) => string.Create(CultureInfo.InvariantCulture,
        $"<rect x=\"{at.X - MarkerHalf}\" y=\"{at.Y - MarkerHalf}\" width=\"{MarkerHalf * 2}\" height=\"{MarkerHalf * 2}\" rx=\"3\" fill=\"{symbol.Color}\" stroke=\"#111\"/>{Drawing(symbol, at.X - 6, at.Y - 6, 0.5, 2.6)}");

    /// <summary>
    /// The spawn's half of a shared badge. Its invisible box covers the whole marker, so highlighting the spawn outlines
    /// the same place as highlighting the stairs.
    /// </summary>
    private static string ArrivalPip((int X, int Y) at)
    {
        var (x, y) = (at.X + MarkerHalf, at.Y - MarkerHalf);
        return string.Create(CultureInfo.InvariantCulture,
            $"<rect x=\"{at.X - MarkerHalf}\" y=\"{at.Y - MarkerHalf}\" width=\"{MarkerHalf * 2}\" height=\"{MarkerHalf * 2}\" rx=\"3\" fill=\"none\" stroke=\"none\"/><circle cx=\"{x}\" cy=\"{y}\" r=\"{PipRadius}\" fill=\"{FeatureSymbols.Spawn.Color}\" stroke=\"#111\"/>{Drawing(FeatureSymbols.Spawn, x - 5.4, y - 5.4, 0.45, 2)}");
    }

    private static string LegendSymbol(FeatureSymbol symbol, int line) => string.Create(CultureInfo.InvariantCulture,
        $"<rect x=\"{LeftGutter}\" y=\"{line - 11}\" width=\"14\" height=\"14\" rx=\"3\" fill=\"{symbol.Color}\" stroke=\"#111\"/>{Drawing(symbol, LeftGutter + 2, line - 9, 10 / 24.0, 2.6)}");

    private static string Drawing(FeatureSymbol symbol, double x, double y, double scale, double strokeWidth) => string.Create(CultureInfo.InvariantCulture,
        $"<path d=\"{symbol.Path}\" transform=\"translate({x:0.##} {y:0.##}) scale({scale:0.###})\" fill=\"none\" stroke=\"{symbol.Ink}\" stroke-width=\"{strokeWidth}\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>");

    /// <summary>
    /// Where an event's label goes: the middle of its box or, when a marker covers that, the middle of the nearest row
    /// that's clear (the upper one of two as near). A box with an even number of rows has its middle on a grid line, so
    /// the rows are tried by their own centers. A label never leaves its event's box; with no clear row it stays in the
    /// middle, drawn over the marker.
    /// </summary>
    private static (int X, int Y) LabelCenter(PlacedEvent e, RealmArea area)
    {
        var r = e.Footprint;
        var x = (r.X * Tile) + (r.Width * Tile / 2);
        var middle = (r.Y * Tile) + (r.Height * Tile / 2);
        var rows = Enumerable.Range(r.Y, r.Height).Select(row => (row * Tile) + (Tile / 2)).OrderBy(y => Math.Abs(y - middle));
        foreach (var y in rows.Prepend(middle))
        {
            if (!IsCovered(x, y, e.Id.Length, area))
            {
                return (x, y);
            }
        }

        return (x, middle);
    }

    private static bool IsCovered(int x, int y, int characters, RealmArea area)
    {
        // Half the size (px) of a 10px bold label.
        var halfWidth = characters * 3.5;
        const int halfHeight = 5;
        bool Hits(double cx, double cy, double half) => Math.Abs(cx - x) < half + halfWidth && Math.Abs(cy - y) < half + halfHeight;

        var spots = area.Features.Select(f => f.Position).ToList();
        if (area.Spawn is { } spawn)
        {
            var (sx, sy) = Center(spawn);
            if (spots.Contains(spawn) && Hits(sx + MarkerHalf, sy - MarkerHalf, PipRadius))
            {
                return true;
            }

            spots.Add(spawn);
        }

        return spots.Select(Center).Any(c => Hits(c.X, c.Y, MarkerHalf));
    }

    private static void Append(StringBuilder sb, FormattableString text) => AppendRaw(sb, text.ToString(CultureInfo.InvariantCulture));

    private static void AppendRaw(StringBuilder sb, string text) => sb.Append(text).Append('\n');

    private static string Escape(string text) => text
        .Replace("&", "&amp;", StringComparison.Ordinal)
        .Replace("<", "&lt;", StringComparison.Ordinal)
        .Replace(">", "&gt;", StringComparison.Ordinal)
        .Replace("\"", "&quot;", StringComparison.Ordinal);
}
