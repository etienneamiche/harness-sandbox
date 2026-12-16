/** The permissions of the app, the same names as Shared/Permissions.cs of its backend: useCan and
    RequirePermission read them. Grouped by subject: the tests give every one of them to testUser. */
export const permissions = {
  contact: { send: 'Contact.Send' },
} as const satisfies Record<string, Record<string, string>>;
