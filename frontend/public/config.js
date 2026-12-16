// The configuration of this environment, replaced at deployment: the same build runs everywhere,
// only this file changes. Read and checked by src/config.ts.
// Any environment but 'local' also gives its sign-in by Authentik, with the issuer and the client of
// the API: oidc: { authority: 'https://<authentik>/application/o/<app>/', clientId: '<client>' }.
// Without it, in local, the API signs in its fictitious user.
window.__APP_CONFIG__ = {
  environment: 'local',
};
