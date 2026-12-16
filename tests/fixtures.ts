import { vi } from "vite-plus/test";
import { Controller } from "../src/controller.ts";
import { escapeXml } from "../src/shared/xml.ts";
import { view } from "../src/views.ts";
import { click, find, requestURL, settled } from "./helpers.ts";

export const living = "192.0.2.1",
  kitchen = "192.0.2.2",
  office = "192.0.2.3";
const labels = ["Living Room", "Kitchen", "Office"];
export const isRead = ({ action }: { action: string }) =>
  action.startsWith("Get") || action === "Browse";
export function groups(...sets: number[][]) {
  return (
    "<ZoneGroupState>" +
    escapeXml(
      sets
        .map(
          (g) =>
            `<ZoneGroup Coordinator="RINCON_${g[0]}">` +
            g
              .map(
                (n) =>
                  `<ZoneGroupMember ZoneName="${labels[n - 1]}" UUID="RINCON_${n}" Location="http://192.0.2.${n}:1400/xml/device_description.xml"/>`,
              )
              .join("") +
            '<ZoneGroupMember Invisible="1" ZoneName="Sub" Location="http://192.0.2.9:1400/xml/device_description.xml"/></ZoneGroup>',
        )
        .join(""),
    ) +
    "</ZoneGroupState>"
  );
}

export function mock(base = living, allowed: string[] = []) {
  const calls: { ip: string; action: string; body: string }[] = [];
  const permissions = {
    list: async () => ({ network: allowed }),
    request: vi.fn<
      (options: { network: string[] }) => Promise<{ granted: boolean; network: string[] }>
    >(async ({ network }) => {
      allowed.push(...network);
      return { granted: true, network: allowed };
    }),
  };
  Object.assign($metrix, { permissions });
  const data: Record<string, string> = {
    GetZoneGroupState: groups([1, 2], [3]),
    GetTransportInfo: "<CurrentTransportState>PLAYING</CurrentTransportState>",
    GetMediaInfo: "<CurrentURI>x-rincon-queue:RINCON_1#0</CurrentURI>",
    GetPositionInfo:
      "<Track>123</Track><TrackDuration>00:04:20</TrackDuration><TrackMetaData>" +
      escapeXml(
        "<dc:title>Ocean</dc:title><upnp:albumArtURI>https://images.example.org/cover.png</upnp:albumArtURI>",
      ) +
      "</TrackMetaData>",
    GetGroupVolume: "<CurrentVolume>42</CurrentVolume>",
    GetVolume: "<CurrentVolume>19</CurrentVolume>",
    Browse:
      "<Result>" +
      escapeXml('<item id="Q:0/123"><dc:title>Pacific</dc:title><res>x-song:123</res></item>') +
      "</Result><TotalMatches>142</TotalMatches><UpdateID>11</UpdateID>",
    AddURIToQueue: "<FirstTrackNumberEnqueued>143</FirstTrackNumberEnqueued>",
  };
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    const body = typeof init?.body === "string" ? init.body : "";
    const action = /<u:(\w+)/.exec(body)?.[1] ?? "";
    calls.push({ action, body, ip: new URL(requestURL(url)).hostname });
    return new Response(data[action] ?? "");
  });
  const c = new Controller(base, "en");
  const panel = () => view(c).panel;
  const press = async (label: string) => {
    await click(find(panel(), label));
    await settled();
  };
  return { calls, c, permissions, data, panel, press };
}
