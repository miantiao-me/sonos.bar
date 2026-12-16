import { h } from "../shared/kit.ts";
import { externalInput } from "../sonos.ts";
import { applySound, switchInput, type Setting } from "../sound.ts";
import type { ToolScreen } from "../tools.ts";
import { alarmPage } from "./alarms.ts";
import { hint, line, named, primary } from "./components.ts";
import { dialog, field, resourcePage, slider, toggle } from "./forms.ts";
import type { Playback } from "./playback.ts";
import { playlistPage } from "./playlists.ts";

export function toolPage(ui: Playback, screen: ToolScreen) {
  const { controller: c, state, tr, back } = ui;
  const locked = ui.disabled || c.busy;
  switch (screen.page) {
    case "alarms":
    case "alarm":
    case "deleteAlarm":
      return alarmPage(ui, screen);
    case "sound":
      return resourcePage(ui, tr("音效", "Sound"), screen.resource, (controls) => {
        const labels: Record<Setting, string> = {
          Bass: tr("低音", "Bass"),
          Treble: tr("高音", "Treble"),
          Loudness: tr("响度", "Loudness"),
          Crossfade: tr("交叉淡入淡出", "Crossfade"),
          NightMode: tr("夜间模式", "Night sound"),
          DialogLevel: tr("对白增强", "Speech enhancement"),
        };
        const edits = controls
          .filter(({ value, original }) => value !== original)
          .map(({ key, value }) => ({ key, value }));
        return [
          hint(state.room),
          ...controls.map((control) => {
            const { key, value, original } = control;
            return key === "Bass" || key === "Treble"
              ? slider(labels[key], value, -10, 10, (v) => (control.value = v))
              : toggle(labels[key], value > 0, (v) => (control.value = v ? original || 1 : 0));
          }),
          h(
            "Column",
            { tw: "pt-4" },
            primary(
              tr("应用音效", "Apply sound settings"),
              () => c.edit(screen, () => applySound(state.host, edits)),
              locked || !edits.length,
            ),
          ),
        ];
      });
    case "device":
      return resourcePage(ui, tr("音箱与输入", "Speaker & inputs"), screen.resource, (device) => {
        const input = externalInput(state);
        const change = (kind: "tv" | "line") => c.edit(screen, () => switchInput(state, kind));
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
      const canSubmit = !locked && /^\d+$/.test(screen.minutes) && minutes >= 1 && minutes <= 1439;
      const submit = () => {
        if (!canSubmit) return;
        const job = c.sleep(minutes);
        back();
        return job;
      };
      return dialog(
        ui,
        tr("睡眠定时", "Sleep timer"),
        field(
          tr("分钟（1–1439）", "Minutes (1–1439)"),
          screen.minutes,
          (v) => (screen.minutes = v),
          undefined,
          submit,
        ),
        primary(tr("开始定时", "Start timer"), submit, !canSubmit),
      );
    }
    default:
      return playlistPage(ui, screen);
  }
}
