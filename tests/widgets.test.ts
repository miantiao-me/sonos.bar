import assert from "node:assert/strict";
import { beforeEach, test } from "vite-plus/test";
import { Controller } from "../src/controller.ts";
import { escapeXml } from "../src/shared/xml.ts";
import { view } from "../src/views.ts";
import { kitchen, mock } from "./fixtures.ts";
import { host, nodes, text } from "./helpers.ts";

beforeEach(host);

test("every widget shows the selected room, playback and mute status without interactive controls", async () => {
  const { c, data, calls } = mock();
  data.GetGroupMute = "<CurrentMute>1</CurrentMute>";
  await c.refresh();
  const reads = calls.length;
  for (const platform of ["darwin", "windows", "linux"]) {
    Object.assign($metrix, { platform });
    for (const card of Object.values(view(c).widget)) {
      const labels = text(card).split("\n");
      for (const label of ["Living Room + 1", "Ocean", "Now Playing", "Muted"])
        assert.ok(labels.includes(label), label);
      for (const node of nodes(card)) {
        assert.ok(!["ButtonBase", "Slider"].includes(node.type));
        assert.ok(!Object.keys(node.props ?? {}).some((key) => key.startsWith("on")));
      }
    }
  }
  assert.equal(calls.length, reads);
});

test("only large widgets show the queue and only permitted covers are requested", async () => {
  const { c, data } = mock();
  data.Browse =
    "<Result>" +
    escapeXml(
      '<item><dc:title>First</dc:title><dc:creator>Nova</dc:creator><upnp:albumArtURI>/cover.png</upnp:albumArtURI><res duration="00:03:21">song:1</res></item>' +
        "<item><dc:title>Second</dc:title><upnp:albumArtURI>https://images.example.org/private.png</upnp:albumArtURI><res>song:2</res></item>",
    ) +
    "</Result>";
  await c.refresh();
  const { small, medium, large } = view(c).widget;
  assert.match(text(large), /Up Next\nFirst\nNova\n3:21\nSecond/);
  for (const card of [small, medium]) assert.doesNotMatch(text(card), /First|Second/);
  assert.deepEqual(
    nodes(large)
      .filter((n) => n.type === "Image")
      .map((n) => n.props?.src),
    ["http://192.0.2.1:1400/cover.png"],
  );
  c.grants.add("https://images.example.org");
  assert.ok(
    nodes(view(c).widget.large).some(
      (n) => n.props?.src === "https://images.example.org/private.png",
    ),
  );
  data.GetTransportSettings = "<PlayMode>SHUFFLE</PlayMode>";
  await c.refresh();
  assert.match(text(view(c).widget.large), /Queue\nFirst/);
  Object.defineProperty(data, "GetTransportInfo", {
    get() {
      throw new Error("offline");
    },
  });
  await c.refresh();
  assert.doesNotMatch(text(view(c).widget.large), /First|Second|Now Playing/);
  assert.match(text(view(c).widget.large), /Ocean\nSpeaker unavailable/);
});

test("empty widgets explain setup and coordinator permissions without disclosing addresses", async () => {
  const setup = new Controller("", "zh");
  const { c } = mock(kitchen);
  await c.refresh();
  for (const card of Object.values(view(setup).widget)) assert.match(text(card), /填写音箱 IP/);
  for (const card of Object.values(view(c).widget)) {
    assert.match(text(card), /group coordinator/);
    assert.doesNotMatch(text(card), /192\.0\.2\.|Ocean/);
  }
});

test("line-in widgets show the source once, preserve zero volume and omit the queue", async () => {
  const { c, data } = mock();
  data.GetMediaInfo = "<CurrentURI>x-rincon-stream:RINCON_1</CurrentURI>";
  data.GetPositionInfo = "";
  data.GetGroupVolume = "<CurrentVolume>0</CurrentVolume>";
  await c.refresh();
  for (const card of Object.values(view(c).widget)) {
    assert.equal(text(card).match(/Line-In/g)?.length, 1);
    assert.match(text(card), /Volume 0/);
    assert.doesNotMatch(text(card), /Queue|Up Next|Muted/);
  }
});

test("long metadata does not replace room volume, and muted levels never show a live fill", async () => {
  const { c } = mock();
  await c.refresh();
  c.state.title = "海岸线".repeat(120);
  c.state.room = "客厅".repeat(120);
  c.lang = "zh";
  c.state.volume = 100;
  for (const platform of ["darwin", "windows"]) {
    Object.assign($metrix, { platform });
    for (const muted of [false, true]) {
      c.state.mute = muted;
      const cards = view(c).widget;
      for (const card of Object.values(cards)) {
        assert.ok(text(card).includes(muted ? "已静音" : "音量 100"));
        assert.ok(text(card).includes(c.state.title));
        assert.ok(text(card).includes(c.state.room));
      }
      for (const card of [platform === "windows" ? cards.small : cards.medium, cards.large]) {
        assert.equal(nodes(card).find((n) => n.type === "Progress")?.props?.value, muted ? 0 : 1);
      }
    }
  }
});
