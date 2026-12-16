import assert from "node:assert/strict";
import { afterEach, beforeEach, test, vi } from "vite-plus/test";
import manifest from "../manifest.ts";
import { Controller } from "../src/controller.ts";
import sonos from "../src/index.ts";
import { disposeTheme } from "../src/shared/kit.ts";
import { initLanguage, langOf } from "../src/shared/lang.ts";
import { renderBar } from "../src/shared/manifest.ts";
import { escapeXml, tag } from "../src/shared/xml.ts";
import { parseTime } from "../src/sonos.ts";
import { view } from "../src/views.ts";
import { isRead, living, mock } from "./fixtures.ts";
import { find, host, nodes, settled, text } from "./helpers.ts";

beforeEach(() => {
  host();
  delete (globalThis as { matchMedia?: unknown }).matchMedia;
  disposeTheme();
});

afterEach(async () => {
  vi.useRealTimers();
  await sonos.event("lifecycle", { type: "stop" });
  delete (globalThis as { matchMedia?: unknown }).matchMedia;
  disposeTheme();
});

function createMediaMock(initialDark: boolean) {
  let dark = initialDark;
  const listeners = new Set<() => void>();
  const query = {
    get matches() {
      return dark;
    },
    addEventListener(_type: "change", listener: () => void) {
      listeners.add(listener);
    },
    removeEventListener(_type: "change", listener: () => void) {
      listeners.delete(listener);
    },
  };
  Object.defineProperty(globalThis, "matchMedia", {
    configurable: true,
    writable: true,
    value: () => query,
  });
  return {
    listeners,
    setDark(next: boolean) {
      dark = next;
      for (const fn of listeners) fn();
    },
  };
}

function serialize(value: unknown): unknown {
  return JSON.parse(
    JSON.stringify(value, (_key, val) => (typeof val === "function" ? "[fn]" : val)),
  );
}

test("same-worker light -> dark -> light round-trip restores full view tree and stop cleans matchMedia", async () => {
  mock();
  const invalidate = vi.fn<() => void>();
  Object.assign($metrix, { invalidate });
  const media = createMediaMock(false);
  const env = { inputs: { host: living, lang: "en" } };
  await sonos.scheduled(env);

  const light1 = serialize(sonos.render(env));
  assert.equal(media.listeners.size, 1);

  media.setDark(true);
  assert.ok(invalidate.mock.calls.length >= 1);
  const dark = serialize(sonos.render(env));
  assert.notDeepEqual(dark, light1);

  media.setDark(false);
  const light2 = serialize(sonos.render(env));
  assert.deepEqual(light2, light1);

  await sonos.event("lifecycle", { type: "stop" });
  assert.equal(media.listeners.size, 0);
});

test("missing matchMedia consistently defaults to light across panel, destructive button and widgets", async () => {
  const { c } = mock();
  await c.refresh();
  await c.go("queue");
  const rendered = view(c);
  const themed = nodes(rendered.panel).find((n) => n.type === "Themed");
  assert.equal(themed?.props?.theme, "white");
  assert.equal(rendered.widget.small.props?.background, "#f7f7f5");

  await c.go({ page: "clearQueue", list: c.queue.page.data! });
  const confirm = find(view(c).panel, "Confirm clear");
  const icon = nodes(confirm).find((n) => n.type === "Icon");
  assert.equal(icon?.props?.textColor, "#aa2520");
});

test("initLanguage handles simplified/traditional locales, underscores and host errors", async () => {
  const invalidate = vi.fn<() => void>();
  const cases: [string, "zh" | "en"][] = [
    ["zh", "zh"],
    ["zh-Hans", "zh"],
    ["zh_Hans", "zh"],
    ["zh-CN", "zh"],
    ["zh_CN", "zh"],
    ["zh-SG", "zh"],
    ["zh_Hans_CN", "zh"],
    ["zh-Hant", "en"],
    ["zh_TW", "en"],
    ["zh-HK", "en"],
    ["en_US", "en"],
  ];
  for (const [locale, expected] of cases) {
    Object.assign($metrix, {
      invalidate,
      caniuse: async () => true,
      system: async () => locale,
    });
    await initLanguage();
    assert.equal(langOf({ inputs: { lang: "auto" } }), expected, locale);
  }
  Object.assign($metrix, {
    invalidate,
    caniuse: async () => {
      throw new Error("boom");
    },
    system: async () => {
      throw new Error("boom");
    },
  });
  await initLanguage();
  assert.equal(langOf({ inputs: { lang: "auto" } }), "en");
});

test("localStorage failures never block initialization, polling or rendering", async () => {
  mock();
  Object.assign(globalThis, {
    localStorage: {
      getItem() {
        throw new Error("blocked");
      },
      setItem() {
        throw new Error("quota");
      },
      removeItem() {
        throw new Error("blocked");
      },
    },
  });
  const env = { inputs: { host: living, lang: "zh" } };
  await sonos.scheduled(env);
  const rendered = sonos.render(env);
  assert.match(text(rendered.panel), /Ocean/);
});

test("expand arriving before scheduled or render keeps panelOpen and 1s timer active", async () => {
  const { calls } = mock();
  vi.useFakeTimers();
  await sonos.event("lifecycle", { type: "expand" });
  await sonos.scheduled({ inputs: { host: living } });
  calls.length = 0;
  await vi.advanceTimersByTimeAsync(5100);
  assert.equal(calls.filter((call) => call.action === "GetTransportInfo").length, 1);
});

test("Escape returns from subpages even when shortcutsEnabled is false, and forms submit on Enter", async () => {
  const { c, data, panel, calls } = mock();
  c.shortcutsEnabled = false;
  await c.refresh();

  assert.equal(panel().props?.shortcuts, undefined);

  await c.go("playing");
  let keys = panel().props?.shortcuts as Record<string, () => unknown> | undefined;
  assert.deepEqual(Object.keys(keys ?? {}), ["Escape"]);
  keys?.Escape();
  assert.equal(c.page, "home");

  await c.go("system");
  keys = panel().props?.shortcuts as Record<string, () => unknown> | undefined;
  assert.deepEqual(Object.keys(keys ?? {}), ["Escape"]);
  keys?.Escape();
  assert.equal(c.page, "home");

  await c.go("more");
  await c.go({ page: "timer", minutes: "0" });
  keys = panel().props?.shortcuts as Record<string, () => unknown> | undefined;
  assert.deepEqual(Object.keys(keys ?? {}), ["Escape"]);

  const inputInvalid = nodes(panel()).find((n) => n.type === "TextInputBase");
  assert.ok(inputInvalid?.props?.onSubmit);
  await (inputInvalid.props.onSubmit as () => unknown)();
  assert.equal(calls.filter((call) => !isRead(call)).length, 0);

  (inputInvalid.props.onChange as (v: string) => void)("25");
  const inputValid = nodes(panel()).find((n) => n.type === "TextInputBase");
  assert.ok(inputValid?.props?.onSubmit);
  await (inputValid.props.onSubmit as () => unknown)();
  await settled();
  assert.ok(calls.some((call) => call.action === "ConfigureSleepTimer"));
  assert.equal(c.page, "more");

  data.ListAlarms =
    "<CurrentAlarmList>" +
    escapeXml(
      '<Alarms><Alarm ID="1" StartTime="07:00:00" Duration="00:30:00" Recurrence="ON_99" Enabled="1" RoomUUID="RINCON_1" ProgramURI="x-rincon-buzzer:0" ProgramMetaData="" PlayMode="NORMAL" Volume="20" IncludeLinkedZones="0"/></Alarms>',
    ) +
    "</CurrentAlarmList>";
  await c.go("more");
  const openAlarms = find(panel(), "Alarms");
  assert.ok(openAlarms.props?.onClick);
  await (openAlarms.props.onClick as () => unknown)();
  await settled();
  const addAlarm = find(panel(), "Add alarm");
  assert.ok(addAlarm.props?.onClick);
  await (addAlarm.props.onClick as () => unknown)();
  await settled();
  const alarmInput = nodes(panel()).find((n) => n.type === "TextInputBase");
  assert.ok(alarmInput?.props?.onSubmit);
  await (alarmInput.props.onSubmit as () => unknown)();
  await settled();
  assert.ok(calls.some((call) => call.action === "CreateAlarm"));

  await c.go("queue");
  const queueList = c.queue.page.data!;
  await c.go({ page: "saveQueue", list: queueList, title: "Night Mix" });
  const playlistInput = nodes(panel()).find((n) => n.type === "TextInputBase");
  assert.ok(playlistInput?.props?.onSubmit);
  await (playlistInput.props.onSubmit as () => unknown)();
  await settled();
  assert.ok(calls.some((call) => call.action === "SaveQueue"));
});

test("malformed XML code points, invalid times and out-of-range alarm recurrences are handled safely", async () => {
  assert.equal(
    tag("<Title>&#x110000;&#99999999;&#x41;&#66;</Title>", "Title"),
    "&#x110000;&#99999999;AB",
  );
  for (const bad of [
    "",
    "NOT_IMPLEMENTED",
    "-1:00:00",
    "00:-5:00",
    "00:Infinity:00",
    "::",
    "00: :05",
  ]) {
    assert.equal(parseTime(bad), 0, bad);
  }
  assert.equal(parseTime("01:02:03"), 3723);

  const { c, data, panel } = mock();
  await c.refresh();
  data.ListAlarms =
    "<CurrentAlarmList>" +
    escapeXml(
      '<Alarms><Alarm ID="9" StartTime="07:30:00" Duration="00:30:00" Recurrence="ON_89" Enabled="1" RoomUUID="RINCON_1" ProgramURI="x-rincon-buzzer:0" ProgramMetaData="" PlayMode="NORMAL" Volume="20" IncludeLinkedZones="0"/></Alarms>',
    ) +
    "</CurrentAlarmList>";
  await c.go("more");
  const alarmsBtn = find(panel(), "Alarms");
  assert.ok(alarmsBtn.props?.onClick);
  await (alarmsBtn.props.onClick as () => unknown)();
  await settled();
  const rendered = text(panel());
  assert.doesNotMatch(rendered, /undefined/);
  assert.match(rendered, /ON_89/);
});

test("UI contracts: focus rings, tabular-nums, tooltip hygiene, widget snapshot and manifest", async () => {
  const { c, data } = mock();
  c.shortcutsEnabled = true;
  data.GetRemainingSleepTimerDuration =
    "<RemainingSleepTimerDuration>00:15:00</RemainingSleepTimerDuration>";
  data.Browse =
    "<Result>" +
    escapeXml(
      '<item id="FV:2/1"><dc:title>Jazz</dc:title><res>x-sonosapi-stream:1</res></item>' +
        '<item id="FV:2/2"><dc:title>A Very Long Favorite Station Title</dc:title><res>x-sonosapi-stream:2</res></item>',
    ) +
    "</Result><TotalMatches>2</TotalMatches><UpdateID>11</UpdateID>";
  await c.refresh();
  await c.library.load(true);

  const homeView = view(c);
  const cards = nodes(homeView.panel).filter(
    (n) => n.type === "ButtonBase" && n.props?.width === 108,
  );
  const shortCard = cards.find((n) => n.props?.label === "Jazz");
  assert.ok(shortCard);
  assert.equal(shortCard.props?.tooltip, undefined);
  const longCard = cards.find((n) => n.props?.label === "A Very Long Favorite Station Title");
  assert.ok(longCard);
  assert.equal(longCard.props?.tooltip, "A Very Long Favorite Station Title");

  await c.go("playing");
  const playingNodes = nodes(view(c).panel);
  const playBtn = playingNodes.find((n) => n.type === "ButtonBase" && n.props?.label === "Pause");
  assert.ok(playBtn?.props?.focusRingColor);
  const twOf = (node?: { props?: Record<string, unknown> }) =>
    typeof node?.props?.tw === "string" ? node.props.tw : "";
  const durationText = playingNodes.find((n) => n.props?.text === "4:20");
  assert.match(twOf(durationText), /\btabular-nums\b/);
  const sleepText = playingNodes.find((n) => n.props?.text === "15 min");
  assert.match(twOf(sleepText), /\btabular-nums\b/);

  await c.go("queue");
  const expectedNumber = String((c.queue.page.data?.offset ?? 0) + 2);
  const queueNum = nodes(view(c).panel).find((n) => n.props?.text === expectedNumber);
  assert.ok(queueNum);
  assert.match(twOf(queueNum), /\btabular-nums\b/);

  await c.go("shortcuts");
  const segments = nodes(view(c).panel).filter((n) => n.props?.name === "segment");
  assert.equal(segments.length, 2);
  assert.ok(segments.every((s) => Boolean(s.props?.focusRingColor)));

  const setup = new Controller("", "en");
  const setupPrimary = nodes(view(setup).panel).find((n) => n.type === "ButtonBase");
  if (setupPrimary) assert.ok(setupPrimary.props?.focusRingColor);

  Object.assign($metrix, { platform: "windows" });
  const winWidgets = view(c).widget;
  assert.ok(!nodes(winWidgets.medium).some((n) => n.props?.width === 76));
  for (const card of Object.values(winWidgets)) {
    assert.match(text(card), /Snapshot \d{2}:\d{2}/);
  }

  for (const page of ["home", "playing", "queue", "more", "shortcuts"] as const) {
    await c.go(page);
    const rendered = view(c);
    const shortcuts = (rendered.panel.props?.shortcuts ?? {}) as Record<string, unknown>;
    assert.equal(shortcuts["CmdOrCtrl+,"], undefined);
    const menu = (rendered.tray.menu ?? []) as { separator?: boolean }[];
    assert.ok(!menu[0]?.separator && !menu.at(-1)?.separator);
    for (let i = 1; i < menu.length; i++) {
      assert.ok(!(menu[i]?.separator && menu[i - 1]?.separator));
    }
    for (const node of nodes(rendered.panel)) {
      if (node.props?.disabled === true) {
        assert.equal(node.props.hover, undefined);
        assert.equal(node.props.pressed, undefined);
      }
      if (node.type === "SegmentedBase") {
        assert.ok(typeof node.props?.label === "string" && node.props.label.length > 0);
      }
    }
  }

  const xml = renderBar(manifest, "export default {};");
  assert.match(xml, /version="0\.8\.1"/);
  assert.match(xml, /min-app-version="0\.4\.7"/);
  assert.doesNotMatch(xml, /apis="[^"]*\bintl\b/);
});
