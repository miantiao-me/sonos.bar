import assert from "node:assert/strict";
import { beforeEach, test } from "vite-plus/test";
import { requestURL, host, find, nodes, text, click, settled } from "./helpers.ts";
import { mock, isRead, living } from "./fixtures.ts";
import { escapeXml } from "../src/shared/xml.ts";
import { listAlarms, saveAlarm, deleteAlarm } from "../src/alarms.ts";
import { editPlaylistTrack, appendToPlaylist, deletePlaylist } from "../src/playlists.ts";
import { browse, parseItems } from "../src/content.ts";

beforeEach(host);

async function setup() {
  const fixture = mock();
  const { panel, c, calls } = fixture;
  await c.refresh();
  await c.go("more");
  const change = (label: string, value: string | number | boolean) => {
    const node = nodes(panel()).find((n) => n.props?.label === label && n.props.onChange);
    assert.ok(node?.props?.onChange, label);
    return (node.props.onChange as (v: unknown) => unknown)(value);
  };
  return {
    ...fixture,
    change,
    writes: () => calls.filter((r) => !isRead(r) && r.action && r.action !== "ListAlarms"),
  };
}

test("sound reads are lazy, hide unsupported fields and apply only changed settings", async () => {
  const { data, press, change, writes, panel, c, calls } = await setup();
  assert.ok(!calls.some((r) => r.action === "GetBass"));
  data.GetBass = "<CurrentBass>-2</CurrentBass>";
  data.GetLoudness = "<CurrentLoudness>1</CurrentLoudness>";
  data.GetCrossfadeMode = "<CrossfadeMode>0</CrossfadeMode>";
  await press("Sound");
  assert.doesNotMatch(text(panel()), /Treble|Night sound/);
  change("Bass", 3);
  change("Crossfade", true);
  await press("Apply sound settings");
  assert.deepEqual(
    writes().map((r) => r.action),
    ["SetBass", "SetCrossfadeMode"],
  );
  assert.match(writes()[0].body, /<DesiredBass>3</);
  assert.match(writes()[1].body, /<CrossfadeMode>1</);
  assert.equal(c.page, "more");
});

test("external inputs need a matching device service and target the current player", async () => {
  const { data, press, panel, writes } = await setup();
  data[""] =
    "<modelName>SONOS Arc</modelName><serviceType>urn:schemas-upnp-org:service:HTControl:1</serviceType><softwareVersion>81.0</softwareVersion>";
  await press("Speaker & inputs");
  assert.match(text(panel()), /SONOS Arc/);
  assert.doesNotMatch(text(panel()), /Line-In/);
  await press("Switch to TV");
  assert.match(writes()[0].body, /x-sonos-htastream:RINCON_1:spdif/);
  assert.equal(writes().length, 1);
});

test("custom sleep timer accepts whole minutes only and protects typing from panel shortcuts", async () => {
  const { press, change, panel, writes, c } = await setup();
  c.shortcutsEnabled = true;
  await press("Custom duration");
  assert.deepEqual(Object.keys(panel().props?.shortcuts as object), ["Escape"]);
  for (const invalid of ["0", "1.5", "1440", "-1"]) {
    change("Minutes (1–1439)", invalid);
    await press("Start timer");
  }
  assert.equal(writes().length, 0);
  change("Minutes (1–1439)", "85");
  await press("Start timer");
  assert.match(writes()[0].body, /<NewSleepTimerDuration>01:25:00</);
});

function alarms(volume = 18) {
  const attrs = `ID="7" StartTime="08:15:00" Duration="01:00:00" Recurrence="ON_135" Enabled="1" RoomUUID="RINCON_1" ProgramURI="x-sonosapi-stream:a&amp;b" ProgramMetaData="&lt;DIDL&gt;" PlayMode="NORMAL" Volume="${volume}" IncludeLinkedZones="1"`;
  return (
    "<CurrentAlarmList>" +
    escapeXml("<Alarms><Alarm " + attrs + "/></Alarms>") +
    "</CurrentAlarmList>"
  );
}

test("editing an alarm preserves its music, recurrence and group behavior, deletion requires confirmation", async () => {
  const { press, data, change, writes } = await setup();
  data.ListAlarms = alarms();
  await press("Alarms");
  await press("08:15 · Living Room");
  change("Speaker time (HH:MM)", "09:20");
  await press("Save alarm");
  const [edit] = writes();
  assert.equal(edit.action, "UpdateAlarm");
  for (const field of [
    "<ID>7</ID>",
    "09:20:00",
    "ON_135",
    "x-sonosapi-stream:a&amp;b",
    "&lt;DIDL&gt;",
    "<IncludeLinkedZones>1</",
  ])
    assert.ok(edit.body.includes(field), field);
  await press("08:15 · Living Room");
  await press("Delete alarm");
  assert.equal(writes().length, 1);
  await press("Confirm deletion");
  assert.equal(writes()[1].action, "DestroyAlarm");
});

test("new alarms validate time, use speaker time, and do not require music service credentials", async () => {
  const { press, data, change, writes } = await setup();
  data.ListAlarms = "<CurrentAlarmList>&lt;Alarms/&gt;</CurrentAlarmList>";
  await press("Alarms");
  await press("Add alarm");
  change("Speaker time (HH:MM)", "24:01");
  await press("Save alarm");
  assert.equal(writes().length, 0);
  change("Speaker time (HH:MM)", "06:30");
  change("Repeat", "WEEKDAYS");
  await press("Save alarm");
  assert.equal(writes()[0].action, "CreateAlarm");
  assert.match(writes()[0].body, /06:30:00.*WEEKDAYS.*RINCON_1.*x-rincon-buzzer:0/);
});

test("an alarm changed elsewhere cannot be overwritten or deleted", async () => {
  const { data, writes } = await setup();
  data.ListAlarms = alarms();
  const [original] = await listAlarms(living);
  data.ListAlarms = alarms(38);
  await assert.rejects(saveAlarm(living, { ...original, enabled: false }, original));
  await assert.rejects(deleteAlarm(living, original));
  assert.equal(writes().length, 0);
});

test("queue move uses absolute positions and refuses a changed revision", async () => {
  const { c, data, press, writes } = await setup();
  await c.go("queue");
  await press("Track options · Pacific");
  await press("Move down");
  assert.equal(writes()[0].action, "ReorderTracksInQueue");
  assert.match(writes()[0].body, /<StartingIndex>123<.*<InsertBefore>125<.*<UpdateID>11</);
  await press("Track options · Pacific");
  data.Browse = data.Browse.replace(">11<", ">12<");
  await press("Move up");
  assert.equal(writes().length, 1);
  assert.equal(c.page, "queue");
});

test("queue saving escapes the title, clearing checks the displayed revision and cannot run twice", async () => {
  const { c, panel, change, press, writes } = await setup();
  await c.go("queue");
  await press("Save as playlist");
  change("Playlist name", "A & B");
  await press("Save");
  assert.match(writes()[0].body, /<Title>A &amp; B<\/Title><ObjectID><\/ObjectID>/);
  await press("Clear queue");
  assert.equal(writes().length, 1);
  const confirm = find(panel(), "Confirm clear");
  await click(confirm);
  await click(confirm);
  assert.deepEqual(
    writes().map((r) => r.action),
    ["SaveQueue", "RemoveTrackRangeFromQueue"],
  );
  assert.match(writes()[1].body, /<UpdateID>11<.*<StartingIndex>1<.*<NumberOfTracks>142</);
});

test("a saved playlist must still have the same title and URI before deletion", async () => {
  const { data, writes } = await setup();
  data.Browse =
    "<Result>" +
    escapeXml('<container id="SQ:1"><dc:title>Mix</dc:title><res>file:///mix</res></container>') +
    "</Result>";
  const [item] = parseItems(data.Browse, living);
  await assert.rejects(deletePlaylist(living, { ...item, title: "Other" }));
  await deletePlaylist(living, item);
  assert.deepEqual(
    writes().map((r) => r.action),
    ["DestroyObject"],
  );
});

test("local tracks page through the music library and can be appended", async () => {
  const { press, calls, writes } = await setup();
  await press("Music library");
  await press("Next page");
  assert.ok(
    calls.some(
      (r) =>
        r.body.includes("<ObjectID>A:TRACKS</ObjectID>") &&
        r.body.includes("<StartingIndex>1</StartingIndex>"),
    ),
  );
  await press("Pacific");
  await press("Add to end of queue");
  assert.deepEqual(
    writes().map((r) => r.action),
    ["AddURIToQueue"],
  );
});

test("saved playlist indices are zero-based and removal never mutates the live queue", async () => {
  const { data, writes } = await setup();
  const id = "SQ:9";
  const list = await browse(id, living, 30);
  const track = { id, index: 0, list };
  await editPlaylistTrack(living, track, 1);
  await editPlaylistTrack(living, track, null);
  assert.equal(writes()[0].action, "ReorderTracksInSavedQueue");
  assert.match(writes()[0].body, /<TrackList>30<.*<NewPositionList>31</);
  assert.match(writes()[1].body, /<NewPositionList><\/NewPositionList>/);
  data.Browse = data.Browse.replace(">11<", ">17<");
  await assert.rejects(editPlaylistTrack(living, track, null));
  assert.equal(writes().length, 2);
});

test("adding a queue track to a saved playlist rechecks both and sends the original metadata", async () => {
  const { data, c, writes } = await setup();
  await c.go("queue");
  const list = c.queue.page.data!;
  const target = { item: list.items[0], track: 123, update: list.update };
  const metadata =
    "<Result>" +
    escapeXml('<container id="SQ:9"><dc:title>Trip</dc:title><res>file:///trip</res></container>') +
    "</Result>";
  const [playlist] = parseItems(metadata, living);
  const fetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (
      requestURL(url).includes("ContentDirectory") &&
      typeof init?.body === "string" &&
      init.body.includes("BrowseMetadata")
    )
      return new Response(metadata);
    return fetch(url, init);
  };
  try {
    await appendToPlaylist(living, playlist, target);
    assert.match(
      writes()[0].body,
      /<ObjectID>SQ:9<.*<EnqueuedURI>x-song:123<.*Pacific.*4294967295/,
    );
    data.Browse = data.Browse.replace("x-song:123", "x-song:456");
    await assert.rejects(appendToPlaylist(living, playlist, target));
    assert.equal(writes().length, 1);
  } finally {
    globalThis.fetch = fetch;
  }
});

test("alarm switches preserve all other fields and queue clearing aborts on a newer revision", async () => {
  const { press, data, change, writes, c } = await setup();
  data.ListAlarms = alarms();
  await press("Alarms");
  await change("08:15", false);
  assert.match(writes()[0].body, /<Enabled>0<.*x-sonosapi-stream:a&amp;b/);
  await c.go("queue");
  await press("Clear queue");
  data.Browse = data.Browse.replace(">11<", ">12<");
  await press("Confirm clear");
  assert.equal(writes().length, 1);
  assert.equal(c.page, "queue");
});

test("an ambiguous alarm write returns to the current list without replaying the request", async () => {
  const { data, press, panel, c, writes } = await setup();
  data.ListAlarms = "<CurrentAlarmList>&lt;Alarms/&gt;</CurrentAlarmList>";
  await press("Alarms");
  await press("Add alarm");
  const save = find(panel(), "Save alarm");
  Object.defineProperty(data, "CreateAlarm", {
    get() {
      data.ListAlarms = alarms();
      throw new Error("Lost response");
    },
  });
  await click(save);
  assert.equal(c.page, "alarms");
  assert.match(text(panel()), /08:15/);
  await c.refresh();
  await click(save);
  assert.equal(writes().length, 1);
});

test("an alarm toggle does not discard seconds or overwrite a concurrent time change", async () => {
  const { data, press, change, writes } = await setup();
  data.ListAlarms = alarms().replace("08:15:00", "08:15:29");
  await press("Alarms");
  await change("08:15", false);
  assert.match(writes()[0].body, /<StartLocalTime>08:15:29</);
  data.ListAlarms = alarms().replace("08:15:00", "08:15:41");
  await change("08:15", true);
  assert.equal(writes().length, 1);
});

test("completion after Back refreshes the parent list without another navigation", async () => {
  const { data, press, panel, c } = await setup();
  data.ListAlarms = alarms();
  await press("Alarms");
  await press("08:15 · Living Room");
  const saving = click(find(panel(), "Save alarm"));
  c.back();
  Object.defineProperty(data, "UpdateAlarm", {
    get() {
      data.ListAlarms = alarms().replace("08:15:00", "09:15:00");
      return "";
    },
  });
  await saving;
  assert.equal(c.page, "alarms");
  assert.match(text(panel()), /09:15/);
});

test("playlist positions count unavailable rows skipped in the user interface", async () => {
  const { data, writes } = await setup();
  const id = "SQ:8";
  const song = '<item id="SQ:8/32"><dc:title>Song</dc:title><res>x-song:32</res></item>';
  const result = (rows: string) =>
    "<Result>" + escapeXml(rows) + "</Result><TotalMatches>40</TotalMatches><UpdateID>8</UpdateID>";
  data.Browse = result('<item id="SQ:8/31"><dc:title>Unavailable</dc:title></item>' + song);
  const list = await browse(id, living, 30);
  data.Browse = result(song);
  await editPlaylistTrack(living, { id, list, index: 0 }, null);
  assert.match(writes()[0].body, /<TrackList>31</);
});

test("saving a playlist refreshes the library after an older read finishes", async () => {
  const { c, press, change, panel, data } = await setup();
  await c.go("queue");
  await press("Save as playlist");
  change("Playlist name", "New mix");
  const fetch = globalThis.fetch;
  let release!: () => void;
  const wait = new Promise<void>((r) => {
    release = r;
  });
  let first = true;
  globalThis.fetch = async (url, init) => {
    const response = await fetch(url, init);
    if (first && typeof init?.body === "string" && init.body.includes("<ObjectID>SQ:</ObjectID>")) {
      first = false;
      await wait;
    }
    return response;
  };
  try {
    const earlier = c.library.load();
    const saving = click(find(panel(), "Save"));
    await settled();
    data.Browse = data.Browse.replace("Pacific", "New mix");
    release();
    await Promise.all([saving, earlier]);
    assert.equal(c.library.data?.playlists.items[0].title, "New mix");
  } finally {
    release();
    globalThis.fetch = fetch;
  }
});

test("direct stream commands escape metadata once and keep the speaker argument order", async () => {
  const { c, writes } = await setup();
  await c.start({
    id: "FV:2/1",
    title: "Radio",
    art: "",
    note: "",
    uri: "x-sonosapi-stream:a?sid=1&x=2",
    meta: '<track title="A & B"/>',
  });
  assert.deepEqual(
    writes().map((w) => w.action),
    ["SetAVTransportURI", "Play"],
  );
  assert.ok(
    writes()[0].body.includes(
      "<InstanceID>0</InstanceID><CurrentURI>x-sonosapi-stream:a?sid=1&amp;x=2</CurrentURI><CurrentURIMetaData>&lt;track title=&quot;A &amp; B&quot;/&gt;</CurrentURIMetaData>",
    ),
  );
});

test("tone controls keep their endpoints and reset to neutral before applying", async () => {
  const { data, press, change, writes, panel } = await setup();
  data.GetBass = "<CurrentBass>0</CurrentBass>";
  data.GetTreble = "<CurrentTreble>0</CurrentTreble>";
  await press("Sound");
  change("Bass", -10);
  change("Treble", 10);
  assert.match(text(panel()), /Bass\n-10\nTreble\n10/);
  change("Bass", 0);
  change("Treble", 0);
  assert.equal(find(panel(), "Apply sound settings").props?.disabled, true);
  change("Bass", -10);
  change("Treble", 10);
  assert.equal(writes().length, 0);
  await press("Apply sound settings");
  assert.match(writes()[0].body, /<DesiredBass>-10</);
  assert.match(writes()[1].body, /<DesiredTreble>10</);
});

test("changing alarm controls edits a local draft until save, including zero volume", async () => {
  const { press, data, change, writes } = await setup();
  data.ListAlarms = "<CurrentAlarmList>&lt;Alarms/&gt;</CurrentAlarmList>";
  await press("Alarms");
  await press("Add alarm");
  change("Duration", "00:15:00");
  change("Enabled", false);
  change("Include grouped rooms", true);
  change("Volume", 0);
  assert.equal(writes().length, 0);
  await press("Save alarm");
  assert.equal(writes().length, 1);
  assert.match(
    writes()[0].body,
    /<Duration>00:15:00<.*<Enabled>0<.*<Volume>0<.*<IncludeLinkedZones>1</,
  );
});
