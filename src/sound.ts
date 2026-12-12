import { setSource, INSTANCE, MASTER, origin, readXml, soap } from "./soap.ts";
import { tag } from "./shared/xml.ts";
import type { SonosState } from "./sonos.ts";

const settings = ["Bass", "Treble", "Loudness", "Crossfade", "NightMode", "DialogLevel"] as const;
export type Setting = (typeof settings)[number];
function soundCommand(host: string, key: Setting, value?: number) {
  const op = value === undefined ? "Get" : "Set";
  const arg = (name: string) => (value === undefined ? "" : `<${name}>${value}</${name}>`);
  if (key === "Crossfade")
    return soap("AVTransport", op + "CrossfadeMode", INSTANCE + arg("CrossfadeMode"), host);
  if (key === "NightMode" || key === "DialogLevel")
    return soap(
      "RenderingControl",
      op + "EQ",
      INSTANCE + `<EQType>${key}</EQType>` + arg("DesiredValue"),
      host,
    );
  return soap(
    "RenderingControl",
    op + key,
    (key === "Loudness" ? MASTER : INSTANCE) + arg("Desired" + key),
    host,
  );
}
export async function soundSettings(host: string) {
  const controls = await Promise.all(
    settings.map(async (key) => {
      const xml = await soundCommand(host, key).catch(() => "");
      const field =
        key === "NightMode" || key === "DialogLevel"
          ? "CurrentValue"
          : key === "Crossfade"
            ? "CrossfadeMode"
            : "Current" + key;
      const raw = tag(xml, field);
      if (/^-?\d+$/.test(raw)) return { key, value: Number(raw), original: Number(raw) };
    }),
  );
  const supported = controls.filter((control) => control !== undefined);
  if (!supported.length) throw new Error("No supported controls");
  return supported;
}
export async function applySound(host: string, edits: { key: Setting; value: number }[]) {
  for (const { key, value } of edits) await soundCommand(host, key, value);
}

export async function deviceInfo(host: string) {
  const xml = await readXml(origin(host) + "/xml/device_description.xml");
  const services = [...xml.matchAll(/<serviceType>[^<]*:service:(\w+):\d+<\/serviceType>/g)].map(
    (m) => m[1],
  );
  return {
    model: tag(xml, "modelName"),
    version: tag(xml, "softwareVersion"),
    tv: services.includes("HTControl"),
    line: services.includes("AudioIn"),
  };
}

export function switchInput(s: SonosState, input: "tv" | "line") {
  if (!s.uuid || !/^RINCON_[A-Z0-9_]+$/i.test(s.uuid)) throw new Error("Unknown speaker");
  const uri =
    input === "tv" ? "x-sonos-htastream:" + s.uuid + ":spdif" : "x-rincon-stream:" + s.uuid;
  return setSource(s.host, uri);
}
