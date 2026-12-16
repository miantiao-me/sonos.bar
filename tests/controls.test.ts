import assert from "node:assert/strict";
import { beforeEach, test, vi } from "vite-plus/test";
import sonos from "../src/index.ts";
import { emptyState, nextMode } from "../src/sonos.ts";
import {
  capture,
  click,
  find,
  host,
  requestURL,
  settled,
  text,
  type FetchInput,
} from "./helpers.ts";

beforeEach(() => {
  host();
});

test("uses the configured address instead of a previously selected unauthorized speaker", async () => {
  localStorage.setItem("sonos:room:v1", "192.0.2.99");
  const requests: string[] = [];
  globalThis.fetch = async (url) => {
    requests.push(url instanceof Request ? url.url : url.toString());
    return new Response("<CurrentTransportState>STOPPED</CurrentTransportState>");
  };
  await sonos.scheduled({ inputs: { lang: "zh", host: "192.0.2.1" } });
  assert.ok(requests.length > 0);
  assert.ok(requests.every((url) => url.startsWith("http://192.0.2.1:1400/")));
});

test("restores the last confirmed state after a failed playback command", async () => {
  const key = "sonos:state:v2:192.0.2.2";
  localStorage.setItem(
    key,
    JSON.stringify({
      host: "192.0.2.2",
      room: "客厅",
      title: "曲目",
      artist: "歌手",
      album: "",
      art: "",
      transport: "PLAYING",
      duration: 120,
      position: 20,
      volume: 35,
      mute: false,
      groups: 1,
      rooms: [],
      updatedAt: Date.now(),
    }),
  );
  globalThis.fetch = async () => {
    throw new Error("network error");
  };
  const view = sonos.render({ inputs: { lang: "zh", host: "192.0.2.2" } });
  await capture("sonos", view.panel);
  (view.tray!.menu as { onClick(): void }[])[0].onClick();
  await settled();
  await settled();
  assert.equal(JSON.parse(localStorage.getItem(key)!).transport, "PLAYING");
  assert.ok(sonos.render({ inputs: { lang: "zh", host: "192.0.2.2" } }).tray?.error);
});

test("includes every room from standard group tags with attributes", async () => {
  const hostIP = "192.0.2.4";
  const env = { inputs: { lang: "zh", host: hostIP } };
  const zones =
    '<ZoneGroups><ZoneGroup Coordinator="RINCON_A" ID="A:1">' +
    '<ZoneGroupMember ZoneName="客厅" Location="http://192.0.2.4:1400/xml/device_description.xml"/>' +
    '</ZoneGroup><ZoneGroup Coordinator="RINCON_B" ID="B:1">' +
    '<ZoneGroupMember ZoneName="书房" Location="http://192.0.2.5:1400/xml/device_description.xml"/>' +
    "</ZoneGroup></ZoneGroups>";
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url: FetchInput, init?: RequestInit) => {
    const body = typeof init?.body === "string" ? init.body : "";
    return new Response(
      body.includes("GetZoneGroupState")
        ? `<ZoneGroupState>${zones.replaceAll("<", "&lt;").replaceAll(">", "&gt;")}</ZoneGroupState>`
        : "<CurrentTransportState>STOPPED</CurrentTransportState>",
    );
  });
  await sonos.scheduled(env);
  const state = JSON.parse(localStorage.getItem(`sonos:state:v2:${hostIP}`)!);
  assert.equal(state.groups, 2);
  assert.deepEqual(state.rooms, [
    { name: "客厅", host: "192.0.2.4" },
    { name: "书房", host: "192.0.2.5" },
  ]);
  const view = sonos.render(env);
  assert.equal(view.tray.tooltip, "客厅");
  assert.match(text(view.panel), /客厅/);
  assert.match(text(view.widget?.medium), /客厅/);
});

test("ignores polling that began before a playback command", async () => {
  const hostIP = "192.0.2.3";
  const key = `sonos:state:v2:${hostIP}`;
  const state = { ...emptyState(hostIP), transport: "PLAYING" };
  localStorage.setItem(key, JSON.stringify({ ...state, host: hostIP, updatedAt: Date.now() }));
  let release: (r: Response) => void;
  let reads = 0;
  globalThis.fetch = async (_url, init) => {
    if (
      typeof init?.body === "string" &&
      init.body.includes("<u:GetTransportInfo") &&
      reads++ === 0
    )
      return new Promise((resolve) => {
        release = resolve;
      });
    return new Response("<CurrentTransportState>PAUSED_PLAYBACK</CurrentTransportState>");
  };
  const poll = sonos.scheduled({ inputs: { lang: "zh", host: hostIP } });
  await settled();
  (
    sonos.render({ inputs: { lang: "zh", host: hostIP } }).tray!.menu as { onClick(): void }[]
  )[0].onClick();
  await settled();
  release!(new Response("<CurrentTransportState>PLAYING</CurrentTransportState>"));
  await poll;
  for (let i = 0; i < 4; i++) await settled();
  assert.equal(JSON.parse(localStorage.getItem(key)!).transport, "PAUSED_PLAYBACK");
  assert.ok(reads >= 2, "命令后必须重新读取实际状态");
});

test("refreshes the newly selected speaker and coalesces duplicate requests", async () => {
  const previousHost = "192.0.2.6";
  const currentHost = "192.0.2.7";
  const requests: string[] = [];
  let release: (value: Response) => void;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url: FetchInput, init?: RequestInit) => {
    const host = new URL(url instanceof Request ? url.url : url.toString()).hostname;
    if (typeof init?.body === "string" && init.body.includes("GetTransportInfo"))
      requests.push(host);
    if (
      host === previousHost &&
      typeof init?.body === "string" &&
      init.body.includes("GetTransportInfo")
    ) {
      return new Promise<Response>((resolve) => {
        release = resolve;
      });
    }
    return new Response("<CurrentTransportState>PAUSED_PLAYBACK</CurrentTransportState>");
  });
  const previous = sonos.scheduled({ inputs: { lang: "zh", host: previousHost } });
  await settled();
  const current = sonos.scheduled({ inputs: { lang: "zh", host: currentHost } });
  const repeated = sonos.scheduled({ inputs: { lang: "zh", host: currentHost } });
  release!(new Response("<CurrentTransportState>PLAYING</CurrentTransportState>"));
  await Promise.all([previous, current, repeated]);
  assert.equal(
    requests.filter((host) => host === currentHost).length,
    1,
    "同一音箱的并发刷新应合并",
  );
  const cached = localStorage.getItem(`sonos:state:v2:${currentHost}`);
  assert.ok(cached);
  assert.equal(JSON.parse(cached).transport, "PAUSED_PLAYBACK");
});

test("parses favorites and playlists and resolves artwork relative to the speaker", async () => {
  const { parseItems } = await import("../src/index.ts");
  const didl =
    '<DIDL-Lite><item id="FV:2/1"><dc:title>Jazz FM</dc:title><upnp:albumArtURI>/getaa?u=1</upnp:albumArtURI>' +
    "<res>x-sonosapi-stream:s1?sid=254</res><r:description>TuneIn</r:description><r:resMD>&lt;DIDL-Lite/&gt;</r:resMD></item>" +
    '<container id="SQ:3" parentID="SQ:"><dc:title>晚安</dc:title>' +
    '<res protocolInfo="file:*:audio/mpegurl:*">file:///jffs/settings/savedqueues.rsq#3</res></container></DIDL-Lite>';
  const xml = `<Result>${didl.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")}</Result>`;
  const list = parseItems(xml, "192.0.2.9");
  assert.deepEqual(
    list.map((item) => [item.id, item.title, item.uri, item.art, item.note]),
    [
      [
        "FV:2/1",
        "Jazz FM",
        "x-sonosapi-stream:s1?sid=254",
        "http://192.0.2.9:1400/getaa?u=1",
        "TuneIn",
      ],
      ["SQ:3", "晚安", "file:///jffs/settings/savedqueues.rsq#3", "", ""],
    ],
  );
  assert.equal(list[0]?.meta, "<DIDL-Lite/>");
});

test("plays playlists through the queue and combines shuffle and repeat modes", async () => {
  const hostIP = "192.0.2.8";
  const env = { inputs: { lang: "zh", host: hostIP } };
  const base = emptyState(hostIP);
  localStorage.setItem(
    `sonos:state:v2:${hostIP}`,
    JSON.stringify({
      ...base,
      host: hostIP,
      uuid: "RINCON_X",
      uri: "x-rincon-queue:RINCON_X#0",
      mode: "REPEAT_ALL",
      updatedAt: Date.now(),
    }),
  );
  const escape = (value: string) =>
    value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const playlists =
    '<DIDL-Lite><container id="SQ:3" parentID="SQ:"><dc:title>晚安</dc:title>' +
    "<res>file:///jffs/settings/savedqueues.rsq#3</res></container></DIDL-Lite>";
  const actions: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url: FetchInput, init?: RequestInit) => {
    const body = typeof init?.body === "string" ? init.body : "";
    actions.push(body);
    if (requestURL(url).endsWith("device_description.xml"))
      return new Response("<roomName>卧室</roomName><UDN>uuid:RINCON_X</UDN>");
    if (body.includes("<ObjectID>SQ:</ObjectID>"))
      return new Response(`<Result>${escape(playlists)}</Result>`);
    if (body.includes("<ObjectID>")) return new Response("<Result></Result>");
    if (body.includes("AddURIToQueue"))
      return new Response("<FirstTrackNumberEnqueued>7</FirstTrackNumberEnqueued>");
    if (body.includes("GetMediaInfo"))
      return new Response("<CurrentURI>x-rincon-queue:RINCON_X#0</CurrentURI>");
    if (body.includes("GetTransportSettings"))
      return new Response("<PlayMode>REPEAT_ALL</PlayMode>");
    return new Response("<CurrentTransportState>PLAYING</CurrentTransportState>");
  });

  sonos.render(env);
  await sonos.event("lifecycle", { type: "expand" });
  const view = sonos.render(env);
  await capture("sonos-library", view.panel);
  actions.length = 0;
  click(find(view.panel, "晚安"));
  for (let i = 0; i < 8; i++) await settled();
  const sent = actions.map((body) => /<u:(\w+)/.exec(body)?.[1]);
  assert.deepEqual(sent.slice(0, 3), ["AddURIToQueue", "Seek", "Play"]);
  assert.ok(!sent.includes("RemoveAllTracksFromQueue"));
  assert.match(actions[0], /savedqueues\.rsq#3/);
  assert.match(actions[0], /object\.container\.playlistContainer/);
  assert.match(actions[1], /<Target>7<\/Target>/);
  assert.match(text(sonos.render(env).panel), /最近播放/);
  click(find(sonos.render(env).panel, "正在播放"));
  const modeSent = async (label: string) => {
    actions.length = 0;
    click(find(sonos.render(env).panel, label));
    for (let i = 0; i < 8; i++) await settled();
    return /<NewPlayMode>(\w+)<\/NewPlayMode>/.exec(actions.join(""))?.[1];
  };
  assert.equal(await modeSent("随机播放"), "SHUFFLE", "开启随机时保留列表循环");
  assert.equal(await modeSent("列表循环"), "REPEAT_ONE");
});

test("toggling shuffle preserves repeat and cycling repeat preserves shuffle", () => {
  const state = emptyState("192.0.2.1");
  const normal = ["NORMAL", "REPEAT_ALL", "REPEAT_ONE"];
  const shuffled = ["SHUFFLE_NOREPEAT", "SHUFFLE", "SHUFFLE_REPEAT_ONE"];
  for (const [modes, other] of [
    [normal, shuffled],
    [shuffled, normal],
  ]) {
    for (const [i, mode] of modes.entries()) {
      state.mode = mode;
      assert.equal(nextMode(state, "shuffle"), other[i]);
      assert.equal(nextMode(state, "repeat"), modes[(i + 1) % modes.length]);
    }
  }
});
