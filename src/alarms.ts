import { attr, escapeXml, tag } from "./shared/xml.ts";
import { soap } from "./soap.ts";

export function newAlarm(room: string) {
  return {
    id: "",
    time: "07:00",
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
export async function writeAlarm(host: string, original: Alarm | undefined, alarm?: Alarm) {
  if (original) {
    const current = (await listAlarms(host)).find((a) => a.id === original.id);
    if (!original.id || JSON.stringify(current) !== JSON.stringify(original))
      throw new Error("Alarm changed");
  }
  const id = original ? `<ID>${escapeXml(original.id)}</ID>` : "";
  if (!alarm) {
    if (!id) throw new Error("Missing alarm");
    return soap("AlarmClock", "DestroyAlarm", id, host);
  }
  if (!validAlarm(alarm)) throw new Error("Invalid alarm");
  const fields = {
    StartLocalTime: alarm.time + ":00",
    Duration: alarm.duration,
    Recurrence: alarm.repeat,
    Enabled: Number(alarm.enabled),
    RoomUUID: alarm.room,
    ProgramURI: alarm.uri,
    ProgramMetaData: alarm.meta,
    PlayMode: alarm.mode,
    Volume: alarm.volume,
    IncludeLinkedZones: Number(alarm.linked),
  };
  const args = Object.entries(fields)
    .map(([k, v]) => `<${k}>${escapeXml(String(v))}</${k}>`)
    .join("");
  return soap("AlarmClock", original ? "UpdateAlarm" : "CreateAlarm", id + args, host);
}
