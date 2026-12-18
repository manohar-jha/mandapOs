// Public deployment settings only. Leave null for local SQLite and offline demos.
// {clientId, authorizeUrl, tokenUrl, storageOrigin, scope} for a public OAuth client.
export const accessConfig = null;
export function checkedConfig(config) {
  if (!config?.clientId || !config.scope)
    throw Error("Missing OAuth client or scope.");
  for (const raw of [
    config.authorizeUrl,
    config.tokenUrl,
    config.storageOrigin,
  ]) {
    const u = new URL(raw);
    if (
      u.protocol !== "https:" ||
      u.password ||
      u.username ||
      u.hash ||
      u.search
    )
      throw Error("Use a trusted HTTPS endpoint.");
  }
  if (new URL(config.storageOrigin).origin !== config.storageOrigin)
    throw Error("Storage must be an origin.");
  return config;
}
const encode = (bytes) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
const random = () => encode(crypto.getRandomValues(new Uint8Array(32)));
let session = null;
export function active() {
  return !!session && session.until > Date.now();
}
export function storageRequest(id) {
  if (!accessConfig) return { url: "/weddings/" + id, headers: {} };
  if (!active()) throw Error("Sign in to access private storage.");
  return {
    url: checkedConfig(accessConfig).storageOrigin + "/weddings/" + id,
    headers: { Authorization: "Bearer " + session.token },
  };
}
export function account(button, notify) {
  if (!accessConfig || location.protocol !== "https:") return;
  const config = checkedConfig(accessConfig),
    redirect = location.origin + location.pathname;
  const params = new URLSearchParams(location.search);
  if (
    window.opener &&
    params.has("state") &&
    (params.has("code") || params.has("error"))
  ) {
    history.replaceState(null, "", redirect);
    window.opener.postMessage(
      { state: params.get("state"), code: params.get("code") },
      location.origin,
    );
    window.close();
    return;
  }
  button.hidden = false;
  const refresh = () =>
    (button.textContent = active() ? "Sign out" : "Sign in");
  refresh();
  button.onclick = async () => {
    if (active()) {
      session = null;
      refresh();
      notify("Signed out on this page");
      return;
    }
    const popup = window.open(
      "about:blank",
      "_blank",
      "popup,width=520,height=700",
    );
    if (!popup) return notify("Allow the sign-in window and try again.");
    button.disabled = true;
    try {
      const verifier = random(),
        state = random();
      const challenge = encode(
        new Uint8Array(
          await crypto.subtle.digest(
            "SHA-256",
            new TextEncoder().encode(verifier),
          ),
        ),
      );
      const url = new URL(config.authorizeUrl);
      url.search = new URLSearchParams({
        client_id: config.clientId,
        scope: config.scope,
        redirect_uri: redirect,
        response_type: "code",
        state,
        code_challenge: challenge,
        code_challenge_method: "S256",
      });
      const code = await new Promise((resolve, reject) => {
        const finish = (value) => {
          clearInterval(timer);
          window.removeEventListener("message", read);
          value ? resolve(value) : reject(Error());
        };
        function read(e) {
          if (
            e.origin === location.origin &&
            e.source === popup &&
            e.data?.state === state
          )
            finish(e.data.code);
        }
        const end = Date.now() + 180000;
        const timer = setInterval(() => {
          if (popup.closed || Date.now() > end) finish(null);
        }, 1000);
        window.addEventListener("message", read);
        popup.location.replace(url.href);
      });
      const res = await fetch(config.tokenUrl, {
        method: "POST",
        body: new URLSearchParams({
          grant_type: "authorization_code",
          client_id: config.clientId,
          redirect_uri: redirect,
          code_verifier: verifier,
          code,
        }),
        redirect: "error",
        credentials: "omit",
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) throw Error();
      const data = await res.json();
      if (
        !data.access_token ||
        data.token_type?.toLowerCase() !== "bearer" ||
        !(data.expires_in > 0)
      )
        throw Error();
      session = {
        token: data.access_token,
        until: Date.now() + Number(data.expires_in) * 1000,
      };
      setTimeout(
        refresh,
        Math.min(2147483647, Number(data.expires_in) * 1000 + 50),
      );
      notify("Private storage connected");
    } catch {
      notify("Sign-in did not finish. Your edits are unchanged.");
    } finally {
      popup.close();
      refresh();
      button.disabled = false;
    }
  };
}
