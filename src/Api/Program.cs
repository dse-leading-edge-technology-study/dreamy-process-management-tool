var builder = WebApplication.CreateBuilder(args);
builder.AddServiceDefaults();
builder.Services.AddProblemDetails();

var app = builder.Build();

app.MapDefaultEndpoints();

app.Map("/api/{**path}", (HttpContext context) => Results.Problem(
    statusCode: StatusCodes.Status501NotImplemented,
    title: "Not Implemented",
    detail: "Business API endpoints are not implemented in this foundation.",
    instance: context.Request.Path,
    extensions: new Dictionary<string, object?> { ["code"] = "not-implemented" }));

app.Run();
