import type { Playback } from "./playback.ts";
import { h, Icon } from "../shared/kit.ts";
import { ICON_NAMES } from "../shared/icons.ts";
import { playbackWidgets } from "./widgets.ts";
import { can, grouped, toggleAction } from "../sonos.ts";
import { line, cover, hint, flex } from "./components.ts";

export function desktop(ui: Playback) {
  const { state, controller, tr, art, connected, title, room, error, disabled } = ui;
  const { vol, mute, unmute, transportLabels, next, prev } = ui.labels;
  const group = grouped(state);
  const mode = $metrix.outputs?.().notch;
  const mark = ui.playing && !error ? "wave" : "music";
  const notch = {
    compact: {
      leading: h("Row", { width: 28, height: 24, center: true }, cover(art, 20, ui.input)),
      trailing: h("Row", { width: 28, height: 24, center: true }, Icon(mark, 18)),
    },
    minimal: Icon(mark, 15),
    expanded:
      mode === "expanded"
        ? h(
            "Themed",
            { theme: "vantablack", tw: "-mx-1 gap-3 text-white" },
            connected
              ? h(
                  "Row",
                  { tw: "items-center gap-3 min-w-0" },
                  cover(art, 56, ui.input),
                  h(
                    "Column",
                    { tw: flex + " gap-1" },
                    line(title, "text-[15px] font-semibold truncate"),
                    state.artist ? line(state.artist, "text-[13px] text-white/80 truncate") : null,
                    line(error || room, "text-[12px] text-white/60 truncate"),
                  ),
                )
              : hint(controller.error || tr("请打开看板连接音箱", "Open dashboard to connect")),
            connected ? ui.controls(false) : null,
            connected ? ui.volume(state.host, state, group) : null,
          )
        : undefined,
  };
  const tip = Array.from(
    (error || (title === ui.idle ? room : ui.song)).replace(/\s+/g, " ").trim(),
  );
  const toggle = toggleAction(state);
  const transportMenu = connected
    ? [
        ...(toggle
          ? [{ label: transportLabels[toggle], onClick: () => controller.toggle(), disabled }]
          : []),
        ...(can(state, "Next")
          ? [{ label: next, onClick: () => controller.transport("Next"), disabled }]
          : []),
        ...(can(state, "Previous")
          ? [{ label: prev, onClick: () => controller.transport("Previous"), disabled }]
          : []),
      ]
    : [];
  const tray = {
    hideDefaultRefresh: true,
    icon: ICON_NAMES[mark],
    iconTemplate: true,
    title: "",
    tooltip: tip.length > 48 ? tip.slice(0, 47).join("") + "…" : tip.join(""),
    error,
    menu: [
      ...transportMenu,
      ...(transportMenu.length ? [{ separator: true }] : []),
      ...(connected
        ? [
            ...[5, -5].map((delta) => ({
              label: vol + (delta > 0 ? " +5" : " −5"),
              onClick: () =>
                controller.volume(
                  state.host,
                  group,
                  controller.volumeValue(state.host, group, state) + delta,
                ),
              disabled,
            })),
            {
              label: state.mute ? unmute : mute,
              onClick: () => controller.mute(state.host, group, state.mute),
              disabled,
            },
            { separator: true },
          ]
        : []),
      { label: tr("刷新", "Refresh"), onClick: ui.refresh },
    ],
  };
  return { widget: playbackWidgets(ui), tray, ...($metrix.platform === "linux" ? {} : { notch }) };
}
