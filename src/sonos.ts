import { INSTANCE, MASTER, origin, readXml, soap } from "./soap.ts";
import { attr, escapeXml, tag } from "./shared/xml.ts";

export interface Room {
  name: string;
  host: string;
  uuid?: string;
  coordinator?: string;
}
export interface Level {
  volume: number;
  mute: boolean;
}

export function validIP(value: string) {
  const parts = value.split(".");
  return parts.length === 4 && parts.every((x) => /^(0|[1-9]\d{0,2})$/.test(x) && Number(x) < 256);
}
export interface SonosState extends Level {
  host: string;
  room: string;
  transport: string;
  title: string;
  artist: string;
  album: string;
  art: string;
  duration: number;
  position: number;
  groups: number;
  rooms: Room[];
  actions?: string[];
  // Speaker id (RINCON_…) for its own queue, and sleep timer seconds left.
  uuid?: string;
  sleep?: number;
  // Transport source URI, its title (radio station) and 1-based queue track.
  uri?: string;
  source?: string;
  track?: number;
  mode?: string;
  updatedAt: number;
}

export function emptyState(host: string): SonosState {
  return {
    host,
    room: "Sonos",
    transport: "NO_MEDIA_PRESENT",
    title: "",
    artist: "",
    album: "",
    art: "",
    duration: 0,
    position: 0,
    volume: 0,
    mute: false,
    groups: 1,
    rooms: [],
    updatedAt: 0,
  };
}

export function parseTime(value: string): number {
  const parts = value.split(":").map((part) => Number(part));
  if (parts.length !== 3 || parts.some((part) => Number.isNaN(part))) return 0;
  return parts[0] * 3600 + parts[1] * 60 + parts[2];
}

export function formatTime(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  return `${hours}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

export function shortTime(seconds: number): string {
  const full = formatTime(seconds);
  return Math.round(seconds) >= 3600 ? full : full.slice(2).replace(/^0(?=\d:)/, "");
}

// Bonded surrounds and stereo partners are not independently addressable rooms.
export function topology(xml: string): Room[] {
  const rooms: Room[] = [];
  for (const [, group, body] of tag(xml, "ZoneGroupState").matchAll(
    /<ZoneGroup\b([^>]*)>([\s\S]*?)<\/ZoneGroup>/g,
  )) {
    const start = rooms.length;
    const id = attr(group, "Coordinator");
    for (const [raw] of body.matchAll(/<ZoneGroupMember\b[^>]*>/g)) {
      const host = /^http:\/\/([\d.]+):1400\//.exec(attr(raw, "Location"))?.[1];
      const name = attr(raw, "ZoneName");
      if (
        !host ||
        !validIP(host) ||
        !name ||
        attr(raw, "Invisible") === "1" ||
        rooms.some((r) => r.host === host)
      )
        continue;
      const uuid = attr(raw, "UUID");
      rooms.push({ host, name, ...(uuid ? { uuid } : {}) });
    }
    const members = rooms.slice(start);
    const leader = members.find((r) => r.uuid === id);
    if (members.length > 1) for (const room of members) room.coordinator = leader?.host ?? "";
  }
  return rooms;
}
export const leaderOf = (r: Room) => r.coordinator ?? r.host;
export const membersOf = (rooms: Room[], host: string) => rooms.filter((r) => leaderOf(r) === host);
export function grouped(s: SonosState) {
  return membersOf(s.rooms, s.host).length > 1;
}

export async function getRooms(host: string) {
  return topology(await soap("ZoneGroupTopology", "GetZoneGroupState", "", host));
}

export async function getLevel(host: string, group = false): Promise<Level> {
  const read = (name: string) =>
    group
      ? soap("GroupRenderingControl", "GetGroup" + name, INSTANCE, host)
      : soap("RenderingControl", "Get" + name, MASTER, host);
  const [volume, mute] = await Promise.all([read("Volume"), read("Mute")]);
  return {
    volume: Number(tag(volume, "CurrentVolume")) || 0,
    mute: tag(mute, "CurrentMute") === "1",
  };
}

export async function setLevel(host: string, group: boolean, value: number | boolean) {
  const name = typeof value === "number" ? "Volume" : "Mute";
  const arg = `<Desired${name}>${Number(value)}</Desired${name}>`;
  if (group) {
    if (name === "Volume")
      await soap("GroupRenderingControl", "SnapshotGroupVolume", INSTANCE, host);
    await soap("GroupRenderingControl", "SetGroup" + name, INSTANCE + arg, host);
  } else await soap("RenderingControl", "Set" + name, MASTER + arg, host);
}

export async function fetchState(host: string, rooms: Room[]): Promise<SonosState> {
  const room = rooms.find((r) => r.host === host);
  const read = (name: string) => soap("AVTransport", name, INSTANCE, host);
  const [transport, position, media, settings, level, description, sleep, actions] =
    await Promise.all([
      read("GetTransportInfo"),
      read("GetPositionInfo"),
      read("GetMediaInfo"),
      read("GetTransportSettings"),
      getLevel(host, membersOf(rooms, host).length > 1),
      room?.uuid ? "" : readXml(origin(host) + "/xml/device_description.xml").catch(() => ""),
      read("GetRemainingSleepTimerDuration").catch(() => ""),
      read("GetCurrentTransportActions").catch(() => ""),
    ]);
  const metadata = tag(position, "TrackMetaData");
  const uri = tag(media, "CurrentURI");
  const sourceMeta = tag(media, "CurrentURIMetaData");
  const allowed = tag(actions, "Actions");
  return {
    host,
    rooms,
    room: room?.name || tag(description, "roomName") || "Sonos",
    groups: new Set(rooms.map(leaderOf)).size || 1,
    uuid: room?.uuid || /uuid:(RINCON_[A-Z0-9]+)/i.exec(tag(description, "UDN"))?.[1],
    transport: tag(transport, "CurrentTransportState") || "STOPPED",
    title: tag(metadata, "dc:title") || tag(metadata, "title"),
    artist: tag(metadata, "dc:creator") || tag(metadata, "artist"),
    album: tag(metadata, "upnp:album") || tag(metadata, "album"),
    art: artURL(tag(metadata, "upnp:albumArtURI") || tag(sourceMeta, "upnp:albumArtURI"), host),
    duration: parseTime(tag(position, "TrackDuration")),
    position: parseTime(tag(position, "RelTime")),
    ...level,
    sleep: parseTime(tag(sleep, "RemainingSleepTimerDuration")),
    uri,
    source: tag(sourceMeta, "dc:title"),
    track: Number(tag(position, "Track")) || 0,
    mode: tag(settings, "PlayMode") || "NORMAL",
    actions: allowed ? allowed.split(/,\s*/).map((a) => a.split("_").at(-1) ?? "") : undefined,
    updatedAt: Date.now(),
  };
}

export function artURL(raw: string, host: string) {
  if (raw.startsWith("/")) return origin(host) + raw;
  return /^https?:\/\//i.test(raw) ? raw : "";
}

export function onQueue(state: SonosState): boolean {
  return Boolean(state.uri?.startsWith("x-rincon-queue:"));
}

// PlayMode as (shuffle, repeat), mirroring SoCo's PLAY_MODES table.
const PLAY_MODES: Record<string, [boolean, boolean | "one"]> = {
  NORMAL: [false, false],
  REPEAT_ALL: [false, true],
  SHUFFLE: [true, true],
  SHUFFLE_NOREPEAT: [true, false],
  REPEAT_ONE: [false, "one"],
  SHUFFLE_REPEAT_ONE: [true, "one"],
};

export function modeOf(state: SonosState): [boolean, boolean | "one"] {
  return PLAY_MODES[state.mode ?? ""] ?? PLAY_MODES.NORMAL;
}

export function externalInput(s: SonosState): "tv" | "lineIn" | undefined {
  const uri = s.uri?.toLowerCase();
  if (uri?.startsWith("x-sonos-htastream:")) return "tv";
  if (uri?.startsWith("x-rincon-stream:")) return "lineIn";
  return undefined;
}

export function can(s: SonosState, action: string) {
  if (externalInput(s)) return false;
  if (s.actions) return s.actions.includes(action);
  if (action === "Next" || action === "Previous" || action === "SeekTime") return onQueue(s);
  return true;
}

export async function regroup(rooms: Room[], host: string, wanted: Set<string>) {
  const leader = rooms.find((r) => r.host === host);
  if (!leader?.uuid || !wanted.has(host)) throw new Error("Missing coordinator");
  for (const room of rooms) {
    const joined = leaderOf(room) === host;
    if (joined === wanted.has(room.host)) continue;
    if (joined)
      await soap("AVTransport", "BecomeCoordinatorOfStandaloneGroup", INSTANCE, room.host);
    else
      await soap(
        "AVTransport",
        "SetAVTransportURI",
        `${INSTANCE}<CurrentURI>x-rincon:${escapeXml(leader.uuid)}</CurrentURI><CurrentURIMetaData></CurrentURIMetaData>`,
        room.host,
      );
  }
}

export function toggleAction(s: SonosState) {
  if (s.transport !== "PLAYING") return can(s, "Play") ? "Play" : undefined;
  if (can(s, "Pause")) return "Pause";
  return can(s, "Stop") ? "Stop" : undefined;
}

export function nextMode(state: SonosState, control: "shuffle" | "repeat") {
  const [shuffle, repeat] = modeOf(state);
  const mix = control === "shuffle" ? !shuffle : shuffle;
  const loop =
    control === "shuffle" ? repeat : repeat === false ? true : repeat === true ? "one" : false;
  return Object.keys(PLAY_MODES).find(
    (k) => PLAY_MODES[k][0] === mix && PLAY_MODES[k][1] === loop,
  )!;
}
