import { escapeXml, tag } from "./shared/xml.ts";

export const origin = (host: string) => `http://${host}:1400`;

const paths = {
  AlarmClock: "/AlarmClock/Control",
  AVTransport: "/MediaRenderer/AVTransport/Control",
  RenderingControl: "/MediaRenderer/RenderingControl/Control",
  GroupRenderingControl: "/MediaRenderer/GroupRenderingControl/Control",
  ZoneGroupTopology: "/ZoneGroupTopology/Control",
  ContentDirectory: "/MediaServer/ContentDirectory/Control",
};

export async function readXml(url: string, init?: RequestInit) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    const text = await res.text();
    if (!res.ok)
      throw new Error(
        tag(text, "errorDescription") || tag(text, "faultstring") || `HTTP ${res.status}`,
      );
    return text;
  } finally {
    clearTimeout(timer);
  }
}

export type SoapArgs = Record<string, string | number>;

// SONOS expects the arguments in service order, including empty fields.
export function fields(args: SoapArgs) {
  return Object.entries(args)
    .map(([name, value]) => `<${name}>${escapeXml(String(value))}</${name}>`)
    .join("");
}

export function avTransport(host: string, action: string, args?: SoapArgs) {
  return soap("AVTransport", action, INSTANCE + (args ? fields(args) : ""), host);
}
export function setSource(host: string, uri: string, metadata = "") {
  return avTransport(host, "SetAVTransportURI", { CurrentURI: uri, CurrentURIMetaData: metadata });
}

export async function soap(
  service: keyof typeof paths,
  action: string,
  args: string,
  host: string,
): Promise<string> {
  const urn = `urn:schemas-upnp-org:service:${service}:1`;
  const envelope =
    '<?xml version="1.0" encoding="utf-8"?>' +
    '<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" ' +
    's:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">' +
    `<s:Body><u:${action} xmlns:u="${urn}">${args}</u:${action}></s:Body>` +
    "</s:Envelope>";

  return readXml(origin(host) + paths[service], {
    method: "POST",
    headers: {
      "content-type": 'text/xml; charset="utf-8"',
      soapaction: `"${urn}#${action}"`,
    },
    body: envelope,
  });
}
export const INSTANCE = "<InstanceID>0</InstanceID>";
export const MASTER = `${INSTANCE}<Channel>Master</Channel>`;
