import type { ToolScreen } from "./tools.ts";
import { GlobalShortcuts, type Bindings, type Scope, type Recorder } from "./shortcuts.ts";
import { INSTANCE, origin, soap } from "./soap.ts";
import {
  enqueue,
  playTrack,
  removeTrack,
  PlaybackQueue,
  type Insert,
  type Removal,
} from "./queue.ts";
import type { Item } from "./content.ts";
import { Library, type Collection } from "./library.ts";
import { readJSON, writeJSON } from "./shared/storage.ts";
import { t, type Lang } from "./shared/lang.ts";
import {
  emptyState,
  fetchState,
  formatTime,
  getLevel,
  getRooms,
  grouped,
  leaderOf,
  membersOf,
  nextMode,
  toggleAction,
  onQueue,
  regroup,
  setLevel,
  type Room,
  type SonosState,
  type Level,
} from "./sonos.ts";

type Page = "home" | "system" | "playing" | "queue" | "more" | "shortcuts" | Collection;
export type GroupEdit = { page: "group"; host: string; snapshot: string; wanted: Set<string> };
type Confirmation = { page: "replace"; item: Item } | { page: "remove"; target: Removal };
export type ItemAction = { page: "item"; item: Item } | Confirmation;
type Change = { kind: "queue" | "group" } | { kind: "control"; patch?: Partial<SonosState> };
type Screen = ToolScreen | Recorder | { page: Page } | ItemAction | GroupEdit;
type Command =
  | { kind: "idle" }
  | { kind: "pending"; timer: ReturnType<typeof setTimeout>; key: string; value: number }
  | { kind: "writing" }
  | { kind: "disposed" };

const changed = () => $metrix.invalidate();
const stateKey = (host: string) => "sonos:state:v2:" + host;
const selectedKey = (host: string) => "sonos:target:" + host;

export function imageOrigin(src: string) {
  if (!src) return "";
  try {
    const url = new URL(src);
    if (!url.username && !url.password && (url.protocol === "https:" || url.protocol === "http:"))
      return url.origin;
  } catch {
    /* Invalid artwork must not break playback. */
  }
  return "";
}

export class Controller {
  constructor(
    readonly base: string,
    public lang: Lang,
    readonly shortcuts = new GlobalShortcuts(),
  ) {
    // A cached base speaker is not the selected room after a restart.
    const target = readJSON(selectedKey(base), "");
    this.state =
      target && target !== base ? emptyState(base) : readJSON(stateKey(base), emptyState(base));
    this.library = new Library(base);
    this.rooms = this.state.rooms;
  }
  shortcutsEnabled = false;
  shortcutScope: Scope = "panel";
  readonly bindings = readJSON<Bindings>("sonos:keys:v1", { panel: {}, global: {} });
  setBinding(screen: Recorder, value: string) {
    if (!this.shortcutsEnabled || this.screen !== screen) return;
    const keys = this.bindings[screen.scope];
    if (value) keys[screen.id] = value;
    else delete keys[screen.id];
    writeJSON("sonos:keys:v1", this.bindings);
    this.back();
    return this.shortcuts.sync(this);
  }
  async firstFavorite() {
    if (this.disabled || this.busy) return;
    await this.library.load();
    const item = this.library.data?.favorites.items[0];
    if (item) return this.start(item);
    $metrix.toast(t(this.lang, "没有可播放的收藏", "No playable favorites"));
  }
  async nextRoom() {
    const leaders = this.leaders.filter((r) => this.allowed(r.host));
    if (this.busy || leaders.length < 2) return;
    const index = leaders.findIndex((r) => r.host === this.state.host);
    const host = leaders[(index + 1) % leaders.length].host;
    const before = this.state;
    const target = await fetchState(host, this.rooms).catch(() => null);
    if (this.busy || this.disabled || before !== this.state) return;
    if (!target) return $metrix.toast(t(this.lang, "无法连接音箱", "Speaker unavailable"));
    this.targets.set(host, target);
    this.select(host);
    $metrix.toast(target.room);
  }
  state: SonosState;
  rooms: Room[];
  readonly library: Library;
  readonly queue = new PlaybackQueue();
  grants = new Set<string>();
  blocked = "";
  error = "";
  private version = 0;
  private polling?: Promise<void>;
  private command: Command = { kind: "idle" };
  panelOpen = true;
  private stack: Screen[] = [{ page: "home" }];
  targets = new Map<string, SonosState>();
  levels = new Map<string, Level>();
  get screen() {
    return this.stack.at(-1)!;
  }
  get page() {
    return this.screen.page;
  }
  get busy() {
    return this.command.kind !== "idle";
  }
  get stale() {
    return !!this.state.updatedAt && Date.now() - this.state.updatedAt > 45000;
  }
  get disabled() {
    return (
      this.command.kind === "writing" ||
      this.command.kind === "disposed" ||
      !!this.error ||
      !!this.blocked ||
      !this.state.updatedAt ||
      this.stale
    );
  }
  get leaders() {
    return this.rooms.filter((r) => leaderOf(r) === r.host);
  }
  allowed(host: string) {
    return !!host && (host === this.base || this.grants.has(origin(host)));
  }
  art(src: string) {
    const site = imageOrigin(src);
    return site && (site === origin(this.base) || this.grants.has(site)) ? src : "";
  }
  get missing() {
    return this.rooms
      .filter((r) => !this.allowed(r.host))
      .map((r) => origin(r.host))
      .slice(0, 16);
  }
  get artworkSites() {
    const urls = [
      this.state.art,
      ...Object.values(this.library.data ?? {}).flatMap((l) => l.items.map((i) => i.art)),
      ...(this.queue.page.data?.items ?? []).map((i) => i.art),
      ...this.upcoming.map((i) => i.art),
    ];
    return [
      ...new Set(
        urls
          .map(imageOrigin)
          .filter((site) => site.startsWith("https://") && !this.grants.has(site)),
      ),
    ].slice(0, 16);
  }
  async grant(network: string[]) {
    if (!$metrix.permissions || !network.length) return;
    try {
      const result = await $metrix.permissions.request({ network });
      if (!result.granted) return;
      this.grants = new Set(result.network);
      await this.refresh(true);
    } catch {
      $metrix.toast(t(this.lang, "无法授权，请检查网络权限", "Check network permissions"));
    }
  }
  go(target: Page | ItemAction | GroupEdit | Recorder | ToolScreen) {
    const screen = typeof target === "string" ? { page: target } : target;
    const { page } = screen;
    const previous =
      page === "item" && this.page === "tracks"
        ? -1
        : this.stack.findIndex((entry) => entry.page === page);
    if (page === "home" || page === "system") this.stack = [screen];
    else if (previous >= 0) this.stack.splice(previous, this.stack.length, screen);
    else this.stack.push(screen);
    changed();
    if (page === "queue") return this.loadQueue();
    if (page === "system" || page === "group") return this.refresh(true);
  }
  back() {
    if (this.stack.length > 1) this.stack.pop();
    changed();
  }
  // A command can finish after the listener has left its confirmation screen.
  private dismiss(screen: Screen) {
    if (this.screen === screen) this.back();
  }
  get upcoming() {
    return this.queue.upcoming(this.state);
  }
  async loadQueue(offset?: number) {
    if (this.blocked || !this.allowed(this.state.host) || this.command.kind === "disposed") return;
    await this.queue.load(this.state, offset);
  }
  refresh(force = false): Promise<void> {
    if (this.command.kind === "disposed" || !this.base || (!force && this.busy))
      return Promise.resolve();
    if (this.polling && !force) return this.polling;
    const version = ++this.version;
    const job = this.sync(version).finally(() => {
      if (this.polling === job) this.polling = undefined;
      changed();
    });
    this.polling = job;
    return job;
  }
  private async sync(version: number) {
    try {
      const [rooms, grants] = await Promise.all([
        getRooms(this.base),
        $metrix.permissions?.list().catch(() => undefined),
      ]);
      if (version !== this.version) return;
      this.grants = new Set(grants?.network ?? []);
      this.rooms = rooms;
      const selected = readJSON(selectedKey(this.base), "");
      const room =
        rooms.find((r) => r.host === selected && this.allowed(r.host)) ??
        rooms.find((r) => r.host === this.base);
      const host = room ? leaderOf(room) : this.base;
      if (!host) throw new Error("Unknown group coordinator");
      this.blocked = this.allowed(host) ? "" : host;
      if (this.blocked) {
        this.error = "";
        this.targets.clear();
        this.levels.clear();
        return;
      }
      const state = await fetchState(host, rooms);
      if (version !== this.version) return;
      const switched = this.state.host !== host;
      if (switched) {
        this.queue.clear();
        if (this.page !== "system") this.stack = [{ page: "home" }];
      }
      this.state = state;
      this.error = "";
      writeJSON(stateKey(host), state);
      this.targets = new Map([[host, state]]);
      this.levels.clear();
      if (this.panelOpen && (this.page === "system" || this.page === "group")) {
        await this.readOtherRooms(state, version);
      }
      if (version !== this.version) return;
      if (this.panelOpen && this.page === "queue")
        await this.loadQueue(this.queue.page.data?.offset);
      else if (
        onQueue(state) &&
        ((this.panelOpen && this.page === "home") ||
          $metrix.outputs?.().widget?.families?.includes("large"))
      )
        await this.queue.loadUpcoming(state);
    } catch {
      if (version === this.version)
        this.error = t(this.lang, "无法连接音箱", "Speaker unavailable");
    }
  }
  private async readOtherRooms({ host, rooms }: SonosState, version: number) {
    await Promise.all(
      rooms
        .filter((r) => this.allowed(r.host))
        .map(async (r) => {
          if (leaderOf(r) === r.host && r.host !== host) {
            const other = await fetchState(r.host, rooms).catch(() => null);
            if (other && version === this.version) this.targets.set(r.host, other);
          }
          if (r.coordinator) {
            const level = await getLevel(r.host).catch(() => null);
            if (level && version === this.version) this.levels.set(r.host, level);
          }
        }),
    );
  }
  select(host: string) {
    const target = this.targets.get(host);
    if (this.busy || !this.allowed(host) || !target) return;
    writeJSON(selectedKey(this.base), host);
    this.state = target;
    this.queue.clear();
    void this.go("home");
    void this.refresh(true);
  }
  editGroup(host: string) {
    void this.go({
      page: "group",
      host,
      snapshot: JSON.stringify(this.rooms),
      wanted: new Set(membersOf(this.rooms, host).map((r) => r.host)),
    });
  }
  groupChanges(edit: GroupEdit) {
    const changes = this.rooms.filter(
      (r) => (leaderOf(r) === edit.host) !== edit.wanted.has(r.host),
    );
    return {
      all: this.rooms.every((r) => edit.wanted.has(r.host)),
      canApply: changes.length > 0 && changes.every((r) => this.allowed(r.host)),
    };
  }
  toggleRoom(edit: GroupEdit, host?: string) {
    if (host === edit.host || this.screen !== edit) return;
    if (!host)
      edit.wanted = new Set(
        this.groupChanges(edit).all ? [edit.host] : this.rooms.map((r) => r.host),
      );
    else if (edit.wanted.has(host)) edit.wanted.delete(host);
    else edit.wanted.add(host);
    changed();
  }
  applyGroup(edit: GroupEdit) {
    if (this.screen !== edit || !this.groupChanges(edit).canApply) return;
    const { host, snapshot } = edit;
    const wanted = new Set(edit.wanted);
    void this.run(
      async () => {
        const rooms = await getRooms(this.base);
        if (JSON.stringify(rooms) !== snapshot) throw new Error("Rooms changed");
        await regroup(rooms, host, wanted);
        writeJSON(selectedKey(this.base), host);
        this.dismiss(edit);
      },
      { kind: "group" },
    );
  }
  perform(screen: Screen, work: () => Promise<unknown>, done: () => void, queue = false) {
    if (this.screen !== screen) return;
    return this.run(
      async () => {
        await work();
        if (this.screen === screen) done();
      },
      queue ? { kind: "queue" } : { kind: "control" },
    );
  }
  private async run(work: () => Promise<unknown>, change: Change = { kind: "control" }) {
    if (this.disabled || this.busy) return;
    this.version++;
    this.command = { kind: "writing" };
    const before = this.state;
    const screen = this.screen;
    if (change.kind === "queue") this.queue.clear();
    if (change.kind === "control" && change.patch) this.state = { ...before, ...change.patch };
    changed();
    try {
      await work();
      if (change.kind === "queue") this.queue.clear();
      await this.refresh(true);
      if (this.error) this.state = before;
    } catch {
      this.state = before;
      if (change.kind !== "control") {
        // The speaker may have accepted earlier steps. Read back without replaying the write.
        if (change.kind === "queue") this.queue.clear();
        if (
          screen.page === "replace" ||
          screen.page === "remove" ||
          screen.page === "group" ||
          screen.page === "clearQueue"
        )
          this.dismiss(screen);
        await this.refresh(true);
        if (this.error || this.blocked) return;
        this.error =
          change.kind === "queue"
            ? t(this.lang, "队列操作失败", "Queue operation failed")
            : t(this.lang, "分组已变化，请重新选择房间", "Check rooms and try grouping again");
        return;
      }
      this.error = t(this.lang, "操作失败，请重新同步", "Command failed. Refresh to sync");
    } finally {
      if (this.command.kind === "writing") this.command = { kind: "idle" };
      changed();
    }
  }
  start(item: Item, mode: Exclude<Insert, "replace"> = "play") {
    return this.insert(item, mode);
  }
  private insert(item: Item, mode: Insert) {
    const s = this.state;
    const screen = this.screen;
    return this.run(
      async () => {
        await enqueue(s, item, mode);
        if (mode === "play" || mode === "replace") {
          this.library.remember(item.id);
        } else $metrix.toast(t(this.lang, "已加入队列", "Added to queue"));
        if (this.screen !== screen) return;
        if (screen.page === "replace") this.back();
        if (this.page === "item") this.back();
      },
      { kind: "queue" },
    );
  }
  confirm(screen: Confirmation) {
    if (this.screen !== screen) return;
    if (screen.page === "replace") return this.insert(screen.item, "replace");
    void this.run(
      async () => {
        await removeTrack(this.state.host, screen.target);
        this.dismiss(screen);
      },
      { kind: "queue" },
    );
  }
  jump(track: number) {
    const s = this.state;
    void this.run(() => playTrack(s, track), { kind: "control", patch: { track } });
  }
  transport(
    action:
      | NonNullable<ReturnType<typeof toggleAction>>
      | "Next"
      | "Previous"
      | "ConfigureSleepTimer"
      | "SetPlayMode",
    args = "",
    patch?: Partial<SonosState>,
    s = this.state,
  ) {
    return this.run(() => soap("AVTransport", action, INSTANCE + args, s.host), {
      kind: "control",
      patch: s.host === this.state.host ? patch : undefined,
    });
  }
  sleep(minutes: number) {
    const sleep = minutes * 60;
    const time = sleep ? formatTime(sleep).padStart(8, "0") : "";
    return this.transport(
      "ConfigureSleepTimer",
      `<NewSleepTimerDuration>${time}</NewSleepTimerDuration>`,
      { sleep },
    );
  }
  changeMode(control: "shuffle" | "repeat") {
    const mode = nextMode(this.state, control);
    return this.transport("SetPlayMode", `<NewPlayMode>${mode}</NewPlayMode>`, { mode });
  }
  toggle(s = this.state) {
    const action = toggleAction(s);
    if (!action) return;
    const playing = action !== "Play";
    return this.transport(
      action,
      playing ? "" : "<Speed>1</Speed>",
      { transport: action === "Stop" ? "STOPPED" : playing ? "PAUSED_PLAYBACK" : "PLAYING" },
      s,
    );
  }
  mute(host: string, group: boolean, mute: boolean) {
    return this.run(() => setLevel(host, group, !mute), {
      kind: "control",
      patch:
        host === this.state.host && group === grouped(this.state) ? { mute: !mute } : undefined,
    });
  }
  get position() {
    const { transport, duration, updatedAt, position } = this.state;
    const elapsed = transport === "PLAYING" && !this.stale ? (Date.now() - updatedAt) / 1000 : 0;
    return this.draftValue("seek", Math.round(Math.min(duration, position + Math.max(0, elapsed))));
  }
  volumeValue(host: string, group: boolean, level: Level) {
    return this.draftValue(host + group, level.volume);
  }
  private draftValue(key: string, original: number) {
    return this.command.kind === "pending" && this.command.key === key
      ? this.command.value
      : original;
  }
  private cancelDraft() {
    if (this.command.kind === "pending") clearTimeout(this.command.timer);
  }
  private delay(key: string, value: number, work: () => Promise<unknown>) {
    if (this.disabled) return;
    this.version++;
    this.cancelDraft();
    const timer = setTimeout(() => {
      this.command = { kind: "idle" };
      void this.run(work);
    }, 220);
    this.command = { kind: "pending", key, value, timer };
    changed();
  }
  volume(host: string, group: boolean, input: number) {
    const volume = Math.min(100, Math.max(0, Math.round(input)));
    this.delay(host + group, volume, () => setLevel(host, group, volume));
  }
  seek(input: number) {
    const s = this.state;
    const position = Math.min(s.duration, Math.max(0, Math.round(input)));
    this.delay("seek", position, () =>
      soap(
        "AVTransport",
        "Seek",
        `${INSTANCE}<Unit>REL_TIME</Unit><Target>${formatTime(position)}</Target>`,
        s.host,
      ),
    );
  }
  dispose() {
    this.cancelDraft();
    this.command = { kind: "disposed" };
    this.version++;
    this.queue.clear();
  }
}
