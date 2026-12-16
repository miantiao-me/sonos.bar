import type { ItemAction } from "../controller.ts";
import { savedPlaylist } from "../playlists.ts";
import { moveTrack } from "../queue.ts";
import { openGroup } from "../rooms.ts";
import { h, Icon, type IconName } from "../shared/kit.ts";
import { onQueue, shortTime, grouped } from "../sonos.ts";
import { openDevice, openSound, openTracks, openAlarms } from "../tools.ts";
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
  space,
  rail,
} from "./components.ts";
import { dialog, moveButtons } from "./forms.ts";
import type { Playback } from "./playback.ts";

export function playingPage(ui: Playback) {
  const { controller, state, tr, input, title, disabled } = ui;
  const { more, queueLabel, group } = ui.labels;
  const detail = input ? title !== ui.inputNames[input] && title : state.artist || state.album;
  const showStatus = input ? !ui.playing || !detail : !ui.playing && title !== ui.idle;
  const subtitle = [showStatus && ui.status, detail].filter(Boolean).join(" · ");
  const position = controller.position;
  return [
    h(
      "Row",
      { tw: "items-center px-4 pt-3" },
      icon("down", tr("收起", "Collapse"), ui.back),
      line(ui.room, flex + " text-center text-[15px] font-semibold truncate"),
      icon("more", more, () => controller.go("more")),
    ),
    h(
      "Column",
      { tw: "px-6 pb-3 flex-1 min-h-0 " + (input ? "pt-3 gap-3" : "justify-between") },
      input
        ? h(
            "Row",
            { tw: "items-center gap-3" },
            cover(ui.art, 48, input),
            h(
              "Column",
              { tw: flex + " gap-1" },
              line(ui.inputNames[input], "text-[18px] font-semibold"),
              line(subtitle),
            ),
          )
        : [
            h("Column", { tw: "items-center pt-2" }, cover(ui.art, 260)),
            h(
              "Column",
              { tw: "gap-1 items-center" },
              line(title, "w-full text-center text-[23px] font-semibold truncate"),
              subtitle
                ? line(subtitle, "w-full text-center text-[15px] text-textMuted truncate")
                : null,
            ),
            ui.seekable
              ? h(
                  "Column",
                  {},
                  h(
                    "Row",
                    { tw: "items-center" },
                    rail(
                      tr("播放进度", "Playback position"),
                      position,
                      0,
                      state.duration,
                      (v) => controller.seek(v),
                      disabled,
                    ),
                  ),
                  h(
                    "Row",
                    {},
                    line(shortTime(position), small + " tabular-nums"),
                    space(),
                    line(shortTime(state.duration), small + " tabular-nums"),
                  ),
                )
              : null,
            ui.controls(true),
          ],
      ui.volume(state.host, state, grouped(state)),
      h(
        "Row",
        { tw: "items-center justify-between" },
        button(
          queueLabel,
          () => controller.go("queue"),
          row + " py-1",
          [Icon("playlist", 19), line(queueLabel)],
          false,
          "queue",
        ),
        state.sleep
          ? line(
              tr(`${Math.ceil(state.sleep / 60)} 分钟`, `${Math.ceil(state.sleep / 60)} min`),
              small + " tabular-nums",
            )
          : null,
        ui.multi ? named(group, () => openGroup(controller, state.host), disabled, "group") : null,
      ),
    ),
  ];
}

export function morePage(ui: Playback) {
  const { controller, tr, header, back, disabled, showArtAccess, authorizeArt } = ui;
  const { more, media } = ui.labels;
  const link = (name: IconName, label: string, open: () => void, locked = disabled) =>
    button(
      label,
      open,
      row + " py-3",
      [
        Icon(name, 20),
        line(label, flex + " text-[15px] font-medium truncate"),
        Icon("right", 16, "textMuted"),
      ],
      locked,
    );
  const music = tr("本地音乐库", "Music library");
  return [
    header(more, true),
    scroll([
      link("wave", tr("音效", "Sound"), () => openSound(controller)),
      link("alarm", tr("闹钟", "Alarms"), () => openAlarms(controller)),
      link("music", music, () => openTracks(controller, "A:TRACKS", music)),
      link("speaker", tr("音箱与输入", "Speaker & inputs"), () => openDevice(controller)),
      controller.shortcutsEnabled &&
        link(
          "keyboard",
          tr("键盘快捷键", "Keyboard shortcuts"),
          () => controller.go("shortcuts"),
          false,
        ),
      showArtAccess() ? named(media, authorizeArt, false, "image") : null,
      line(tr("睡眠定时", "Sleep timer"), "text-[17px] font-semibold pt-5 pb-2"),
      h(
        "Row",
        { tw: "gap-2" },
        [0, 15, 30, 60].map((m) => {
          const label = m ? tr(m + " 分钟", m + " min") : tr("关闭", "Off");
          return button(
            label,
            () => {
              void controller.sleep(m);
              back();
            },
            flex + " items-center bg-text/10 py-2.5",
            [line(label, "font-medium text-[13px]")],
            disabled,
          );
        }),
      ),
      link("moon", tr("自定义时长", "Custom duration"), () =>
        controller.go({ page: "timer", minutes: "45" }),
      ),
    ]),
  ];
}

export function itemActions(ui: Playback, screen: ItemAction) {
  const { controller: c, state, tr, disabled, header } = ui;
  if (screen.page === "remove") {
    const { target } = screen;
    const total = c.queue.page.data?.total ?? 0;
    const move = (delta: -1 | 1) => c.edit(screen, () => moveTrack(state.host, target, delta));
    const canAdd = c.library.data?.playlists.items.some(savedPlaylist);
    return dialog(
      ui,
      target.item.title,
      ...moveButtons(ui, target.track - 1, total, move, !target.update),
      canAdd &&
        named(
          tr("添加到播放列表", "Add to playlist"),
          () => c.go({ page: "choosePlaylist", target }),
          disabled || !target.update,
          "playlist",
        ),
      named(tr("从队列移除", "Remove from queue"), () => c.confirm(screen), disabled, "trash"),
    );
  }
  const { item } = screen;
  if (screen.page === "replace")
    return dialog(
      ui,
      item.title,
      hint(
        tr(
          "将清空当前队列，再加入并播放所选内容。",
          "This clears the current queue before adding and playing your selection.",
        ),
      ),
      named(tr("确认替换并播放", "Confirm replacement"), () => c.confirm(screen), disabled, "play"),
    );
  const playlist = savedPlaylist(item);
  return [
    header(item.title, true),
    scroll([
      playlist &&
        named(
          tr("查看曲目", "View tracks"),
          () => openTracks(c, item.id, item.title),
          disabled,
          "music",
        ),
      named(tr("立即播放", "Play now"), () => c.start(item), disabled, "play"),
      onQueue(state) &&
        named(tr("接下来播放", "Play next"), () => c.start(item, "next"), disabled, "next"),
      named(
        tr("添加到队列末尾", "Add to end of queue"),
        () => c.start(item, "append"),
        disabled,
        "plus",
      ),
      named(
        tr("替换队列并播放", "Replace queue and play"),
        () => c.go({ page: "replace", item }),
        disabled,
        "playlist",
      ),
      playlist &&
        named(
          tr("删除播放列表", "Delete playlist"),
          () => c.go({ page: "deletePlaylist", item }),
          disabled,
          "trash",
        ),
    ]),
  ];
}
