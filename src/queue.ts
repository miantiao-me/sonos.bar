import { avTransport, setSource } from "./soap.ts";
import { tag } from "./shared/xml.ts";
import { onQueue, type SonosState } from "./sonos.ts";
import { browse, DIRECT, type Item, type Listing } from "./content.ts";

export async function playTrack(s: SonosState, track: number) {
  if (!s.uuid) throw new Error("Missing player ID");
  if (!onQueue(s)) await setSource(s.host, "x-rincon-queue:" + s.uuid + "#0");
  await avTransport(s.host, "Seek", { Unit: "TRACK_NR", Target: track });
  await avTransport(s.host, "Play", { Speed: 1 });
}
export type Insert = "play" | "next" | "append" | "replace";
export async function enqueue(s: SonosState, item: Item, mode: Insert) {
  const { host } = s;
  if (DIRECT.test(item.uri)) {
    await setSource(host, item.uri, item.meta);
    await avTransport(host, "Play", { Speed: 1 });
    return;
  }
  if (!s.uuid) throw new Error("Missing player ID");
  if (mode === "replace") await avTransport(host, "RemoveAllTracksFromQueue");
  const result = await avTransport(host, "AddURIToQueue", {
    EnqueuedURI: item.uri,
    EnqueuedURIMetaData: item.meta,
    DesiredFirstTrackNumberEnqueued: 0,
    EnqueueAsNext: Number(mode === "next"),
  });
  if (mode === "play" || mode === "replace") {
    const track = Number(tag(result, "FirstTrackNumberEnqueued"));
    if (!Number.isInteger(track) || track < 1) throw new Error("Missing queue position");
    await playTrack(s, track);
  }
}

export interface QueueTrack {
  track: number;
  item: Item;
  update: string;
}

export async function readQueueTrack(host: string, { track, item, update }: QueueTrack) {
  const fresh = await browse("Q:0", host, track - 1, 1);
  const [current] = fresh.items;
  if (!item.uri || current?.uri !== item.uri || current.id !== item.id || update !== fresh.update)
    throw new Error("Queue changed");
  return fresh;
}

export async function removeTrack(host: string, target: QueueTrack) {
  await readQueueTrack(host, target);
  await avTransport(host, "RemoveTrackFromQueue", {
    ObjectID: "Q:0/" + target.track,
    UpdateID: target.update || "0",
  });
}

export async function moveTrack(host: string, target: QueueTrack, delta: -1 | 1) {
  const { track, update } = target;
  const { total } = await readQueueTrack(host, target);
  if (!update || track + delta < 1 || track + delta > total) throw new Error("Invalid destination");
  // InsertBefore is relative to the queue before removing the moving track.
  const before = delta === 1 ? track + 2 : track - 1;
  await avTransport(host, "ReorderTracksInQueue", {
    StartingIndex: track,
    NumberOfTracks: 1,
    InsertBefore: before,
    UpdateID: update,
  });
}
async function verifyQueue(host: string, list: Listing) {
  const fresh = await browse("Q:0", host, 0, 1);
  if (!list.total || !list.update || fresh.update !== list.update || fresh.total !== list.total)
    throw new Error("Queue changed");
}
export async function saveQueue(host: string, list: Listing, title: string) {
  await verifyQueue(host, list);
  if (!title.trim()) throw new Error("Missing title");
  return avTransport(host, "SaveQueue", { Title: title.trim(), ObjectID: "" });
}
export async function clearQueue(host: string, list: Listing) {
  await verifyQueue(host, list);
  return avTransport(host, "RemoveTrackRangeFromQueue", {
    UpdateID: list.update,
    StartingIndex: 1,
    NumberOfTracks: list.total,
  });
}

export const pageSize = 30;
type QueuePage = { kind: "idle" | "error"; data?: never } | { kind: "ready"; data: Listing };
export class PlaybackQueue {
  private version = 0;
  private preview?: Listing;
  page: QueuePage = { kind: "idle" };
  clear() {
    this.version++;
    this.page = { kind: "idle" };
    this.preview = undefined;
  }
  upcoming(state: SonosState) {
    const { track } = state;
    const page = this.preview;
    if (!track || !onQueue(state) || !page || page.offset > track) return [];
    // Track numbers are one-based, so track is the zero-based offset of its successor.
    return page.items.slice(track - page.offset, track - page.offset + 3);
  }
  async loadUpcoming(state: SonosState, page?: Listing) {
    const version = ++this.version;
    const { track, host } = state;
    if (!track || !onQueue(state)) {
      this.preview = undefined;
      return;
    }
    if (page) {
      const coversNext = (p: Listing) =>
        p.offset <= track && p.offset + p.items.length >= Math.min(track + 3, page.total);
      if (coversNext(page)) {
        this.preview = page;
        return;
      }
      if (page.update && this.preview?.update === page.update && coversNext(this.preview)) return;
    }
    const next = await browse("Q:0", host, track, 3).catch(() => undefined);
    if (version === this.version) this.preview = next;
  }

  async load(state: SonosState, offset = Math.max(0, (state.track || 1) - 1)) {
    const version = ++this.version;
    if (this.page.kind === "error") this.page = { kind: "idle" };
    try {
      const data = await browse("Q:0", state.host, offset, pageSize);
      if (version !== this.version) return;
      this.page = { kind: "ready", data };
      await this.loadUpcoming(state, data);
    } catch {
      if (version !== this.version) return;
      this.page = { kind: "error" };
    }
    $metrix.invalidate();
  }
}
