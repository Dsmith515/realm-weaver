namespace RealmWeaver.Api.Demo;

/// <summary>
/// The <c>DemoMode</c> section (ADR 0015). Off by default, so local development and the tests are unchanged; the hosted
/// demo turns it on. The rate limits and visitor caps arrive with D2b.
/// </summary>
public sealed class DemoModeOptions
{
    public const string Section = "DemoMode";

    /// <summary>A shared world with a player per visitor: sessions, the visitor rules and <c>GET /api/demo</c>.</summary>
    public bool Enabled { get; set; }

    /// <summary>The maintenance switch: reported by <c>GET /api/demo</c>. D2b makes every write return 503 while it's on.</summary>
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

    /// <summary>The first reset strictly after <paramref name="now"/>.</summary>
    public DateTimeOffset NextResetAfter(DateTimeOffset now)
    {
        var utc = now.ToUniversalTime();
        var today = new DateTimeOffset(DateOnly.FromDateTime(utc.UtcDateTime).ToDateTime(ResetTimeUtc), TimeSpan.Zero);
        return today > utc ? today : today.AddDays(1);
    }

    internal bool HasValidFeedbackUrl =>
        FeedbackUrl is null || (FeedbackUrl.IsAbsoluteUri && (FeedbackUrl.Scheme == Uri.UriSchemeHttps || FeedbackUrl.Scheme == Uri.UriSchemeHttp));
}
