import { newAlarm, validAlarm, saveAlarm, deleteAlarm, type Alarm } from "../alarms.ts";
import { h } from "../shared/kit.ts";
import type { ToolScreen } from "../tools.ts";
import {
  button,
  flex,
  hint,
  line,
  named,
  row,
  scroll,
  switchControl,
  primary,
} from "./components.ts";
import { dialog, field, resourcePage, slider, toggle } from "./forms.ts";
import type { Playback } from "./playback.ts";

export function alarmPage(
  ui: Playback,
  screen: Extract<ToolScreen, { page: "alarms" | "alarm" | "deleteAlarm" }>,
) {
  const { tr, header, controller: c, state } = ui;
  const locked = ui.disabled || c.busy;
  const repeats = [
    { value: "ONCE", label: tr("一次", "Once") },
    { value: "DAILY", label: tr("每天", "Daily") },
    { value: "WEEKDAYS", label: tr("工作日", "Weekdays") },
    { value: "WEEKENDS", label: tr("周末", "Weekends") },
  ];
  const zhDays = ["日", "一", "二", "三", "四", "五", "六"];
  const enDays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const repeatName = (v: string) => {
    const preset = repeats.find((r) => r.value === v);
    if (preset) return preset.label;
    if (/^ON_[0-6]+$/.test(v)) {
      return v
        .slice(3)
        .split("")
        .map((d) => tr(zhDays[Number(d)], enDays[Number(d)]))
        .join(" ");
    }
    return v || tr("自定义", "Custom");
  };
  const rooms = c.rooms.flatMap((r) => (r.uuid ? [{ label: r.name, value: r.uuid }] : []));
  if (!rooms.length && state.uuid) rooms.push({ value: state.uuid, label: state.room });
  const roomName = (a: Alarm) =>
    rooms.find((r) => r.value === a.room)?.label ?? tr("其他房间", "Other room");
  if (screen.page === "alarms") {
    const list = screen.resource;
    const edit = (original?: Alarm) =>
      c.go({
        page: "alarm",
        original,
        list,
        draft: original ? { ...original } : newAlarm(state.uuid ?? rooms[0]?.value ?? ""),
      });
    return resourcePage(ui, tr("闹钟", "Alarms"), list, (alarms) => [
      named(tr("添加闹钟", "Add alarm"), () => edit(), locked || !rooms.length, "plus"),
      !alarms.length ? hint(tr("还没有闹钟", "No alarms yet")) : null,
      ...alarms.map((a) =>
        h(
          "Row",
          { tw: row + " py-1" },
          button(
            a.time + " · " + roomName(a),
            () => edit(a),
            flex + " flex-col gap-1 py-2 items-start",
            [
              line(a.time, "text-[22px] font-medium tabular-nums"),
              line(
                roomName(a) + " · " + repeatName(a.repeat),
                "w-full text-[12px] text-textMuted truncate",
              ),
            ],
            locked,
          ),
          switchControl(
            a.time,
            a.enabled,
            (enabled) => c.edit(screen, () => saveAlarm(c.base, { ...a, enabled }, a)),
            locked,
          ),
        ),
      ),
      named(tr("刷新闹钟", "Refresh alarms"), () => list.load(), locked, "refresh"),
    ]);
  }
  const { original, list } = screen;
  if (screen.page === "deleteAlarm")
    return dialog(
      ui,
      tr("删除闹钟", "Delete alarm"),
      hint(roomName(screen.original) + " · " + screen.original.time),
      named(
        tr("确认删除", "Confirm deletion"),
        () => c.edit(screen, () => deleteAlarm(c.base, screen.original)),
        locked,
        "trash",
      ),
    );
  const a = screen.draft;
  if (!repeats.some((r) => r.value === a.repeat))
    repeats.push({ label: repeatName(a.repeat), value: a.repeat });
  if (!rooms.some((r) => r.value === a.room)) rooms.push({ label: roomName(a), value: a.room });
  const durations = [
    ["00:15:00", 15],
    ["00:30:00", 30],
    ["01:00:00", 60],
    ["02:00:00", 120],
  ] as const;
  const options = durations.map(([value, m]) => ({
    value: String(value),
    label: tr(m + " 分钟", m + " min"),
  }));
  if (!options.some((r) => r.value === a.duration))
    options.push({ value: a.duration, label: a.duration || tr("不限", "No limit") });
  const canSave = !locked && validAlarm(a);
  const submit = () => {
    if (!canSave) return;
    return c.edit(screen, () => saveAlarm(c.base, { ...a }, original));
  };
  return [
    header(original ? tr("编辑闹钟", "Edit alarm") : tr("添加闹钟", "Add alarm"), true),
    scroll([
      field(
        tr("音箱当地时间（HH:MM）", "Speaker time (HH:MM)"),
        a.time,
        (v) => (a.time = v),
        undefined,
        submit,
      ),
      field(tr("房间", "Room"), a.room, (v) => (a.room = v), rooms),
      field(tr("重复", "Repeat"), a.repeat, (v) => (a.repeat = v), repeats),
      field(tr("持续时间", "Duration"), a.duration, (v) => (a.duration = v), options),
      slider(ui.labels.vol, a.volume, 0, 100, (v) => (a.volume = v)),
      toggle(tr("启用", "Enabled"), a.enabled, (v) => (a.enabled = v)),
      toggle(tr("包含同组房间", "Include grouped rooms"), a.linked, (v) => (a.linked = v)),
      hint(
        a.uri === "x-rincon-buzzer:0"
          ? tr("使用 SONOS 提示音", "Uses the SONOS chime")
          : tr("保留原来的闹钟音乐", "Keeps the existing alarm music"),
      ),
      primary(tr("保存闹钟", "Save alarm"), submit, !canSave),
      original
        ? named(
            tr("删除闹钟", "Delete alarm"),
            () => c.go({ page: "deleteAlarm", original, list }),
            locked,
            "trash",
          )
        : null,
    ]),
  ];
}
