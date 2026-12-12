import { h } from "../shared/kit.ts";
import {
  deletePlaylist,
  appendToPlaylist,
  editPlaylistTrack,
  savedPlaylist,
} from "../playlists.ts";
import { editQueue, pageSize } from "../queue.ts";
import { setSound, switchInput, type Setting } from "../sound.ts";
import { openTracks, type ToolScreen } from "../tools.ts";
import { externalInput } from "../sonos.ts";
import { alarmPage } from "./alarms.ts";
import { field, resourcePage, slider, toggle } from "./forms.ts";
import { icon, button, cover, flex, hint, line, named, row, scroll } from "./components.ts";
import type { Playback } from "./playback.ts";

export function toolPage(ui: Playback, screen: ToolScreen) {
  const { controller: c, state, tr, header, back } = ui;
  const locked = ui.disabled || c.busy;
  const cancel = named(tr("取消", "Cancel"), back);
  switch (screen.page) {
    case "alarms":
    case "alarm":
    case "deleteAlarm":
      return alarmPage(ui, screen);
    case "sound":
      return resourcePage(ui, tr("音效", "Sound"), screen.resource, ({ original, values }) => {
        const labels: Record<Setting, string> = {
          Bass: tr("低音", "Bass"),
          Treble: tr("高音", "Treble"),
          Loudness: tr("响度", "Loudness"),
          Crossfade: tr("交叉淡入淡出", "Crossfade"),
          NightMode: tr("夜间模式", "Night sound"),
          DialogLevel: tr("对白增强", "Speech enhancement"),
        };
        const keys = (Object.keys(labels) as Setting[]).filter((k) => values[k] !== undefined);
        const edits = keys.filter((k) => values[k] !== original[k]);
        return [
          hint(state.room),
          ...keys.map((k) => {
            const value = values[k]!;
            if (k === "Bass" || k === "Treble")
              return slider(labels[k], value, -10, 10, (v) => (values[k] = v));
            return toggle(labels[k], value > 0, (v) => (values[k] = v ? original[k] || 1 : 0));
          }),
          named(
            tr("应用音效", "Apply sound settings"),
            () => {
              const snapshot = { ...values };
              return c.perform(
                screen,
                async () => {
                  for (const k of edits) {
                    await setSound(state.host, k, snapshot[k]!);
                    original[k] = snapshot[k];
                  }
                },
                back,
              );
            },
            locked || !edits.length,
            "check",
          ),
        ];
      });
    case "device":
      return resourcePage(ui, tr("音箱与输入", "Speaker & inputs"), screen.resource, (device) => {
        const input = externalInput(state);
        const change = (kind: "tv" | "line") =>
          c.perform(screen, () => switchInput(state, kind), back);
        return [
          line(state.room, "text-[18px] font-semibold py-2 truncate"),
          device.model ? hint(device.model) : null,
          hint("IP · " + state.host),
          device.version ? hint(tr("固件", "Firmware") + " · " + device.version) : null,
          device.tv && state.uuid
            ? named(
                tr("切换到电视", "Switch to TV"),
                () => change("tv"),
                locked || input === "tv",
                "tv",
              )
            : null,
          device.line && state.uuid
            ? named(
                tr("切换到线路输入", "Switch to Line-In"),
                () => change("line"),
                locked || input === "lineIn",
                "lineIn",
              )
            : null,
        ];
      });
    case "timer": {
      const minutes = Number(screen.minutes);
      return [
        header(tr("睡眠定时", "Sleep timer"), true),
        scroll([
          field(
            tr("分钟（1–1439）", "Minutes (1–1439)"),
            screen.minutes,
            (v) => (screen.minutes = v),
          ),
          named(
            tr("开始定时", "Start timer"),
            () => {
              void c.sleep(minutes);
              back();
            },
            locked || !/^\d+$/.test(screen.minutes) || minutes < 1 || minutes > 1439,
            "moon",
          ),
          cancel,
        ]),
      ];
    }
    case "clearQueue":
      return [
        header(tr("清空队列", "Clear queue"), true),
        scroll([
          hint(
            tr(
              `将移除全部 ${screen.list.total} 首曲目，队列播放会停止。`,
              `Remove all ${screen.list.total} tracks and stop queue playback.`,
            ),
          ),
          named(
            tr("确认清空", "Confirm clear"),
            () => c.perform(screen, () => editQueue(state.host, screen.list), back, true),
            locked,
            "close",
          ),
          cancel,
        ]),
      ];
    case "saveQueue":
      return [
        header(tr("保存为播放列表", "Save as playlist"), true),
        scroll([
          field(tr("播放列表名称", "Playlist name"), screen.title, (v) => (screen.title = v)),
          named(
            tr("保存", "Save"),
            () =>
              c.perform(
                screen,
                async () => {
                  await editQueue(state.host, screen.list, screen.title);
                  await c.library.load(true);
                },
                back,
              ),
            locked || !screen.title.trim(),
            "check",
          ),
          cancel,
        ]),
      ];
    case "choosePlaylist": {
      const lists = c.library.data?.playlists;
      return [
        header(tr("添加到播放列表", "Add to playlist"), true),
        scroll([
          ...(lists?.items ?? []).filter(savedPlaylist).map((playlist) =>
            named(
              playlist.title,
              () =>
                c.perform(
                  screen,
                  () => appendToPlaylist(state.host, playlist, screen.target),
                  () => {
                    back();
                    back();
                    $metrix.toast(tr("已添加到播放列表", "Added to playlist"));
                  },
                ),
              locked,
              "playlist",
            ),
          ),
          lists?.next !== undefined
            ? named(tr("显示更多", "Show more"), () => c.library.more("playlists"), locked)
            : null,
          cancel,
        ]),
      ];
    }
    case "playlistTrack": {
      const { index, list } = screen.track;
      const pos = list.offset + index;
      const edit = (delta: -1 | 1 | null) =>
        c.perform(
          screen,
          () => editPlaylistTrack(state.host, screen.track, delta),
          () => {
            back();
            void screen.resource.load();
          },
        );
      return [
        header(list.items[index].title, true),
        scroll([
          named(tr("上移一首", "Move up"), () => edit(-1), locked || !pos),
          named(tr("下移一首", "Move down"), () => edit(1), locked || pos + 1 >= list.total),
          named(tr("从播放列表移除", "Remove from playlist"), () => edit(null), locked, "close"),
          cancel,
        ]),
      ];
    }
    case "deletePlaylist":
      return [
        header(tr("删除播放列表", "Delete playlist"), true),
        scroll([
          hint(
            tr(
              `从 SONOS 中删除「${screen.item.title}」？`,
              `Delete “${screen.item.title}” from SONOS?`,
            ),
          ),
          named(
            tr("确认删除", "Confirm deletion"),
            () =>
              c.perform(
                screen,
                async () => {
                  await deletePlaylist(c.base, screen.item);
                  await c.library.load(true);
                },
                () => {
                  back();
                  back();
                },
              ),
            locked,
            "close",
          ),
          cancel,
        ]),
      ];
    case "tracks":
      return resourcePage(ui, screen.title, screen.resource, (list) => [
        list.offset
          ? named(tr("上一页", "Previous page"), () =>
              openTracks(c, screen.id, screen.title, Math.max(0, list.offset - pageSize)),
            )
          : null,
        !list.items.length
          ? hint(
              tr(
                "这里还没有曲目。请先在 SONOS App 中添加音乐。",
                "No tracks here yet. Add music in the SONOS app.",
              ),
            )
          : null,
        ...list.items.map((item, index) =>
          h(
            "Row",
            { tw: row },
            button(
              item.title,
              () => c.go({ page: "item", item }),
              row + " py-2 " + flex,
              [
                cover(c.art(item.art), 40),
                line(
                  [item.title, item.note].filter(Boolean).join(" · "),
                  flex + " text-[14px] truncate",
                ),
              ],
              locked,
            ),
            /^SQ:\d+$/.test(screen.id)
              ? icon(
                  "more",
                  tr("曲目选项", "Track options") + " · " + item.title,
                  () =>
                    c.go({
                      page: "playlistTrack",
                      resource: screen.resource,
                      track: { id: screen.id, list, index },
                    }),
                  locked || !list.update,
                )
              : null,
          ),
        ),
        list.next !== undefined
          ? named(tr("下一页", "Next page"), () =>
              openTracks(c, screen.id, screen.title, list.next),
            )
          : null,
      ]);
  }
}
