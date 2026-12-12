import { browse, playlistMeta, type Listing } from "./content.ts";
import { readJSON, writeJSON } from "./shared/storage.ts";

const containers = { favorites: "FV:2", playlists: "SQ:" };
type Container = keyof typeof containers;
export type Collection = Container | "recent";
type Catalog = Record<Container, Listing>;
type LibraryState =
  | { kind: "idle"; data?: never }
  | { kind: "loading"; data?: Catalog; job: Promise<void> }
  | { kind: "ready"; data: Catalog; updatedAt: number }
  | { kind: "error"; data?: Catalog };

export class Library {
  private state: LibraryState = { kind: "idle" };
  private readonly historyKey: string;
  recent: string[];

  constructor(private readonly host: string) {
    this.historyKey = "sonos:history:" + host;
    this.recent = readJSON<string[]>(this.historyKey, []);
  }
  get data() {
    return this.state.data;
  }
  get failed() {
    return this.state.kind === "error";
  }
  get history() {
    const items = Object.values(this.data ?? {}).flatMap((list) => list.items);
    return this.recent.flatMap((id) => items.find((item) => item.id === id) ?? []);
  }
  remember(id: string) {
    this.recent = [id, ...this.recent.filter((previous) => previous !== id)].slice(0, 12);
    writeJSON(this.historyKey, this.recent);
  }

  async load(force = false) {
    const state = this.state;
    if (!this.host || (!force && state.kind === "ready" && Date.now() - state.updatedAt < 300_000))
      return;
    if (state.kind === "loading") return state.job;
    const job = this.reload(state.data);
    this.state = { kind: "loading", data: state.data, job };
    return job;
  }
  async refreshAfterWrite() {
    // A read started before the write can still contain the old playlist.
    if (this.state.kind === "loading") await this.state.job;
    await this.load(true);
  }
  private async reload(previous?: Catalog) {
    try {
      const [favorites, playlists] = await Promise.all([
        this.page("favorites"),
        this.page("playlists"),
      ]);
      this.state = { kind: "ready", data: { favorites, playlists }, updatedAt: Date.now() };
    } catch {
      this.state = { kind: "error", data: previous };
    }
    $metrix.invalidate();
  }
  private async page(key: Container, offset = 0) {
    const id = containers[key];
    let page = await browse(id, this.host, offset);
    while (!page.items.length && page.next !== undefined)
      page = await browse(id, this.host, page.next);
    if (key === "playlists")
      page.items = page.items.map((item) => ({ ...item, meta: playlistMeta(item) }));
    return page;
  }
  async more(key: Container) {
    const state = this.state;
    if (!state.data || state.kind === "loading") return;
    const list = state.data[key];
    if (list.next === undefined) return;
    try {
      const page = await this.page(key, list.next);
      if (this.state !== state || state.data[key] !== list) return;
      if (list.update !== page.update) return await this.load(true);
      state.data[key] = { ...page, items: [...list.items, ...page.items] };
    } catch {
      if (this.state !== state || state.data[key] !== list) return;
      this.state = { kind: "error", data: state.data };
    }
    $metrix.invalidate();
  }
}
