export const templates = [
  {
    id: "welcome",
    name: "Welcome",
    tag: "A warm island arrival",
    description: "Scenic welcome, local highlights and useful information.",
    image: "./assets/point-lookout.webp",
    colour: "#d8f38c",
  },
  {
    id: "bus",
    name: "Bus timetables",
    tag: "The next connection",
    description: "A clear departure board with route and source details.",
    image: "./assets/amity-jetty.webp",
    colour: "#f6c968",
  },
  {
    id: "pub",
    name: "Pub",
    tag: "Good company. Great nights.",
    description: "Food, entertainment and venue announcements.",
    image: "./assets/amity-jetty.webp",
    colour: "#f6af7c",
  },
  {
    id: "sport",
    name: "Sports club",
    tag: "Get out. Get amongst it.",
    description: "Sessions, fixtures, volunteers and club news.",
    image: "./assets/practice-beach-volleyball.webp",
    colour: "#c5f15c",
  },
  {
    id: "events",
    name: "Events",
    tag: "Something to look forward to",
    description: "A bold event poster with the details that matter.",
    image: "./assets/island-artists-workshop.webp",
    colour: "#e2b0ff",
  },
  {
    id: "wildlife",
    name: "Wildlife rescue",
    tag: "Look out for our island wildlife",
    description: "A prominent rescue contact and approved guidance.",
    image: "./assets/amity-jetty.webp",
    colour: "#b5d8bd",
  },
];
export const palettes = [
  {
    name: "Island",
    background: "#123c3d",
    text: "#fffdf3",
    accent: "#dcf5a1",
    surface: "#205154",
  },
  {
    name: "Sunset",
    background: "#38272c",
    text: "#fff4e6",
    accent: "#ffbc90",
    surface: "#55343c",
  },
  {
    name: "Ocean",
    background: "#123454",
    text: "#f1f9ff",
    accent: "#8fdef1",
    surface: "#1f4b69",
  },
  {
    name: "Paper",
    background: "#f3eedf",
    text: "#23382f",
    accent: "#abcf5a",
    surface: "#e4ddca",
  },
  {
    name: "Night",
    background: "#202126",
    text: "#fffaf4",
    accent: "#e1b7fa",
    surface: "#36343f",
  },
];
export const layerNames = {
  media: "Image or video",
  shade: "Colour overlay",
  graphic: "Motion graphic",
  content: "Main information",
  logo: "Venue logo",
  footer: "Source and footer",
};
const content = {
  welcome: {
    kicker: "MINJERRIBAH / NORTH STRADBROKE ISLAND",
    title: "Minjerribah.\nRoom to breathe.",
    subtitle: "Welcome to Straddie",
    body: "Settle in, find your bearings and make a day of it.",
    venue: "Your welcome point",
    footer: "Local knowledge. A warm welcome.",
    cards: [
      {
        label: "EXPLORE",
        value: "Find your next stop",
        detail: "Beaches, walks and local stories",
      },
      {
        label: "CONNECT",
        value: "What’s happening",
        detail: "Community events and activities",
      },
      {
        label: "ASK A LOCAL",
        value: "Start here",
        detail: "Add your visitor information",
      },
    ],
  },
  bus: {
    kicker: "YOUR NEXT CONNECTION",
    title: "Where are\nyou heading?",
    subtitle: "Bus departures",
    body: "Example times for layout testing. Check the operator for travel.",
    venue: "Choose your bus stop",
    footer: "Example timetable. Not for journey planning.",
    cards: [
      {
        label: "880",
        value: "09:15",
        detail: "Example departure · Point Lookout",
      },
      {
        label: "881",
        value: "09:40",
        detail: "Example departure · Amity Point",
      },
      {
        label: "880",
        value: "10:15",
        detail: "Example departure · Point Lookout",
      },
    ],
  },
  pub: {
    kicker: "YOUR LOCAL / ON ISLAND TIME",
    title: "Make yourself\nat home.",
    subtitle: "Your pub name",
    body: "A good feed, a catch-up and something on tonight.",
    venue: "Your venue",
    footer: "Add your opening hours and booking details.",
    cards: [
      {
        label: "FROM THE KITCHEN",
        value: "Today’s special",
        detail: "Add the dish, price and serving hours",
      },
      {
        label: "WHAT’S ON",
        value: "Live and local",
        detail: "Add the performer and session time",
      },
      {
        label: "COMMUNITY",
        value: "Around the island",
        detail: "Make room for a local notice",
      },
    ],
  },
  sport: {
    kicker: "SANDY SPORTS / MINJERRIBAH",
    title: "More play.\nMore good days.",
    subtitle: "See you on the sand",
    body: "Find a game, bring a mate and get amongst it.",
    venue: "Your sports club",
    footer: "Add your club contact and participation details.",
    cards: [
      {
        label: "NEXT SESSION",
        value: "Social volleyball",
        detail: "Add the confirmed time and location",
      },
      {
        label: "PITCH IN",
        value: "Lend a hand",
        detail: "Setup, welcoming and packing down",
      },
      {
        label: "CLUB NEWS",
        value: "Everyone starts somewhere",
        detail: "Add your membership or beginner information",
      },
    ],
  },
  events: {
    kicker: "MAKE A DATE OF IT",
    title: "A little colour.\nA lot of local.",
    subtitle: "Your next island event",
    body: "Artists, makers and good company. Put the practical details front and centre.",
    venue: "Your event venue",
    footer: "Add your event link, access information and booking details.",
    cards: [
      {
        label: "WHEN",
        value: "Set the date",
        detail: "Add event start and finish times",
      },
      {
        label: "WHERE",
        value: "Your venue",
        detail: "Add the entrance or meeting point",
      },
      {
        label: "COME ALONG",
        value: "Make a plan",
        detail: "Add the cost and booking details",
      },
    ],
  },
  wildlife: {
    kicker: "MINJERRIBAH / WILDLIFE RESCUE",
    title: "A small call.\nA big difference.",
    subtitle: "Spotted wildlife needing help?",
    body: "Use the nominated rescue organisation’s approved contact and instructions.",
    venue: "Your rescue organisation",
    footer: "Add the organisation’s verified public source.",
    cards: [
      {
        label: "RESCUE CONTACT",
        value: "Add verified number",
        detail: "Confirm the organisation and contact hours",
      },
      {
        label: "LOCATION",
        value: "Help them find it",
        detail: "Use the reporting method approved by the rescue team",
      },
      {
        label: "GUIDANCE",
        value: "Use approved advice",
        detail: "Add the rescue organisation’s exact instructions",
      },
    ],
  },
};
export function createScene(template = "welcome", now = Date.now()) {
  const t = templates.find((t) => t.id === template) || templates[0];
  const s = {
    id: crypto.randomUUID(),
    template: t.id,
    ...structuredClone(content[t.id]),
    publisher: "Your venue",
    sourceUrl: "",
    credit:
      t.id === "sport"
        ? "Concept illustration · Strange But True / Aura of Intelligence"
        : t.id === "events"
          ? "AI illustration · Straddie Noticeboard Network"
          : t.id === "welcome"
            ? "Sarah Barry · CC BY 4.0"
            : "Pacificwizard · CC0",
    theme: {
      ...palettes[t.id === "pub" ? 1 : t.id === "events" ? 4 : 0],
      accent: t.colour,
    },
    media: { url: t.image, type: "image", fit: "cover", position: 50 },
    logo: "",
    motion: "gentle",
    overlay: 45,
    duration: 15,
    videoRule: "duration",
    layers: Object.keys(layerNames),
    hiddenLayers: [],
    publishStarts: "",
    publishEnds: new Date(now + 30 * 86400000).toISOString(),
    eventStarts: "",
    eventEnds: "",
    screenIds: ["main", "portrait", "club", "portable"],
    permissions: false,
  };
  if (t.id === "wildlife") {
    s.venue = "Wildlife Rescue Minjerribah";
    s.publisher = "SNN source-linked demonstration";
    s.sourceUrl = "https://stradbrokeisland.com/wildlife-rescue-minjerribah/";
    s.footer =
      "Public rescue listing checked 8 December 2026. Organisation participation is not implied.";
    s.body =
      "For injured island wildlife, contact Wildlife Rescue Minjerribah. Follow the rescue team’s instructions.";
    s.cards = [
      {
        label: "WILDLIFE RESCUE MINJERRIBAH",
        value: "0448 466 556",
        detail: "Public rescue contact for North Stradbroke Island",
      },
      {
        label: "NEED HELP?",
        value: "Call the rescue team",
        detail: "Use the linked public listing to check contact details",
      },
      {
        label: "LOOKING TO HELP?",
        value: "Volunteer locally",
        detail: "Ask the organisation how to get involved",
      },
    ];
  }
  if (t.id === "bus")
    s.sourceUrl =
      "https://jp.translink.com.au/plan-your-journey/timetables/bus/f/880";
  return s;
}
export function createWorkspace() {
  return {
    name: "My Straddie screen demo",
    screens: [
      {
        id: "main",
        name: "Welcome screen",
        location: "Your reception or foyer",
        format: "landscape",
        opens: "00:00",
        closes: "00:00",
        paused: false,
      },
      {
        id: "portrait",
        name: "Vertical screen",
        location: "Your entrance or window",
        format: "portrait",
        opens: "00:00",
        closes: "00:00",
        paused: false,
      },
      {
        id: "club",
        name: "Club screen",
        location: "Your pub or sports club",
        format: "landscape",
        opens: "00:00",
        closes: "00:00",
        paused: false,
      },
      {
        id: "portable",
        name: "Tablet display",
        location: "Your portable display",
        format: "landscape",
        opens: "00:00",
        closes: "00:00",
        paused: false,
      },
    ],
    scenes: templates.map((t) => createScene(t.id)),
  };
}
export function safeMediaUrl(value) {
  if (!value) return true;
  if (
    /^\.\/assets\/[a-zA-Z0-9/_.-]+$/.test(value) ||
    /^\/media\/[a-f0-9-]+\/[a-f0-9-]+$/.test(value)
  )
    return true;
  try {
    const u = new URL(value);
    return u.protocol === "https:" && !u.username && !u.password;
  } catch {
    return false;
  }
}
export function validateWorkspace(w, { publishing = false } = {}) {
  const fail = (m) => {
    throw new Error(m);
  };
  const text = (v, n = 600) => typeof v === "string" && v.length <= n;
  const keys = (value, allowed) =>
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).every((k) => allowed.includes(k));
  if (!keys(w, ["name", "screens", "scenes"]))
    fail("Workspace metadata is controlled by the server.");
  const stamp = (v) => {
    if (v === "") return true;
    if (typeof v !== "string") return false;
    const m =
      /^(\d{4})-(\d\d)-(\d\d)T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00))$/.exec(
        v,
      );
    if (!m || !Number.isFinite(Date.parse(v))) return false;
    const d = new Date(0);
    d.setUTCFullYear(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return (
      d.getUTCFullYear() === Number(m[1]) &&
      d.getUTCMonth() === Number(m[2]) - 1 &&
      d.getUTCDate() === Number(m[3])
    );
  };
  if (
    !w ||
    !text(w.name, 100) ||
    !w.name.trim() ||
    !Array.isArray(w.screens) ||
    !w.screens.length ||
    w.screens.length > 12 ||
    !Array.isArray(w.scenes) ||
    !w.scenes.length ||
    w.scenes.length > 30
  )
    fail("Give the workspace a name, 1 to 12 screens and 1 to 30 slides.");
  const ids = new Set();
  for (const s of w.screens) {
    if (
      !keys(s, [
        "id",
        "name",
        "location",
        "format",
        "opens",
        "closes",
        "paused",
      ])
    )
      fail("Check the supported screen fields.");
    if (
      !s ||
      typeof s.id !== "string" ||
      !/^[a-zA-Z0-9-]{1,60}$/.test(s.id) ||
      ids.has(s.id) ||
      !text(s.name, 100) ||
      !s.name.trim() ||
      !text(s.location, 160) ||
      !["landscape", "portrait"].includes(s.format) ||
      typeof s.paused !== "boolean" ||
      ![s.opens, s.closes].every(
        (t) => typeof t === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(t),
      )
    )
      fail("Check the screen names, orientation and operating hours.");
    ids.add(s.id);
  }
  const sceneIds = new Set();
  for (const s of w.scenes) {
    if (
      !keys(s, [
        "id",
        "template",
        "kicker",
        "title",
        "subtitle",
        "body",
        "venue",
        "footer",
        "cards",
        "publisher",
        "sourceUrl",
        "credit",
        "theme",
        "media",
        "logo",
        "motion",
        "overlay",
        "duration",
        "videoRule",
        "layers",
        "hiddenLayers",
        "publishStarts",
        "publishEnds",
        "eventStarts",
        "eventEnds",
        "screenIds",
        "permissions",
      ]) ||
      !keys(s.media, ["url", "type", "fit", "position"]) ||
      !keys(s.theme, ["name", "background", "text", "accent", "surface"]) ||
      !Array.isArray(s.cards) ||
      !s.cards.every((c) => keys(c, ["label", "value", "detail"]))
    )
      fail("Approval and access fields cannot be supplied as slide content.");
    if (
      !s ||
      typeof s.id !== "string" ||
      !/^[a-zA-Z0-9-]{1,60}$/.test(s.id) ||
      sceneIds.has(s.id) ||
      !templates.some((t) => t.id === s.template)
    )
      fail("Check the slide identity and template.");
    sceneIds.add(s.id);
    for (const k of ["title", "subtitle", "kicker", "venue", "publisher"])
      if (!text(s[k], 160))
        fail("Keep headings and venue details under 160 characters.");
    if (!s.title.trim() || !s.publisher.trim())
      fail("Add a title and publisher.");
    for (const k of ["body", "footer", "credit"])
      if (!text(s[k], 600)) fail("Keep descriptions under 600 characters.");
    if (
      !text(s.sourceUrl, 2048) ||
      (s.sourceUrl && !/^https:\/\//.test(s.sourceUrl)) ||
      !safeMediaUrl(s.sourceUrl) ||
      !text(s.logo, 2048) ||
      !safeMediaUrl(s.logo)
    )
      fail("Use public HTTPS links without sign-in details.");
    if (
      !s.media ||
      !["image", "video"].includes(s.media.type) ||
      !["cover", "contain"].includes(s.media.fit) ||
      !text(s.media.url, 2048) ||
      !safeMediaUrl(s.media.url) ||
      !Number.isFinite(s.media.position) ||
      s.media.position < 0 ||
      s.media.position > 100
    )
      fail("Check the image or video settings.");
    if (
      !s.theme ||
      !["background", "text", "accent", "surface"].every((k) =>
        /^#[0-9a-f]{6}$/i.test(s.theme[k]),
      )
    )
      fail("Choose valid six-digit colours.");
    if (
      !["none", "gentle", "float"].includes(s.motion) ||
      !Number.isFinite(s.overlay) ||
      s.overlay < 0 ||
      s.overlay > 90 ||
      !Number.isInteger(s.duration) ||
      s.duration < 5 ||
      s.duration > 120 ||
      !["duration", "end"].includes(s.videoRule)
    )
      fail(
        "Set a slide duration from 5 to 120 seconds and check the motion controls.",
      );
    if (
      !Array.isArray(s.layers) ||
      s.layers.length !== 6 ||
      new Set(s.layers).size !== 6 ||
      !s.layers.every((k) => k in layerNames) ||
      !Array.isArray(s.hiddenLayers) ||
      !s.hiddenLayers.every((k) => k in layerNames)
    )
      fail("Check the slide layers.");
    if (
      !Array.isArray(s.cards) ||
      s.cards.length > 4 ||
      !s.cards.every(
        (c) => c && ["label", "value", "detail"].every((k) => text(c[k], 160)),
      )
    )
      fail("Keep up to four short information panels.");
    if (
      !Array.isArray(s.screenIds) ||
      new Set(s.screenIds).size !== s.screenIds.length ||
      !s.screenIds.length ||
      !s.screenIds.every((id) => ids.has(id))
    )
      fail("Choose at least one existing screen for each slide.");
    if (
      !["publishStarts", "publishEnds", "eventStarts", "eventEnds"].every((k) =>
        stamp(s[k]),
      ) ||
      !s.publishEnds ||
      (s.publishStarts &&
        Date.parse(s.publishStarts) >= Date.parse(s.publishEnds)) ||
      (s.eventStarts &&
        s.eventEnds &&
        Date.parse(s.eventStarts) >= Date.parse(s.eventEnds))
    )
      fail("Check the display and event start/finish times.");
    if (typeof s.permissions !== "boolean" || (publishing && !s.permissions))
      fail(
        "Confirm the facts and media permissions on every slide before approval.",
      );
  }
  return w;
}
export function screenIsOpen(screen, now = Date.now()) {
  if (screen.paused) return false;
  if (screen.opens === screen.closes) return true;
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Australia/Brisbane",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(now));
  return screen.opens < screen.closes
    ? time >= screen.opens && time < screen.closes
    : time >= screen.opens || time < screen.closes;
}
export function activeScenes(workspace, screenId, now = Date.now()) {
  const screen = workspace.screens.find((s) => s.id === screenId);
  if (!screen || !screenIsOpen(screen, now)) return [];
  return workspace.scenes.filter(
    (s) =>
      s.screenIds.includes(screenId) &&
      (!s.publishStarts || Date.parse(s.publishStarts) <= now) &&
      now < Date.parse(s.publishEnds),
  );
}
export function localInput(value) {
  return value
    ? new Date(Date.parse(value) + 10 * 3600000).toISOString().slice(0, 16)
    : "";
}
export function fromLocal(value) {
  return value ? `${value}:00+10:00` : "";
}
export function escapeHtml(value = "") {
  return String(value).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
}
export function contrast(a, b) {
  const l = (c) => {
    const rgb = c
      .slice(1)
      .match(/../g)
      .map((x) => parseInt(x, 16) / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  };
  const x = l(a),
    y = l(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
