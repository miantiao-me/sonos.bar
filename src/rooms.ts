import type { Controller } from "./controller.ts";
import { leaderOf, membersOf, getLevel, fetchState, type Level, type SonosState } from "./sonos.ts";
export type GroupEdit = { page: "group"; host: string; snapshot: string; wanted: Set<string> };

// Publish only a complete snapshot. An older poll must not update the selected room.
export async function readOtherRooms(c: Controller, state: SonosState) {
  const targets = new Map([[state.host, state]]);
  const levels = new Map<string, Level>();
  await Promise.all(
    state.rooms
      .filter((r) => c.allowed(r.host))
      .map(async (room) => {
        const { host } = room;
        if (leaderOf(room) === host && host !== state.host) {
          const other = await fetchState(host, state.rooms).catch(() => null);
          if (other) targets.set(host, other);
        }
        if (room.coordinator) {
          const level = await getLevel(host).catch(() => null);
          if (level) levels.set(host, level);
        }
      }),
  );
  return { targets, levels };
}
export function openGroup(c: Controller, host: string) {
  void c.go({
    page: "group",
    host,
    snapshot: JSON.stringify(c.rooms),
    wanted: new Set(membersOf(c.rooms, host).map((r) => r.host)),
  });
}
export function groupChanges(c: Controller, edit: GroupEdit) {
  const changes = c.rooms.filter((r) => (leaderOf(r) === edit.host) !== edit.wanted.has(r.host));
  return {
    all: c.rooms.every((r) => edit.wanted.has(r.host)),
    canApply: changes.length > 0 && changes.every((r) => c.allowed(r.host)),
  };
}
export function toggleRoom(c: Controller, edit: GroupEdit, host?: string) {
  if (host === edit.host || c.screen !== edit) return;
  if (!host)
    edit.wanted = new Set(groupChanges(c, edit).all ? [edit.host] : c.rooms.map((r) => r.host));
  else if (edit.wanted.has(host)) edit.wanted.delete(host);
  else edit.wanted.add(host);
  $metrix.invalidate();
}
