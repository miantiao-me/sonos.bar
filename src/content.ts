import { attr, escapeXml, tag } from "./shared/xml.ts";
import { fields, soap } from "./soap.ts";
import { artURL, parseTime } from "./sonos.ts";

// A favorite, saved SONOS playlist or queue track from ContentDirectory.Browse.
export interface Item {
  id: string;
  title: string;
  uri: string;
  meta: string;
  art: string;
  note: string;
  duration?: number;
  playlistPosition?: number;
}

// Browse returns flat children: favorites and tracks are <item>, playlists <container>.
function parsePage(didl: string, host: string, id = "", offset = 0) {
  const queue = id === "Q:0";
  const rows = [...didl.matchAll(/<(item|container)\b([^>]*)>([\s\S]*?)<\/\1>/g)];
  const items = rows.flatMap((match, index) => {
    const [, , attrs, body] = match;
    const uri = tag(body, "res");
    if (!uri && !queue) return [];
    return [
      {
        id: attr(attrs, "id") || uri,
        title: tag(body, "dc:title") || uri,
        uri,
        meta: tag(body, "r:resMD"),
        playlistPosition: isPlaylist(id) ? offset + index : undefined,
        art: artURL(tag(body, "upnp:albumArtURI"), host),
        note: tag(body, "r:description") || tag(body, "dc:creator"),
        duration: queue
          ? parseTime(attr(/<res\b[^>]*>/.exec(body)?.[0] ?? "", "duration"))
          : undefined,
      },
    ];
  });
  return { items, count: rows.length };
}

export function parseItems(xml: string, host: string): Item[] {
  return parsePage(tag(xml, "Result"), host).items;
}

export const isPlaylist = (id: string) => /^SQ:\d+$/.test(id);
function directory(
  host: string,
  id: string,
  offset: number,
  count: number,
  flag: "BrowseDirectChildren" | "BrowseMetadata",
) {
  return soap(
    "ContentDirectory",
    "Browse",
    fields({
      ObjectID: id,
      BrowseFlag: flag,
      Filter: "*",
      StartingIndex: offset,
      RequestedCount: count,
      SortCriteria: "",
    }),
    host,
  );
}
export async function readItem(host: string, id: string) {
  const xml = await directory(host, id, 0, 1, "BrowseMetadata");
  return parseItems(xml, host)[0];
}
export async function browse(id: string, host: string, offset = 0, count = 30) {
  const xml = await directory(host, id, offset, count, "BrowseDirectChildren");
  const didl = tag(xml, "Result");
  // SONOS counts shortcuts without a playable URI in its paging cursor.
  const page = parsePage(didl, host, id, offset);
  const returned = Number(tag(xml, "NumberReturned") || page.count);
  const end = offset + returned;
  const total = Number(tag(xml, "TotalMatches") || end);
  const next = returned > 0 && end < total ? end : undefined;
  const update = tag(xml, "UpdateID");
  const metadata = id === "Q:0" && count === 1 ? didl : undefined;
  return {
    items: page.items,
    total,
    offset,
    next,
    metadata,
    update: /^\d+$/.test(update) ? update : "",
  };
}

// Same DIDL as SoCo's DidlPlaylistContainer; AddURIToQueue expands it into tracks.
export function playlistMeta(item: Item): string {
  return (
    '<DIDL-Lite xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/" xmlns:r="urn:schemas-rinconnetworks-com:metadata-1-0/" xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/">' +
    `<item id="${escapeXml(item.id)}" parentID="SQ:" restricted="true"><dc:title>${escapeXml(item.title)}</dc:title>` +
    "<upnp:class>object.container.playlistContainer</upnp:class>" +
    '<desc id="cdudn" nameSpace="urn:schemas-rinconnetworks-com:metadata-1-0/">RINCON_AssociatedZPUDN</desc></item></DIDL-Lite>'
  );
}

// Streams play directly; containers (playlists, albums) go through the queue.
export const DIRECT =
  /^(x-sonosapi-stream|x-sonosapi-radio|x-rincon-mp3radio|x-sonosapi-hls|aac:|hls-radio:|x-rincon-stream)/i;

export type Listing = Awaited<ReturnType<typeof browse>>;
