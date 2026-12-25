using RealmWeaver.Generation.Model;

namespace RealmWeaver.Generation.Export;

/// <summary>
/// The small picture that marks a kind of feature on the map and in the legend. The paths are strokes on a 24x24 grid,
/// drawn for this project. The realm page's Key draws the same ones (<c>featureSymbols.ts</c>), and a test keeps the two
/// lists the same.
/// </summary>
/// <param name="Name">What the legend and the Key call it.</param>
/// <param name="Color">The badge's fill.</param>
/// <param name="Ink">The picture's stroke.</param>
/// <param name="Path">SVG path data.</param>
public sealed record FeatureSymbol(string Name, string Color, string Ink, string Path);

public static class FeatureSymbols
{
    private const string White = "#fff";
    private const string StepsDown = "M3 21h6v-5h6v-5h6M6 3v8M3 8l3 3 3-3";
    private const string StepsUp = "M3 21h6v-5h6v-5h6M6 11V3M3 6l3-3 3 3";

    /// <summary>Where the party arrives: a portal, after the ritual's icon.</summary>
    public static FeatureSymbol Spawn { get; } = new(
        "Spawn point", "#ffffff", "#111", "M12 7l1.2 3.8L17 12l-3.8 1.2L12 17l-1.2-3.8L7 12l3.8-1.2zM12 3.5a8.5 8.5 0 0 1 8.5 8.5M12 20.5A8.5 8.5 0 0 1 3.5 12");

    /// <summary>
    /// The symbol for a feature. A dungeon entrance leads down from the field, but on a floor it's the way back out, so
    /// its arrow points up there.
    /// </summary>
    public static FeatureSymbol For(FeatureKind kind, AreaKind area) => kind switch
    {
        FeatureKind.DungeonEntrance => new("Dungeon entrance", "#117a65", White, area == AreaKind.Field ? StepsDown : StepsUp),
        FeatureKind.StairsDown => new("Stairs down", "#1f618d", White, StepsDown),
        FeatureKind.StairsUp => new("Stairs up", "#1f618d", White, StepsUp),
        FeatureKind.Chest => new("Chest", "#b7950b", White, "M2.5 11h19v9h-19zM2.5 11V9a4 4 0 0 1 4-4h11a4 4 0 0 1 4 4v2M10.5 11v3h3v-3"),
        FeatureKind.Trap => new("Trap", "#c0392b", White, "M12 3.5 21.5 20h-19zM12 9.5v4.5M12 17h.01"),
        FeatureKind.SecretDoor => new("Hidden door", "#6c3483", White, "M6 21V4h12v17M3 21h18M14.5 12.5h.01"),
        _ => new("Landmark", "#555555", White, "M12 4l8 8-8 8-8-8z"),
    };
}
