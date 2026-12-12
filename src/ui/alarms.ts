import { newAlarm, validAlarm, writeAlarm, type Alarm } from "../alarms.ts";
import type { ToolScreen } from "../tools.ts";
import { h } from "../shared/kit.ts";
import { button, flex, hint, line, named, row, scroll } from "./components.ts";
import { field, resourcePage, select, slider, toggle } from "./forms.ts";
import type { Playback } from "./playback.ts";

export function alarmPage(
  ui: Playback,
  screen: Extract<ToolScreen, { page: "alarms" | "alarm" | "deleteAlarm" }>,
) {
  const { tr, header, back, controller: c, state } = ui;
  const locked = ui.disabled || c.busy;
  const repeats = [
    { value: "ONCE", label: tr("一次", "Once") },
    { value: "DAILY", label: tr("每天", "Daily") },
    { value: "WEEKDAYS", label: tr("工作日", "Weekdays") },
    { value: "WEEKENDS", label: tr("周末", "Weekends") },
  ];
  const repeatName = (v: string) =>
    repeats.find((r) => r.value === v)?.label ??
    v
      .replace("ON_", "")
      .split("")
      .map((d) =>
        tr(
          "日一二三四五六"[Number(d)],
          ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][Number(d)],
        ),
      )
      .join(" ");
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
            flex + " gap-1 py-2 items-start",
            [
              line(a.time, "text-[22px] font-medium tabular-nums"),
              line(roomName(a) + " · " + repeatName(a.repeat)),
            ],
            locked,
          ),
          h("Switch", {
            label: a.time,
            value: a.enabled,
            disabled: locked,
            onChange: (enabled: boolean) =>
              c.perform(
                screen,
                () => writeAlarm(c.base, a, { ...a, enabled }),
                () => void list.load(),
              ),
          }),
        ),
      ),
      named(tr("刷新闹钟", "Refresh alarms"), () => list.load(), locked, "refresh"),
    ]);
  }
  const { original, list } = screen;
  function save(value?: Alarm) {
    return c.perform(
      screen,
      () => writeAlarm(c.base, original, value),
      () => {
        if (screen.page === "deleteAlarm") back();
        back();
        void list.load();
      },
    );
  }
  if (screen.page === "deleteAlarm")
    return [
      header(tr("删除闹钟", "Delete alarm"), true),
      scroll([
        hint(roomName(screen.original) + " · " + screen.original.time),
        named(tr("确认删除", "Confirm deletion"), () => save(), locked, "close"),
        named(tr("取消", "Cancel"), back),
      ]),
    ];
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
  return [
    header(original ? tr("编辑闹钟", "Edit alarm") : tr("添加闹钟", "Add alarm"), true),
    scroll([
      field(tr("音箱当地时间（HH:MM）", "Speaker time (HH:MM)"), a.time, (v) => (a.time = v)),
      select(tr("房间", "Room"), a.room, rooms, (v) => (a.room = v)),
      select(tr("重复", "Repeat"), a.repeat, repeats, (v) => (a.repeat = v)),
      select(tr("持续时间", "Duration"), a.duration, options, (v) => (a.duration = v)),
      slider(ui.labels.vol, a.volume, 0, 100, (v) => (a.volume = v)),
      toggle(tr("启用", "Enabled"), a.enabled, (v) => (a.enabled = v)),
      toggle(tr("包含同组房间", "Include grouped rooms"), a.linked, (v) => (a.linked = v)),
      hint(
        a.uri === "x-rincon-buzzer:0"
          ? tr("使用 SONOS 提示音", "Uses the SONOS chime")
          : tr("保留原来的闹钟音乐", "Keeps the existing alarm music"),
      ),
      named(tr("保存闹钟", "Save alarm"), () => save({ ...a }), locked || !validAlarm(a), "check"),
      original
        ? named(
            tr("删除闹钟", "Delete alarm"),
            () => c.go({ page: "deleteAlarm", original, list }),
            locked,
            "close",
          )
        : null,
    ]),
  ];
}
