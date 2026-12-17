using System.Net;

using RealmWeaver.Generation.Events;
using RealmWeaver.Generation.Model;

namespace RealmWeaver.Api.Demo;

/// <summary>
/// The <c>DemoMode</c> section (ADR 0015). Off by default, so local development and the tests are unchanged; the hosted
/// demo turns it on. Every limit below applies only while <see cref="Enabled"/> is on.
/// </summary>
public sealed class DemoModeOptions
{
    public const string Section = "DemoMode";

    /// <summary>A shared world with a player per visitor: sessions, the visitor rules, the limits and <c>GET /api/demo</c>.</summary>
    public bool Enabled { get; set; }

    /// <summary>The maintenance switch: every API write returns 503 while reads keep working. Set it and restart.</summary>
    public bool Paused { get; set; }

    /// <summary>When the nightly reset wipes the demo, in UTC. Sessions end then, and the banner shows it.</summary>
    public TimeOnly ResetTimeUtc { get; set; } = new(9, 0);

    /// <summary>Where the banner's feedback link goes (the "Demo feedback" issue form). Absolute http or https.</summary>
    public Uri? FeedbackUrl { get; set; }

    /// <summary>
    /// Where the Data Protection keys that sign the session cookie are kept, a volume on the VM. Without it the keys
    /// live in the container and a restart signs every visitor out.
    /// </summary>
    public string? DataProtectionKeysPath { get; set; }

    // Size caps (ADR 0015), kept without changing GeneratorLimits (ADR 0002): sizes a visitor asks for are checked in
    // request validation, and sizes they leave out are chosen within the cap (RealmSizeCap).

    /// <summary>The largest width or height of a realm, whether the visitor asks for a size or leaves it out.</summary>
    public int MaxRealmSize { get; set; } = 60;

    /// <summary>
    /// The most events a visitor may ask for. An event count left out needs no cap of its own: the generator scales it to
    /// the realm's size, and startup checks that a realm at <see cref="MaxRealmSize"/> can't roll more than this. The default is the most a 60×60 realm holds (<see cref="EventBudget.OverrideCap"/>).
    /// </summary>
    public int MaxEventCount { get; set; } = 27;

    /// <summary>The longest inventory note, in characters, after trimming.</summary>
    public int MaxNotesLength { get; set; } = 280;

    /// <summary>Kestrel's <c>MaxRequestBodySize</c>. The API's bodies are a few hundred bytes.</summary>
    public long MaxRequestBodyBytes { get; set; } = 16 * 1024;

    // Rate limits. Reads aren't limited here; writes are, per visitor and in total.

    /// <summary>Writes a minute for one visitor: their session, or their IP when they have none.</summary>
    public int WritesPerVisitorPerMinute { get; set; } = 30;

    /// <summary>Writes a minute from every visitor together.</summary>
    public int WritesPerMinute { get; set; } = 300;

    /// <summary>Generations (Quick Weave, rituals and both previews) that run at once.</summary>
    public int GenerationConcurrency { get; set; } = 2;

    /// <summary>Generations that may wait for a free slot. Past this they get 429.</summary>
    public int GenerationQueue { get; set; } = 4;

    /// <summary>Exports (SVG, Markdown, JSON, image prompt) rendered at once. The realm page's map is an export.</summary>
    public int ExportConcurrency { get; set; } = 4;

    /// <summary>Exports that may wait for a free slot. Past this they get 429.</summary>
    public int ExportQueue { get; set; } = 16;

    // Visitor caps.

    /// <summary>New players one IP may start in an hour. Past it, new visitors from there share an existing player.</summary>
    public int NewVisitorsPerIpPerHour { get; set; } = 10;

    /// <summary>Players in the demo in total (the seeded ones too). Past it, every new visitor shares an existing player.</summary>
    public int MaxPlayers { get; set; } = 500;

    /// <summary>
    /// Networks (CIDR, such as <c>172.30.0.0/24</c>) whose requests are trusted to carry the visitor's real IP in
    /// <c>CF-Connecting-IP</c>: the compose network the web container proxies from. Empty means the header is ignored and
    /// every request is limited by its socket address.
    /// </summary>
    public IList<string> TrustedProxyNetworks { get; } = [];

    /// <summary>The first reset strictly after <paramref name="now"/>.</summary>
    public DateTimeOffset NextResetAfter(DateTimeOffset now)
    {
        var utc = now.ToUniversalTime();
        var today = new DateTimeOffset(DateOnly.FromDateTime(utc.UtcDateTime).ToDateTime(ResetTimeUtc), TimeSpan.Zero);
        return today > utc ? today : today.AddDays(1);
    }

    internal IEnumerable<IPNetwork> ParsedTrustedProxyNetworks => TrustedProxyNetworks.Select(n => IPNetwork.Parse(n.Trim()));

    internal bool HasValidFeedbackUrl =>
        FeedbackUrl is null || (FeedbackUrl.IsAbsoluteUri && (FeedbackUrl.Scheme == Uri.UriSchemeHttps || FeedbackUrl.Scheme == Uri.UriSchemeHttp));

    internal bool HasValidLimits =>
        MaxRealmSize > 0 && MaxEventCount > 0 && MaxNotesLength > 0 && MaxRequestBodyBytes > 0
        && WritesPerVisitorPerMinute > 0 && WritesPerMinute > 0 && GenerationConcurrency > 0 && GenerationQueue >= 0
        && ExportConcurrency > 0 && ExportQueue >= 0
        && NewVisitorsPerIpPerHour > 0 && MaxPlayers > 0;

    /// <summary>Whether the generator can keep to the size caps when a visitor leaves the size or event count out.</summary>
    internal bool HasReachableSizeCaps =>
        MaxRealmSize is >= GeneratorLimits.MinSize and <= GeneratorLimits.MaxSize
        && MaxEventCount >= EventBudget.DefaultRange(MaxRealmSize * MaxRealmSize).Max;

    /// <summary>Demo mode is on and its limits are valid (invalid ones stop the app at startup instead).</summary>
    internal bool LimitsApply => Enabled && HasValidLimits && HasReachableSizeCaps && HasValidTrustedProxyNetworks;

    internal bool HasValidTrustedProxyNetworks => TrustedProxyNetworks.All(n => IPNetwork.TryParse(n.Trim(), out _));
}
