using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Testing;

namespace Api.Tests;

/// <summary>業務機能を含まない API 基盤の HTTP 契約を検証する。</summary>
public sealed class FoundationContractTests
{
    /// <summary>開発環境のヘルスチェックが正常を返す。</summary>
    [Theory]
    [InlineData("/health")]
    [InlineData("/alive")]
    public async Task Health_InDevelopment_ReturnsHealthy(string path)
    {
        using var factory = CreateFactory("Development");
        using var client = factory.CreateClient();

        using var response = await client.GetAsync(path);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("Healthy", await response.Content.ReadAsStringAsync());
    }

    /// <summary>本番環境ではヘルスチェックを公開しない。</summary>
    [Theory]
    [InlineData("/health")]
    [InlineData("/alive")]
    public async Task Health_InProduction_IsNotExposed(string path)
    {
        using var factory = CreateFactory("Production");
        using var client = factory.CreateClient();

        using var response = await client.GetAsync(path);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    /// <summary>業務 API は環境や HTTP メソッドによらず未実装を明示する。</summary>
    [Theory]
    [InlineData("Development", "GET", "/api")]
    [InlineData("Development", "GET", "/api/v1/projects")]
    [InlineData("Development", "POST", "/api/v1/projects")]
    [InlineData("Development", "PUT", "/api/v1/projects/demo")]
    [InlineData("Development", "PATCH", "/api/v1/projects/demo")]
    [InlineData("Development", "DELETE", "/api/v1/projects/demo")]
    [InlineData("Production", "GET", "/api/v1/projects")]
    [InlineData("Production", "POST", "/api/v1/auth/login")]
    public async Task BusinessRequest_InAnyEnvironment_ReturnsExplicitNotImplemented(
        string environment, string method, string path)
    {
        using var factory = CreateFactory(environment);
        using var client = factory.CreateClient();
        using var request = new HttpRequestMessage(new HttpMethod(method), path);

        using var response = await client.SendAsync(request);

        Assert.Equal(HttpStatusCode.NotImplemented, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var problem = await response.Content.ReadFromJsonAsync<ProblemDetails>();
        Assert.NotNull(problem);
        Assert.Equal(501, problem.Status);
        Assert.Equal("Not Implemented", problem.Title);
        Assert.Equal("Business API endpoints are not implemented in this foundation.", problem.Detail);
        Assert.Equal(path, problem.Instance);
        Assert.Equal("not-implemented", problem.Extensions["code"]?.ToString());
    }

    /// <summary>未定義のルートは成功応答を返さない。</summary>
    [Theory]
    [InlineData("/")]
    [InlineData("/weatherforecast")]
    [InlineData("/apiary")]
    public async Task UnmappedRequest_DoesNotPretendToBeImplemented(string path)
    {
        using var factory = CreateFactory("Development");
        using var client = factory.CreateClient();

        using var response = await client.GetAsync(path);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    private static WebApplicationFactory<Program> CreateFactory(string environment)
        => new WebApplicationFactory<Program>()
            .WithWebHostBuilder(builder => builder.UseEnvironment(environment));
}
