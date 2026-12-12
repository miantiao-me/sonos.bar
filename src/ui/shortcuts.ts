import { accelerator, mediaKeys, type Recorder, type Scope } from "../shortcuts.ts";
import { h } from "../shared/kit.ts";
import { onQueue } from "../sonos.ts";
import { button, flex, hint, line, named, row, scroll } from "./components.ts";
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
  if (!c.base || !c.shortcutsEnabled || c.page === "record") return keys;
  if (c.page !== "home" && c.page !== "system") keys.Escape = ui.back;
  if (
    ![
      "home",
      "system",
      "playing",
      "more",
      "shortcuts",
      "queue",
      "favorites",
      "recent",
      "playlists",
    ].includes(c.page)
  )
    return keys;
  for (const { id, run } of commands(ui)) {
    if (
      !run ||
      ((!ui.connected || ui.disabled) &&
        id !== "CmdOrCtrl+R" &&
        !(ui.connected && id === "Shift+/"))
    )
      continue;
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
        "text-[13px] font-medium text-textMuted truncate",
      ),
    ]);
  };
  return [
    header(tr("键盘快捷键", "Keyboard shortcuts"), true),
    h(
      "Column",
      { tw: "px-4 pb-2" },
      h("Segmented", {
        label: tr("快捷键范围", "Shortcut scope"),
        tw: "w-full",
        items: [
          { label: tr("看板内", "Panel"), value: "panel" },
          { label: tr("全局", "Global"), value: "global" },
        ],
        value: c.shortcutScope,
        onChange: (scope: Scope) => {
          c.shortcutScope = scope;
          $metrix.invalidate();
        },
      }),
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
  const warn = () => $metrix.toast(tr("请选择其他组合键", "Choose a different key combination"));
  function record(e: Parameters<typeof accelerator>[0]) {
    if (e.key === "Escape") return c.back();
    const value = accelerator(e);
    if (!e.key) return;
    if (!value || /^\d$/.test(value) || (global && !/(Ctrl|Alt|Super)\+/.test(value)))
      return warn();
    const panel = commands(ui).some(
      ({ id }) =>
        !(screen.scope === "panel" && screen.id === id) && (c.bindings.panel[id] || id) === value,
    );
    const other = Object.entries(c.bindings.global).some(
      ([id, k]) => !(global && screen.id === id) && k === value,
    );
    if (panel || other) return warn();
    return c.setBinding(screen, value);
  }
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
            () => (global ? c.setBinding(screen, "") : recordDefault()),
          )
        : null,
      named(tr("取消", "Cancel"), ui.back),
    ),
  ];
  function recordDefault() {
    const taken =
      commands(ui).some(({ id }) => id !== screen.id && c.bindings.panel[id] === screen.id) ||
      Object.values(c.bindings.global).includes(screen.id);
    if (taken) return warn();
    return c.setBinding(screen, "");
  }
}
