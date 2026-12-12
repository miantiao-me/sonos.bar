import { browse, parseItems, type Item, type Listing } from "./content.ts";
import { INSTANCE, soap } from "./soap.ts";
import { escapeXml } from "./shared/xml.ts";
import type { Removal } from "./queue.ts";

export const savedPlaylist = (item: Item) => /^SQ:\d+$/.test(item.id);

async function verifyPlaylist(host: string, item: Item) {
  if (!savedPlaylist(item)) throw new Error("Not a saved playlist");
  const xml = await soap(
    "ContentDirectory",
    "Browse",
    `<ObjectID>${item.id}</ObjectID><BrowseFlag>BrowseMetadata</BrowseFlag><Filter>*</Filter><StartingIndex>0</StartingIndex><RequestedCount>1</RequestedCount><SortCriteria></SortCriteria>`,
    host,
  );
  const [current] = parseItems(xml, host);
  if (current?.id !== item.id || current.uri !== item.uri || current.title !== item.title)
    throw new Error("Playlist changed");
}
export async function deletePlaylist(host: string, item: Item) {
  await verifyPlaylist(host, item);
  return soap("ContentDirectory", "DestroyObject", `<ObjectID>${item.id}</ObjectID>`, host);
}

export async function appendToPlaylist(host: string, playlist: Item, target: Removal) {
  await verifyPlaylist(host, playlist);
  const [track, list] = await Promise.all([
    browse("Q:0", host, target.track - 1, 1),
    browse(playlist.id, host, 0, 1),
  ]);
  if (
    !target.update ||
    track.update !== target.update ||
    track.items[0]?.uri !== target.item.uri ||
    !target.item.uri ||
    !list.update
  )
    throw new Error("Track changed");
  return soap(
    "AVTransport",
    "AddURIToSavedQueue",
    INSTANCE +
      `<UpdateID>${list.update}</UpdateID><ObjectID>${playlist.id}</ObjectID><EnqueuedURI>${escapeXml(target.item.uri)}</EnqueuedURI><EnqueuedURIMetaData>${escapeXml(track.metadata ?? "")}</EnqueuedURIMetaData><AddAtIndex>4294967295</AddAtIndex>`,
    host,
  );
}

export interface PlaylistTrack {
  id: string;
  list: Listing;
  index: number;
}
export async function editPlaylistTrack(
  host: string,
  { id, list, index }: PlaylistTrack,
  delta: -1 | 1 | null,
) {
  const item = list.items[index];
  if (!/^SQ:\d+$/.test(id) || !list.update || !item?.uri) throw new Error("Invalid playlist entry");
  const start = list.offset + index;
  const fresh = await browse(id, host, start, 1);
  if (
    fresh.update !== list.update ||
    fresh.items[0]?.uri !== item.uri ||
    fresh.items[0]?.id !== item.id
  )
    throw new Error("Playlist changed");
  // Saved playlists use zero-based indices, unlike the active queue. Empty means remove.
  const dest = delta === null ? "" : start + delta;
  if (dest !== "" && (dest < 0 || dest >= fresh.total)) throw new Error("Invalid destination");
  return soap(
    "AVTransport",
    "ReorderTracksInSavedQueue",
    INSTANCE +
      `<ObjectID>${id}</ObjectID><UpdateID>${list.update}</UpdateID><TrackList>${start}</TrackList><NewPositionList>${dest}</NewPositionList>`,
    host,
  );
}
