import { toolPage } from "./ui/tools.ts";
import type { Controller } from "./controller.ts";
import { h, Icon, prefersDark, type Child } from "./shared/kit.ts";
import { line, named, hint, primary, icon, flex } from "./ui/components.ts";
import { playback } from "./ui/playback.ts";
import { panelKeys, recorderPage, shortcutPage } from "./ui/shortcuts.ts";
import { desktop } from "./ui/desktop.ts";
import { home, listPage } from "./ui/collections.ts";
import { permissions, systemPage, groupPage } from "./ui/rooms.ts";
import { playingPage, morePage, itemActions } from "./ui/details.ts";

export function view(controller: Controller) {
  const ui = playback(controller);
  const { tr, header, connected, input, error, refresh } = ui;
  const { retry } = ui.labels;
  function content(): Child[] {
    if (!controller.base || !connected)
      return [
        header("SONOS"),
        h(
          "Column",
          { tw: "px-4 flex-1 gap-2 justify-center items-center" },
          Icon("speaker", 44),
          line(
            !controller.base
              ? tr("连接 SONOS", "Connect SONOS")
              : controller.blocked
                ? tr("连接分组主音箱", "Connect group coordinator")
                : controller.error || tr("正在连接…", "Connecting…"),
            "text-[19px] font-semibold",
          ),
          !controller.base
            ? hint(
                tr(
                  "在看板设置中填写一台 SONOS 音箱的局域网 IP 地址。",
                  "Enter a SONOS speaker’s local IP address in dashboard settings.",
                ),
              )
            : controller.blocked
              ? permissions(ui)
              : controller.error
                ? named(retry, refresh, false, "refresh")
                : null,
          !controller.base && $metrix.settings
            ? primary(tr("打开设置", "Open Settings"), () =>
                $metrix.settings?.open({ section: "inputs" }),
              )
            : null,
        ),
      ];
    const screen = controller.screen;
    switch (screen.page) {
      case "home":
        return home(ui);
      case "playing":
        return playingPage(ui);
      case "system":
        return systemPage(ui);
      case "group":
        return groupPage(ui, screen);
      case "record":
        return recorderPage(ui, screen);
      case "shortcuts":
        return shortcutPage(ui);
      case "more":
        return morePage(ui);
      case "item":
      case "remove":
      case "replace":
        return itemActions(ui, screen);
      case "favorites":
      case "playlists":
      case "recent":
      case "queue":
        return listPage(ui, screen.page);
      default:
        return toolPage(ui, screen);
    }
  }
  const dark = "matchMedia" in globalThis ? prefersDark() : undefined;
  const compact = input && controller.page === "playing" && connected;
  const panel = h(
    "Column",
    {
      preferredWidth: 380,
      preferredHeight: !connected ? 288 : compact ? (error ? 252 : 212) : 640,
      safeArea: true,
      ...(controller.shortcutsEnabled && controller.page !== "record"
        ? { focusable: true, autoFocus: true, shortcuts: panelKeys(ui) }
        : {}),
      tw: "size-full",
    },
    h(
      "Themed",
      {
        ...(dark === undefined ? {} : { theme: dark ? "vantablack" : "white" }),
        tw:
          "size-full " +
          (dark === undefined ? "bg-background" : dark ? "bg-[#101010]" : "bg-[#f7f7f5]"),
      },
      error && connected
        ? h(
            "Row",
            { tw: "items-center gap-2 mx-4 h-10 shrink-0 border-b border-text/20" },
            h("Text", { text: error, tooltip: error, tw: flex + " truncate text-[13px]" }),
            icon("refresh", retry, refresh),
          )
        : null,
      content(),
    ),
  );
  return { panel, ...desktop(ui) };
}
