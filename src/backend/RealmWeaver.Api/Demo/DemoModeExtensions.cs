using Microsoft.AspNetCore.DataProtection;

using RealmWeaver.Modules.Rituals.Contracts;

namespace RealmWeaver.Api.Demo;

internal static partial class DemoModeExtensions
{
    /// <summary>Binds and validates <c>DemoMode</c>, and sets up the keys that sign the session cookie. Returns the options.</summary>
    public static DemoModeOptions AddDemoMode(this WebApplicationBuilder builder)
    {
        var section = builder.Configuration.GetSection(DemoModeOptions.Section);
        builder.Services.AddOptions<DemoModeOptions>()
            .Bind(section)
            .Validate(o => o.HasValidFeedbackUrl, "DemoMode:FeedbackUrl must be an absolute http or https URL.")
            .Validate(o => o.HasValidLimits, "DemoMode's caps and limits must be positive (GenerationQueue may be 0).")
            .Validate(o => o.HasReachableSizeCaps,
                "DemoMode:MaxRealmSize must be a size the generator allows, and DemoMode:MaxEventCount at least the most events it may roll for a realm that size.")
            .Validate(o => o.HasValidTrustedProxyNetworks, "DemoMode:TrustedProxyNetworks must be CIDR ranges, such as 172.30.0.0/24.")
            .ValidateOnStart();
        builder.Services.AddSingleton<DemoSessions>();
        builder.Services.AddSingleton<DemoVisitors>();

        var options = section.Get<DemoModeOptions>() ?? new DemoModeOptions();
        if (options.LimitsApply)
        {
            builder.Services.AddDemoLimits(options);
            builder.Services.AddSingleton(new RealmSizeCap(options.MaxRealmSize)); // for the sizes a visitor leaves out
        }

        var dataProtection = builder.Services.AddDataProtection().SetApplicationName("RealmWeaver");
        if (!string.IsNullOrWhiteSpace(options.DataProtectionKeysPath))
        {
            dataProtection.PersistKeysToFileSystem(new DirectoryInfo(options.DataProtectionKeysPath));
        }

        return options;
    }

    /// <summary>
    /// A group for the API's endpoints. In demo mode every endpoint mapped on it gets <see cref="DemoRules.Filter"/> and
    /// then <see cref="DemoInputCaps.Filter"/>; otherwise the group adds nothing.
    /// </summary>
    public static IEndpointRouteBuilder MapApiGroup(this WebApplication app, DemoModeOptions demo)
    {
        var api = app.MapGroup(string.Empty);
        if (demo.Enabled)
        {
            api.AddEndpointFilterFactory(DemoRules.Filter);
            api.AddEndpointFilterFactory(DemoInputCaps.Filter);
            if (string.IsNullOrWhiteSpace(demo.DataProtectionKeysPath))
            {
                LogNoKeysPath(app.Logger);
            }
        }

        return api;
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Demo mode is on without DemoMode:DataProtectionKeysPath: a restart signs every visitor out.")]
    private static partial void LogNoKeysPath(ILogger logger);
}
