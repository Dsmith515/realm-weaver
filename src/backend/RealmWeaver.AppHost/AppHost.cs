var builder = DistributedApplication.CreateBuilder(args);

// The same Postgres as docker-compose, in its own container and volume, so it never clashes with a compose
// database on 5432. Aspire generates the password and hands the API a connection string.
var database = builder.AddPostgres("postgres")
                      .WithImageTag("17-alpine")
                      .WithDataVolume("realm-weaver-apphost-pgdata")
                      .AddDatabase("realmweaver");

// The API keeps its launch profile (http://localhost:5080). The AppHost points its OTLP exporter at the dashboard,
// and the API is "ready" once /health/ready passes, which includes the Postgres check.
var api = builder.AddProject<Projects.RealmWeaver_Api>("api")
                 .WithReference(database, connectionName: "RealmWeaver")
                 .WaitFor(database)
                 .WithHttpHealthCheck("/health/ready");

// The Vite dev server, which proxies /api and /health to the API (vite.config.ts reads VITE_API_PROXY).
builder.AddViteApp("web", "../../frontend")
       .WithEnvironment("VITE_API_PROXY", api.GetEndpoint("http"))
       .WithReference(api)
       .WaitFor(api);

await builder.Build().RunAsync();
