var builder = DistributedApplication.CreateBuilder(args);

var api = builder.AddDotnetProject("api", @"..\Api\Api.csproj",
        options => options.LaunchProfileName = "http")
    .WithHttpHealthCheck("/health");

builder.AddViteApp("web", "../Web")
    .WithReference(api)
    .WithEnvironment("API_BASE_URL", api.GetEndpoint("http"))
    .WaitFor(api);

builder.Build().Run();
