using System.Reflection;

namespace DemoCi.Api.Shared;

/// <summary>The authentication of the build, which starts the app only to write openapi.json.</summary>
public static class AuthenticationExtensions
{
    /// <summary>
    /// The Oidc mode refuses to start without Authority and Audience, which only the environment of the app
    /// gives. The build has none and serves no request: it uses a mode that needs no setting.
    /// </summary>
    public static WebApplicationBuilder UseBuildTimeAuthentication(this WebApplicationBuilder builder)
    {
        // The entry assembly of the build-time OpenAPI generator (Microsoft.Extensions.ApiDescription.Server).
        if (Assembly.GetEntryAssembly()?.GetName().Name == "GetDocument.Insider")
        {
            builder.Configuration["MarbleStudio:Auth:Mode"] = "ForwardAuth";
        }
        return builder;
    }
}
