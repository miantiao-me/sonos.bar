import { INSTANCE, soap } from "./soap.ts";
import { escapeXml, tag } from "./shared/xml.ts";
import { onQueue, type SonosState } from "./sonos.ts";
import { browse, DIRECT, type Item, type Listing } from "./content.ts";

function useQueue(host: string, uuid: string): Promise<string> {
  return soap(
    "AVTransport",
    "SetAVTransportURI",
    `${INSTANCE}<CurrentURI>x-rincon-queue:${uuid}#0</CurrentURI><CurrentURIMetaData></CurrentURIMetaData>`,
    host,
  );
}

export async function playTrack(s: SonosState, track: number) {
  if (!s.uuid) throw new Error("Missing player ID");
  if (!onQueue(s)) await useQueue(s.host, s.uuid);
  await soap(
    "AVTransport",
    "Seek",
    `${INSTANCE}<Unit>TRACK_NR</Unit><Target>${track}</Target>`,
    s.host,
  );
  await soap("AVTransport", "Play", INSTANCE + "<Speed>1</Speed>", s.host);
}
export type Insert = "play" | "next" | "append" | "replace";
export async function enqueue(s: SonosState, item: Item, mode: Insert) {
  const { host } = s;
  const meta = escapeXml(item.meta);
  if (DIRECT.test(item.uri)) {
    await soap(
      "AVTransport",
      "SetAVTransportURI",
      `${INSTANCE}<CurrentURI>${escapeXml(item.uri)}</CurrentURI><CurrentURIMetaData>${meta}</CurrentURIMetaData>`,
      host,
    );
    await soap("AVTransport", "Play", INSTANCE + "<Speed>1</Speed>", host);
    return;
  }
  if (!s.uuid) throw new Error("Missing player ID");
  if (mode === "replace") await soap("AVTransport", "RemoveAllTracksFromQueue", INSTANCE, host);
  const result = await soap(
    "AVTransport",
    "AddURIToQueue",
    `${INSTANCE}<EnqueuedURI>${escapeXml(item.uri)}</EnqueuedURI><EnqueuedURIMetaData>${meta}</EnqueuedURIMetaData><DesiredFirstTrackNumberEnqueued>0</DesiredFirstTrackNumberEnqueued><EnqueueAsNext>${mode === "next" ? 1 : 0}</EnqueueAsNext>`,
    host,
  );
  if (mode === "play" || mode === "replace") {
    const track = Number(tag(result, "FirstTrackNumberEnqueued"));
    if (!Number.isInteger(track) || track < 1) throw new Error("Missing queue position");
    await playTrack(s, track);
  }
}

export interface Removal {
  track: number;
  item: Item;
  update: string;
}

export async function removeTrack(host: string, target: Removal) {
  const fresh = await browse("Q:0", host, target.track - 1, 1);
  if (!target.item.uri || fresh.items[0]?.uri !== target.item.uri || target.update !== fresh.update)
    throw new Error("Queue changed");
  await soap(
    "AVTransport",
    "RemoveTrackFromQueue",
    `${INSTANCE}<ObjectID>Q:0/${target.track}</ObjectID><UpdateID>${target.update || "0"}</UpdateID>`,
    host,
  );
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

export async function moveTrack(host: string, target: Removal, delta: -1 | 1) {
  const { track, update, item } = target;
  const fresh = await browse("Q:0", host, track - 1, 1);
  if (
    !update ||
    !item.uri ||
    fresh.update !== update ||
    fresh.items[0]?.uri !== item.uri ||
    track + delta < 1 ||
    track + delta > fresh.total
  )
    throw new Error("Queue changed");
  const before = delta === 1 ? track + 2 : track - 1;
  await soap(
    "AVTransport",
    "ReorderTracksInQueue",
    INSTANCE +
      `<StartingIndex>${track}</StartingIndex><NumberOfTracks>1</NumberOfTracks><InsertBefore>${before}</InsertBefore><UpdateID>${update}</UpdateID>`,
    host,
  );
}
export async function editQueue(host: string, list: Listing, title?: string) {
  const fresh = await browse("Q:0", host, 0, 1);
  if (!list.total || !list.update || fresh.update !== list.update || fresh.total !== list.total)
    throw new Error("Queue changed");
  if (title !== undefined) {
    if (!title.trim()) throw new Error("Missing title");
    return soap(
      "AVTransport",
      "SaveQueue",
      INSTANCE + `<Title>${escapeXml(title.trim())}</Title><ObjectID></ObjectID>`,
      host,
    );
  }
  return soap(
    "AVTransport",
    "RemoveTrackRangeFromQueue",
    INSTANCE +
      `<UpdateID>${list.update}</UpdateID><StartingIndex>1</StartingIndex><NumberOfTracks>${list.total}</NumberOfTracks>`,
    host,
  );
}
