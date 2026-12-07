namespace RealmWeaver.Api.Demo;

/// <summary>
/// Names for visitor players, in the app's voice: "Wanderer Amber Fox". Visitors never type a name, so no personal
/// or abusive text reaches the shared world (ADR 0015). The word lists are original.
/// </summary>
public static class VisitorNames
{
    public const string Title = "Wanderer";

    public static IReadOnlyList<string> Adjectives { get; } =
    [
        "Amber", "Ashen", "Azure", "Brambled", "Bright", "Copper", "Dappled", "Dusky", "Ember", "Fernlit",
        "Frosted", "Gilded", "Hollow", "Ivory", "Jade", "Lantern", "Mossy", "Misty", "Quiet", "Russet",
        "Silver", "Slate", "Starlit", "Stormy", "Sunlit", "Tidal", "Umber", "Thistle", "Velvet", "Willow",
    ];

    public static IReadOnlyList<string> Creatures { get; } =
    [
        "Badger", "Bat", "Crane", "Deer", "Finch", "Fox", "Hare", "Hedgehog", "Heron", "Ibex",
        "Kestrel", "Lynx", "Magpie", "Marten", "Moth", "Newt", "Otter", "Owl", "Pike", "Raven",
        "Salamander", "Seal", "Stag", "Stoat", "Swift", "Toad", "Weasel", "Wolf", "Wren", "Yak",
    ];

    /// <summary>A random name. Names needn't be unique: players are told apart by id.</summary>
    public static string Next(Random random) =>
        $"{Title} {Adjectives[random.Next(Adjectives.Count)]} {Creatures[random.Next(Creatures.Count)]}";
}
