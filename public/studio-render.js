import { escapeHtml as e, safeMediaUrl } from "./studio-model.js";
export function renderScene(
  host,
  s,
  {
    demo = true,
    format = "landscape",
    reviewedAt = "",
    trustedMedia = null,
  } = {},
) {
  host.className = `scene template-${s.template} motion-${s.motion} format-${format}`;
  for (const key of ["background", "text", "accent", "surface"])
    host.style.setProperty(`--scene-${key}`, s.theme[key]);
  host.style.setProperty("--overlay", s.overlay / 100);
  const visible = (key) => !s.hiddenLayers.includes(key);
  const layer = (key, html) =>
    visible(key)
      ? `<div class="scene-layer layer-${key}" style="z-index:${s.layers.indexOf(key) + 1}">${html}</div>`
      : "";
  const url = trustedMedia
    ? trustedMedia.get(s.media.url) || ""
    : safeMediaUrl(s.media.url)
      ? s.media.url
      : "";
  const logo = trustedMedia
    ? trustedMedia.get(s.logo) || ""
    : s.logo && safeMediaUrl(s.logo)
      ? s.logo
      : "";
  const media = url
    ? s.media.type === "video"
      ? `<video class="scene-media" src="${e(url)}" muted playsinline autoplay ${s.videoRule === "duration" ? "loop" : ""} preload="metadata" aria-label="Venue video"></video>`
      : `<img class="scene-media" src="${e(url)}" alt="" draggable="false">`
    : "";
  const cards = s.cards
    .map(
      (c, i) =>
        `<div class="scene-panel"><span class="panel-label">${e(c.label)}</span><strong class="panel-value">${e(c.value)}</strong><span class="panel-detail">${e(c.detail)}</span>${s.template === "bus" ? '<span class="departure-arrow" aria-hidden="true">↗</span>' : ""}</div>`,
    )
    .join("");
  const date = (v) =>
    v
      ? new Intl.DateTimeFormat("en-AU", {
          timeZone: "Australia/Brisbane",
          weekday: "short",
          day: "numeric",
          month: "short",
          hour: "numeric",
          minute: "2-digit",
        }).format(new Date(v))
      : "";
  const event = s.eventStarts
    ? `<p class="scene-event">${e(date(s.eventStarts))}${s.eventEnds ? " · Ends " + e(date(s.eventEnds)) : ""}</p>`
    : "";
  const source = s.sourceUrl
    ? `<a href="${e(s.sourceUrl)}" target="_blank" rel="noopener noreferrer">Check source ↗</a>`
    : "";
  const checked = reviewedAt
    ? " · Checked " +
      new Intl.DateTimeFormat("en-AU", {
        timeZone: "Australia/Brisbane",
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
      }).format(new Date(reviewedAt)) +
      " AEST"
    : "";
  host.innerHTML =
    layer("media", media) +
    layer("shade", '<div class="scene-shade"></div>') +
    layer(
      "graphic",
      '<div class="graphic-orbit"></div><div class="graphic-dot"></div><div class="graphic-line"></div>',
    ) +
    layer(
      "content",
      `<div class="scene-content"><div class="scene-intro"><p class="scene-kicker">${e(s.kicker)}</p><p class="scene-subtitle">${e(s.subtitle)}</p><h1>${e(s.title).replace(/\n/g, "<br>")}</h1><p class="scene-body">${e(s.body)}</p>${event}</div><div class="scene-panels">${cards}</div></div>`,
    ) +
    layer(
      "logo",
      `<div class="scene-brand">${logo ? `<img src="${e(logo)}" alt="Venue logo">` : '<span class="brand-spark" aria-hidden="true">✳</span>'}<span>${e(s.venue)}</span></div>`,
    ) +
    layer(
      "footer",
      `<div class="scene-footer"><div><span>${e(s.footer)}</span><small>${e(s.publisher)}${s.credit ? " · " + e(s.credit) : ""}${e(checked)}</small></div>${source}</div>`,
    ) +
    `<span class="scene-demo">${demo ? "DEMO" : ""}${s.template === "bus" ? " · EXAMPLE TIMES" : ""}</span>`;
  for (const el of host.querySelectorAll(".scene-media")) {
    el.style.objectFit = s.media.fit;
    el.style.objectPosition = `${s.media.position}% center`;
    el.addEventListener("error", () => {
      el.hidden = true;
      host.classList.add("media-unavailable");
    });
  }
  for (const video of host.querySelectorAll("video"))
    video.play().catch(() => host.classList.add("video-needs-play"));
}
