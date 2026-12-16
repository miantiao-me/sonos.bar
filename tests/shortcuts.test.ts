import assert from "node:assert/strict";
import { afterEach, beforeEach, test, vi } from "vite-plus/test";
import manifest from "../manifest.ts";
import sonos from "../src/index.ts";
import { view } from "../src/views.ts";
import { groups, isRead, living, mock } from "./fixtures.ts";
import { host, settled, text, nodes, click, find } from "./helpers.ts";

beforeEach(host);
afterEach(async () => {
  vi.useRealTimers();
  await sonos.event("lifecycle", { type: "stop" });
});

function dashboard() {
  const fixture = mock();
  fixture.c.shortcutsEnabled = true;
  const keys = () => fixture.panel().props?.shortcuts as Record<string, () => unknown>;
  const writes = () => fixture.calls.filter((call) => !isRead(call));
  return { ...fixture, keys, writes };
}

test("one IP works with shortcuts off by default and enabling panel keys claims no global keys", async () => {
  const { writes } = dashboard();
  const registerShortcut = vi.fn<(accelerator: string) => Promise<void>>();
  Object.assign($metrix, { registerShortcut });
  assert.deepEqual(
    manifest.inputs?.filter((i) => i.required).map((i) => i.name),
    ["host"],
  );
  assert.equal(manifest.inputs?.find((i) => i.name === "shortcutsEnabled")?.default, "false");
  const basic = { inputs: { host: living } };
  await sonos.scheduled(basic);
  assert.equal(sonos.render(basic).panel.props?.shortcuts, undefined);
  const env = { inputs: { host: living, shortcutsEnabled: true } };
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
  await press("Track options · Pacific");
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
    assert.ok(!text(panel()).includes("Shuffle"));
    await keys().M();
    assert.equal(writes().at(-1)?.action, "SetMute");
  }
  c.state.updatedAt -= 60000;
  assert.equal(keys().Up, undefined);
  assert.ok(keys()["CmdOrCtrl+R"]);
});

function globalSetup() {
  const fixture = dashboard();
  const { c } = fixture;
  const settings = (inputs: Record<string, string>) => {
    c.bindings.global = inputs;
    return Promise.all([c.refresh(), c.shortcuts.sync(c)]);
  };
  const shortcut = (value: string) => c.shortcuts.handle(c, value);
  return { ...fixture, settings, shortcut };
}

const key = "Ctrl+Alt+P";

test("global controls follow changes while collapsed and release on stop", async () => {
  const { writes, data, settings, shortcut, c } = globalSetup();
  const registerShortcut = vi.fn<(accelerator: string) => Promise<void>>(),
    unregisterShortcut = vi.fn<(accelerator: string) => Promise<void>>();
  Object.assign($metrix, { registerShortcut, unregisterShortcut });

  await settings({ toggleKey: key });
  c.panelOpen = false;
  await shortcut(key);
  await settings({ nextKey: key });
  await shortcut(key);
  data.GetMediaInfo = "<CurrentURI>x-rincon-stream:RINCON_1</CurrentURI>";
  await settings({ nextKey: key });
  await shortcut(key);
  await c.shortcuts.sync();
  await shortcut(key);
  assert.deepEqual(registerShortcut.mock.calls, [[key]]);
  assert.deepEqual(unregisterShortcut.mock.calls, [[key]]);
  assert.deepEqual(
    writes().map((call) => call.action),
    ["Pause", "Next"],
  );
});

test("unavailable and duplicate shortcuts leave other bindings usable without repeated alerts", async () => {
  const { writes, settings, shortcut } = globalSetup();
  const toast = vi.fn<(message: string) => void>();
  const registerShortcut = vi.fn<(value: string) => Promise<void>>(async (value: string) => {
    if (value === "Alt+R") throw new Error("already in use");
  });
  Object.assign($metrix, {
    registerShortcut,
    unregisterShortcut: vi.fn<(accelerator: string) => Promise<void>>(),
    toast,
  });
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
  const { writes, settings, shortcut } = globalSetup();
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  const unregisterShortcut = vi.fn<(accelerator: string) => Promise<void>>();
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

test("only enabled settings allow recording, disabling releases keys and preserves choices", async () => {
  const { calls } = mock();
  const registerShortcut = vi.fn<(accelerator: string) => Promise<void>>(),
    unregisterShortcut = vi.fn<(accelerator: string) => Promise<void>>();
  Object.assign($metrix, { registerShortcut, unregisterShortcut, platform: "darwin" });
  const inputs = { host: living, shortcutsEnabled: true };
  const env = { inputs };
  const panel = () => sonos.render(env).panel;
  const keys = () => panel().props?.shortcuts as Record<string, () => unknown>;
  const record = async (scope: string, k: string, mods = {}) => {
    const change = find(panel(), "Shortcut scope").props?.onChange as (index: number) => void;
    change(scope === "panel" ? 0 : 1);
    await click(find(panel(), "Next track"));
    const fn = nodes(panel()).find((node) => node.props?.onKeyDown)?.props?.onKeyDown as (
      arg: unknown,
    ) => unknown;
    await fn({ key: k, mods });
  };
  await sonos.scheduled(env);
  keys()["Shift+/"]();
  await record("panel", "n");
  assert.equal(keys().Right, undefined);
  assert.ok(keys().N);
  await record("global", "n", { meta: true, shift: true });
  const accelerator = "CmdOrCtrl+Shift+N";
  assert.deepEqual(registerShortcut.mock.calls, [[accelerator]]);
  await sonos.event("shortcut", { accelerator });
  inputs.shortcutsEnabled = false;
  await sonos.scheduled(env);
  await sonos.event("shortcut", { accelerator });
  assert.equal(keys(), undefined);
  assert.deepEqual(unregisterShortcut.mock.calls, [[accelerator]]);
  assert.equal(calls.filter((call) => call.action === "Next").length, 1);
  inputs.shortcutsEnabled = true;
  await sonos.scheduled(env);
  assert.ok(keys().N);
  keys()["Shift+/"]();
  const change = find(panel(), "Shortcut scope").props?.onChange as (index: number) => void;
  change(0);
  await click(find(panel(), "Next track"));
  await click(find(panel(), "Restore default"));
  assert.ok(keys().Right);
  await sonos.event("lifecycle", { type: "stop" });
  assert.equal(unregisterShortcut.mock.calls.length, 2);
});

test("an open panel syncs playback sooner, with no extra requests once collapsed", async () => {
  const { calls } = mock();
  vi.useFakeTimers();
  await sonos.scheduled({ inputs: { host: living } });
  await sonos.event("lifecycle", { type: "expand" });
  calls.length = 0;
  await vi.advanceTimersByTimeAsync(5100);
  assert.equal(calls.filter((c) => c.action === "GetTransportInfo").length, 1);
  await sonos.event("lifecycle", { type: "collapse" });
  calls.length = 0;
  await vi.advanceTimersByTimeAsync(10000);
  assert.equal(calls.length, 0);
});

test("timer and first favorite shortcuts work with one IP, room switching only uses granted leaders", async () => {
  const { c, keys, writes } = dashboard();
  await c.refresh();
  assert.equal(keys()["Shift+R"], undefined);
  await keys()["Shift+T"]();
  assert.match(writes()[0].body, /<NewSleepTimerDuration>00:30:00</);
  await keys()["Shift+F"]();
  assert.deepEqual(
    writes()
      .slice(1)
      .map((r) => r.action),
    ["AddURIToQueue", "Seek", "Play"],
  );
  await c.grant(["http://192.0.2.3:1400"]);
  await keys()["Shift+R"]();
  assert.equal(c.state.room, "Office");
  assert.ok(writes().every((r) => r.ip === living));
});

test("a delayed favorite shortcut cannot start music in a newly selected room", async () => {
  const { c, calls } = mock(living, ["http://192.0.2.3:1400"]);
  c.shortcutsEnabled = true;
  await c.go("system");
  const keys = view(c).panel.props?.shortcuts as Record<string, () => unknown>;
  const playing = keys["Shift+F"]();
  c.select("192.0.2.3");
  await playing;
  await settled();
  assert.equal(c.state.host, "192.0.2.3");
  assert.ok(calls.every(isRead));
});

test("restoring a default cannot steal it from another panel command", async () => {
  const { keys, panel, press, c } = dashboard();
  await c.refresh();
  const toast = vi.fn<(message: string) => void>();
  Object.assign($metrix, { toast });
  keys()["Shift+/"]();
  async function record(label: string, key: string) {
    await press(label);
    const node = nodes(panel()).find((n) => n.props?.onKeyDown);
    assert.ok(node?.props?.onKeyDown);
    await (node.props.onKeyDown as (event: unknown) => unknown)({ key, mods: {} });
  }
  await record("Next track", "n");
  await record("Previous track", "ArrowRight");
  await press("Next track");
  await press("Restore default");
  assert.equal(c.page, "record");
  assert.equal(toast.mock.calls.length, 1);
  await press("Cancel");
  assert.ok(keys().N);
  assert.ok(keys().Right);
  assert.equal(keys().Left, undefined);
});
