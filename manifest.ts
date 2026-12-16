import { languageInput, type BarManifest } from "./src/shared/manifest.ts";

const manifest: BarManifest = {
  id: "sonos",
  title: "SONOS",
  version: "0.8.1",
  minAppVersion: "0.4.7",
  description: "Control SONOS on your LAN",
  locales: { "zh-Hans": { description: "在局域网内控制 SONOS 音箱" } },
  icon: "ri:speaker-line",
  category: "media",
  refresh: "15s",
  material: "solid",
  notch: true,
  openMode: "flyout",
  widget: true,
  homepage: "https://github.com/miantiao-me/sonos.bar",
  license: "Apache-2.0",
  permissions: {
    network: ["http://{{ inputs.host }}:1400"],
  },
  inputs: [
    languageInput,
    {
      name: "host",
      type: "string",
      label: "SONOS IP",
      placeholder: "192.0.2.10",
      help: "LAN IP of your SONOS speaker",
      required: true,
      zh: { help: "局域网内 SONOS 音箱的地址，仅填 IP" },
    },
    {
      name: "shortcutsEnabled",
      type: "bool",
      default: "false",
      label: "Keyboard shortcuts",
      help: "Customize keys in Now Playing → More → Keyboard shortcuts.",
      zh: { label: "键盘快捷键", help: "开启后，在「正在播放 → 更多 → 键盘快捷键」中自定义按键。" },
    },
  ],
  apis: ["app", "localStorage", "match-media", "shortcut"],
  docs: `Connect your computer and speakers to the same network. Enter one speaker’s local IPv4 address in SONOS IP. Open System to select a room or group speakers.

Keyboard shortcuts are off by default. Enable them in dashboard settings, then press ? in the panel to customize them. Optional global shortcuts require Metrix.Bar Plus.

Play a favorite from Home. Select the current track cover to open Now Playing and manage the queue. Under More, adjust sound, set alarms and sleep timers, browse local tracks or switch inputs. Choose Allow artwork to load covers from music services.

To see what’s playing on your desktop, add a Metrix.Bar widget and select SONOS. The large widget also shows up to three tracks from the queue. Open the dashboard to control playback.`,
  docsLocales: {
    "zh-Hans": `让电脑和音箱接入同一局域网，在 SONOS IP 中填写一台音箱的 IPv4 地址。进入「系统」可切换房间或管理分组。

快捷键默认关闭。在看板设置中开启后，按 ? 查看或自定义按键。全局快捷键为可选项，需要 Metrix.Bar Plus。

点击首页的收藏封面即可播放。点击当前曲目的封面进入「正在播放」，即可管理播放队列。进入「更多」可调节音效、设置闹钟和睡眠定时、浏览本地音乐库或切换输入。选择「允许加载封面」后，可显示音乐服务提供的封面。

在桌面添加 Metrix.Bar 小组件并选择 SONOS，即可查看播放状态。大号小组件还可显示队列中的后续三首曲目。点击小组件可打开看板控制播放。`,
  },
};
export default manifest;
