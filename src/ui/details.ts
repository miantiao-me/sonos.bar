import { savedPlaylist } from "../playlists.ts";
import { openDevice, openSound, openTracks, openAlarms } from "../tools.ts";
import { moveTrack } from "../queue.ts";
import type { Playback } from "./playback.ts";
import type { ItemAction } from "../controller.ts";
import { h, Icon, type IconName } from "../shared/kit.ts";
import { onQueue, shortTime, grouped } from "../sonos.ts";
import { line, button, icon, cover, named, hint, scroll, row, flex, space } from "./components.ts";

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
                  h("Slider", {
                    value: position,
                    min: 0,
                    max: state.duration,
                    step: 1,
                    disabled,
                    label: tr("播放进度", "Playback position"),
                    onChange: (v: number) => controller.seek(v),
                  }),
                  h("Row", {}, line(shortTime(position)), space(), line(shortTime(state.duration))),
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
          ? line(tr(`${Math.ceil(state.sleep / 60)} 分钟`, `${Math.ceil(state.sleep / 60)} min`))
          : null,
        ui.multi ? named(group, () => controller.editGroup(state.host), disabled, "group") : null,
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
            flex + " items-center bg-surfacePressed py-2.5",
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

export function itemActions(
  { controller, state, tr, disabled, header, back }: Playback,
  screen: ItemAction,
) {
  if (screen.page === "remove") {
    return [
      header(screen.target.item.title, true),
      scroll([
        ...([-1, 1] as const).map((delta) =>
          named(
            delta === -1 ? tr("上移一首", "Move up") : tr("下移一首", "Move down"),
            () =>
              controller.perform(
                screen,
                () => moveTrack(state.host, screen.target, delta),
                back,
                true,
              ),
            disabled ||
              !screen.target.update ||
              screen.target.track + delta < 1 ||
              screen.target.track + delta > (controller.queue.page.data?.total ?? 0),
          ),
        ),
        controller.library.data?.playlists.items.some(savedPlaylist)
          ? named(
              tr("添加到播放列表", "Add to playlist"),
              () => controller.go({ page: "choosePlaylist", target: screen.target }),
              disabled || !screen.target.update,
              "playlist",
            )
          : null,
        named(
          tr("从队列移除", "Remove from queue"),
          () => controller.confirm(screen),
          disabled,
          "close",
        ),
        named(tr("取消", "Cancel"), back),
      ]),
    ];
  }
  const item = screen.item;
  return [
    header(item.title, true),
    scroll(
      screen.page === "replace"
        ? [
            hint(
              tr(
                "将清空当前队列，再加入并播放所选内容。",
                "This clears the current queue before adding and playing your selection.",
              ),
            ),
            named(
              tr("确认替换并播放", "Confirm replacement"),
              () => controller.confirm(screen),
              disabled,
              "play",
            ),
            named(tr("取消", "Cancel"), back),
          ]
        : [
            savedPlaylist(item)
              ? named(
                  tr("查看曲目", "View tracks"),
                  () => openTracks(controller, item.id, item.title),
                  disabled,
                  "music",
                )
              : null,
            named(tr("立即播放", "Play now"), () => controller.start(item), disabled, "play"),
            onQueue(state)
              ? named(
                  tr("接下来播放", "Play next"),
                  () => controller.start(item, "next"),
                  disabled,
                  "next",
                )
              : null,
            named(
              tr("添加到队列末尾", "Add to end of queue"),
              () => controller.start(item, "append"),
              disabled,
              "plus",
            ),
            named(
              tr("替换队列并播放", "Replace queue and play"),
              () => controller.go({ page: "replace", item }),
              disabled,
              "playlist",
            ),
            savedPlaylist(item)
              ? named(
                  tr("删除播放列表", "Delete playlist"),
                  () => controller.go({ page: "deletePlaylist", item }),
                  disabled,
                  "close",
                )
              : null,
          ],
    ),
  ];
}
