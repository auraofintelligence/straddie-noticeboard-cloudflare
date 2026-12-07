export const auth = { identity: null, ready: false, revision: 0 };
const $ = (s) => document.querySelector(s);
let worker = null,
  sequence = 0,
  attemptRevision = 0;
const tasks = new Map();
async function api(path, body) {
  const response = await fetch(path, {
    method: body ? "POST" : "GET",
    credentials: "same-origin",
    cache: "no-store",
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json();
  if (!response.ok)
    throw Object.assign(
      new Error(data.error || "Sign-in could not be completed."),
      { status: response.status },
    );
  return data;
}
function task(method, params) {
  if (!worker) {
    worker = new Worker("/password-crypto-worker.js", { type: "module" });
    worker.onmessage = ({ data }) => {
      const pending = tasks.get(data.id);
      if (!pending) return;
      tasks.delete(data.id);
      clearTimeout(pending.timeout);
      data.ok
        ? pending.resolve(data.result)
        : pending.reject(
            new Error(
              data.error?.message || "The password could not be verified.",
            ),
          );
    };
    worker.onerror = () => {
      for (const p of tasks.values()) {
        clearTimeout(p.timeout);
        p.reject(
          new Error("Password support could not load. Refresh and try again."),
        );
      }
      tasks.clear();
      worker?.terminate();
      worker = null;
    };
  }
  return new Promise((resolve, reject) => {
    const id = String(++sequence);
    const timeout = setTimeout(() => {
      tasks.delete(id);
      reject(new Error("The password check timed out. Try again."));
    }, 60000);
    tasks.set(id, { resolve, reject, timeout });
    worker.postMessage({ id, method, params });
  });
}
function draw() {
  auth.revision++;
  const identity = auth.identity;
  $("#auth-name").textContent = identity
    ? `${identity.displayName} · ${identity.webmaster ? "Webmaster" : "Ready SETCO account"}`
    : "Try the templates. Sign in to save or publish.";
  $("#auth-sign-in").hidden = Boolean(identity);
  $("#auth-sign-out").hidden = !identity;
  $("#copy-account-id").hidden = !identity;
  $("#account-workspaces").hidden = !identity;
  window.dispatchEvent(
    new CustomEvent("snn-auth-change", { detail: identity }),
  );
}
export async function refreshIdentity() {
  try {
    const result = await api("/api/studio/session");
    auth.identity = result.identity;
    $("#auth-message").textContent = "";
  } catch (e) {
    auth.identity = null;
    if (e.status !== 401) $("#auth-message").textContent = e.message;
  }
  auth.ready = true;
  draw();
}
export function openSignIn() {
  if (!$("#sign-in-dialog").open) $("#sign-in-dialog").showModal();
}
export async function ensureSignedIn() {
  if (!auth.identity) {
    openSignIn();
    throw new Error(
      "Sign in to save and submit. Template previews remain available without an account.",
    );
  }
}
export async function initialiseAuth() {
  $("#auth-sign-in").addEventListener("click", openSignIn);
  const cancelSignIn = () => {
    attemptRevision++;
    $("#sign-in-password").value = "";
    for (const pending of tasks.values()) {
      clearTimeout(pending.timeout);
      pending.reject(new Error("Sign-in cancelled."));
    }
    tasks.clear();
    worker?.terminate();
    worker = null;
    $("#sign-in-dialog").close();
  };
  $("#sign-in-close").addEventListener("click", cancelSignIn);
  $("#sign-in-dialog").addEventListener("cancel", (event) => {
    event.preventDefault();
    cancelSignIn();
  });
  $("#password-toggle").addEventListener("click", () => {
    const field = $("#sign-in-password"),
      visible = field.type === "password";
    field.type = visible ? "text" : "password";
    $("#password-toggle").setAttribute(
      "aria-label",
      visible ? "Hide password" : "Show password",
    );
    $("#password-toggle").setAttribute("aria-pressed", String(visible));
  });
  $("#sign-in-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const submit = $("#sign-in-submit");
    submit.disabled = true;
    const attempt = ++attemptRevision;
    const current = () => {
      if (attempt !== attemptRevision) throw new Error("Sign-in cancelled.");
    };
    $("#sign-in-status").textContent = "Checking your account…";
    let stateId;
    try {
      const password = $("#sign-in-password").value;
      if (!password.length || [...password.normalize("NFC")].length > 128)
        throw new Error("Enter a password of up to 128 characters.");
      const started = await task("login.start", { password });
      stateId = started.stateId;
      current();
      const issued = await api("/api/auth/password/login/options", {
        username: $("#sign-in-username").value.trim(),
        startLoginRequest: started.startLoginRequest,
      });
      current();
      const finished = await task("login.finish", {
        stateId,
        loginResponse: issued.loginResponse,
      });
      stateId = null;
      current();
      await api("/api/auth/password/login/verify", {
        ceremonyId: issued.ceremonyId,
        finishLoginRequest: finished.finishLoginRequest,
      });
      if (attempt !== attemptRevision) {
        await api("/api/auth/logout", {});
        throw new Error("Sign-in cancelled.");
      }
      await refreshIdentity();
      $("#sign-in-dialog").close();
      $("#sign-in-status").textContent = "";
    } catch (e) {
      $("#sign-in-status").textContent = e.message;
    } finally {
      if (stateId && worker) await task("cancel", { stateId }).catch(() => {});
      $("#sign-in-password").value = "";
      $("#sign-in-password").type = "password";
      $("#password-toggle").setAttribute("aria-pressed", "false");
      submit.disabled = false;
    }
  });
  $("#auth-sign-out").addEventListener("click", async () => {
    try {
      await api("/api/auth/logout", {});
      auth.identity = null;
      worker?.terminate();
      worker = null;
      draw();
      $("#auth-message").textContent =
        "Signed out. Private workspace content has been cleared from this page.";
    } catch (e) {
      $("#auth-message").textContent = e.message;
    }
  });
  $("#copy-account-id").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(auth.identity.accountId);
      $("#auth-message").textContent =
        "Account ID copied. Share it with the person assigning your screen access.";
    } catch {
      $("#auth-message").textContent =
        "Your account ID: " + auth.identity.accountId;
    }
  });
  await refreshIdentity();
}
