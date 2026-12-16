import { h, prefersDark, type VNode } from "../shared/kit.ts";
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
  if (src) return h("Image", { src, width: size, height: size });
  return h("Icon", {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">${symbols[source]}</svg>`,
    color: "secondary",
    size: Math.min(size, 80),
  });
}

// A flexible row bounds long labels without shrinking the artwork or trailing values.
const flexible = (label: VNode) => h("Row", {}, label, space());

function snapshotClock(timestamp: number): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "";
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

export function playbackWidgets(ui: Playback) {
  const { controller, state, art, room, title, tr, input, error } = ui;
  const windows = $metrix.platform === "windows";
  const status = error || (title === ui.idle ? "" : ui.status);
  const byline = [state.artist, state.source, state.album].find(
    (value) => value && value !== title,
  );
  const volume = state.mute ? tr("已静音", "Muted") : ui.labels.vol + " " + state.volume;
  const synced = state.updatedAt ? snapshotClock(state.updatedAt) : "";
  const snapshot = synced ? tr("快照 " + synced, "Snapshot " + synced) : "";
  const dark = prefersDark();
  const background = dark ? "#101010" : "#f7f7f5";
  const ink = dark ? "#f7f7f5" : "#0a0a0a";
  const muted = dark ? "#b6b6b4" : "#575756";
  const secondary = (text: string, fontSize = 12, center = false) =>
    wText(text, { fontSize, color: muted, ...(center ? { textAlign: "center" } : {}) });
  const heading = wText(room, { fontSize: 13, fontWeight: 600, color: ink });
  const brand = wText("SONOS", { fontSize: 14, fontWeight: 700, color: ink });
  const level = h("Progress", {
    value: state.mute ? 0 : Math.min(1, Math.max(0, state.volume / 100)),
    color: ink,
  });
  const row = { gap: 10, alignItems: "center" };
  function details(size: number, layout: "row" | "compact" | "hero" = "row") {
    const hero = layout === "hero";
    const compact = layout === "compact";
    const name = wText(title, {
      fontSize: size,
      color: ink,
      fontWeight: 700,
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
        { gap: 4, padding: 14, background },
        brand,
        space(),
        wText(message, { textAlign: "center", maxLines: 3, fontSize: 13, color: muted }),
        space(),
      );
    }

    if (windows ? family === "medium" : family === "small") {
      return h(
        "Column",
        { padding: 12, background, gap: 3 },
        h("Row", { alignItems: "center" }, brand, space(), secondary(volume, 11)),
        space(),
        h(
          "Row",
          { gap: 8, alignItems: "center" },
          artwork(art, 48, input),
          h(
            "Column",
            { gap: 3 },
            flexible(heading),
            status ? flexible(secondary(error ? tr("未同步", "Out of sync") : status, 11)) : null,
            snapshot ? flexible(secondary(snapshot, 11)) : null,
          ),
        ),
        space(),
        details(16, "compact"),
      );
    }

    const header = h("Row", row, brand, space(), heading);
    const large = family === "large";
    const upcoming = large && !error ? controller.upcoming : [];
    const volumeRow = h(
      "Column",
      { gap: 4 },
      h(
        "Row",
        { alignItems: "center" },
        secondary(volume, 11),
        space(),
        snapshot ? secondary(snapshot, 11) : null,
      ),
      level,
    );
    if (large && !upcoming.length) {
      return h(
        "Column",
        { padding: 16, background, gap: 5 },
        header,
        space(),
        h("Row", {}, space(), artwork(art, 154, input), space()),
        details(21, "hero"),
        space(),
        volumeRow,
      );
    }
    const coverSize = large ? 92 : windows ? 68 : 82;
    return h(
      "Column",
      { padding: large ? 14 : windows ? 10 : 12, background, gap: large ? 5 : 3 },
      header,
      space(),
      h("Row", { ...row, gap: 14 }, artwork(art, coverSize, input), details(large ? 22 : 20)),
      space(),
      volumeRow,
      upcoming.length
        ? h(
            "Column",
            { gap: 7 },
            h("Divider"),
            wText(ui.labels.upNextLabel, { fontSize: 13, fontWeight: 600, color: ink }),
            ...upcoming.map((item) =>
              h(
                "Row",
                row,
                artwork(controller.art(item.art), 34),
                h(
                  "Column",
                  { gap: 2 },
                  flexible(wText(item.title, { fontSize: 14, fontWeight: 500, color: ink })),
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
