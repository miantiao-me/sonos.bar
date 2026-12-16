import assert from "node:assert/strict";
import { beforeEach, test, vi } from "vite-plus/test";
import { Controller } from "../src/controller.ts";
import { origin } from "../src/soap.ts";
import { view } from "../src/views.ts";
import { groups, isRead, mock, kitchen, office, living } from "./fixtures.ts";
import { host, click, find, settled, text, nodes } from "./helpers.ts";

beforeEach(host);

test("requires permission for a discovered coordinator, then routes group controls to it", async () => {
  const { calls, c, press, panel, permissions } = mock(kitchen);
  await c.refresh();
  assert.deepEqual(
    calls.map((r) => r.ip),
    [kitchen],
  );
  assert.equal(permissions.request.mock.calls.length, 0);
  assert.match(text(panel()), /Connect group coordinator/);
  await press("Connect speakers");
  assert.deepEqual(permissions.request.mock.calls[0][0].network, [origin(living), origin(office)]);
  assert.match(text(panel()), /Living Room \+ 1/);
  assert.equal(c.state.volume, 42);
  assert.ok(calls.some((r) => r.action === "GetGroupVolume" && r.ip === living));
  await press("Pause");
  assert.ok(calls.some((r) => r.action === "Pause" && r.ip === living));
  assert.ok(!calls.some((r) => r.ip === office));
});
test("selecting a room never regroups speakers or interrupts playback", async () => {
  const { c, calls, press, panel } = mock(living, [origin(office)]);
  await c.refresh();
  await press("System");
  await press("Office");
  assert.match(text(panel()), /Office/);
  assert.ok(calls.every(isRead));
  await press("Pause");
  assert.equal(calls.find((r) => r.action === "Pause")?.ip, office);
  const restarted = new Controller(living, "en");
  await restarted.refresh();
  assert.equal(restarted.state.host, office);
});
test("applies only changed memberships after explicit confirmation", async () => {
  const { c, press, calls } = mock(living, [origin(office), origin(kitchen)]);
  await c.refresh();
  await press("Group rooms");
  await press("Kitchen");
  await press("Office");
  assert.ok(calls.every(isRead));
  await press("Apply");
  const edits = calls.filter((r) => !isRead(r));
  assert.deepEqual(
    edits.map((r) => [r.action, r.ip]),
    [
      ["BecomeCoordinatorOfStandaloneGroup", kitchen],
      ["SetAVTransportURI", office],
    ],
  );
  assert.match(edits[1].body, /x-rincon:RINCON_1/);
});
test("refuses to apply a stale room selection", async () => {
  const { c, press, calls, data } = mock(living, [origin(office), origin(kitchen)]);
  await c.refresh();
  await press("Group rooms");
  await press("Office");
  data.GetZoneGroupState = groups([1], [2], [3]);
  await press("Apply");
  assert.ok(c.error);
  assert.ok(calls.every(isRead));
});
test("coalesces slider changes and keeps independent volume separate from group volume", async () => {
  const { c, press, panel, calls } = mock(living, [origin(kitchen)]);
  await c.refresh();
  await press("System");
  vi.useFakeTimers();
  try {
    const member = find(panel(), "Kitchen · Volume").props?.onChange as (n: number) => void;
    member(21);
    member(22);
    assert.equal(find(panel(), "Kitchen · Volume").props?.value, 22);
    assert.equal(find(panel(), "Living Room + Kitchen").props?.disabled, true);
    assert.ok(calls.every(isRead));
    await vi.advanceTimersByTimeAsync(300);
    assert.equal(find(panel(), "Living Room + Kitchen").props?.disabled, false);
    const levels = calls.filter((r) => r.action === "SetVolume");
    assert.equal(levels.length, 1);
    assert.equal(levels[0].ip, kitchen);
    assert.match(levels[0].body, /<DesiredVolume>22</);
    c.volume(living, true, 35);
    await vi.advanceTimersByTimeAsync(300);
    assert.deepEqual(
      calls
        .filter((r) => r.action.endsWith("GroupVolume") && !r.action.startsWith("Get"))
        .map((r) => r.action),
      ["SnapshotGroupVolume", "SetGroupVolume"],
    );
  } finally {
    vi.useRealTimers();
  }
});
test("reveals external artwork only with exact permission, hiding unsupported radio controls", async () => {
  const { c, data, press, panel } = mock();
  data.GetMediaInfo = "<CurrentURI>x-sonosapi-stream:station</CurrentURI>";
  data.GetCurrentTransportActions = "<Actions>Stop, Play</Actions>";
  await c.refresh();
  assert.ok(!nodes(panel()).some((n) => n.type === "Image"));
  assert.deepEqual(c.artworkSites, ["https://images.example.org"]);
  await press("Allow artwork");
  assert.equal(c.art("https://images.example.org.bad.com/art"), "");
  assert.ok(nodes(panel()).some((n) => n.props?.src === "https://images.example.org/cover.png"));
  await press("Now Playing");
  for (const label of ["Shuffle", "Next", "Previous", "Playback position"])
    assert.ok(!nodes(panel()).some((n) => n.props?.label === label));
  assert.ok(find(panel(), "Stop"));
});

test("skips network requests before setup and omits notch on Linux", async () => {
  const { calls } = mock();
  Object.assign($metrix, { platform: "linux" });
  const c = new Controller("", "en");
  await Promise.all([c.refresh(), c.library.load()]);
  const state = view(c);
  assert.match(text(state.panel), /Connect SONOS/);
  assert.equal(state.notch, undefined);
  assert.equal(calls.length, 0);
});

test("denying a grant keeps a grouped speaker locked without contacting its coordinator", async () => {
  const { c, permissions, calls, press } = mock(kitchen);
  permissions.request.mockResolvedValue({ granted: false, network: [] });
  await c.refresh();
  await press("Connect speakers");
  await c.toggle();
  assert.ok(c.disabled);
  assert.deepEqual(
    calls.map((r) => r.ip),
    [kitchen],
  );
});
test("sends the sleep timer to the active group and hides transport for TV input", async () => {
  const { c, press, calls, data, panel } = mock(kitchen, [origin(living)]);
  data.GetMediaInfo = "<CurrentURI>x-sonos-htastream:RINCON_1:spdif</CurrentURI>";
  await c.refresh();
  await press("Now Playing");
  assert.ok(
    !nodes(panel()).some(
      (n) =>
        typeof n.props?.label === "string" &&
        ["Pause", "Next", "Playback position"].includes(n.props.label),
    ),
  );
  await press("More");
  await press("60 min");
  const timer = calls.find((r) => r.action === "ConfigureSleepTimer");
  assert.equal(timer?.ip, living);
  assert.match(timer.body, /<NewSleepTimerDuration>01:00:00</);
});

test("offers a single localized refresh for both playback and the music library", async () => {
  const { c, calls } = mock();
  await c.refresh();
  await c.library.load();
  for (const [lang, label] of [
    ["en", "Refresh"],
    ["zh", "刷新"],
  ] as const) {
    c.lang = lang;
    const { tray } = view(c);
    assert.equal(tray.hideDefaultRefresh, true);
    const entries = tray.menu.filter((entry) => "label" in entry && entry.label === label);
    assert.equal(entries.length, 1);
    const entry = entries[0];
    assert.ok(entry.onClick);
    calls.length = 0;
    await entry.onClick();
    await settled();
    assert.ok(calls.some((r) => r.action === "GetTransportInfo"));
    assert.deepEqual(
      calls
        .filter((r) => r.action === "Browse")
        .map((r) => /<ObjectID>(.*?)<\/ObjectID>/.exec(r.body)![1])
        .sort((a, b) => a.localeCompare(b)),
      ["FV:2", "Q:0", "SQ:"],
    );
  }
});

test("keeps the track visible and distinguishes pause from stop in playback and the small widget", async () => {
  const { c, data, press } = mock();
  await c.refresh();
  await press("Now Playing");
  assert.match(text(view(c).widget.small), /Now Playing/);
  for (const [state, en, zh] of [
    ["PAUSED_PLAYBACK", "Paused", "已暂停"],
    ["STOPPED", "Stopped", "已停止"],
  ]) {
    data.GetTransportInfo = `<CurrentTransportState>${state}</CurrentTransportState>`;
    await c.refresh();
    for (const lang of ["en", "zh"] as const) {
      c.lang = lang;
      const { panel, widget } = view(c);
      for (const surface of [panel, widget.small]) {
        assert.match(text(surface), /Ocean/);
        assert.ok(text(surface).includes(lang === "en" ? en : zh));
      }
    }
  }
});

test("uses a compact layout only on TV and Line-In playback pages", async () => {
  const { c, data, press, panel } = mock();
  await c.refresh();
  await press("Now Playing");
  const height = () => Number(panel().props?.preferredHeight);
  const full = height();
  for (const [uri, source] of [
    ["x-sonos-htastream:RINCON_1:spdif", "TV"],
    ["x-rincon-stream:RINCON_1", "Line-In"],
  ]) {
    data.GetMediaInfo = `<CurrentURI>${uri}</CurrentURI>`;
    await c.refresh();
    const compact = height();
    assert.ok(compact < full);
    for (const label of [source, "Volume", "Group rooms", "More"]) find(panel(), label);
    await press("Queue");
    assert.equal(height(), full);
    await press("Back");
    assert.equal(height(), compact);
  }
});

test("keeps menu bar text off the bar and centers playback for one-way transport", async () => {
  const { c, data } = mock();
  Object.assign($metrix, { outputs: () => ({ notch: "expanded" }) });
  for (const direction of ["Previous", "Next"]) {
    data.GetCurrentTransportActions = `<Actions>Pause,${direction}</Actions>`;
    await c.refresh();
    c.state.title = " 🎵".repeat(80) + "\nSecond line";
    const { tray, notch } = view(c);
    assert.equal(tray.title, "");
    assert.ok(!("content" in tray));
    assert.equal(Array.from(tray.tooltip).length, 48);
    assert.doesNotMatch(tray.tooltip, /\n/);
    assert.equal(tray.icon, "ri:voiceprint-line");
    const controls = nodes(notch?.expanded).find((n) =>
      n.children?.includes(find(notch?.expanded, "Pause")),
    );
    assert.ok(controls);
    assert.equal(controls.children?.[1], find(notch?.expanded, "Pause"));
    assert.ok(find(notch?.expanded, direction));
    assert.ok(
      !nodes(controls).some((n) => n.props?.label === (direction === "Next" ? "Previous" : "Next")),
    );
  }
});

test("switching configuration cancels drafts and ignores callbacks from the previous panel", async () => {
  const { c, calls, panel } = mock();
  await c.refresh();
  const pause = find(panel(), "Pause");
  vi.useFakeTimers();
  try {
    calls.length = 0;
    c.volume(living, true, 31);
    c.dispose();
    await click(pause);
    c.volume(living, true, 42);
    await vi.advanceTimersByTimeAsync(300);
    assert.deepEqual(
      calls.map((r) => r.action),
      [],
    );
  } finally {
    vi.useRealTimers();
  }
});

test("reads back a partial regroup without replaying changes or leaving stale choices open", async () => {
  const { c, data, calls, press } = mock(living, [origin(kitchen), origin(office)]);
  await c.refresh();
  await press("Group rooms");
  await press("Kitchen");
  await press("Office");
  Object.defineProperty(data, "SetAVTransportURI", {
    get() {
      data.GetZoneGroupState = groups([1], [2], [3]);
      throw new Error("room unavailable");
    },
  });
  await press("Apply");
  assert.equal(c.page, "home");
  assert.equal(c.state.groups, 3);
  assert.ok(c.error);
  await press("Retry");
  assert.equal(c.error, "");
  assert.deepEqual(
    calls.filter((r) => !isRead(r)).map((r) => r.action),
    ["BecomeCoordinatorOfStandaloneGroup", "SetAVTransportURI"],
  );
});

test("Home routes one-way skip and volume to the selected group and opens playback tools directly", async () => {
  const { c, data, calls, panel, press } = mock();
  data.GetCurrentTransportActions = "<Actions>Pause, Next</Actions>";
  data.GetGroupVolume = "<CurrentVolume>100</CurrentVolume>";
  await c.refresh();
  c.state.title = "Coastline (Acoustic Sessions) ".repeat(12);
  c.state.room = "Living Room ".repeat(16);
  assert.equal(find(panel(), "Volume").props?.value, 100);
  assert.equal(nodes(panel()).filter((n) => n.props?.label === "Pause").length, 1);
  assert.ok(!nodes(panel()).some((n) => n.props?.label === "Previous"));
  await press("Next");
  assert.equal(calls.find((r) => r.action === "Next")?.ip, living);
  assert.equal(c.page, "home");
  await press("More");
  assert.equal(c.page, "more");
  await press("Back");
  assert.equal(c.page, "home");
  await press("Now Playing");
  assert.equal(c.page, "playing");
  await press("Collapse");
  assert.equal(c.page, "home");
});

test("Home retains room controls without transport or queue actions on external inputs", async () => {
  const { c, data, panel } = mock();
  data.GetMediaInfo = "<CurrentURI>x-sonos-htastream:RINCON_1:spdif</CurrentURI>";
  data.GetPositionInfo = "";
  await c.refresh();
  c.lang = "zh";
  for (const label of ["TV", "音量", "静音", "房间分组", "系统", "更多"]) find(panel(), label);
  assert.ok(
    !nodes(panel()).some((n) =>
      ["播放", "暂停", "下一首", "上一首", "播放队列"].includes(String(n.props?.label)),
    ),
  );
});
