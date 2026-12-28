using RealmWeaver.Infrastructure.Http;
using RealmWeaver.Modules.Rituals.Contracts;

namespace RealmWeaver.Api.Demo;

/// <summary>What a visitor may do with one endpoint in demo mode (ADR 0015).</summary>
public enum DemoAccess
{
    /// <summary>Reads, and the writes that only add data: Quick Weave, completions, hand-outs, pins.</summary>
    Open,

    /// <summary>Acts as the player in the route (<c>/api/players/{id}/…</c>): only the session's own player.</summary>
    OwnPlayerInRoute,

    /// <summary>Acts as the player in the body (rituals): the server puts the session's player there.</summary>
    SessionPlayerInBody,

    /// <summary>Changes what every visitor shares (the catalog and its settings): refused.</summary>
    CatalogFixed,

    /// <summary>Creating a player: players come only from sessions, so there are no free-text names.</summary>
    PlayersFromSessionsOnly,

    /// <summary>A write that isn't listed: refused, so a new endpoint can't reach the demo unreviewed.</summary>
    NotInDemo,
}

/// <param name="PlayerRouteValue">For <see cref="DemoAccess.OwnPlayerInRoute"/>, the route value that holds the player id.</param>
public sealed record DemoRule(DemoAccess Access, string? PlayerRouteValue = null)
{
    public static readonly DemoRule Open = new(DemoAccess.Open);
    public static readonly DemoRule SessionPlayerInBody = new(DemoAccess.SessionPlayerInBody);
    public static readonly DemoRule CatalogFixed = new(DemoAccess.CatalogFixed);
    public static readonly DemoRule PlayersFromSessionsOnly = new(DemoAccess.PlayersFromSessionsOnly);
    public static readonly DemoRule NotInDemo = new(DemoAccess.NotInDemo);

    public static DemoRule OwnPlayer(string routeValue) => new(DemoAccess.OwnPlayerInRoute, routeValue);
}

/// <summary>
/// The demo's rules for every API endpoint, by endpoint name, and the endpoint filter that enforces them. The UI hides
/// what a visitor can't do; this makes a hand-written request get the same answer. A test checks that every endpoint
/// is listed, and an unlisted write is refused, so a new endpoint can't slip into the demo unreviewed.
/// </summary>
public static class DemoRules
{
    public const string CatalogFixedTitle = "The demo keeps the catalog fixed.";
    public const string CatalogFixedDetail = "Editing, cloning and archiving components and changing the player settings are turned off in the demo.";

    public static IReadOnlyDictionary<string, DemoRule> ByEndpointName { get; } = new Dictionary<string, DemoRule>(StringComparer.Ordinal)
    {
        // The API itself.
        ["GetApiInfo"] = DemoRule.Open,
        ["GetDemoStatus"] = DemoRule.Open,

        // Catalog: reads are open; changes to what everyone shares are not. Assigning is a GM hand-out: open.
        ["ListComponents"] = DemoRule.Open,
        ["GetComponent"] = DemoRule.Open,
        ["GetNameSuffixes"] = DemoRule.Open,
        ["ListMobTypes"] = DemoRule.Open,
        ["GetSettings"] = DemoRule.Open,
        ["CreateComponent"] = DemoRule.CatalogFixed,
        ["UpdateComponent"] = DemoRule.CatalogFixed,
        ["ArchiveComponent"] = DemoRule.CatalogFixed,
        ["UpdateSettings"] = DemoRule.CatalogFixed,
        ["AssignComponent"] = DemoRule.Open,

        // Players: the list is open (the GM's pickers need it); anything about one player is the session's own.
        ["ListPlayers"] = DemoRule.Open,
        ["CreatePlayer"] = DemoRule.PlayersFromSessionsOnly,
        ["GetPlayer"] = DemoRule.OwnPlayer("id"),
        ["AttuneNeedle"] = DemoRule.OwnPlayer("id"),
        ["ClearAttunement"] = DemoRule.OwnPlayer("id"),
        ["GetInventory"] = DemoRule.OwnPlayer("id"),
        ["AddToOwnInventory"] = DemoRule.OwnPlayer("id"),
        ["SetInventoryNotes"] = DemoRule.OwnPlayer("id"),
        ["DiscardInventoryItem"] = DemoRule.OwnPlayer("id"),
        ["ListPlayerCatalog"] = DemoRule.OwnPlayer("playerId"),

        // Realms and maps: a shared world, so reads and the GM's pins are open.
        ["ListRealms"] = DemoRule.Open,
        ["ListRealmGroups"] = DemoRule.Open,
        ["GetRealm"] = DemoRule.Open,
        ["CountMirrors"] = DemoRule.Open,
        ["ListCompletions"] = DemoRule.Open,
        ["ListObjectiveCandidates"] = DemoRule.Open,
        ["PinObjective"] = DemoRule.Open,
        ["UnpinObjective"] = DemoRule.Open,
        ["ExportRealm"] = DemoRule.Open,
        ["GetRealmRoster"] = DemoRule.Open,
        ["GetRealmBriefing"] = DemoRule.Open,
        ["GetMapDetails"] = DemoRule.Open,

        // Rituals spend the body's player's items, so that player is always the session's.
        ["PreviewRitual"] = DemoRule.SessionPlayerInBody,
        ["PerformRitual"] = DemoRule.SessionPlayerInBody,
        ["GetRitual"] = DemoRule.Open,

        // GM tools: they only add (a realm, a completion, a hand-out), as the ADR decides.
        ["CompleteRun"] = DemoRule.Open,
        ["PreviewQuickWeave"] = DemoRule.Open,
        ["QuickWeave"] = DemoRule.Open,
    };

    /// <summary>
    /// For <c>AddEndpointFilterFactory</c>. The endpoint's name, and so its rule, is read from the endpoint on each request
    /// (a dictionary lookup); where a ritual body sits among the handler's arguments is worked out once, here.
    /// </summary>
    public static EndpointFilterDelegate Filter(EndpointFilterFactoryContext factory, EndpointFilterDelegate next)
    {
        var sessions = factory.ApplicationServices.GetRequiredService<DemoSessions>();
        var bodyIndex = Array.FindIndex(
            factory.MethodInfo.GetParameters(), p => p.ParameterType == typeof(RitualSelection) || p.ParameterType == typeof(RitualPreviewRequest));

        return context =>
        {
            var http = context.HttpContext;
            var rule = RuleFor(http);
            return rule.Access switch
            {
                DemoAccess.Open => next(context),
                DemoAccess.CatalogFixed => Refuse(CatalogFixedTitle, CatalogFixedDetail),
                DemoAccess.PlayersFromSessionsOnly => Refuse(
                    "Players come from demo sessions.", "Each visitor gets their own player when they open the demo; new players can't be created."),
                DemoAccess.OwnPlayerInRoute => OwnPlayerOnly(context, rule.PlayerRouteValue!, sessions, next),
                DemoAccess.SessionPlayerInBody => SessionPlayerInBody(context, bodyIndex, sessions, next),
                _ => Refuse(NotInDemoTitle, NotInDemoDetail), // NotInDemo, and anything new fails closed
            };
        };
    }

    private const string NotInDemoTitle = "Not available in the demo.";
    private const string NotInDemoDetail = "This action isn't part of the demo.";

    /// <summary>The endpoint's rule. One that isn't listed may only read: an unlisted write is refused.</summary>
    private static DemoRule RuleFor(HttpContext http)
    {
        var name = http.GetEndpoint()?.Metadata.GetMetadata<IEndpointNameMetadata>()?.EndpointName;
        if (name is not null && ByEndpointName.TryGetValue(name, out var rule))
        {
            return rule;
        }

        return HttpMethods.IsGet(http.Request.Method) || HttpMethods.IsHead(http.Request.Method) ? DemoRule.Open : DemoRule.NotInDemo;
    }

    private static ValueTask<object?> Refuse(string title, string detail) =>
        ValueTask.FromResult<object?>(Problems.Forbidden(title, detail));

    private static ValueTask<object?> NoSession() =>
        Refuse("No demo session.", "Your demo session has ended. Reload the page to start a new one.");

    private static ValueTask<object?> OwnPlayerOnly(EndpointFilterInvocationContext context, string routeValue, DemoSessions sessions, EndpointFilterDelegate next)
    {
        if (sessions.PlayerId(context.HttpContext) is not { } session)
        {
            return NoSession();
        }

        return Guid.TryParse(context.HttpContext.GetRouteValue(routeValue) as string, out var playerId) && playerId == session
            ? next(context)
            : Refuse("Not your player.", "In the demo you can only act as your own player.");
    }

    /// <summary>
    /// Replaces the body's <c>playerId</c> with the session's rather than comparing them: a client that sends another
    /// id still can't spend someone else's items, and the honest client needs no change.
    /// </summary>
    private static ValueTask<object?> SessionPlayerInBody(EndpointFilterInvocationContext context, int bodyIndex, DemoSessions sessions, EndpointFilterDelegate next)
    {
        if (bodyIndex < 0)
        {
            // Listed as acting through its body, but its handler takes no ritual body: fail closed.
            return Refuse(NotInDemoTitle, NotInDemoDetail);
        }

        if (sessions.PlayerId(context.HttpContext) is not { } playerId)
        {
            return NoSession();
        }

        context.Arguments[bodyIndex] = context.Arguments[bodyIndex] switch
        {
            RitualSelection selection => selection with { PlayerId = playerId },
            RitualPreviewRequest request => request with { PlayerId = playerId },
            var other => other,
        };
        return next(context);
    }
}
