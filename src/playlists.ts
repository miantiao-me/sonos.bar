import { browse, isPlaylist, readItem, type Item, type Listing } from "./content.ts";
import { readQueueTrack, type QueueTrack } from "./queue.ts";
import { avTransport, soap } from "./soap.ts";

export const savedPlaylist = (item: Item) => isPlaylist(item.id);

async function verifyPlaylist(host: string, item: Item) {
  if (!savedPlaylist(item)) throw new Error("Not a saved playlist");
  const current = await readItem(host, item.id);
  if (current?.id !== item.id || current.uri !== item.uri || current.title !== item.title)
    throw new Error("Playlist changed");
}
export async function deletePlaylist(host: string, item: Item) {
  await verifyPlaylist(host, item);
  return soap("ContentDirectory", "DestroyObject", `<ObjectID>${item.id}</ObjectID>`, host);
}

export async function appendToPlaylist(host: string, playlist: Item, target: QueueTrack) {
  await verifyPlaylist(host, playlist);
  const [track, list] = await Promise.all([
    readQueueTrack(host, target),
    browse(playlist.id, host, 0, 1),
  ]);
  if (!target.update || !list.update) throw new Error("Missing revision");
  return avTransport(host, "AddURIToSavedQueue", {
    UpdateID: list.update,
    ObjectID: playlist.id,
    EnqueuedURI: target.item.uri,
    EnqueuedURIMetaData: track.metadata ?? "",
    AddAtIndex: 4294967295,
  });
}

export interface PlaylistTrack {
  id: string;
  list: Listing;
  index: number;
}
export function playlistPosition({ list, index }: PlaylistTrack) {
  return list.items[index].playlistPosition ?? list.offset + index;
}
export async function editPlaylistTrack(host: string, target: PlaylistTrack, delta: -1 | 1 | null) {
  const { list, index, id } = target;
  const item = list.items[index];
  if (!isPlaylist(id) || !list.update || !item?.uri) throw new Error("Invalid playlist entry");
  const start = playlistPosition(target);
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
  return avTransport(host, "ReorderTracksInSavedQueue", {
    ObjectID: id,
    UpdateID: list.update,
    TrackList: start,
    NewPositionList: dest,
  });
}
