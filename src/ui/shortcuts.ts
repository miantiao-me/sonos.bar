import { recordKey, type KeyPress, type Recorder, type Scope } from "../keymap.ts";
import { h } from "../shared/kit.ts";
import { mediaKeys } from "../shortcuts.ts";
import { onQueue } from "../sonos.ts";
import { button, flex, focusRing, hint, line, named, row, scroll } from "./components.ts";
import type { Playback } from "./playback.ts";

function commands(ui: Playback) {
  const { controller: c, actions, state, tr } = ui;
  const key = (id: string, label: string, run?: () => unknown) => ({ id, label, run });
  return [
    ...mediaKeys.map(([id, k, zh, en]) => key(k, tr(zh, en), actions[id])),
    key(
      "Shift+Left",
      tr("后退 10 秒", "Back 10 seconds"),
      ui.seekable ? () => c.seek(c.position - 10) : undefined,
    ),
    key(
      "Shift+Right",
      tr("前进 10 秒", "Forward 10 seconds"),
      ui.seekable ? () => c.seek(c.position + 10) : undefined,
    ),
    key("S", tr("随机播放", "Shuffle"), onQueue(state) ? () => c.changeMode("shuffle") : undefined),
    key("R", tr("循环模式", "Repeat"), onQueue(state) ? () => c.changeMode("repeat") : undefined),
    key("CmdOrCtrl+1", tr("首页", "Home"), () => c.go("home")),
    key("CmdOrCtrl+2", tr("正在播放", "Now Playing"), () => c.go("playing")),
    key("CmdOrCtrl+3", ui.labels.queueLabel, () => c.go("queue")),
    key("CmdOrCtrl+4", tr("系统", "System"), ui.multi ? () => c.go("system") : undefined),
    key("CmdOrCtrl+R", tr("刷新", "Refresh"), ui.refresh),
    key("Shift+/", tr("键盘快捷键", "Keyboard shortcuts"), () =>
      c.page === "shortcuts" ? c.back() : c.go("shortcuts"),
    ),
  ];
}

export function panelKeys(ui: Playback) {
  const { controller: c } = ui;
  const keys: Record<string, () => unknown> = {};
  if (!c.base) return keys;
  if (c.page === "system") keys.Escape = () => c.go("home");
  else if (c.page !== "home") keys.Escape = ui.back;
  if (!c.shortcutsEnabled || !c.acceptsShortcuts) return keys;
  for (const { id, run } of commands(ui)) {
    if (!run) continue;
    const available = id === "CmdOrCtrl+R" || (ui.connected && (id === "Shift+/" || !ui.disabled));
    if (!available) continue;
    keys[c.bindings.panel[id] || id] = run;
  }
  return keys;
}

function display(key: string) {
  return key
    .replace("CmdOrCtrl", $metrix.platform === "darwin" ? "⌘" : "Ctrl")
    .replace("Shift+/", "?")
    .replace("Left", "←")
    .replace("Right", "→")
    .replace("Up", "↑")
    .replace("Down", "↓");
}
export function shortcutPage(ui: Playback) {
  const { tr, controller: c, header } = ui;
  const entry = (scope: Scope, id: string, label: string) => {
    const value = c.bindings[scope][id] || (scope === "panel" ? id : "");
    return button(label, () => c.go({ page: "record", scope, id, label }), row + " py-2.5", [
      line(label, flex + " text-[14px] truncate"),
      line(
        value ? display(value) : tr("未设置", "Not set"),
        "text-[13px] font-medium bg-text/10 px-2 py-1 truncate",
      ),
    ]);
  };
  return [
    header(tr("键盘快捷键", "Keyboard shortcuts"), true),
    h(
      "Column",
      { tw: "px-4 pb-2" },
      h(
        "SegmentedBase",
        {
          label: tr("快捷键范围", "Shortcut scope"),
          value: c.shortcutScope === "panel" ? 0 : 1,
          onChange: (index: number) => {
            c.shortcutScope = index === 0 ? "panel" : "global";
            $metrix.invalidate();
          },
        },
        h(
          "Part",
          { name: "track", tw: "flex-row w-full p-0.5 bg-text/10" },
          [tr("看板内", "Panel"), tr("全局", "Global")].map((label, index) => {
            const selected = (c.shortcutScope === "panel") === (index === 0);
            return h(
              "Part",
              {
                name: "segment",
                index,
                focusRingColor: focusRing(),
                focusRingOffset: 1,
                tw:
                  "flex-1 h-8 items-center justify-center cursor-pointer focus-visible:opacity-80 " +
                  (selected ? "bg-text text-background" : "hover:bg-text/10 active:bg-text/15"),
              },
              line(label, "font-semibold text-[13px]"),
            );
          }),
        ),
      ),
    ),
    scroll(
      c.shortcutScope === "panel"
        ? [
            hint(
              tr(
                "点击操作修改按键，Esc 返回。",
                "Choose an action to change its key. Esc goes back.",
              ),
            ),
            ...commands(ui).map(({ id, label }) => entry("panel", id, label)),
          ]
        : [
            hint(
              tr(
                "使用 Metrix.Bar Plus，可在其他应用中控制 SONOS。",
                "Control SONOS across apps with Metrix.Bar Plus.",
              ),
            ),
            ...mediaKeys.map(([id, , zh, en]) => entry("global", id, tr(zh, en))),
          ],
    ),
  ];
}

export function recorderPage(ui: Playback, screen: Recorder) {
  const { tr, controller: c, header } = ui;
  const global = screen.scope === "global";
  const defaults = commands(ui).map(({ id }) => id);
  const record = (event?: KeyPress) => recordKey(c, screen, defaults, event);
  return [
    header(screen.label, true),
    h(
      "Column",
      {
        key: "record",
        tw: "flex-1 px-4 gap-3",
        autoFocus: true,
        focusable: true,
        onKeyDown: record,
      },
      hint(
        global
          ? tr(
              "按下包含 ⌘、Ctrl 或 Alt 的组合键。Esc 取消。",
              "Press a combination with Command, Ctrl or Alt. Esc cancels.",
            )
          : tr("按下新的快捷键，Esc 取消。", "Press a new shortcut. Esc cancels."),
      ),
      c.bindings[screen.scope][screen.id]
        ? named(
            global ? tr("清除快捷键", "Clear shortcut") : tr("恢复默认按键", "Restore default"),
            () => record(),
          )
        : null,
      named(tr("取消", "Cancel"), ui.back),
    ),
  ];
}
