import type { Controller } from "../controller.ts";
import { openGroup } from "../rooms.ts";
import { h, Icon, type Child } from "../shared/kit.ts";
import { t } from "../shared/lang.ts";
import { mediaActions } from "../shortcuts.ts";
import {
  can,
  externalInput,
  grouped,
  membersOf,
  modeOf,
  onQueue,
  toggleAction,
  type Level,
  type SonosState,
} from "../sonos.ts";
import { button, icon, line, row, flex, cover, rail, focusRing } from "./components.ts";

function roomName(state: SonosState) {
  const extra = membersOf(state.rooms, state.host).length - 1;
  return state.room + (extra > 0 ? " + " + extra : "");
}

export function playback(controller: Controller) {
  const state = controller.state;
  const actions = mediaActions(controller);
  const tr = (zh: string, en: string) => t(controller.lang, zh, en);
  const playing = !controller.blocked && state.transport === "PLAYING";
  const room = roomName(state);
  const connected = !!state.updatedAt && !controller.blocked;
  const input = externalInput(state);
  const inputNames = { tv: "TV", lineIn: tr("线路输入", "Line-In") };
  const idle = tr("未在播放", "Not playing");
  function track(state: SonosState) {
    const kind = externalInput(state);
    return state.title || state.source || (kind ? inputNames[kind] : idle);
  }
  const title = track(state);
  const song = [title, state.artist].filter(Boolean).join(" · ");
  const back = () => controller.back();
  const art = controller.art(state.art);
  const disabled = controller.disabled;
  const multi = controller.rooms.length > 1;
  const queueLabel = tr("播放队列", "Queue");
  const [shuffle, repeat] = modeOf(state);
  const upNextLabel = shuffle || repeat === "one" ? queueLabel : tr("接下来播放", "Up Next");
  const now = tr("正在播放", "Now Playing");
  const statuses: Record<string, string> = {
    PLAYING: now,
    PAUSED_PLAYBACK: tr("已暂停", "Paused"),
    STOPPED: tr("已停止", "Stopped"),
    TRANSITIONING: tr("缓冲中", "Buffering"),
  };
  const status = statuses[state.transport] ?? idle;

  const group = tr("房间分组", "Group rooms");
  const retry = tr("重试", "Retry");
  const next = tr("下一首", "Next");
  const prev = tr("上一首", "Previous");
  const more = tr("更多", "More");
  const mute = tr("静音", "Mute");
  const unmute = tr("取消静音", "Unmute");
  const vol = tr("音量", "Volume");
  const media = tr("允许加载封面", "Allow artwork");
  const transportLabels = {
    Pause: tr("暂停", "Pause"),
    Stop: tr("停止", "Stop"),
    Play: tr("播放", "Play"),
  };
  const refresh = () => {
    void controller.refresh(true);
    void controller.library.load(true);
  };
  const authorizeArt = () => controller.grant(controller.artworkSites);
  const showArtAccess = () => !!$metrix.permissions && !!controller.artworkSites.length;

  function play(state: SonosState, size = 36, onDark = false) {
    const action = toggleAction(state);
    if (!action) return null;
    const glyph = action === "Pause" ? "pause" : action === "Stop" ? "stop" : "play";
    const label = transportLabels[action];
    return h(
      "ButtonBase",
      {
        label,
        tooltip: label,
        width: size,
        height: size,
        center: true,
        focusRingColor: focusRing(onDark ? true : undefined),
        focusRingOffset: 2,
        tw:
          "rounded-full shrink-0 bg-text " +
          (disabled
            ? "opacity-40"
            : "cursor-pointer hover:opacity-80 active:opacity-70 focus-visible:opacity-80"),
        disabled,
        ...(disabled ? {} : { onClick: () => controller.toggle(state) }),
      },
      Icon(glyph, Math.round(size * 0.55), "background"),
    );
  }
  function volume(host: string, level: Level, isGroup: boolean, name = "") {
    const value = controller.volumeValue(host, isGroup, level);
    const label = name ? name + " · " + vol : vol;
    return h(
      "Row",
      { tw: "items-center gap-1 shrink-0" },
      icon(
        level.mute ? "mute" : "volume",
        level.mute ? unmute : mute,
        () => controller.mute(host, isGroup, level.mute),
        disabled,
        17,
      ),
      rail(label, value, 0, 100, (v) => controller.volume(host, isGroup, v), disabled),
      line(String(value), "w-7 text-right text-[12px] tabular-nums"),
    );
  }
  function controls(full: boolean, size = 58, onDark = false) {
    const modes = full && onQueue(state);
    const { previousKey: previous, nextKey: following } = actions;
    if (!modes && !previous && !following && !actions.toggleKey) return null;
    // Keep the main transport on the centerline when only one skip direction exists.
    const blank = !!previous !== !!following ? h("Box", { width: 44, height: 44 }) : null;
    return h(
      "Row",
      { tw: "items-center justify-center gap-4 shrink-0" },
      modes
        ? icon(
            "shuffle",
            tr("随机播放", "Shuffle"),
            () => controller.changeMode("shuffle"),
            disabled,
            20,
            shuffle,
          )
        : null,
      previous ? icon("prev", prev, previous, disabled, 26) : blank,
      play(state, size, onDark),
      following ? icon("next", next, following, disabled, 26) : blank,
      modes
        ? icon(
            repeat === "one" ? "repeatOne" : "repeat",
            repeat === "one"
              ? tr("单曲循环", "Repeat one")
              : repeat
                ? tr("列表循环", "Repeat all")
                : tr("循环关闭", "Repeat off"),
            () => controller.changeMode("repeat"),
            disabled,
            20,
            !!repeat,
          )
        : null,
    );
  }
  function deck() {
    const byline = [state.artist, state.album, state.source].find((s) => s && s !== title);
    const album = state.album && state.album !== title && state.album !== byline ? state.album : "";
    const location = [
      Icon(multi ? "group" : "speaker", 17),
      line(room, "shrink text-[13px] font-semibold truncate"),
    ];
    const style = row + " max-w-[190px] px-1 h-8";
    const size = input ? 108 : 164;
    return h(
      "Column",
      { tw: "mx-4 pt-3 pb-2 gap-2 shrink-0 border-b border-text" },
      h(
        "Row",
        { tw: "items-center justify-between pb-2 border-b border-text" },
        h("Text", { text: "SONOS", fontSize: 23, fontWeight: 800, letterSpacing: -0.8 }),
        multi
          ? button(group, () => openGroup(controller, state.host), style, location, disabled)
          : h("Row", { tw: style }, location),
      ),
      button(now, () => controller.go("playing"), "flex-row items-center w-full py-2 gap-[14px]", [
        cover(art, size, input),
        h(
          "Column",
          { height: size, tw: flex + (title === idle ? " justify-center" : " justify-between") },
          title !== idle ? line(status, "text-[13px] font-semibold truncate") : null,
          h(
            "Column",
            { tw: "gap-1" },
            h("Text", {
              text: title,
              ...(title.length > 12 ? { tooltip: title } : {}),
              tw:
                "w-full font-bold " + (input ? "text-[20px] truncate" : "text-[26px] line-clamp-2"),
              letterSpacing: -0.6,
            }),
            byline ? line(byline, "text-[14px] text-textMuted truncate") : null,
          ),
          album ? line(album) : null,
        ),
      ]),
      input ? null : h("Column", { height: 50, tw: "justify-center" }, controls(false, 50)),
      volume(state.host, state, grouped(state)),
    );
  }
  function mini() {
    return h(
      "Themed",
      {
        theme: "vantablack",
        tw: "mx-4 mt-2 mb-2 px-2.5 pt-2.5 pb-1.5 bg-[#101010] text-white shrink-0",
      },
      h(
        "Row",
        { tw: "items-center gap-1" },
        button(
          now,
          () => controller.go("playing"),
          row + " " + flex,
          [
            cover(art, 40, input),
            h(
              "Column",
              { tw: flex + " gap-0.5" },
              line(song, "text-[14px] font-semibold truncate"),
              line(
                playing || title === idle ? room : [status, room].join(" · "),
                "text-[12px] text-white/80 truncate",
              ),
            ),
          ],
          false,
          "playing",
        ),
        multi ? icon("group", group, () => openGroup(controller, state.host), disabled) : null,
        play(state, 36, true),
      ),
      volume(state.host, state, grouped(state)),
    );
  }
  function header(label: string, close = false, end?: Child) {
    return h(
      "Row",
      { tw: "items-center gap-2 mx-4 pt-3 pb-2 mb-2 border-b border-text shrink-0" },
      close ? icon("back", tr("返回", "Back"), back) : null,
      line(label, flex + " font-bold truncate text-[23px]"),
      end,
    );
  }
  function nav() {
    const systems = tr("系统", "System");
    if (!multi) return null;
    return h(
      "Row",
      { tw: "px-4 pb-3 pt-0.5 gap-2 justify-center shrink-0" },
      (["home", "system"] as const).map((key) =>
        button(
          key === "home" ? tr("首页", "Home") : systems,
          () => controller.go(key),
          row + " px-5 py-2 " + (controller.page === key ? "bg-text/10" : "text-textMuted"),
          [
            Icon(key, 18),
            line(key === "home" ? tr("首页", "Home") : systems, "text-[13px] font-medium"),
          ],
          false,
          key,
        ),
      ),
    );
  }
  const error =
    controller.error || (controller.stale ? tr("播放状态已过期", "Playback state is stale") : "");
  return {
    controller,
    state,
    actions,
    seekable: state.duration > 0 && can(state, "SeekTime"),
    tr,
    playing,
    room,
    connected,
    input,
    inputNames,
    idle,
    track,
    title,
    song,
    art,
    disabled,
    multi,
    status,
    error,
    labels: {
      queueLabel,
      upNextLabel,
      retry,
      group,
      more,
      media,
      transportLabels,
      vol,
      mute,
      unmute,
      next,
      prev,
    },
    back,
    refresh,
    authorizeArt,
    showArtAccess,
    play,
    volume,
    controls,
    deck,
    mini,
    nav,
    header,
  };
}
export type Playback = ReturnType<typeof playback>;
