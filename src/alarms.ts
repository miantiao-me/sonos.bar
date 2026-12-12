import { attr, tag } from "./shared/xml.ts";
import { soap, fields } from "./soap.ts";

export function newAlarm(room: string) {
  return {
    id: "",
    time: "07:00",
    seconds: "00",
    duration: "00:30:00",
    repeat: "ONCE",
    enabled: true,
    room,
    uri: "x-rincon-buzzer:0",
    meta: "",
    mode: "NORMAL",
    volume: 20,
    linked: false,
  };
}
export type Alarm = ReturnType<typeof newAlarm>;

export async function listAlarms(host: string): Promise<Alarm[]> {
  const list = tag(await soap("AlarmClock", "ListAlarms", "", host), "CurrentAlarmList");
  if (!/<Alarms\b/.test(list)) throw new Error("Alarm list unavailable");
  return [...list.matchAll(/<Alarm\b[^>]*>/g)].map(([raw]) => {
    const a = (name: string) => attr(raw, name);
    return {
      id: a("ID"),
      time: a("StartTime").slice(0, 5),
      seconds: a("StartTime").slice(6, 8) || "00",
      duration: a("Duration"),
      repeat: a("Recurrence"),
      enabled: a("Enabled") === "1",
      room: a("RoomUUID"),
      uri: a("ProgramURI"),
      meta: a("ProgramMetaData"),
      mode: a("PlayMode"),
      volume: Number(a("Volume")),
      linked: a("IncludeLinkedZones") === "1",
    };
  });
}
export function validAlarm(a: Alarm) {
  return (
    !!a.room &&
    !!a.uri &&
    !!a.mode &&
    !!a.repeat &&
    /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(a.time) &&
    Number.isInteger(a.volume) &&
    a.volume >= 0 &&
    a.volume <= 100
  );
}
async function checkedId(host: string, original: Alarm) {
  const current = (await listAlarms(host)).find((a) => a.id === original.id);
  if (
    !original.id ||
    !current ||
    Object.entries(current).some(([key, value]) => original[key as keyof Alarm] !== value)
  )
    throw new Error("Alarm changed");
  return fields({ ID: original.id });
}

export async function deleteAlarm(host: string, original: Alarm) {
  return soap("AlarmClock", "DestroyAlarm", await checkedId(host, original), host);
}

export async function saveAlarm(host: string, alarm: Alarm, original?: Alarm) {
  if (!validAlarm(alarm)) throw new Error("Invalid alarm");
  const id = original ? await checkedId(host, original) : "";
  const args = fields({
    StartLocalTime: alarm.time + ":" + (original?.time === alarm.time ? original.seconds : "00"),
    Duration: alarm.duration,
    Recurrence: alarm.repeat,
    Enabled: Number(alarm.enabled),
    RoomUUID: alarm.room,
    ProgramURI: alarm.uri,
    ProgramMetaData: alarm.meta,
    PlayMode: alarm.mode,
    Volume: alarm.volume,
    IncludeLinkedZones: Number(alarm.linked),
  });
  return soap("AlarmClock", original ? "UpdateAlarm" : "CreateAlarm", id + args, host);
}
