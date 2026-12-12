import { h, type VNode } from "../shared/kit.ts";
import { wText, widgets } from "../shared/widget.ts";
import { shortTime } from "../sonos.ts";
import { space } from "./components.ts";
import type { Playback } from "./playback.ts";

const symbols = {
  album:
    '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2"/><path d="M6 12a6 6 0 0 1 6-6"/>',
  tv: '<rect x="2" y="4" width="20" height="14" rx="2"/><path d="M8 21h8"/>',
  lineIn: '<path d="M9 3v6m6-6v6M6 9h12v3a6 6 0 0 1-12 0zM12 18v4"/>',
};

function artwork(src: string, size: number, source: keyof typeof symbols = "album") {
  if (src) return h("Image", { src, width: size, height: size, radius: size < 40 ? 5 : 9 });
  return h("Icon", {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">${symbols[source]}</svg>`,
    color: "secondary",
    size: Math.min(size, 80),
  });
}

const secondary = (text: string, fontSize = 12, center = false) =>
  wText(text, { fontSize, color: "secondary", ...(center ? { textAlign: "center" } : {}) });

// A flexible row bounds long labels without shrinking the artwork or trailing values.
const flexible = (label: VNode) => h("Row", {}, label, space());

export function playbackWidgets(ui: Playback) {
  const { controller, state, art, room, title, tr, input, error } = ui;
  const windows = $metrix.platform === "windows";
  const status = error || (title === ui.idle ? "" : ui.status);
  const byline = [state.artist, state.source, state.album].find(
    (value) => value && value !== title,
  );
  const volume = state.mute ? tr("已静音", "Muted") : ui.labels.vol + " " + state.volume;
  const heading = wText(room, { fontSize: 14, fontWeight: 600 });
  const row = { gap: 10, alignItems: "center" };
  function details(size: number, layout: "row" | "compact" | "hero" = "row") {
    const hero = layout === "hero";
    const compact = layout === "compact";
    const name = wText(title, {
      fontSize: size,
      fontWeight: 600,
      maxLines: 2,
      ...(hero ? { textAlign: "center" } : {}),
    });
    return h(
      "Column",
      { gap: 3 },
      layout === "row" ? flexible(name) : name,
      byline ? secondary(byline, compact ? 12 : 13, hero) : null,
      !compact && status ? secondary(status, 12, hero) : null,
    );
  }

  return widgets((family) => {
    if (!ui.connected) {
      const message = !controller.base
        ? tr("打开看板设置，填写音箱 IP", "Enter a speaker IP in dashboard settings")
        : controller.blocked
          ? tr("打开看板，连接分组主音箱", "Open the dashboard to connect the group coordinator")
          : error || tr("正在连接音箱…", "Connecting to speaker…");
      return h(
        "Column",
        { gap: 4 },
        heading,
        space(),
        wText(message, { textAlign: "center", maxLines: 3, fontSize: 13, color: "secondary" }),
        space(),
      );
    }

    if (family === "small" && !windows) {
      return h(
        "Column",
        { gap: 4 },
        h(
          "Row",
          row,
          artwork(art, 52, input),
          h(
            "Column",
            { gap: 2 },
            flexible(heading),
            status ? secondary(error ? tr("未同步", "Out of sync") : status, 11) : null,
            secondary(volume, 11),
          ),
        ),
        space(),
        details(15, "compact"),
      );
    }

    const header = h("Row", row, flexible(heading), secondary(volume));
    const large = family === "large";
    const upcoming = large && !error ? controller.upcoming : [];
    if ((large && !upcoming.length) || (family === "medium" && windows)) {
      return h(
        "Column",
        { gap: 10 },
        header,
        space(),
        h("Row", {}, space(), artwork(art, large ? 160 : 108, input), space()),
        details(large ? 21 : 17, "hero"),
        space(),
      );
    }
    const coverSize = large ? 100 : windows ? 64 : 88;
    return h(
      "Column",
      { gap: 6 },
      header,
      space(),
      h("Row", { ...row, gap: 14 }, artwork(art, coverSize, input), details(large ? 19 : 17)),
      space(),
      upcoming.length
        ? h(
            "Column",
            { gap: 9 },
            h("Divider"),
            wText(ui.labels.upNextLabel, { fontSize: 14, fontWeight: 600 }),
            ...upcoming.map((item) =>
              h(
                "Row",
                row,
                artwork(controller.art(item.art), 36),
                h(
                  "Column",
                  { gap: 2 },
                  flexible(wText(item.title, { fontSize: 14, fontWeight: 500 })),
                  item.note && item.note !== item.title ? secondary(item.note) : null,
                ),
                item.duration ? secondary(shortTime(item.duration)) : null,
              ),
            ),
          )
        : null,
    );
  });
}
