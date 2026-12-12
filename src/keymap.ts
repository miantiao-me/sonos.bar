import type { Controller } from "./controller.ts";
import { readJSON, writeJSON } from "./shared/storage.ts";
import { t } from "./shared/lang.ts";

export type Scope = "panel" | "global";
type Bindings = Record<Scope, Record<string, string>>;
export interface Recorder {
  page: "record";
  scope: Scope;
  id: string;
  label: string;
}

const storageKey = "sonos:keys:v1";
export function loadBindings() {
  const keys = readJSON<Partial<Bindings>>(storageKey, {});
  return { panel: keys.panel ?? {}, global: keys.global ?? {} };
}
export type KeyPress = { key: string; mods: Record<string, boolean> };
function accelerator({ key, mods }: KeyPress) {
  const name = key === " " ? "Space" : key.replace(/^Arrow/, "");
  if (
    !/^(?:[a-z0-9]|F(?:[1-9]|1[0-2])|Space|Left|Right|Up|Down|Home|End|PageUp|PageDown|[.,/=-])$/i.test(
      name,
    )
  )
    return "";
  const mac = $metrix.platform === "darwin";
  const primary = mac ? mods.meta : mods.ctrl;
  const other = mac ? mods.ctrl && "Ctrl" : mods.meta && "Super";
  return [
    primary && "CmdOrCtrl",
    other,
    mods.alt && "Alt",
    mods.shift && "Shift",
    name.length === 1 ? name.toUpperCase() : name,
  ]
    .filter(Boolean)
    .join("+");
}

export function recordKey(c: Controller, screen: Recorder, defaults: string[], event?: KeyPress) {
  if (!c.shortcutsEnabled || c.screen !== screen || event?.key === "") return;
  if (event?.key === "Escape") return c.back();
  const { scope, id } = screen;
  const { panel, global } = c.bindings;
  const key = event ? accelerator(event) : scope === "panel" ? id : "";
  const conflict =
    key &&
    (defaults.some((k) => !(scope === "panel" && k === id) && (panel[k] || k) === key) ||
      Object.entries(global).some(
        ([k, value]) => !(scope === "global" && k === id) && value === key,
      ));
  // A bare digit is treated as an array index by the host's JS bridge.
  if (
    conflict ||
    (event && (!key || /^\d$/.test(key) || (scope === "global" && !/(Ctrl|Alt|Super)\+/.test(key))))
  ) {
    return $metrix.toast(t(c.lang, "请选择其他组合键", "Choose a different key combination"));
  }
  const map = c.bindings[scope];
  if (!event || (scope === "panel" && key === id)) delete map[id];
  else map[id] = key;
  writeJSON(storageKey, c.bindings);
  c.back();
  if (scope === "global") return c.shortcuts.sync(c);
}
