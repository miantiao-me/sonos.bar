import { mediaKeys } from "../shortcuts.ts";
import { h } from "../shared/kit.ts";
import { onQueue, toggleAction } from "../sonos.ts";
import { flex, hint, line, row, scroll } from "./components.ts";
import type { Playback } from "./playback.ts";

export function panelKeys(ui: Playback) {
  const { controller: c, state } = ui;
  const keys: Record<string, () => void> = {};
  if (!c.base) return keys;
  if (c.page !== "home" && c.page !== "system") keys.Escape = ui.back;
  if (["remove", "replace", "group", "item"].includes(c.page)) return keys;
  keys["CmdOrCtrl+R"] = ui.refresh;
  if (!ui.connected) return keys;
  keys["Shift+/"] = () => (c.page === "shortcuts" ? c.back() : c.go("shortcuts"));
  keys["CmdOrCtrl+1"] = () => c.go("home");
  keys["CmdOrCtrl+2"] = () => c.go("playing");
  keys["CmdOrCtrl+3"] = () => c.go("queue");
  if (ui.multi) keys["CmdOrCtrl+4"] = () => c.go("system");
  if (ui.disabled) return keys;
  for (const [action, key] of mediaKeys) {
    const run = ui.actions[action];
    if (run) keys[key] = run;
  }
  if (ui.seekable) {
    keys["Shift+Left"] = () => c.seek(c.position - 10);
    keys["Shift+Right"] = () => c.seek(c.position + 10);
  }
  if (onQueue(state)) {
    keys.S = () => c.changeMode("shuffle");
    keys.R = () => c.changeMode("repeat");
  }
  return keys;
}

export function shortcutPage({ tr, header, multi, state, actions, labels, seekable }: Playback) {
  const toggle = toggleAction(state);
  const { previousKey, nextKey } = actions;
  const mod = $metrix.platform === "darwin" ? "⌘" : "Ctrl +";
  const entry = (label: string, key: string) =>
    h(
      "Row",
      { tw: row + " py-2" },
      line(label, flex + " text-[14px]"),
      line(key, "text-[13px] font-medium text-textMuted"),
    );
  return [
    header(tr("键盘快捷键", "Keyboard shortcuts"), true),
    scroll([
      toggle ? entry(labels.transportLabels[toggle], tr("空格", "Space")) : null,
      previousKey && nextKey
        ? entry(tr("上一首 / 下一首", "Previous / next track"), "←   →")
        : previousKey
          ? entry(labels.prev, "←")
          : nextKey
            ? entry(labels.next, "→")
            : null,
      seekable
        ? entry(tr("后退 / 前进 10 秒", "Back / forward 10 seconds"), "Shift + ← / →")
        : null,
      entry(tr("音量 +5 / −5", "Volume +5 / −5"), "↑   ↓"),
      entry(tr("静音 / 取消静音", "Mute / unmute"), "M"),
      onQueue(state) ? entry(tr("随机播放 / 循环", "Shuffle / repeat"), "S   R") : null,
      entry(tr("首页 / 正在播放 / 队列", "Home / player / queue"), mod + " 1 / 2 / 3"),
      multi ? entry(tr("系统", "System"), mod + " 4") : null,
      entry(tr("刷新", "Refresh"), mod + " R"),
      entry(tr("返回", "Back"), "Esc"),
      entry(tr("快捷键列表", "Keyboard shortcuts"), "?"),
      hint(
        tr(
          "以上快捷键在看板内生效。使用 Metrix.Bar Plus 可在看板设置中录制全局快捷键。",
          "These keys work in the panel. With Metrix.Bar Plus, record global shortcuts in dashboard settings.",
        ),
      ),
    ]),
  ];
}
