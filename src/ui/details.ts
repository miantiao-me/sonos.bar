import type { Playback } from "./playback.ts";
import type { ItemAction } from "../controller.ts";
import { h, Icon } from "../shared/kit.ts";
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
  return [
    header(more, true),
    scroll([
      line(tr("睡眠定时", "Sleep timer"), "text-[17px] font-semibold py-2"),
      ...[0, 15, 30, 60].map((m) =>
        named(
          m ? tr(m + " 分钟", m + " min") : tr("关闭", "Off"),
          () => {
            controller.sleep(m);
            back();
          },
          disabled,
          m ? "moon" : "close",
        ),
      ),
      named(
        tr("键盘快捷键", "Keyboard shortcuts"),
        () => controller.go("shortcuts"),
        false,
        "keyboard",
      ),
      showArtAccess() ? named(media, authorizeArt, false, "image") : null,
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
          ],
    ),
  ];
}
