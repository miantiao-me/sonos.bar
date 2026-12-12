import type { Removal } from "./queue.ts";
import type { PlaylistTrack } from "./playlists.ts";
import { listAlarms, type Alarm } from "./alarms.ts";
import { deviceInfo, soundSettings } from "./sound.ts";
import { browse, type Item, type Listing } from "./content.ts";
import type { Controller } from "./controller.ts";

type Load<T> = { kind: "loading" } | { kind: "ready"; data: T } | { kind: "failed" };
export class Resource<T> {
  state: Load<T> = { kind: "loading" };
  constructor(private read: () => Promise<T>) {
    void this.load();
  }
  async load() {
    const request = { kind: "loading" } as const;
    this.state = request;
    $metrix.invalidate();
    try {
      const data = await this.read();
      if (this.state === request) this.state = { kind: "ready", data };
    } catch {
      if (this.state === request) this.state = { kind: "failed" };
    }
    $metrix.invalidate();
  }
}

export type ToolScreen =
  | { page: "sound"; resource: Resource<Awaited<ReturnType<typeof soundSettings>>> }
  | { page: "device"; resource: Resource<Awaited<ReturnType<typeof deviceInfo>>> }
  | { page: "alarms"; resource: Resource<Alarm[]> }
  | { page: "alarm"; draft: Alarm; original?: Alarm; list: Resource<Alarm[]> }
  | { page: "deleteAlarm"; original: Alarm; list: Resource<Alarm[]> }
  | { page: "saveQueue"; list: Listing; title: string }
  | { page: "clearQueue"; list: Listing }
  | { page: "choosePlaylist"; target: Removal }
  | { page: "playlistTrack"; track: PlaylistTrack; resource: Resource<Listing> }
  | { page: "deletePlaylist"; item: Item }
  | { page: "tracks"; resource: Resource<Listing>; id: string; title: string }
  | { page: "timer"; minutes: string };

export function openSound(c: Controller) {
  const host = c.state.host;
  return c.go({ page: "sound", resource: new Resource(() => soundSettings(host)) });
}
export function openDevice(c: Controller) {
  const host = c.state.host;
  return c.go({ page: "device", resource: new Resource(() => deviceInfo(host)) });
}
export function openAlarms(c: Controller) {
  return c.go({ page: "alarms", resource: new Resource(() => listAlarms(c.base)) });
}
export function openTracks(c: Controller, id: string, title: string, offset = 0) {
  return c.go({
    page: "tracks",
    id,
    title,
    resource: new Resource(() => browse(id, c.base, offset)),
  });
}
