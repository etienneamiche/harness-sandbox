using DemoCi.Api.Features.Contact.SendMessage;
using DemoCi.Api.Shared;
using MarbleStudio.Hosting;
using MarbleStudio.Hosting.Authentication;

var builder = WebApplication.CreateBuilder(args);
// Every route requires a signed-in user, unless it allows anonymous access.
builder.AddMarbleStudioDefaults(options => options.UseAuthentication(Permissions.Grant));
builder.UseBuildTimeAuthentication();
builder.AddDatabase();
builder.Services.AddSingleton(TimeProvider.System);

var app = builder.Build();
app.UseMarbleStudioDefaults();

// Every route of the app lives in this group: its requests are validated by FluentValidation.
var api = app.MapGroup("/api").WithFluentValidation();
api.ProducesAuthProblems();
api.MapCurrentUser().WithTags("Users").WithSummary("Renvoie l'utilisateur courant et ses permissions");
api.MapUserDirectory().WithTags("Users").WithSummary("Cherche un utilisateur à impersonner");
api.MapSendMessage();

app.Run();
