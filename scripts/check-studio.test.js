import test from "node:test";
import assert from "node:assert/strict";
import {
  createWorkspace,
  createScene,
  validateWorkspace,
  activeScenes,
  screenIsOpen,
  safeMediaUrl,
  fromLocal,
  localInput,
  escapeHtml,
  contrast,
} from "../public/studio-model.js";

test("six distinct template types and passive portrait screens", () => {
  const w = createWorkspace();
  assert.deepEqual(
    w.scenes.map((s) => s.template),
    ["welcome", "bus", "pub", "sport", "events", "wildlife"],
  );
  assert.equal(w.screens[1].format, "portrait");
  assert.equal(activeScenes(w, "portrait").length, 6);
  assert.equal(validateWorkspace(w), w);
  assert.throws(
    () => validateWorkspace(w, { publishing: true }),
    /permissions/,
  );
  for (const s of w.scenes) s.permissions = true;
  assert.equal(validateWorkspace(w, { publishing: true }), w);
});
test("display start and expiry are exact and separate from event times", () => {
  const w = createWorkspace(),
    s = w.scenes[0];
  w.scenes = [s];
  s.publishStarts = "2026-12-08T09:00:00+10:00";
  s.publishEnds = "2026-12-08T10:00:00+10:00";
  s.eventStarts = "2026-12-15T09:00:00+10:00";
  s.eventEnds = "2026-12-15T10:00:00+10:00";
  assert.equal(
    activeScenes(w, "main", Date.parse(s.publishStarts) - 1).length,
    0,
  );
  assert.equal(activeScenes(w, "main", Date.parse(s.publishStarts)).length, 1);
  assert.equal(activeScenes(w, "main", Date.parse(s.publishEnds)).length, 0);
  s.screenIds = ["portrait"];
  assert.equal(activeScenes(w, "main", Date.parse(s.publishStarts)).length, 0);
  assert.equal(
    activeScenes(w, "portrait", Date.parse(s.publishStarts)).length,
    1,
  );
});
test("venue hours support overnight operation and pausing", () => {
  const screen = { opens: "20:00", closes: "02:00", paused: false };
  assert.equal(
    screenIsOpen(screen, Date.parse("2026-12-08T23:00:00+10:00")),
    true,
  );
  assert.equal(
    screenIsOpen(screen, Date.parse("2026-12-09T01:59:00+10:00")),
    true,
  );
  assert.equal(
    screenIsOpen(screen, Date.parse("2026-12-09T02:00:00+10:00")),
    false,
  );
  screen.paused = true;
  assert.equal(
    screenIsOpen(screen, Date.parse("2026-12-08T23:00:00+10:00")),
    false,
  );
});
test("invalid media, destinations, colours, timing and duplicate IDs are rejected", () => {
  for (const mutate of [
    (w) => (w.scenes[0].media.url = "javascript:alert(1)"),
    (w) => (w.scenes[0].media.url = "data:text/html,hi"),
    (w) => (w.scenes[0].screenIds = ["absent"]),
    (w) => (w.scenes[0].duration = 0),
    (w) => (w.scenes[0].theme.text = "red"),
    (w) => (w.scenes[0].publishEnds = ""),
    (w) => (w.scenes[0].eventStarts = "tomorrow"),
    (w) => (w.scenes[0].eventStarts = "2026-02-30T09:00:00+10:00"),
    (w) => (w.screens[0].id = w.screens[1].id),
    (w) => (w.scenes[0].layers = ["content"]),
  ]) {
    const w = createWorkspace();
    mutate(w);
    assert.throws(() => validateWorkspace(w));
  }
  assert.equal(safeMediaUrl("https://user:pass@example.com/a.mp4"), false);
  assert.equal(safeMediaUrl("./assets/point-lookout.webp"), true);
  assert.equal(safeMediaUrl("https://example.com/video.mp4"), true);
  assert.equal(
    escapeHtml('<script>"x"</script>'),
    "&lt;script&gt;&quot;x&quot;&lt;/script&gt;",
  );
});
test("Queensland input conversions do not depend on browser timezone", () => {
  const stamp = fromLocal("2026-12-08T09:15");
  assert.equal(stamp, "2026-12-08T09:15:00+10:00");
  assert.equal(localInput(stamp), "2026-12-08T09:15");
  assert.equal(localInput("2026-12-07T23:15:00Z"), "2026-12-08T09:15");
  assert.equal(contrast("#000000", "#ffffff"), 21);
});
test("fresh scene instances cannot overwrite another template or workspace", () => {
  const a = createScene("pub"),
    b = createScene("pub");
  a.cards[0].value = "Changed";
  a.theme.accent = "#000000";
  assert.notEqual(a.id, b.id);
  assert.notEqual(a.cards[0].value, b.cards[0].value);
  assert.notEqual(a.theme.accent, b.theme.accent);
});
