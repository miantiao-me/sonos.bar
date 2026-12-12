import type { Controller } from "./controller.ts";
import { t } from "./shared/lang.ts";
import { can, grouped, toggleAction, fetchState } from "./sonos.ts";

export const mediaKeys = [
  ["toggleKey", "Space", "播放 / 暂停或停止", "Play / pause or stop"],
  ["previousKey", "Left", "上一首", "Previous track"],
  ["nextKey", "Right", "下一首", "Next track"],
  ["volumeUpKey", "Up", "音量 +5", "Volume +5"],
  ["volumeDownKey", "Down", "音量 −5", "Volume −5"],
  ["muteKey", "M", "静音 / 取消静音", "Mute / unmute"],
  ["timerKey", "Shift+T", "睡眠定时 30 分钟", "Sleep in 30 minutes"],
  ["favoriteKey", "Shift+F", "播放第一个收藏", "Play first favorite"],
  ["roomKey", "Shift+R", "下一个房间", "Next room"],
] as const;

type Action = (typeof mediaKeys)[number][0];

async function firstFavorite(c: Controller, host: string) {
  if (c.disabled || c.busy) return;
  await c.library.load();
  if (!c.shortcutsEnabled || c.disabled || c.busy || c.state.host !== host) return;
  const item = c.library.data?.favorites.items[0];
  if (item) return c.start(item);
  $metrix.toast(t(c.lang, "没有可播放的收藏", "No playable favorites"));
}

function roomShortcut(c: Controller) {
  const leaders = c.leaders.filter((r) => c.allowed(r.host));
  if (leaders.length < 2) return;
  const index = leaders.findIndex((r) => r.host === c.state.host);
  const host = leaders[(index + 1) % leaders.length].host;
  return async () => {
    if (c.busy || c.disabled || !c.allowed(host)) return;
    const before = c.state;
    const target = await fetchState(host, c.rooms).catch(() => null);
    if (!c.shortcutsEnabled || c.busy || c.disabled || before !== c.state || !c.allowed(host))
      return;
    if (!target) return $metrix.toast(t(c.lang, "无法连接音箱", "Speaker unavailable"));
    c.targets.set(host, target);
    c.select(host);
    $metrix.toast(target.room);
  };
}

export function mediaActions(c: Controller) {
  const s = c.state;
  const group = grouped(s);
  const volume = (delta: number) =>
    c.volume(s.host, group, c.volumeValue(s.host, group, s) + delta);
  return {
    toggleKey: toggleAction(s) ? () => c.toggle() : undefined,
    previousKey: can(s, "Previous") ? () => c.transport("Previous") : undefined,
    nextKey: can(s, "Next") ? () => c.transport("Next") : undefined,
    volumeUpKey: () => volume(5),
    volumeDownKey: () => volume(-5),
    timerKey: () => c.sleep(30),
    favoriteKey: () => firstFavorite(c, s.host),
    roomKey: roomShortcut(c),
    muteKey: () => c.mute(s.host, group, s.mute),
  } satisfies Record<Action, (() => void) | undefined>;
}

export class GlobalShortcuts {
  private desired = new Map<string, Action>();
  private registered = new Set<string>();
  private pending = Promise.resolve();
  private warning = "";

  sync(c?: Controller) {
    const desired = new Map<string, Action>();
    const conflicts = new Set<string>();
    if (c?.base && c.shortcutsEnabled) {
      for (const [action] of mediaKeys) {
        const value = c.bindings.global[action];
        const accelerator = typeof value === "string" && value.trim();
        if (!accelerator) continue;
        if (desired.has(accelerator)) conflicts.add(accelerator);
        desired.set(accelerator, action);
      }
    }
    for (const key of conflicts) desired.delete(key);
    // Ignore a cleared binding immediately, even while the host is still registering it.
    this.desired = desired;
    this.pending = this.pending.then(async () => {
      if (desired !== this.desired) return;
      for (const key of this.registered) {
        if (desired.has(key)) continue;
        try {
          await $metrix.unregisterShortcut?.(key);
          this.registered.delete(key);
        } catch {
          conflicts.add(key);
        }
      }
      for (const key of desired.keys()) {
        if (this.registered.has(key)) continue;
        if (!$metrix.registerShortcut) {
          conflicts.add(key);
          continue;
        }
        try {
          await $metrix.registerShortcut(key);
          this.registered.add(key);
        } catch {
          conflicts.add(key);
        }
      }
      if (desired !== this.desired) return;
      const warning = [...conflicts].join(", ");
      if (c && warning && warning !== this.warning)
        $metrix.toast(
          t(c.lang, "全局快捷键不可用", "Global shortcut unavailable") + " · " + warning,
        );
      this.warning = warning;
    });
    return this.pending;
  }

  async handle(c: Controller, key: string) {
    const action = this.desired.get(key);
    if (
      !action ||
      !this.registered.has(key) ||
      !c.shortcutsEnabled ||
      c.blocked ||
      c.page === "record"
    )
      return;
    if (c.disabled && !c.busy) await c.refresh();
    if (c.disabled || !c.shortcutsEnabled || this.desired.get(key) !== action) return;
    await mediaActions(c)[action]?.();
  }
}
