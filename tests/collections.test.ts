import assert from "node:assert/strict";
import { beforeEach, test, vi } from "vite-plus/test";
import { escapeXml } from "../src/shared/xml.ts";
import { view } from "../src/views.ts";
import { host, click, find, settled, text } from "./helpers.ts";
import { groups, isRead, mock } from "./fixtures.ts";

beforeEach(host);

function listing(rows: string[], total = rows.length, update = 11) {
  return `<Result>${escapeXml(rows.join(""))}</Result><NumberReturned>${rows.length}</NumberReturned><TotalMatches>${total}</TotalMatches><UpdateID>${update}</UpdateID>`;
}
function song(n: number) {
  return `<item id="Q:0/${n}"><dc:title>Song ${n}</dc:title><res>x-song:${n}</res></item>`;
}
const shortcut = '<item id="FV:2/1"><dc:title>Shortcut</dc:title><res></res></item>';

test("starts the queue on the active track and protects against removing a changed entry", async () => {
  const { c, calls, press, data } = mock();
  await c.refresh();
  await press("Now Playing");
  calls.length = 0;
  await press("Queue");
  assert.match(calls.find((r) => r.action === "Browse")!.body, /<StartingIndex>122</);
  await press("Pacific");
  assert.match(calls.find((r) => r.action === "Seek")!.body, /<Target>123</);
  await press("Remove from queue · Pacific");
  data.Browse = data.Browse.replace("x-song:123", "x-song:999");
  await press("Remove from queue");
  assert.ok(!calls.some((r) => r.action === "RemoveTrackFromQueue"));
  assert.ok(c.error);
});
test("only clears the queue on confirmed replacement and supports non-playing additions", async () => {
  const { c, press, calls } = mock();
  await c.refresh();
  await c.library.load();
  await press("SONOS Favorites");
  await press("More · Pacific");
  await press("Play next");
  assert.match(calls.find((r) => r.action === "AddURIToQueue")!.body, /<EnqueueAsNext>1</);
  assert.ok(!calls.some((r) => r.action === "Play"));
  await press("More · Pacific");
  await press("Replace queue and play");
  assert.ok(!calls.some((r) => r.action === "RemoveAllTracksFromQueue"));
  await press("Confirm replacement");
  assert.ok(calls.some((r) => r.action === "RemoveAllTracksFromQueue"));
});

test("removing a confirmed track uses the absolute queue position and speaker revision", async () => {
  const { c, press, calls } = mock();
  await c.refresh();
  await press("Now Playing");
  await press("Queue");
  await press("Remove from queue · Pacific");
  assert.ok(!calls.some((r) => r.action === "RemoveTrackFromQueue"));
  await press("Remove from queue");
  const edit = calls.find((r) => r.action === "RemoveTrackFromQueue");
  assert.match(edit!.body, /<ObjectID>Q:0\/123<\/ObjectID><UpdateID>11<\/UpdateID>/);
});

test("counts unplayable shortcuts toward the end of SONOS Favorites", async () => {
  const { c, data, panel, press } = mock();
  await c.refresh();
  data.Browse = listing(Array.from({ length: 16 }, (_, i) => (i % 2 ? song(i) : shortcut)));
  await c.library.load();
  await press("SONOS Favorites");
  assert.equal(c.library.data?.favorites.items.length, 8);
  assert.doesNotMatch(text(panel()), /Shortcut|Show more/);
});

test("skips shortcut-only pages and advances by raw rows even with concurrent requests", async () => {
  const { c, data, calls, panel, press } = mock();
  await c.refresh();
  const pages = [
    listing([shortcut, shortcut], 5),
    listing([song(3), shortcut], 5),
    listing([song(5)], 5),
  ];
  Object.defineProperty(data, "Browse", {
    get() {
      const body = calls.at(-1)!.body;
      if (body.includes("<ObjectID>SQ:</ObjectID>")) return listing([]);
      const offset = Number(/<StartingIndex>(\d+)/.exec(body)?.[1]);
      return pages[offset / 2] ?? listing([]);
    },
  });
  await c.library.load();
  await press("SONOS Favorites");
  assert.match(text(panel()), /Show more/);
  await Promise.all([c.library.more("favorites"), c.library.more("favorites")]);
  assert.deepEqual(
    c.library.data?.favorites.items.map((i) => i.title),
    ["Song 3", "Song 5"],
  );
  assert.doesNotMatch(text(panel()), /Show more/);
});

test("keeps Up Next on the current track while browsing and handles track and revision changes", async () => {
  const { c, data, panel, press, calls } = mock();
  data.GetPositionInfo = "<Track>1</Track>";
  let revision = 11;
  Object.defineProperty(data, "Browse", {
    get() {
      const body = calls.at(-1)!.body;
      const offset = Number(/<StartingIndex>(\d+)/.exec(body)?.[1]);
      const count = Number(/<RequestedCount>(\d+)/.exec(body)?.[1]);
      return listing(
        Array.from({ length: Math.min(count, 60 - offset) }, (_, i) =>
          song(offset + i + 1 + (revision - 11) * 100),
        ),
        60,
        revision,
      );
    },
  });
  const next = () =>
    text(view(c).widget.large)
      .split("\n")
      .filter((line) => line.startsWith("Song "));
  await c.refresh();
  await press("Now Playing");
  calls.length = 0;
  await press("Queue");
  await press("Show more");
  assert.match(text(panel()), /Song 31/);
  assert.deepEqual(next(), ["Song 2", "Song 3", "Song 4"]);
  assert.equal(calls.filter((r) => r.action === "Browse").length, 2);
  data.GetPositionInfo = "<Track>29</Track>";
  await c.refresh();
  assert.deepEqual(next(), ["Song 30", "Song 31", "Song 32"]);
  assert.match(text(panel()), /Song 31/);
  revision++;
  await c.refresh();
  assert.deepEqual(next(), ["Song 130", "Song 131", "Song 132"]);
  data.GetPositionInfo = "<Track>60</Track>";
  await c.refresh();
  assert.deepEqual(next(), []);
  await press("Earlier tracks");
  assert.deepEqual(next(), []);
});

test("a failed replacement resyncs the speaker and rejects a late pre-clear queue response", async () => {
  const { c, data, calls, press, panel } = mock();
  data.GetPositionInfo = "<Track>1</Track>";
  data.Browse = listing([song(1), song(2), song(3)]);
  Object.assign($metrix, { outputs: () => ({ widget: { families: ["large"] } }) });
  await c.refresh();
  await c.library.load();
  await press("Now Playing");
  await press("Queue");
  assert.match(text(view(c).widget.large), /Song 2/);
  await press("Back");
  await press("Collapse");
  await press("SONOS Favorites");
  await press("More · Song 1");
  await press("Replace queue and play");
  const old = data.Browse;
  let release!: (response: Response) => void;
  vi.mocked(fetch).mockReturnValueOnce(
    new Promise<Response>((resolve) => {
      release = resolve;
    }),
  );
  const pending = c.loadQueue();
  calls.length = 0;
  Object.defineProperty(data, "AddURIToQueue", {
    get() {
      data.GetTransportInfo = "<CurrentTransportState>STOPPED</CurrentTransportState>";
      data.GetPositionInfo = "<Track>0</Track>";
      data.Browse = listing([], 0, 12);
      throw new Error("speaker rejected item");
    },
  });
  await press("Confirm replacement");
  release(new Response(old));
  await pending;
  assert.deepEqual(
    calls.filter((r) => !isRead(r)).map((r) => r.action),
    ["RemoveAllTracksFromQueue", "AddURIToQueue"],
  );
  assert.equal(c.state.transport, "STOPPED");
  assert.ok(c.error);
  assert.equal(c.queue.page.data, undefined);
  assert.doesNotMatch(text(view(c).widget.large), /Up Next|Song 2/);
  assert.doesNotMatch(text(panel()), /Confirm replacement/);
  assert.deepEqual(c.library.recent, []);
  await press("Retry");
  await press("Back");
  await press("Back");
  await press("Now Playing");
  await press("Queue");
  assert.match(text(panel()), /Nothing here yet/);
  assert.equal(calls.filter((r) => r.action === "AddURIToQueue").length, 1);
});

test("the large widget reads only the next three tracks with the panel closed", async () => {
  const { c, calls, data } = mock();
  c.panelOpen = false;
  Object.assign($metrix, { outputs: () => ({ widget: { families: ["large"] } }) });
  data.Browse = listing([song(124), song(125), song(126)], 142);
  await c.refresh();
  const reads = calls.filter((r) => r.action === "Browse");
  assert.equal(reads.length, 1);
  assert.match(reads[0].body, /<StartingIndex>123<\/StartingIndex><RequestedCount>3</);
  assert.match(text(view(c).widget.large), /Up Next\nSong 124\nSong 125\nSong 126/);
  assert.equal(c.queue.page.data, undefined);
  data.Browse = listing([], 123, 12);
  await c.refresh();
  assert.doesNotMatch(text(view(c).widget.large), /Up Next/);
});

test("a queue write with an unknown outcome stays invalidated through a failed refresh", async () => {
  const { c, calls, data } = mock();
  await c.refresh();
  await c.loadQueue();
  const item = c.queue.page.data!.items[0];
  Object.defineProperty(data, "AddURIToQueue", {
    get() {
      Object.defineProperty(data, "GetZoneGroupState", {
        configurable: true,
        get() {
          throw new Error("offline");
        },
      });
      throw new Error("response lost");
    },
  });
  await c.go({ page: "replace", item });
  await click(find(view(c).panel, "Confirm replacement"));
  await settled();
  assert.ok(c.disabled);
  assert.equal(c.queue.page.data, undefined);
  assert.doesNotMatch(text(view(c).widget.large), /Up Next/);
  Object.defineProperty(data, "GetZoneGroupState", { value: groups([1, 2], [3]) });
  data.Browse = listing([song(1)], 1, 12);
  data.GetPositionInfo = "<Track>1</Track>";
  await c.refresh(true);
  await c.go("queue");
  assert.match(text(view(c).panel), /Song 1/);
  assert.doesNotMatch(text(view(c).panel), /Pacific/);
  assert.equal(calls.filter((r) => r.action === "RemoveAllTracksFromQueue").length, 1);
  assert.equal(calls.filter((r) => r.action === "AddURIToQueue").length, 1);
});

test("Home jumps to the chosen absolute queue track without re-enqueuing it", async () => {
  const { c, data, panel, press, calls } = mock();
  data.Browse = listing(
    [song(124), song(125).replace("<res>", '<res duration="1:07:15.000">'), song(126)],
    142,
  );
  data.GetCurrentTransportActions = "<Actions>Pause, X_DLNA_SeekTrackNr, Next</Actions>";
  await c.refresh();
  assert.match(text(panel()), /Up Next\nSong 124\nSong 125\n1:07:15\nSong 126/);
  assert.equal(calls.filter((r) => r.action === "Browse").length, 1);
  await press("Song 125");
  assert.deepEqual(
    calls.filter((r) => !isRead(r)).map((r) => r.action),
    ["Seek", "Play"],
  );
  assert.match(calls.find((r) => r.action === "Seek")!.body, /<Target>125<\/Target>/);
});
test("Home keeps a path to the queue at its end and omits previews for live sources", async () => {
  const { c, data, panel, press, calls } = mock();
  data.Browse = listing([], 123);
  await c.refresh();
  assert.doesNotMatch(text(panel()), /Up Next/);
  await press("Queue");
  assert.equal(c.page, "queue");
  await press("Back");
  assert.equal(c.page, "home");
  data.GetMediaInfo = "<CurrentURI>x-sonosapi-radio:radio</CurrentURI>";
  calls.length = 0;
  await c.refresh();
  assert.doesNotMatch(text(panel()), /Up Next|Queue/);
  assert.ok(!calls.some((r) => r.action === "Browse"));
});

test("a delayed queue removal cannot pop the page the listener returned to", async () => {
  const { c, press, panel } = mock();
  await c.refresh();
  await press("Now Playing");
  await press("Queue");
  await press("Remove from queue · Pacific");
  let finish!: () => void;
  const hold = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const original = vi.mocked(fetch).getMockImplementation()!;
  vi.mocked(fetch).mockImplementation(async (url, init) => {
    if (typeof init?.body === "string" && init.body.includes("<u:RemoveTrackFromQueue")) await hold;
    return original(url, init);
  });
  await press("Remove from queue");
  assert.equal(c.busy, true);
  await press("Back");
  assert.equal(c.page, "queue");
  finish();
  await settled();
  assert.equal(c.busy, false);
  assert.equal(c.page, "queue");
  assert.match(text(panel()), /Pacific/);
});

test("shares library reads, retains cached music on failure and retries without waiting for expiry", async () => {
  const { c, calls, data } = mock();
  const { library } = c;
  await Promise.all([library.load(), library.load(true)]);
  assert.equal(calls.length, 2);
  await library.load();
  assert.equal(calls.length, 2);
  vi.mocked(fetch).mockRejectedValueOnce(new Error("offline"));
  await library.load(true);
  assert.equal(library.failed, true);
  assert.equal(library.data?.favorites.items[0].title, "Pacific");
  data.Browse = listing([song(2)]);
  await library.load();
  assert.equal(library.failed, false);
  assert.equal(library.data?.favorites.items[0].title, "Song 2");
});

test("a cancelled confirmation cannot replace or remove tracks after reopening the same page", async () => {
  const { c, calls, press, panel } = mock();
  await c.refresh();
  await c.library.load();
  await press("SONOS Favorites");
  await press("More · Pacific");
  await press("Replace queue and play");
  const replace = find(panel(), "Confirm replacement");
  await press("Cancel");
  await press("Replace queue and play");
  await click(replace);
  await settled();
  assert.ok(calls.every(isRead));
  await c.go("queue");
  await press("Remove from queue · Pacific");
  const remove = find(panel(), "Remove from queue");
  await press("Cancel");
  await press("Remove from queue · Pacific");
  await click(remove);
  await settled();
  assert.ok(calls.every(isRead));
});
