// Public deployment settings only. Leave null for local SQLite and offline demos.
// {clientId, authorizeUrl, tokenUrl, storageOrigin, scope} for a public OAuth client.
export const accessConfig = null;
export function checkedConfig(config) {
  if (!config?.clientId || !config.scope)
    throw Error("Missing OAuth client or scope.");
  const endpoints = [config.authorizeUrl, config.tokenUrl, config.storageOrigin];
  if (config.signupUrl || config.recoveryUrl) {
    const origin = new URL(config.authorizeUrl).origin;
    if (config.signupUrl !== origin + "/signup" || config.recoveryUrl !== origin + "/forgotPassword")
      throw Error("Invalid account page.");
  }
  for (const raw of endpoints) {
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
export function account(button, notify, onConnected) {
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
  const byId = id => document.getElementById(id);
  const dialog = byId("accountDialog");
  const message = byId("accountMessage");
  const login = byId("startLogin"), signup = byId("startSignup"), recover = byId("startRecovery");
  const choices = [login, signup, recover];
  const canRegister = !!config.signupUrl;
  signup.hidden = recover.hidden = !canRegister;
  byId("accountHint").textContent = canRegister
    ? "New here? Create a MandapOS username and verify your email. An AWS or Builder ID account won’t sign you in here."
    : "Cloud accounts are currently invite-only. Use your MandapOS username or continue as a guest.";
  byId("accountClose").onclick = byId("stayGuest").onclick = () => dialog.close();
  const refresh = () => {
    button.textContent = active() ? "Sign out" : canRegister ? "Sign in or create account" : "Sign in";
  };
  refresh();
  button.onclick = () => {
    if (active()) {
      session = null;
      refresh();
      notify("Signed out on this page");
      return;
    }
    message.textContent = "";
    dialog.showModal();
  };
  login.onclick = () => connect(config.authorizeUrl);
  signup.onclick = () => connect(config.signupUrl);
  recover.onclick = () => connect(config.recoveryUrl);

  async function connect(endpoint) {
    if (!endpoint || !dialog.open || login.disabled) return;
    const popup = window.open(
      "about:blank",
      "_blank",
      "popup,width=520,height=700",
    );
    if (!popup) {
      message.textContent = "Allow pop-ups for this site and try again.";
      return;
    }
    const controller = new AbortController();
    const cancel = () => { controller.abort(); popup.close(); };
    dialog.addEventListener("close", cancel, { once: true });
    choices.forEach(choice => choice.disabled = true);
    message.textContent = "Continue in the secure window. Your wedding stays open here.";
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
      if (controller.signal.aborted) return;
      const url = new URL(endpoint);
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
          controller.signal.removeEventListener("abort", abort);
          window.removeEventListener("message", read);
          value ? resolve(value) : reject(Error());
        };
        const abort = () => finish(null);
        function read(e) {
          if (
            e.origin === location.origin &&
            e.source === popup &&
            e.data?.state === state
          )
            finish(e.data.code);
        }
        const end = Date.now() + 600000;
        const timer = setInterval(() => {
          if (popup.closed || Date.now() > end) finish(null);
        }, 1000);
        window.addEventListener("message", read);
        controller.signal.addEventListener("abort", abort, { once: true });
        try {
          popup.location.replace(url.href);
        } catch {
          finish(null);
        }
      });
      if (controller.signal.aborted || !dialog.open) return;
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
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
      });
      if (!res.ok) throw Error();
      const data = await res.json();
      if (controller.signal.aborted || !dialog.open) return;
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
      dialog.close();
      onConnected?.();
      notify("Private storage connected");
    } catch {
      if (!controller.signal.aborted)
        message.textContent = canRegister
          ? "You’re still a guest. If you just verified your email or reset your password, choose Sign in. Otherwise check your username or create an account."
          : "Sign-in didn’t finish. Your edits are unchanged.";
    } finally {
      dialog.removeEventListener("close", cancel);
      popup.close();
      refresh();
      choices.forEach(choice => choice.disabled = false);
    }
  }
}
