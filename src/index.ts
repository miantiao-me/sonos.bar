import { Controller } from "./controller.ts";
import { disposeTheme } from "./shared/kit.ts";
import { initLanguage, langOf, type Env } from "./shared/lang.ts";
import { GlobalShortcuts } from "./shortcuts.ts";
import { validIP } from "./sonos.ts";
import { view } from "./views.ts";

export { parseItems } from "./content.ts";

const shortcuts = new GlobalShortcuts();
let current: Controller | undefined;
let timer: ReturnType<typeof setInterval> | undefined;
let expanded = false;
function controller(env: Env) {
  const raw = typeof env.inputs.host === "string" ? env.inputs.host.trim() : "";
  const base = validIP(raw) ? raw : "";
  const lang = langOf(env);
  if (!current || current.base !== base) {
    current?.dispose();
    current = new Controller(base, lang, shortcuts);
    current.panelOpen = expanded;
  }
  current.lang = lang;
  current.shortcutsEnabled = env.inputs.shortcutsEnabled === true;
  return current;
}
function tick() {
  if (!current) return;
  const { page, state, disabled } = current;
  if (
    !disabled &&
    ["playing", "home", "queue", "system"].includes(page) &&
    Date.now() - state.updatedAt >= 5000
  )
    void current.refresh();
  if (page === "playing" && state.transport === "PLAYING" && state.duration) $metrix.invalidate();
}
export default {
  async scheduled(env: Env) {
    const c = controller(env);
    if (c.panelOpen && !c.library.data) void c.library.load();
    if (!c.shortcutsEnabled) {
      if (c.page === "record") c.back();
      if (c.page === "shortcuts") c.back();
    }
    await Promise.all([c.refresh(), shortcuts.sync(c)]);
  },
  render(env: Env) {
    return view(controller(env));
  },
  async event(name: string, payload?: { type?: string; accelerator?: string }) {
    if (name === "shortcut" && current && payload?.accelerator)
      return shortcuts.handle(current, payload.accelerator);
    if (name !== "lifecycle") return;
    if (payload?.type === "start") await initLanguage();
    if (payload?.type === "collapse" || payload?.type === "stop") {
      expanded = false;
      if (current) current.panelOpen = false;
      clearInterval(timer);
      timer = undefined;
    }
    if (payload?.type === "stop") {
      disposeTheme();
      current?.dispose();
      current = undefined;
      await shortcuts.sync();
    }
    if (payload?.type === "expand") {
      expanded = true;
      timer ??= setInterval(tick, 1000);
      if (current) {
        current.panelOpen = true;
        await Promise.all([current.refresh(), current.library.load()]);
      }
    }
  },
};
