using RealmWeaver.Generation.Model;

namespace RealmWeaver.Generation.Export;

/// <summary>Who a rendered map is for.</summary>
public enum RenderView
{
    /// <summary>Everything: events, structures, features and the placement legend.</summary>
    Gm,

    /// <summary>Terrain, grid and a terrain key only: no markers, objective locations, seed or placement legend.</summary>
    Player,
}

/// <summary>
/// How to present a stored realm. The document always holds every placed structure; whether an export shows them is a
/// choice made here, on every request, so it never changes the realm itself (ADR 0002: rendering doesn't bump the
/// generator version).
/// </summary>
/// <param name="ShowStructures">
/// Draw and list settlement buildings. When off, every export (SVG, image prompt, Markdown, JSON) leaves them out, so an
/// image generator isn't handed buildings to paint.
/// </param>
/// <param name="View">Who the map is for. Only the SVG has a player view.</param>
public sealed record RenderOptions(bool ShowStructures = true, RenderView View = RenderView.Gm)
{
    public static RenderOptions Default { get; } = new();

    /// <summary>The document as this view should see it: a copy without structures when they're hidden.</summary>
    public RealmDocument Apply(RealmDocument realm)
    {
        ArgumentNullException.ThrowIfNull(realm);
        if (ShowStructures)
        {
            return realm;
        }

        return realm with
        {
            Areas = realm.Areas
                .Select(a => a with { Events = a.Events.Select(e => e.Structures.Count == 0 ? e : e with { Structures = [] }).ToList() })
                .ToList(),
        };
    }
}
