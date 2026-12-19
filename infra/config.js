// Accept only the public outputs of the two reviewed stacks.
export function publicConfig({PlannerUrl, StorageUrl, Callback, ClientId, OAuthOrigin, Issuer, AccountAccess}) {
  const api = /^https:\/\/[a-z0-9]+\.execute-api\.([a-z0-9-]+)\.amazonaws\.com$/;
  const region = api.exec(StorageUrl)?.[1];
  if (!region || !PlannerUrl?.endsWith("/") || PlannerUrl !== Callback ||
      api.exec(PlannerUrl.slice(0,-1))?.[1] !== region || PlannerUrl === StorageUrl + "/" ||
      !/^[a-z0-9]{1,128}$/.test(ClientId || "") ||
      !/^https:\/\/mandapos-\d{12}-[a-z0-9-]+\.auth\.[a-z0-9-]+\.amazoncognito\.com$/.test(OAuthOrigin) ||
      !OAuthOrigin.endsWith("-" + region + ".auth." + region + ".amazoncognito.com") ||
      !Issuer?.startsWith("https://cognito-idp." + region + ".amazonaws.com/" + region + "_") ||
      !/_[a-zA-Z0-9]+$/.test(Issuer))
    throw Error("Expected matching planner, storage and Cognito stack outputs.");
  return {
    clientId: ClientId,
    authorizeUrl: OAuthOrigin + "/oauth2/authorize",
    ...(AccountAccess === "email-code" ? {
      signupUrl: OAuthOrigin + "/signup",
      recoveryUrl: OAuthOrigin + "/forgotPassword",
    } : {}),
    tokenUrl: OAuthOrigin + "/oauth2/token",
    storageOrigin: StorageUrl,
    scope: "openid mandapos/weddings",
  };
}
