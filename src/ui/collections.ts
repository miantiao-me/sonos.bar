import type { Playback } from "./playback.ts";
import { h, Icon } from "../shared/kit.ts";
import type { Collection } from "../library.ts";
import { pageSize } from "../queue.ts";
import { DIRECT, type Item } from "../content.ts";
import { onQueue, can, shortTime } from "../sonos.ts";
import {
  line,
  button,
  icon,
  cover,
  named,
  hint,
  scroll,
  row,
  flex,
  small,
  bold,
} from "./components.ts";

function collectionLabels({ tr }: Playback) {
  return {
    recent: tr("最近播放", "Recently Played"),
    favorites: tr("SONOS 收藏夹", "SONOS Favorites"),
    playlists: tr("SONOS 播放列表", "SONOS Playlists"),
  };
}

export function home(ui: Playback) {
  const { controller, state, tr, header, mini, nav, showArtAccess, authorizeArt, disabled } = ui;
  const { media, queueLabel, upNextLabel } = ui.labels;
  const collections = collectionLabels(ui);
  function sectionTitle(key: Collection | "queue", label: string) {
    return button(label, () => controller.go(key), row + " self-start", [
      line(label, "text-[18px] font-semibold"),
      Icon("right", 17, "textMuted"),
    ]);
  }
  function section(key: Collection, items: Item[]) {
    if (!items.length) return null;
    return h(
      "Column",
      { tw: "mb-5 gap-2" },
      sectionTitle(key, collections[key]),
      h(
        "ScrollHorizontal",
        { height: 151, scrollbars: false },
        h(
          "Row",
          { tw: "gap-3" },
          items.slice(0, 10).map((i) =>
            h(
              "ButtonBase",
              {
                label: i.title,
                tooltip: i.title,
                width: 108,
                disabled,
                tw: "flex-col gap-1 cursor-pointer hover:opacity-80 items-start shrink-0",
                onClick: () => controller.start(i),
              },
              cover(
                controller.art(i.art),
                108,
                DIRECT.test(i.uri) ? "signal" : key === "playlists" ? "playlist" : "album",
              ),
              line(i.title, "w-full text-[14px] font-medium truncate"),
              line(
                i.note ||
                  (DIRECT.test(i.uri)
                    ? tr("电台", "Station")
                    : i.id.startsWith("SQ:")
                      ? tr("播放列表", "Playlist")
                      : tr("收藏", "Favorite")),
                "w-full " + small,
              ),
            ),
          ),
        ),
      ),
    );
  }
  function queuePreview() {
    if (!onQueue(state)) return null;
    const items = controller.upcoming;
    return h(
      "Column",
      { tw: "mb-7 gap-2" },
      sectionTitle("queue", items.length ? upNextLabel : queueLabel),
      items.map((item, index) => {
        const track = (state.track ?? 0) + index + 1;
        return button(
          item.title,
          () => controller.jump(track),
          "flex-row items-center gap-3 min-w-0 py-1",
          [
            cover(controller.art(item.art), 44),
            h(
              "Column",
              { tw: flex + " gap-1" },
              line(
                item.title,
                "text-[14px] font-medium " + (item.note ? "truncate" : "line-clamp-2"),
              ),
              item.note ? line(item.note) : null,
            ),
            item.duration ? line(shortTime(item.duration), small + " tabular-nums shrink-0") : null,
          ],
          disabled || !can(state, "SeekTrackNr"),
        );
      }),
    );
  }

  const lib = controller.library.data;
  return [
    header(
      tr("我的 SONOS", "My SONOS"),
      false,
      showArtAccess() ? icon("image", media, authorizeArt) : null,
    ),
    scroll([
      controller.library.failed
        ? named(
            tr("重新加载音乐库", "Reload library"),
            () => void controller.library.load(true),
            false,
            "refresh",
          )
        : null,
      !lib && !controller.library.failed ? hint(tr("正在读取音乐库…", "Loading library…")) : null,
      lib &&
      !lib.favorites.items.length &&
      !lib.playlists.items.length &&
      !controller.upcoming.length
        ? hint(
            tr(
              "在 SONOS App 中添加收藏或播放列表，即可在这里播放。",
              "Add favorites or playlists in the SONOS app to play them here.",
            ),
          )
        : null,
      section("favorites", lib?.favorites.items ?? []),
      queuePreview(),
      section("recent", controller.library.history),
      section("playlists", lib?.playlists.items ?? []),
    ]),
    mini(),
    nav(),
  ];
}

export function listPage(ui: Playback, key: Collection | "queue") {
  const { controller, state, header, mini, tr, disabled } = ui;
  const { queueLabel, more, retry } = ui.labels;
  const collections = collectionLabels(ui);
  const queue = key === "queue";
  const list = queue
    ? controller.queue.page.data
    : key === "recent"
      ? undefined
      : controller.library.data?.[key];
  const items = key === "recent" ? controller.library.history : list?.items;
  const offset = list?.offset ?? 0;
  const error = queue ? controller.queue.page.kind === "error" : controller.library.failed;
  return [
    header(
      queue ? queueLabel : collections[key],
      true,
      queue && list && list.total
        ? h(
            "Row",
            { tw: "gap-1" },
            icon(
              "playlist",
              tr("保存为播放列表", "Save as playlist"),
              () => controller.go({ page: "saveQueue", list, title: "" }),
              disabled || !list.update,
            ),
            icon(
              "trash",
              tr("清空队列", "Clear queue"),
              () => controller.go({ page: "clearQueue", list }),
              disabled || !list.update,
            ),
          )
        : null,
    ),
    scroll([
      error
        ? named(
            retry,
            () => (queue ? void controller.loadQueue() : void controller.library.load(true)),
            false,
            "refresh",
          )
        : null,
      !items && !error ? hint(tr("正在加载…", "Loading…")) : null,
      items && !items.length ? hint(tr("暂无内容", "Nothing here yet")) : null,
      queue && offset
        ? named(
            tr("之前的曲目", "Earlier tracks"),
            () => void controller.loadQueue(Math.max(0, offset - pageSize)),
          )
        : null,
      ...(items ?? []).map((i, index) => {
        const number = offset + index + 1;
        const current = queue && onQueue(state) && number === state.track;
        return h(
          "Row",
          { tw: "items-center gap-2" },
          button(
            i.title,
            () => (queue ? controller.jump(number) : controller.start(i)),
            row + " " + flex + " py-1.5",
            [
              queue
                ? h(
                    "Column",
                    { width: 30, center: true },
                    current ? Icon("wave", 19) : line(String(number)),
                  )
                : null,
              cover(controller.art(i.art), 44),
              h(
                "Column",
                { tw: flex + " gap-1" },
                line(i.title, current ? bold : "text-[14px] truncate"),
                i.note ? line(i.note) : null,
              ),
            ],
            disabled,
          ),
          queue && list
            ? icon(
                "more",
                tr("曲目选项", "Track options") + " · " + i.title,
                () => {
                  void controller.go({
                    page: "remove",
                    target: { track: number, item: i, update: list.update },
                  });
                },
                disabled || !i.uri,
                16,
              )
            : !DIRECT.test(i.uri)
              ? icon(
                  "more",
                  more + " · " + i.title,
                  () => {
                    void controller.go({ page: "item", item: i });
                  },
                  disabled,
                )
              : null,
        );
      }),
      list?.next !== undefined
        ? named(tr("显示更多", "Show more"), () =>
            queue
              ? void controller.loadQueue(list.next)
              : key !== "recent" && void controller.library.more(key),
          )
        : null,
    ]),
    mini(),
  ];
}
