import {
  templates,
  palettes,
  layerNames,
  createWorkspace,
  createScene,
  validateWorkspace,
  escapeHtml as e,
  localInput,
  fromLocal,
  contrast,
} from "./studio-model.js";
import { renderScene } from "./studio-render.js";
const $ = (selector) => document.querySelector(selector);
let workspace = createWorkspace(),
  selected = 0,
  device = "landscape",
  id = "",
  token = "",
  version = 0,
  publishedVersion = 0,
  publication = "draft",
  history = [],
  seen = [],
  dirty = false,
  pending = false,
  playing = null;
const dimensions = {
  landscape: [1280, 720],
  portrait: [720, 1280],
  tablet: [1024, 768],
  phone: [390, 844],
};
const storageKey = "snn:studio-workspaces:v1";
const scene = () => workspace.scenes[selected];
function status(message, error = false) {
  $("#studio-status").textContent = message;
  $("#studio-status").classList.toggle("is-error", error);
}
function markDirty() {
  dirty = true;
  $("#save-state").textContent = "Unsaved changes";
  stopPreview();
  updatePublication();
}
function recent() {
  try {
    return JSON.parse(localStorage.getItem(storageKey) || "[]")
      .filter(
        (w) => /^[a-f0-9-]{36}$/.test(w.id) && /^[a-f0-9]{64}$/.test(w.token),
      )
      .slice(0, 20);
  } catch {
    return [];
  }
}
function remember() {
  try {
    localStorage.setItem(
      storageKey,
      JSON.stringify(
        [
          { id, token, name: workspace.name },
          ...recent().filter((w) => w.id !== id),
        ].slice(0, 20),
      ),
    );
  } catch {
    status(
      "Workspace saved. Copy your private studio link so you can return to it.",
    );
  }
  renderRecent();
}
function privateLink(w = { id, token }) {
  return `${location.origin}/studio.html#${w.id}.${w.token}`;
}
function displayLink(screenId) {
  return `${location.origin}/display.html?workspace=${encodeURIComponent(id)}&screen=${encodeURIComponent(screenId)}`;
}
async function request(path, body, { upload = false } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body && !upload) headers["Content-Type"] = "application/json";
  const response = await fetch(path, {
    method: body ? "POST" : "GET",
    headers,
    body: body ? (upload ? body : JSON.stringify(body)) : undefined,
    cache: "no-store",
  });
  const result = await response.json();
  if (!response.ok)
    throw new Error(
      result.error || "The studio could not complete that action.",
    );
  return result;
}
async function run(fn) {
  if (pending) return;
  pending = true;
  $("#save-workspace").disabled = true;
  try {
    await fn();
  } catch (err) {
    status(err.message, true);
  } finally {
    pending = false;
    $("#save-workspace").disabled = false;
  }
}
function applyResult(r) {
  version = r.version;
  publishedVersion = r.publishedVersion || 0;
  publication = r.status;
  history = r.history || history;
  dirty = false;
  $("#save-state").textContent = "Saved online";
  $("#copy-private").disabled = !id;
  updatePublication();
  renderHistory();
}
async function save() {
  validateWorkspace(workspace);
  if (id && !dirty) return;
  status("Saving workspace…");
  if (!id) {
    const r = await request("/api/studio", { workspace });
    id = r.id;
    token = r.token;
    version = r.version;
    publication = "draft";
    dirty = false;
    publishedVersion = 0;
    history = [];
    historyReplace();
  } else
    applyResult(
      await request(`/api/studio/${id}/save`, { workspace, version }),
    );
  remember();
  $("#copy-private").disabled = false;
  $("#save-state").textContent = "Saved online";
  status(
    "Saved online. Use your private studio link to continue on another device.",
  );
  renderScreens();
  updatePublication();
}
function historyReplace() {
  window.history.replaceState(null, "", `${location.pathname}?workspace=${id}`);
}
async function loadWorkspace(credentials) {
  const old = { id, token };
  id = credentials.id;
  token = credentials.token;
  try {
    const r = await request(`/api/studio/${id}`);
    workspace = validateWorkspace(r.draft);
    selected = 0;
    version = r.version;
    publishedVersion = r.publishedVersion;
    publication = r.status;
    history = r.history;
    seen = r.seen;
    dirty = false;
    historyReplace();
    remember();
    renderAll();
    status(
      "Workspace loaded. Drafts and approved screens are kept separately.",
    );
  } catch (err) {
    id = old.id;
    token = old.token;
    throw err;
  }
}
function renderRecent() {
  const host = $("#recent-workspaces");
  host.replaceChildren();
  for (const w of recent()) {
    const a = document.createElement("a");
    a.href = privateLink(w);
    a.textContent = w.name || "Saved workspace";
    a.addEventListener("click", (event) => {
      event.preventDefault();
      if (
        dirty &&
        !confirm("Open another workspace and discard unsaved changes?")
      )
        return;
      void run(() => loadWorkspace(w));
    });
    host.append(a);
  }
}
function fitPreview() {
  const [w, h] = dimensions[device];
  const canvas = $("#preview-canvas");
  canvas.style.width = w + "px";
  canvas.style.height = h + "px";
  canvas.style.transform = `scale(${$("#preview-frame").clientWidth / w})`;
}
function renderPreview() {
  renderScene($("#scene-preview"), scene(), { format: device });
  $("#preview-label").textContent =
    `${templates.find((t) => t.id === scene().template).name} · ${device === "landscape" ? "Horizontal monitor" : device === "portrait" ? "Vertical monitor" : device === "tablet" ? "Tablet" : "Phone"}`;
  $("#preview-count").textContent =
    `${selected + 1} / ${workspace.scenes.length}`;
  fitPreview();
  const ratio = contrast(scene().theme.background, scene().theme.text);
  $("#contrast-note").textContent =
    ratio >= 4.5
      ? "Text and background colours have good contrast."
      : `Low text contrast (${ratio.toFixed(1)}:1). Choose lighter text or a darker background.`;
}
function renderGallery() {
  const gallery = $("#template-gallery");
  gallery.replaceChildren();
  for (const t of templates) {
    const button = document.createElement("button");
    button.className = "template-card";
    button.dataset.template = t.id;
    button.setAttribute("aria-pressed", String(scene().template === t.id));
    button.innerHTML = `<div class="template-thumbnail"><div class="template-mini"><div class="mini-scene"></div></div></div><span class="template-caption"><strong>${e(t.name)}</strong><span aria-hidden="true">↗</span></span>`;
    const miniature = button.querySelector(".mini-scene");
    renderScene(miniature, createScene(t.id));
    miniature.style.height = "360px";
    miniature.inert = true;
    button.addEventListener("click", () => {
      let index = workspace.scenes.findIndex((s) => s.template === t.id);
      if (index < 0) {
        const s = createScene(t.id);
        s.screenIds = workspace.screens.map((s) => s.id);
        workspace.scenes.push(s);
        index = workspace.scenes.length - 1;
        markDirty();
      }
      selectScene(index);
    });
    gallery.append(button);
  }
  resizeThumbnails();
}
function resizeThumbnails() {
  for (const mini of document.querySelectorAll(".template-mini"))
    mini.style.transform = `scale(${mini.parentElement.clientWidth / 640})`;
}
function renderPlaylist() {
  $("#playlist").innerHTML = workspace.scenes
    .map(
      (s, i) =>
        `<button class="playlist-card" data-scene="${i}" aria-pressed="${i === selected}" style="border-top:3px solid ${e(s.theme.accent)}"><span class="slide-number">${String(i + 1).padStart(2, "0")}</span><strong>${e(templates.find((t) => t.id === s.template).name)}</strong><small>${s.duration}s${s.media.type === "video" && s.videoRule === "end" ? " / video" : ""}</small></button>`,
    )
    .join("");
  $("#delete-slide").disabled = workspace.scenes.length < 2;
  $("#slide-left").disabled = selected === 0;
  $("#slide-right").disabled = selected === workspace.scenes.length - 1;
}
function renderLayers() {
  $("#layer-list").innerHTML = [...scene().layers]
    .reverse()
    .map(
      (key, i) =>
        `<div class="layer-row"><label><input type="checkbox" data-layer="${key}" ${scene().hiddenLayers.includes(key) ? "" : "checked"}>${e(layerNames[key])}</label><button type="button" data-layer-move="${key}" data-direction="1" ${i === 0 ? "disabled" : ""} aria-label="Move ${e(layerNames[key])} forward">↑</button><button type="button" data-layer-move="${key}" data-direction="-1" ${i === 5 ? "disabled" : ""} aria-label="Move ${e(layerNames[key])} backward">↓</button></div>`,
    )
    .join("");
}
function renderForm() {
  $("#template-name").textContent = templates.find(
    (t) => t.id === scene().template,
  ).name;
  for (const field of $("#scene-form").querySelectorAll("[data-field]"))
    field.value = scene()[field.dataset.field];
  for (const input of $("#scene-form").querySelectorAll("[data-colour]"))
    input.value = scene().theme[input.dataset.colour];
  $("#media-type").value = scene().media.type;
  $("#media-url").value = scene().media.url;
  $("#media-fit").value = scene().media.fit;
  $("#media-position").value = scene().media.position;
  $("#card-editors").innerHTML = scene()
    .cards.map(
      (c, i) =>
        `<div class="card-editor"><span>PANEL ${i + 1}</span><label>Label<input data-card="${i}" data-card-field="label" maxlength="160" value="${e(c.label)}"></label><label>Main detail<input data-card="${i}" data-card-field="value" maxlength="160" value="${e(c.value)}"></label><label>Supporting detail<input data-card="${i}" data-card-field="detail" maxlength="160" value="${e(c.detail)}"></label></div>`,
    )
    .join("");
  renderLayers();
}
function selectScene(index) {
  stopPreview();
  selected = index;
  renderPreview();
  renderPlaylist();
  renderForm();
  for (const button of document.querySelectorAll("[data-template]"))
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.template === scene().template),
    );
}
function renderSchedule() {
  $("#schedule-list").innerHTML = workspace.scenes
    .map(
      (s, i) =>
        `<article class="schedule-card"><h3>${i + 1}. ${e(templates.find((t) => t.id === s.template).name)} <small>${e(s.venue)}</small></h3><label>Publisher<input data-schedule-scene="${i}" data-schedule="publisher" maxlength="160" value="${e(s.publisher)}"></label><label>Public source link<input type="url" data-schedule-scene="${i}" data-schedule="sourceUrl" maxlength="2048" placeholder="https://…" value="${e(s.sourceUrl)}"></label><div class="form-pair"><label>Display from<input type="datetime-local" data-schedule-scene="${i}" data-schedule="publishStarts" value="${localInput(s.publishStarts)}"></label><label>Take down after<input type="datetime-local" required data-schedule-scene="${i}" data-schedule="publishEnds" value="${localInput(s.publishEnds)}"></label></div><p class="small-note">Leave “Display from” blank to begin after approval.</p><div class="form-pair"><label>Event starts (optional)<input type="datetime-local" data-schedule-scene="${i}" data-schedule="eventStarts" value="${localInput(s.eventStarts)}"></label><label>Event finishes (optional)<input type="datetime-local" data-schedule-scene="${i}" data-schedule="eventEnds" value="${localInput(s.eventEnds)}"></label></div><div class="form-pair"><label>Seconds per appearance<input type="number" min="5" max="120" data-schedule-scene="${i}" data-schedule="duration" value="${s.duration}"></label><label>Video timing<select data-schedule-scene="${i}" data-schedule="videoRule"><option value="duration" ${s.videoRule === "duration" ? "selected" : ""}>Use slide duration (loop video)</option><option value="end" ${s.videoRule === "end" ? "selected" : ""}>Play once, up to 120 seconds</option></select></label></div><fieldset><legend>Show on these screens</legend><div class="screen-choices">${workspace.screens.map((screen) => `<label><input type="checkbox" data-recipient-scene="${i}" value="${e(screen.id)}" ${s.screenIds.includes(screen.id) ? "checked" : ""}>${e(screen.name)}</label>`).join("")}</div></fieldset></article>`,
    )
    .join("");
}
function updatePublication() {
  $("#publication-status").textContent =
    publication === "approved"
      ? `Approved version ${publishedVersion} is available to the screen players.${dirty ? " You have unsaved edits." : ""}`
      : publication === "review"
        ? "Saved draft is waiting for review. Any previous approved version continues to play."
        : publication === "withdrawn"
          ? "Withdrawn. Connected players will clear the display on their next update."
          : publishedVersion
            ? "Draft changes are separate from the last approved screen version."
            : "No approved display yet. Save, review and approve your first loop.";
  $("#approve-workspace").disabled = publication !== "review" || dirty;
  $("#withdraw-workspace").disabled =
    !id || !publishedVersion || publication === "withdrawn";
}
function renderReview() {
  $("#review-checklist").innerHTML = workspace.scenes
    .map(
      (s) =>
        `<div class="review-item"><i aria-hidden="true"></i><strong>${e(templates.find((t) => t.id === s.template).name)}</strong><span>${s.screenIds.length} screens · ${s.duration}s</span></div>`,
    )
    .join("");
  $("#confirm-review").checked = workspace.scenes.every((s) => s.permissions);
  updatePublication();
  renderHistory();
}
function renderHistory() {
  const labels = {
    save: "Draft saved",
    review: "Sent for review",
    approve: "Approved",
    withdraw: "Withdrawn from screens",
  };
  $("#review-history").innerHTML = history.length
    ? history
        .map(
          (h) =>
            `<li>${e(labels[h.action] || h.action)}${h.reviewer ? " · " + e(h.reviewer) : ""}<time>${e(new Date(h.at).toLocaleString("en-AU", { timeZone: "Australia/Brisbane" }))} AEST</time></li>`,
        )
        .join("")
    : "<li>No publication activity yet.</li>";
}
function renderScreens() {
  $("#screen-list").innerHTML = workspace.screens
    .map((s, i) => {
      const report = seen.find((v) => v.screen_id === s.id);
      return `<article class="screen-card"><span class="screen-orientation">${s.format === "portrait" ? "VERTICAL" : "HORIZONTAL"} · TIMED DISPLAY</span><label>Screen name<input data-screen-index="${i}" data-screen-field="name" maxlength="100" value="${e(s.name)}"></label><label>Screen location<input data-screen-index="${i}" data-screen-field="location" maxlength="160" value="${e(s.location)}"></label><label>Orientation<select data-screen-index="${i}" data-screen-field="format"><option value="landscape" ${s.format === "landscape" ? "selected" : ""}>Horizontal</option><option value="portrait" ${s.format === "portrait" ? "selected" : ""}>Vertical</option></select></label><div class="form-pair"><label>Open from<input type="time" data-screen-index="${i}" data-screen-field="opens" value="${e(s.opens)}"></label><label>Close at<input type="time" data-screen-index="${i}" data-screen-field="closes" value="${e(s.closes)}"></label></div><label class="check-label"><input type="checkbox" data-screen-index="${i}" data-screen-field="paused" ${s.paused ? "checked" : ""}>Pause this screen after approval</label><div class="screen-actions">${id && publishedVersion ? `<a class="solid-button" href="${e(displayLink(s.id))}" target="_blank" rel="noopener">Open display ↗</a><button class="quiet-button" data-copy-screen="${e(s.id)}">Copy display link</button>` : '<span class="small-note">Approve the workspace to activate its display links.</span>'}</div><p class="screen-seen">${report ? `Player reported version ${report.version} at ${e(new Date(report.seen_at).toLocaleString("en-AU", { timeZone: "Australia/Brisbane" }))} AEST${report.version < publishedVersion ? " · Update not yet confirmed" : ""}` : "No player report yet."}</p></article>`;
    })
    .join("");
  $("#add-screen").disabled = workspace.screens.length >= 12;
}
function renderAll() {
  $("#workspace-name").value = workspace.name;
  $("#copy-private").disabled = !id;
  $("#save-state").textContent = id ? "Saved online" : "Not saved yet";
  renderGallery();
  renderPlaylist();
  renderForm();
  renderPreview();
  renderSchedule();
  renderReview();
  renderScreens();
  renderRecent();
}
function stopPreview() {
  if (playing !== null) {
    clearTimeout(playing);
    playing = null;
  }
  $("#preview-play").textContent = "Play loop";
  $("#preview-play").setAttribute("aria-pressed", "false");
}
function playPreview() {
  stopPreview();
  $("#preview-play").textContent = "Stop loop";
  $("#preview-play").setAttribute("aria-pressed", "true");
  playing = setTimeout(() => {
    selected = (selected + 1) % workspace.scenes.length;
    renderPreview();
    renderPlaylist();
    renderForm();
    playPreview();
  }, scene().duration * 1000);
}
async function copyText(value, message) {
  try {
    await navigator.clipboard.writeText(value);
    status(message);
  } catch {
    const input = document.createElement("input");
    input.value = value;
    input.readOnly = true;
    $("#studio-status").replaceChildren(
      document.createTextNode("Copy this link: "),
      input,
    );
    input.focus();
    input.select();
  }
}
function showTab(tab) {
  for (const button of document.querySelectorAll("[data-tab]")) {
    const active = button.dataset.tab === tab;
    button.setAttribute("aria-selected", String(active));
    button.tabIndex = active ? 0 : -1;
    $("#panel-" + button.dataset.tab).hidden = !active;
  }
  if (tab === "schedule") renderSchedule();
  if (tab === "review") renderReview();
  if (tab === "screens") {
    renderScreens();
    if (id && !dirty)
      void run(async () => {
        const r = await request(`/api/studio/${id}`);
        seen = r.seen;
        renderScreens();
      });
  }
  if (tab === "design") fitPreview();
}
$("#scene-form").addEventListener("submit", (event) => event.preventDefault());
$("#scene-form").addEventListener("input", (event) => {
  const input = event.target;
  if (input.dataset.field)
    scene()[input.dataset.field] = ["overlay"].includes(input.dataset.field)
      ? Number(input.value)
      : input.value;
  if (input.dataset.colour) scene().theme[input.dataset.colour] = input.value;
  if (input.dataset.card)
    scene().cards[Number(input.dataset.card)][input.dataset.cardField] =
      input.value;
  if (input.id === "media-url") scene().media.url = input.value;
  if (input.id === "media-type") scene().media.type = input.value;
  if (input.id === "media-fit") scene().media.fit = input.value;
  if (input.id === "media-position")
    scene().media.position = Number(input.value);
  if (input.dataset.layer) {
    scene().hiddenLayers = scene().hiddenLayers.filter(
      (k) => k !== input.dataset.layer,
    );
    if (!input.checked) scene().hiddenLayers.push(input.dataset.layer);
  }
  if (input.type === "file") return;
  markDirty();
  renderPreview();
});
$("#layer-list").addEventListener("click", (event) => {
  const button = event.target.closest("[data-layer-move]");
  if (!button) return;
  const i = scene().layers.indexOf(button.dataset.layerMove),
    next = i + Number(button.dataset.direction);
  [scene().layers[i], scene().layers[next]] = [
    scene().layers[next],
    scene().layers[i],
  ];
  markDirty();
  renderLayers();
  renderPreview();
});
$("#palette-list").innerHTML = palettes
  .map(
    (p, i) =>
      `<button type="button" class="palette-button" data-palette="${i}" title="${e(p.name)} colour scheme" aria-label="${e(p.name)} colour scheme" style="background:${p.background};--swatch-accent:${p.accent}"></button>`,
  )
  .join("");
$("#palette-list").addEventListener("click", (event) => {
  const button = event.target.closest("[data-palette]");
  if (!button) return;
  scene().theme = { ...palettes[Number(button.dataset.palette)] };
  markDirty();
  renderForm();
  renderPreview();
});
$("#playlist").addEventListener("click", (event) => {
  const button = event.target.closest("[data-scene]");
  if (button) selectScene(Number(button.dataset.scene));
});
for (const button of document.querySelectorAll("[data-device]"))
  button.addEventListener("click", () => {
    device = button.dataset.device;
    for (const b of document.querySelectorAll("[data-device]"))
      b.setAttribute("aria-pressed", String(b === button));
    $(".preview-mat").className = "preview-mat is-" + device;
    renderPreview();
  });
$("#preview-play").addEventListener("click", () =>
  playing !== null ? stopPreview() : playPreview(),
);
$("#workspace-name").addEventListener("input", (event) => {
  workspace.name = event.target.value;
  markDirty();
});
$("#save-workspace").addEventListener("click", () => void run(save));
$("#copy-private").addEventListener(
  "click",
  () =>
    void copyText(
      privateLink(),
      "Private studio link copied. Anyone with it can edit and review this demo.",
    ),
);
for (const button of document.querySelectorAll("[data-tab]")) {
  button.addEventListener("click", () => showTab(button.dataset.tab));
  button.addEventListener("keydown", (event) => {
    const tabs = [...document.querySelectorAll("[data-tab]")];
    let i = tabs.indexOf(button);
    if (event.key === "ArrowRight") i = (i + 1) % tabs.length;
    else if (event.key === "ArrowLeft") i = (i + tabs.length - 1) % tabs.length;
    else if (event.key === "Home") i = 0;
    else if (event.key === "End") i = tabs.length - 1;
    else return;
    event.preventDefault();
    tabs[i].focus();
    showTab(tabs[i].dataset.tab);
  });
}
$("#add-slide").addEventListener("click", () => {
  if (workspace.scenes.length >= 30) {
    status("This demo supports up to 30 slides.", true);
    return;
  }
  const s = createScene(scene().template);
  s.screenIds = workspace.screens.map((s) => s.id);
  workspace.scenes.push(s);
  markDirty();
  selectScene(workspace.scenes.length - 1);
});
$("#duplicate-slide").addEventListener("click", () => {
  if (workspace.scenes.length >= 30) return;
  const copy = structuredClone(scene());
  copy.id = crypto.randomUUID();
  workspace.scenes.splice(selected + 1, 0, copy);
  markDirty();
  selectScene(selected + 1);
});
$("#delete-slide").addEventListener("click", () => {
  if (workspace.scenes.length < 2) return;
  workspace.scenes.splice(selected, 1);
  markDirty();
  selectScene(Math.min(selected, workspace.scenes.length - 1));
});
for (const [selector, delta] of [
  ["#slide-left", -1],
  ["#slide-right", 1],
])
  $(selector).addEventListener("click", () => {
    const next = selected + delta;
    if (next < 0 || next >= workspace.scenes.length) return;
    [workspace.scenes[selected], workspace.scenes[next]] = [
      workspace.scenes[next],
      workspace.scenes[selected],
    ];
    markDirty();
    selectScene(next);
  });
$("#schedule-list").addEventListener("input", (event) => {
  const input = event.target;
  if (input.dataset.schedule) {
    const s = workspace.scenes[Number(input.dataset.scheduleScene)],
      key = input.dataset.schedule;
    s[key] =
      key === "duration"
        ? Number(input.value)
        : ["publishStarts", "publishEnds", "eventStarts", "eventEnds"].includes(
              key,
            )
          ? fromLocal(input.value)
          : input.value;
    markDirty();
  }
  if (input.dataset.recipientScene) {
    const s = workspace.scenes[Number(input.dataset.recipientScene)];
    s.screenIds = s.screenIds.filter((id) => id !== input.value);
    if (input.checked) s.screenIds.push(input.value);
    markDirty();
  }
});
$("#screen-list").addEventListener("input", (event) => {
  const input = event.target;
  if (input.dataset.screenField) {
    workspace.screens[Number(input.dataset.screenIndex)][
      input.dataset.screenField
    ] = input.type === "checkbox" ? input.checked : input.value;
    markDirty();
  }
});
$("#screen-list").addEventListener("click", (event) => {
  const button = event.target.closest("[data-copy-screen]");
  if (button)
    void copyText(
      displayLink(button.dataset.copyScreen),
      "Display link copied. Open it on the monitor, phone or tablet.",
    );
});
$("#add-screen").addEventListener("click", () => {
  if (workspace.screens.length >= 12) return;
  workspace.screens.push({
    id: crypto.randomUUID(),
    name: "New screen",
    location: "Add its location",
    format: "landscape",
    opens: "00:00",
    closes: "00:00",
    paused: false,
  });
  markDirty();
  renderScreens();
});
$("#confirm-review").addEventListener("change", (event) => {
  for (const s of workspace.scenes) s.permissions = event.target.checked;
  markDirty();
});
$("#send-review").addEventListener(
  "click",
  () =>
    void run(async () => {
      validateWorkspace(workspace, { publishing: true });
      await save();
      applyResult(await request(`/api/studio/${id}/review`, { version }));
      status(
        "Saved and sent for review. Check the previews, then approve to update the screens.",
      );
    }),
);
$("#approve-workspace").addEventListener(
  "click",
  () =>
    void run(async () => {
      if (dirty || publication !== "review")
        throw new Error("Save and send the current draft for review first.");
      applyResult(
        await request(`/api/studio/${id}/approve`, {
          version,
          reviewer: $("#reviewer").value,
        }),
      );
      status(
        "Approved. Connected players check for this version every 15 seconds.",
      );
      renderScreens();
    }),
);
$("#withdraw-workspace").addEventListener(
  "click",
  () =>
    void run(async () => {
      if (!confirm("Withdraw this entire loop from its connected screens?"))
        return;
      const unsaved = dirty;
      applyResult(await request(`/api/studio/${id}/withdraw`, { version }));
      dirty = unsaved;
      if (dirty) $("#save-state").textContent = "Unsaved changes";
      updatePublication();
      status(
        "Withdrawn. Connected screens will clear on their next check. Offline screens need follow-up.",
      );
    }),
);
async function upload(input, logo = false) {
  const file = input.files[0];
  if (!file) return;
  if (file.size > 8 * 1024 * 1024) {
    status("Choose a file up to 8 MB, or use a public media URL.", true);
    input.value = "";
    return;
  }
  await run(async () => {
    await save();
    status("Uploading media…");
    const uploaded = await request(`/api/studio/${id}/media`, file, {
      upload: true,
    });
    if (logo && uploaded.type !== "image")
      throw new Error("Choose an image for the logo.");
    if (logo) scene().logo = uploaded.url;
    else {
      scene().media = {
        ...scene().media,
        url: uploaded.url,
        type: uploaded.type,
      };
      scene().credit = "";
    }
    markDirty();
    renderForm();
    renderPreview();
    status(
      "Media uploaded. Save the draft, then review it before updating screens.",
    );
  });
  input.value = "";
}
$("#media-upload").addEventListener(
  "change",
  (event) => void upload(event.target),
);
$("#logo-upload").addEventListener(
  "change",
  (event) => void upload(event.target, true),
);
$("#export-workspace").addEventListener("click", () => {
  try {
    validateWorkspace(workspace);
    const url = URL.createObjectURL(
      new Blob(
        [JSON.stringify({ schema: "snn-studio.v1", workspace }, null, 2)],
        { type: "application/json" },
      ),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "straddie-screen-project.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status(
      "Project exported. It contains public media links, not editing credentials.",
    );
  } catch (err) {
    status(err.message, true);
  }
});
$("#import-workspace").addEventListener(
  "change",
  (event) =>
    void run(async () => {
      const file = event.target.files[0];
      if (!file) return;
      if (file.size > 180000)
        throw new Error("Choose a project file under 180 KB.");
      const data = JSON.parse(await file.text());
      if (data.schema !== "snn-studio.v1")
        throw new Error("Choose a Straddie screen project file.");
      validateWorkspace(data.workspace);
      if (dirty && !confirm("Replace unsaved edits with this project?")) return;
      workspace = data.workspace;
      selected = 0;
      markDirty();
      renderAll();
      $("#save-state").textContent = "Imported changes, not saved";
      status(
        "Project imported into this draft. Save and review it to update your screens.",
      );
      event.target.value = "";
    }),
);
$("#new-workspace").addEventListener("click", () => {
  if (dirty && !confirm("Start again and discard unsaved changes?")) return;
  workspace = createWorkspace();
  selected = 0;
  id = "";
  token = "";
  version = 0;
  publishedVersion = 0;
  publication = "draft";
  history = [];
  seen = [];
  dirty = false;
  window.history.replaceState(null, "", location.pathname);
  renderAll();
  status("New workspace. Your previously saved workspaces remain below.");
});
window.addEventListener("beforeunload", (event) => {
  if (dirty) {
    event.preventDefault();
    event.returnValue = "";
  }
});
new ResizeObserver(() => {
  fitPreview();
  resizeThumbnails();
}).observe($("#preview-frame"));
window.addEventListener("resize", resizeThumbnails);
renderAll();
const hash = /^#([a-f0-9-]{36})\.([a-f0-9]{64})$/.exec(location.hash);
const requested = new URLSearchParams(location.search).get("workspace");
const credentials = hash
  ? { id: hash[1], token: hash[2] }
  : requested
    ? recent().find((w) => w.id === requested)
    : null;
if (credentials) void run(() => loadWorkspace(credentials));
else if (requested)
  status(
    "Open the private studio link to edit this workspace. Public display links do not provide editing access.",
    true,
  );
if ("serviceWorker" in navigator)
  navigator.serviceWorker.register("./studio-sw.js").catch(() => {});
