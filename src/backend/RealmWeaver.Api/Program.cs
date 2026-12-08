using System.Text.Json;
using System.Text.Json.Serialization;

using Microsoft.OpenApi;

using RealmWeaver.Api;
using RealmWeaver.Api.Demo;
using RealmWeaver.Generation.Model;
using RealmWeaver.Infrastructure.Health;
using RealmWeaver.Infrastructure.Http;
using RealmWeaver.Infrastructure.Persistence;
using RealmWeaver.Modules.Catalog;
using RealmWeaver.Modules.Inventory;
using RealmWeaver.Modules.Realms;
using RealmWeaver.Modules.Rituals;
using RealmWeaver.ServiceDefaults;

using Scalar.AspNetCore;

var builder = WebApplication.CreateBuilder(args);

// OpenTelemetry (traces, metrics, logs), the liveness check and resilient HttpClients. See docs/learning/opentelemetry.md.
builder.AddServiceDefaults();

builder.Services.AddOpenApi(options => options.AddSchemaTransformer((schema, context, _) =>
{
    // Seeds are 64-bit and always sent as strings (JavaScript numbers can't hold them exactly).
    if (context.JsonTypeInfo.Type == typeof(ulong))
    {
        schema.Type = JsonSchemaType.String;
        schema.Pattern = "^[0-9]+$";
    }

    return Task.CompletedTask;
}));
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<ConcurrencyExceptionHandler>();
builder.Services.AddHealthChecks()
                .AddCheck<PostgresHealthCheck>("postgres", tags: [ServiceDefaultsExtensions.ReadyTag], timeout: TimeSpan.FromSeconds(3));
builder.Services.AddCors(options => options.AddDefaultPolicy(policy =>
    policy.WithOrigins(builder.Configuration.GetSection("Cors:Origins").Get<string[]>() ?? ["http://localhost:5173"])
          .AllowAnyHeader()
          .AllowAnyMethod()));
builder.Services.ConfigureHttpJsonOptions(options =>
{
    options.SerializerOptions.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.CamelCase));

    // Numbers are numbers. (The web default also accepts "12", which makes every integer `number | string` in TypeScript.)
    options.SerializerOptions.NumberHandling = JsonNumberHandling.Strict;
});
builder.Services.AddSingleton(TimeProvider.System);

// Malformed input is always a 400 ProblemDetails, also in Development (where the default is to throw).
builder.Services.Configure<RouteHandlerOptions>(options => options.ThrowOnBadRequest = false);

// Modules. Each registers its own DbContext (own schema), services, contract and database initializer.
builder.Services.AddCatalogModule();
builder.Services.AddInventoryModule();
builder.Services.AddRealmsModule();
builder.Services.AddRitualsModule();

// The public demo (ADR 0015): off unless DemoMode:Enabled is set.
var demo = builder.AddDemoMode();

var app = builder.Build();

// Local-first app: migrate and seed on startup. A release pipeline would run an EF migration bundle instead.
if (app.Configuration.GetValue("Database:InitializeOnStartup", defaultValue: true))
{
    await app.Services.InitializeModuleDatabasesAsync();
}

app.UseExceptionHandler();
app.UseCors();

// Demo mode only: the visitor's real IP, the pause switch and the rate limits (ADR 0015).
app.UseDemoLimits(demo);

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();

    // Interactive API reference at /scalar, reading the document above (/openapi/v1.json).
    app.MapScalarApiReference(options => options
        .WithTitle("Realm Weaver API")
        .WithTheme(ScalarTheme.DeepSpace)
        .WithDefaultHttpClient(ScalarTarget.JavaScript, ScalarClient.Fetch)
        .DisableAgent()            // no "Ask AI" chat (it runs on Scalar's servers)
        .DisableDefaultFonts());   // system fonts instead of loading them from Scalar's CDN
}

// /health/live, /health/ready and /health (see ServiceDefaults).
app.MapDefaultEndpoints();

// Every API endpoint is mapped on this group, so in demo mode each gets the demo rules.
var api = app.MapApiGroup(demo);

api.MapGet("/api/info", () => new ApiInfo(
        "Realm Weaver",
        typeof(Program).Assembly.GetName().Version?.ToString() ?? "0.0.0",
        new GeneratorInfo(
            GeneratorLimits.Version,
            GeneratorLimits.MinSize,
            GeneratorLimits.MaxSize,
            GeneratorLimits.MinEvents,
            GeneratorLimits.AbsoluteMaxEvents,
            GeneratorLimits.MaxFloors,
            GeneratorLimits.MinDifficulty,
            GeneratorLimits.MaxDifficulty)))
   .WithName("GetApiInfo");

api.MapCatalogModule();
api.MapInventoryModule();
api.MapRealmsModule();
api.MapRitualsModule();
api.MapMapDetails();
api.MapRealmList();
api.MapPlayerCatalog();
api.MapRealmRoster();
api.MapRealmBriefing();
api.MapDemoStatus();

await app.RunAsync();

// Exposed for WebApplicationFactory in integration tests.
public partial class Program;
