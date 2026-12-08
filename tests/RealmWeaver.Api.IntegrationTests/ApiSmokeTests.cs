using System.Net;
using System.Net.Http.Json;

using RealmWeaver.Api.IntegrationTests.Infrastructure;
using RealmWeaver.Generation.Model;

namespace RealmWeaver.Api.IntegrationTests;

[Collection(PostgresApiTests.Name)]
public class ApiSmokeTests(RealmWeaverApiFactory factory)
{
    [Fact]
    public async Task Health_alias_returns_ok_when_postgres_is_up()
    {
        using var client = factory.CreateClient();
        var response = await client.GetAsync(new Uri("/health", UriKind.Relative));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public async Task Liveness_endpoint_returns_ok()
    {
        using var client = factory.CreateClient();
        var response = await client.GetAsync(new Uri("/health/live", UriKind.Relative));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public async Task Readiness_endpoint_returns_ok_when_postgres_is_up()
    {
        using var client = factory.CreateClient();
        var response = await client.GetAsync(new Uri("/health/ready", UriKind.Relative));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("Healthy", await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Info_endpoint_returns_name_and_the_generator_limits()
    {
        using var client = factory.CreateClient();
        var info = await client.GetFromJsonAsync<ApiInfo>(new Uri("/api/info", UriKind.Relative));
        Assert.Equal("Realm Weaver", info?.Name);
        Assert.Equal(new GeneratorInfo(GeneratorLimits.Version, 15, 100, 5, 60, 3, 1, 10), info?.Generator);
    }

    [Fact]
    public async Task OpenApi_document_describes_the_module_endpoints()
    {
        using var client = factory.CreateClient();

        var document = await client.GetStringAsync(new Uri("/openapi/v1.json", UriKind.Relative));

        Assert.Contains("\"/api/components\"", document, StringComparison.Ordinal);
        Assert.Contains("\"/api/players/{id}/inventory\"", document, StringComparison.Ordinal);
        Assert.Contains("\"/api/settings\"", document, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Scalar_api_reference_page_is_served_and_points_at_the_openapi_document()
    {
        using var client = factory.CreateClient();

        var response = await client.GetAsync(new Uri("/scalar", UriKind.Relative));
        var page = await response.Content.ReadAsStringAsync();

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Contains("Realm Weaver API", page, StringComparison.Ordinal);
        Assert.Contains("openapi/v1.json", page, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Demo_status_says_off_and_sets_no_cookie_when_demo_mode_is_off()
    {
        using var client = factory.CreateClient();

        var response = await client.GetAsync(new Uri("/api/demo", UriKind.Relative));
        var status = await response.ReadJsonAsync<Demo.DemoStatus>();

        Assert.Equal(Demo.DemoStatus.Off, status);
        Assert.False(response.Headers.Contains("Set-Cookie"));
    }

    [Fact]
    public async Task Malformed_json_body_returns_bad_request_not_server_error()
    {
        using var client = factory.CreateClient();
        using var body = new StringContent("{ not json", System.Text.Encoding.UTF8, "application/json");
        var response = await client.PostAsync(new Uri("/api/players", UriKind.Relative), body);
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }
}
