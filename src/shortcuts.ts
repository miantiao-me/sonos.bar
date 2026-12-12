import type { Controller } from "./controller.ts";
import { t, type Env } from "./shared/lang.ts";
import { can, grouped, toggleAction } from "./sonos.ts";

export const mediaKeys = [
  ["toggleKey", "Space", "播放 / 暂停或停止", "Play / pause or stop"],
  ["previousKey", "Left", "上一首", "Previous track"],
  ["nextKey", "Right", "下一首", "Next track"],
  ["volumeUpKey", "Up", "音量 +5", "Volume +5"],
  ["volumeDownKey", "Down", "音量 −5", "Volume −5"],
  ["muteKey", "M", "静音 / 取消静音", "Mute / unmute"],
] as const;

type Action = (typeof mediaKeys)[number][0];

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
    muteKey: () => c.mute(s.host, group, s.mute),
  } satisfies Record<Action, (() => void) | undefined>;
}

export class GlobalShortcuts {
  private desired = new Map<string, Action>();
  private registered = new Set<string>();
  private pending = Promise.resolve();
  private warning = "";

  sync(c?: Controller, inputs?: Env["inputs"]) {
    const desired = new Map<string, Action>();
    const conflicts = new Set<string>();
    if (c?.base && inputs) {
      for (const [action] of mediaKeys) {
        const key = inputs[action];
        if (typeof key !== "string" || !key.trim()) continue;
        const accelerator = key.trim();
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
    if (!action || !this.registered.has(key) || c.blocked) return;
    if (c.disabled && !c.busy) await c.refresh();
    if (c.disabled || this.desired.get(key) !== action) return;
    await mediaActions(c)[action]?.();
  }
}
