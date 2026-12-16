export function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function attr(raw: string, name: string) {
  return decodeXml(new RegExp(`\\b${name}="([^"]*)"`).exec(raw)?.[1] ?? "");
}

function fromCodePointSafe(code: number, raw: string): string {
  return Number.isInteger(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : raw;
}

function decodeXml(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (raw, hex: string) => fromCodePointSafe(parseInt(hex, 16), raw))
    .replace(/&#(\d+);/g, (raw, dec: string) => fromCodePointSafe(Number(dec), raw))
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&amp;", "&");
}

export function tag(xml: string, name: string): string {
  // The attribute group keeps `Track` from matching `TrackDuration`.
  const match = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i").exec(xml);
  return match ? decodeXml(match[1]).trim() : "";
}
