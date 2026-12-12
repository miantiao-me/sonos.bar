import { Controller } from "./controller.ts";
import { initLanguage, langOf, type Env } from "./shared/lang.ts";
import { validIP } from "./sonos.ts";
import { view } from "./views.ts";

export { parseItems } from "./content.ts";

let current: Controller | undefined;
let timer: ReturnType<typeof setInterval> | undefined;
function controller(env: Env) {
  const raw = typeof env.inputs.host === "string" ? env.inputs.host.trim() : "";
  const base = validIP(raw) ? raw : "";
  if (!current || current.base !== base) {
    current?.dispose();
    current = new Controller(base, langOf(env));
    current.panelOpen = !!timer;
  }
  current.lang = langOf(env);
  return current;
}
export default {
  scheduled(env: Env) {
    const c = controller(env);
    if (c.panelOpen && !c.library.data) void c.library.load();
    return c.refresh();
  },
  render(env: Env) {
    return view(controller(env));
  },
  async event(name: string, payload?: { type?: string }) {
    if (name !== "lifecycle") return;
    if (payload?.type === "start") await initLanguage();
    if (payload?.type === "collapse" || payload?.type === "stop") {
      if (current) current.panelOpen = false;
      clearInterval(timer);
      timer = undefined;
    }
    if (payload?.type === "expand" && current) {
      current.panelOpen = true;
      if (!timer)
        timer = setInterval(() => {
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
