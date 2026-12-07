import {
  createWorkspace,
  activeScenes,
  templates,
  screenIsOpen,
  escapeHtml as e,
} from "./studio-model.js";
import { renderScene } from "./studio-render.js";
const $ = (s) => document.querySelector(s),
  params = new URLSearchParams(location.search);
const workspaceId = params.get("workspace"),
  screenId = params.get("screen") || "main";
const cacheKey = `snn:screen:${workspaceId}:${screenId}`;
let workspace = null,
  version = 0,
  index = 0,
  currentId = "",
  signature = "",
  paused = false,
  started = performance.now(),
  duration = 15000,
  offline = false,
  lastVerified = "",
  offset = 0,
  validClock = true,
  wakeLock = null,
  ackAt = 0;
function notice(text) {
  $("#player-notice").textContent = text;
  $("#player-notice").hidden = !text;
}
function cacheRead() {
  try {
    return JSON.parse(localStorage.getItem(cacheKey));
  } catch {
    return null;
  }
}
function cacheWrite(data) {
  try {
    if (data) localStorage.setItem(cacheKey, JSON.stringify(data));
    else localStorage.removeItem(cacheKey);
  } catch {}
}
function list() {
  return workspace && validClock
    ? activeScenes(workspace, screenId, Date.now() + offset)
    : [];
}
function empty(title, message) {
  $("#display-scene").hidden = true;
  $("#display-empty").hidden = false;
  $("#empty-title").textContent = title;
  $("#empty-message").textContent = message;
  currentId = "";
  signature = "";
  $("#player-progress").textContent = "No active slides";
  $("#player-line").style.width = "0";
}
function show(force = false) {
  const scenes = list();
  if (!scenes.length) {
    const screen = workspace?.screens.find((s) => s.id === screenId);
    empty(
      !validClock
        ? "Time check unavailable"
        : screen?.paused
          ? "This screen is paused"
          : screen && !screenIsOpen(screen, Date.now() + offset)
            ? "Outside display hours"
            : "No approved slides to show",
      !validClock
        ? "Reconnect to check the clock before showing time-limited information."
        : workspace
          ? "Check the schedule, selected screens and approval in the studio."
          : "Save and approve the workspace to begin.",
    );
    return;
  }
  index = ((index % scenes.length) + scenes.length) % scenes.length;
  const s = scenes[index];
  const key = JSON.stringify(s);
  if (!force && signature === key) {
    $("#player-progress").textContent =
      `${index + 1} / ${scenes.length} · ${paused ? "Paused" : "Timed playback"}`;
    return;
  }
  signature = key;
  currentId = s.id;
  started = performance.now();
  duration = s.duration * 1000;
  $("#display-empty").hidden = true;
  $("#display-scene").hidden = false;
  const screen = workspace.screens.find((s) => s.id === screenId);
  renderScene($("#display-scene"), s, {
    format: screen?.format || "landscape",
    reviewedAt: workspace.reviewedAt || "",
  });
  $("#display-scene").classList.remove("scene-enter");
  void $("#display-scene").offsetWidth;
  $("#display-scene").classList.add("scene-enter");
  $("#player-name").textContent = screen?.name || workspace.name;
  document.title = `${screen?.name || workspace.name} | SNN demo`;
  $("#player-progress").textContent =
    `${index + 1} / ${scenes.length} · ${paused ? "Paused" : "Timed playback"}`;
  const video = $("#display-scene video");
  if (video && s.videoRule === "end") {
    duration = 120000;
    video.addEventListener("loadedmetadata", () => {
      if (Number.isFinite(video.duration))
        duration = Math.min(120000, Math.max(5000, video.duration * 1000));
    });
    video.addEventListener(
      "ended",
      () => {
        if (!paused) move(1);
      },
      { once: true },
    );
    video.addEventListener(
      "error",
      () => {
        duration = s.duration * 1000;
      },
      { once: true },
    );
  }
  void acknowledge();
}
function move(delta) {
  const scenes = list();
  if (!scenes.length) return;
  index = (index + delta + scenes.length) % scenes.length;
  show(true);
}
function toggle() {
  paused = !paused;
  $("#player-toggle").textContent = paused ? "Play" : "Pause";
  $("#player-toggle").setAttribute(
    "aria-label",
    paused ? "Resume playback" : "Pause playback",
  );
  for (const video of document.querySelectorAll("#display-scene video")) {
    if (paused) video.pause();
    else video.play().catch(() => {});
  }
  started = performance.now();
  show();
  reveal();
}
async function acknowledge() {
  if (!workspaceId || offline || !workspace || Date.now() - ackAt < 60000)
    return;
  ackAt = Date.now();
  try {
    await fetch(`/api/studio/${workspaceId}/seen/${screenId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ version, sceneId: currentId }),
    });
  } catch {}
}
async function refresh() {
  if (!workspaceId) return;
  try {
    const response = await fetch(
      `/api/studio/${encodeURIComponent(workspaceId)}/screen/${encodeURIComponent(screenId)}`,
      { cache: "no-store", signal: AbortSignal.timeout(8000) },
    );
    if (!response.ok) {
      if ([400, 404].includes(response.status)) {
        workspace = null;
        cacheWrite(null);
        empty("Display not found", "Check this screen link in the studio.");
        return;
      }
      throw new Error("Feed unavailable");
    }
    const data = await response.json();
    const previousId = currentId;
    workspace = data.workspace;
    version = data.version;
    offline = false;
    lastVerified = data.serverTime;
    offset = Date.parse(data.serverTime) - Date.now();
    validClock = true;
    notice("");
    if (workspace) {
      cacheWrite({ ...data, savedAt: new Date().toISOString(), offset });
      const scenes = list();
      index = Math.max(
        0,
        scenes.findIndex((s) => s.id === previousId),
      );
    } else cacheWrite(null);
    show();
    void acknowledge();
  } catch {
    offline = true;
    const cached = cacheRead();
    if (!workspace && cached?.workspace) {
      workspace = cached.workspace;
      version = cached.version;
      lastVerified = cached.serverTime;
      offset = cached.offset || 0;
    }
    validClock =
      !lastVerified || Date.now() + offset >= Date.parse(lastVerified) - 300000;
    notice(
      `Offline · last verified ${lastVerified ? new Date(lastVerified).toLocaleString("en-AU", { timeZone: "Australia/Brisbane" }) + " AEST" : "unavailable"}. Corrections cannot be checked.`,
    );
    show();
  }
}
function demo() {
  workspace = createWorkspace();
  workspace.screens[0].name = "Straddie demo loop";
  workspace.scenes.forEach((s) => (s.permissions = true));
  const chosen = params.get("template");
  if (templates.some((t) => t.id === chosen)) {
    workspace.scenes = workspace.scenes.filter((s) => s.template === chosen);
    workspace.screens[0].name =
      templates.find((t) => t.id === chosen).name + " demo";
  }
  if (params.get("format") === "portrait")
    workspace.screens.forEach((s) => (s.format = "portrait"));
  show(true);
}
$("#player-previous").addEventListener("click", () => move(-1));
$("#player-next").addEventListener("click", () => move(1));
$("#player-toggle").addEventListener("click", toggle);
$("#player-info-button").addEventListener("click", () => {
  const s = list().find((s) => s.id === currentId);
  if (!s) return;
  const fields = [
    ["Publisher", s.publisher],
    ["Credits", s.credit || "Check with the publisher"],
    [
      "Display expires",
      new Date(s.publishEnds).toLocaleString("en-AU", {
        timeZone: "Australia/Brisbane",
      }) + " AEST",
    ],
  ];
  if (workspace.reviewedAt)
    fields.push([
      "Reviewed",
      new Date(workspace.reviewedAt).toLocaleString("en-AU", {
        timeZone: "Australia/Brisbane",
      }) + " AEST",
    ]);
  let links = s.sourceUrl
    ? `<dt>Source</dt><dd><a href="${e(s.sourceUrl)}" target="_blank" rel="noopener noreferrer">Open public source</a></dd>`
    : "";
  if (s.media.url === "./assets/point-lookout.webp")
    links +=
      '<dt>Photo licence</dt><dd><a href="https://commons.wikimedia.org/wiki/File:Point_Lookout,_North_Stradbroke_Island,_by_Sarah_Barry.jpg" target="_blank" rel="noopener noreferrer">Sarah Barry, CC BY 4.0</a></dd>';
  if (s.media.url === "./assets/amity-jetty.webp")
    links +=
      '<dt>Photo licence</dt><dd><a href="https://commons.wikimedia.org/wiki/File:Amity_Point_Jetty_at_Sunset._North_Stradbroke_Island,_Queensland,_Australia.jpg" target="_blank" rel="noopener noreferrer">Pacificwizard, CC0</a></dd>';
  $("#player-details-content").innerHTML =
    fields.map(([k, v]) => `<dt>${e(k)}</dt><dd>${e(v)}</dd>`).join("") + links;
  $("#player-details").showModal();
});
$("#player-fullscreen").hidden = !document.fullscreenEnabled;
$("#player-fullscreen").addEventListener("click", async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    notice("Use your browser’s full-screen controls on this device.");
  }
});
let hideTimer;
function reveal() {
  document.body.classList.remove("controls-hidden");
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    if (!paused && !document.querySelector(".player-controls:focus-within"))
      document.body.classList.add("controls-hidden");
  }, 3500);
}
for (const event of ["pointermove", "pointerdown", "focusin"])
  document.addEventListener(event, reveal, { passive: true });
document.addEventListener("keydown", (event) => {
  reveal();
  if (event.target.closest("button,a,input")) return;
  if (event.key === "ArrowRight") {
    event.preventDefault();
    move(1);
  }
  if (event.key === "ArrowLeft") {
    event.preventDefault();
    move(-1);
  }
  if (event.code === "Space") {
    event.preventDefault();
    toggle();
  }
});
async function keepAwake() {
  try {
    if ("wakeLock" in navigator && document.visibilityState === "visible")
      wakeLock = await navigator.wakeLock.request("screen");
  } catch {}
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    void keepAwake();
    void refresh();
    show();
  }
});
if (workspaceId) {
  void refresh();
  setInterval(() => void refresh(), 15000);
} else demo();
setInterval(() => {
  const scenes = list();
  if (currentId && !scenes.some((s) => s.id === currentId)) {
    index = 0;
    show(true);
  } else if (!currentId && scenes.length) show(true);
  else if (!scenes.length && workspace) show();
  if (!paused && currentId && performance.now() - started >= duration) move(1);
  $("#player-line").style.width = paused
    ? "0"
    : `${Math.min(100, ((performance.now() - started) / duration) * 100)}%`;
}, 250);
void keepAwake();
reveal();
if ("serviceWorker" in navigator)
  navigator.serviceWorker.register("./studio-sw.js").catch(() => {});
