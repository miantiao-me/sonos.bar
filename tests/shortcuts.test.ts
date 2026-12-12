import assert from "node:assert/strict";
import { afterEach, beforeEach, test, vi } from "vite-plus/test";
import manifest from "../manifest.ts";
import sonos from "../src/index.ts";
import { groups, isRead, living, mock } from "./fixtures.ts";
import { host, settled, text } from "./helpers.ts";

beforeEach(host);
afterEach(async () => {
  vi.useRealTimers();
  await sonos.event("lifecycle", { type: "stop" });
});

function dashboard() {
  const fixture = mock();
  const keys = () => fixture.panel().props?.shortcuts as Record<string, () => unknown>;
  const writes = () => fixture.calls.filter((call) => !isRead(call));
  return { ...fixture, keys, writes };
}

test("one speaker IP enables panel keys without claiming any global keys", async () => {
  const { writes } = dashboard();
  const registerShortcut = vi.fn();
  Object.assign($metrix, { registerShortcut });
  assert.deepEqual(
    manifest.inputs?.filter((i) => i.required).map((i) => i.name),
    ["host"],
  );
  assert.ok(manifest.inputs?.every((i) => i.type !== "shortcut" || !i.default));
  const env = { inputs: { host: living } };
  await sonos.scheduled(env);
  assert.equal(registerShortcut.mock.calls.length, 0);
  const keys = () => sonos.render(env).panel.props?.shortcuts as Record<string, () => unknown>;
  for (const key of ["Space", "Left", "Right", "M", "S", "R"]) {
    await keys()[key]();
  }
  assert.deepEqual(
    writes().map((call) => call.action),
    ["Pause", "Previous", "Next", "SetGroupMute", "SetPlayMode", "SetPlayMode"],
  );
  assert.ok(writes().every((call) => call.ip === living));
  assert.match(writes()[4].body, /SHUFFLE_NOREPEAT/);
  assert.match(writes()[5].body, /REPEAT_ALL/);
});

test("repeated arrows combine changes, clamp volume and seek within the track", async () => {
  const { c, keys, writes } = dashboard();
  vi.useFakeTimers();
  await c.refresh();
  const { Up, Down } = keys();
  Up();
  Up();
  Down();
  await vi.advanceTimersByTimeAsync(300);
  assert.deepEqual(
    writes().map((call) => call.action),
    ["SnapshotGroupVolume", "SetGroupVolume"],
  );
  assert.match(writes()[1].body, /<DesiredVolume>47</);
  for (let i = 0; i < 16; i++) keys().Up();
  await vi.advanceTimersByTimeAsync(300);
  assert.match(writes()[3].body, /<DesiredVolume>100</);
  keys()["Shift+Right"]();
  keys()["Shift+Right"]();
  assert.equal(c.position, 20);
  await vi.advanceTimersByTimeAsync(300);
  assert.match(writes()[4].body, /<Target>0:00:20</);
  keys()["Shift+Left"]();
  assert.equal(c.position, 0);
  await vi.advanceTimersByTimeAsync(300);
});

test("help and navigation return to the right page and leave confirmations alone", async () => {
  const { c, panel, keys, press, writes } = dashboard();
  await c.refresh();
  keys()["CmdOrCtrl+2"]();
  keys()["Shift+/"]();
  assert.match(text(panel()), /Keyboard shortcuts/);
  keys().Escape();
  assert.equal(c.page, "playing");
  await press("More");
  await press("Keyboard shortcuts");
  keys()["Shift+/"]();
  assert.equal(c.page, "more");
  await keys()["CmdOrCtrl+3"]();
  await press("Remove from queue · Pacific");
  assert.deepEqual(Object.keys(keys()), ["Escape"]);
  keys().Escape();
  assert.equal(c.page, "queue");
  await keys()["CmdOrCtrl+4"]();
  assert.equal(c.page, "system");
  keys()["CmdOrCtrl+1"]();
  assert.equal(c.page, "home");
  assert.equal(writes().length, 0);
});

test("radio falls back to Stop, external inputs keep only supported audio controls", async () => {
  const { c, keys, data, writes, panel } = dashboard();
  data.GetZoneGroupState = groups([1]);
  data.GetMediaInfo = "<CurrentURI>x-sonosapi-stream:station</CurrentURI>";
  data.GetCurrentTransportActions = "<Actions>Stop, Play</Actions>";
  await c.refresh();
  await keys().Space();
  assert.equal(writes()[0].action, "Stop");
  for (const uri of ["x-sonos-htastream:RINCON_1:spdif", "x-rincon-stream:RINCON_1"]) {
    data.GetMediaInfo = `<CurrentURI>${uri}</CurrentURI>`;
    await c.refresh();
    for (const absent of ["CmdOrCtrl+4", "Space", "Left", "Right", "Shift+Right", "S", "R"])
      assert.equal(keys()[absent], undefined, absent);
    keys()["Shift+/"]();
    assert.doesNotMatch(text(panel()), /Space|Shift|Shuffle|track/);
    keys().Escape();
    await keys().M();
    assert.equal(writes().at(-1)?.action, "SetMute");
  }
  c.state.updatedAt -= 60000;
  assert.equal(keys().Up, undefined);
  assert.ok(keys()["CmdOrCtrl+R"]);
});

const shortcut = (accelerator: string) => sonos.event("shortcut", { accelerator });
const settings = (inputs: Record<string, string>) =>
  sonos.scheduled({ inputs: { host: living, ...inputs } });
const key = "Ctrl+Alt+P";

test("global controls follow changes while collapsed, release on stop and ignore invalid IPs", async () => {
  const { writes, data } = dashboard();
  const registerShortcut = vi.fn(),
    unregisterShortcut = vi.fn();
  Object.assign($metrix, { registerShortcut, unregisterShortcut });
  await settings({ host: "invalid", toggleKey: key });
  await settings({ toggleKey: key });
  await sonos.event("lifecycle", { type: "collapse" });
  await shortcut(key);
  await settings({ nextKey: key });
  await shortcut(key);
  data.GetMediaInfo = "<CurrentURI>x-rincon-stream:RINCON_1</CurrentURI>";
  await settings({ nextKey: key });
  await shortcut(key);
  await sonos.event("lifecycle", { type: "stop" });
  await shortcut(key);
  assert.deepEqual(registerShortcut.mock.calls, [[key]]);
  assert.deepEqual(unregisterShortcut.mock.calls, [[key]]);
  assert.deepEqual(
    writes().map((call) => call.action),
    ["Pause", "Next"],
  );
});

test("unavailable and duplicate shortcuts leave other bindings usable without repeated alerts", async () => {
  const { writes } = dashboard();
  const toast = vi.fn();
  const registerShortcut = vi.fn(async (value: string) => {
    if (value === "Alt+R") throw new Error("already in use");
  });
  Object.assign($metrix, { registerShortcut, unregisterShortcut: vi.fn(), toast });
  const inputs = { toggleKey: key, muteKey: key, nextKey: "Alt+R", previousKey: "Alt+L" };
  await settings(inputs);
  await settings(inputs);
  for (const value of [key, "Alt+R", "Alt+L"]) await shortcut(value);
  assert.equal(toast.mock.calls.length, 1);
  assert.deepEqual(
    writes().map((call) => call.action),
    ["Previous"],
  );
  await settings({});
  await shortcut("Alt+L");
  assert.equal(writes().length, 1);
});

test("a late registration cannot reactivate a cleared global shortcut", async () => {
  const { writes } = dashboard();
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  const unregisterShortcut = vi.fn();
  Object.assign($metrix, { registerShortcut: () => pending, unregisterShortcut });
  const first = settings({ toggleKey: key });
  await settled();
  const cleared = settings({});
  release();
  await Promise.all([first, cleared]);
  await shortcut(key);
  assert.deepEqual(unregisterShortcut.mock.calls, [[key]]);
  assert.equal(writes().length, 0);
});
