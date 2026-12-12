import { Controller } from "./controller.ts";
import { initLanguage, langOf, type Env } from "./shared/lang.ts";
import { validIP } from "./sonos.ts";
import { GlobalShortcuts } from "./shortcuts.ts";
import { view } from "./views.ts";

export { parseItems } from "./content.ts";

const shortcuts = new GlobalShortcuts();
let current: Controller | undefined;
let timer: ReturnType<typeof setInterval> | undefined;
function controller(env: Env) {
  const raw = typeof env.inputs.host === "string" ? env.inputs.host.trim() : "";
  const base = validIP(raw) ? raw : "";
  if (!current || current.base !== base) {
    current?.dispose();
    current = new Controller(base, langOf(env), shortcuts);
    current.panelOpen = !!timer;
  }
  current.lang = langOf(env);
  current.shortcutsEnabled = env.inputs.shortcutsEnabled === true;
  return current;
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
      if (current) current.panelOpen = false;
      clearInterval(timer);
      timer = undefined;
    }
    if (payload?.type === "stop") {
      current?.dispose();
      current = undefined;
      await shortcuts.sync();
    }
    if (payload?.type === "expand" && current) {
      current.panelOpen = true;
      if (!timer)
        timer = setInterval(() => {
          if (
            current &&
            !current.disabled &&
            ["playing", "home", "queue", "system"].includes(current.page) &&
            Date.now() - current.state.updatedAt >= 5000
          )
            void current.refresh();
          if (
            current?.page === "playing" &&
            current.state.transport === "PLAYING" &&
            current.state.duration
          )
            $metrix.invalidate();
        }, 1000);
      await Promise.all([current.refresh(), current.library.load()]);
    }
  },
};
