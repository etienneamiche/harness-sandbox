using MarbleStudio.Hosting.Authentication;

namespace DemoCi.Api.Shared;

/// <summary>
/// The permissions of the app, and the roles that grant them. The code checks permissions, never roles; a role
/// is the Authentik group demo-ci-&lt;role&gt;.
/// </summary>
public static class Permissions
{
    /// <summary>Contact messages.</summary>
    public static class Contact
    {
        /// <summary>Send a contact message.</summary>
        public const string Send = "Contact.Send";
    }

    /// <summary>The roles of the app and their permissions, for <c>UseAuthentication</c>.</summary>
    public static void Grant(RolePermissions roles) => roles
        .Role("admin", Contact.Send, Impersonation.Permission)
        .Role("membre", Contact.Send);
}
