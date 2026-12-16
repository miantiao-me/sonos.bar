import { isPlaylist } from "../content.ts";
import {
  deletePlaylist,
  appendToPlaylist,
  editPlaylistTrack,
  savedPlaylist,
  playlistPosition,
} from "../playlists.ts";
import { clearQueue, saveQueue, pageSize } from "../queue.ts";
import { h } from "../shared/kit.ts";
import { openTracks, type PlaylistScreen } from "../tools.ts";
import { icon, button, cover, flex, hint, line, named, primary, row } from "./components.ts";
import { dialog, field, moveButtons, resourcePage } from "./forms.ts";
import type { Playback } from "./playback.ts";

export function playlistPage(ui: Playback, screen: PlaylistScreen) {
  const { controller: c, state, tr } = ui;
  const locked = ui.disabled || c.busy;
  switch (screen.page) {
    case "clearQueue":
      return dialog(
        ui,
        tr("清空队列", "Clear queue"),
        hint(
          tr(
            `将移除全部 ${screen.list.total} 首曲目，队列播放会停止。`,
            `Remove all ${screen.list.total} tracks and stop queue playback.`,
          ),
        ),
        named(
          tr("确认清空", "Confirm clear"),
          () => c.edit(screen, () => clearQueue(state.host, screen.list)),
          locked,
          "trash",
        ),
      );
    case "saveQueue": {
      const canSave = !locked && Boolean(screen.title.trim());
      const submit = () => {
        if (!canSave) return;
        return c.edit(screen, () => saveQueue(state.host, screen.list, screen.title));
      };
      return dialog(
        ui,
        tr("保存为播放列表", "Save as playlist"),
        field(
          tr("播放列表名称", "Playlist name"),
          screen.title,
          (v) => (screen.title = v),
          undefined,
          submit,
        ),
        primary(tr("保存", "Save"), submit, !canSave),
      );
    }
    case "choosePlaylist": {
      const lists = c.library.data?.playlists;
      return dialog(
        ui,
        tr("添加到播放列表", "Add to playlist"),
        ...(lists?.items ?? [])
          .filter(savedPlaylist)
          .map((playlist) =>
            named(
              playlist.title,
              () => c.edit(screen, () => appendToPlaylist(state.host, playlist, screen.target)),
              locked,
              "playlist",
            ),
          ),
        lists?.next !== undefined
          ? named(tr("显示更多", "Show more"), () => c.library.more("playlists"), locked)
          : null,
      );
    }
    case "playlistTrack": {
      const { index, list } = screen.track;
      const pos = playlistPosition(screen.track);
      const edit = (delta: -1 | 1 | null) =>
        c.edit(screen, () => editPlaylistTrack(state.host, screen.track, delta));
      return dialog(
        ui,
        list.items[index].title,
        ...moveButtons(ui, pos, list.total, edit, locked),
        named(tr("从播放列表移除", "Remove from playlist"), () => edit(null), locked, "trash"),
      );
    }
    case "deletePlaylist":
      return dialog(
        ui,
        tr("删除播放列表", "Delete playlist"),
        hint(
          tr(
            `从 SONOS 中删除「${screen.item.title}」？`,
            `Delete “${screen.item.title}” from SONOS?`,
          ),
        ),
        named(
          tr("确认删除", "Confirm deletion"),
          () => c.edit(screen, () => deletePlaylist(c.base, screen.item)),
          locked,
          "trash",
        ),
      );
    case "tracks":
      return resourcePage(ui, screen.title, screen.resource, (list) => [
        list.offset
          ? named(tr("上一页", "Previous page"), () =>
              openTracks(c, screen.id, screen.title, Math.max(0, list.offset - pageSize)),
            )
          : null,
        !list.items.length
          ? hint(
              tr(
                "这里还没有曲目。请先在 SONOS App 中添加音乐。",
                "No tracks here yet. Add music in the SONOS app.",
              ),
            )
          : null,
        ...list.items.map((item, index) =>
          h(
            "Row",
            { tw: row },
            button(
              item.title,
              () => c.go({ page: "item", item }),
              row + " py-2 " + flex,
              [
                cover(c.art(item.art), 40),
                line(
                  [item.title, item.note].filter(Boolean).join(" · "),
                  flex + " text-[14px] truncate",
                ),
              ],
              locked,
            ),
            isPlaylist(screen.id)
              ? icon(
                  "more",
                  tr("曲目选项", "Track options") + " · " + item.title,
                  () =>
                    c.go({
                      page: "playlistTrack",
                      resource: screen.resource,
                      track: { id: screen.id, list, index },
                    }),
                  locked || !list.update,
                )
              : null,
          ),
        ),
        list.next !== undefined
          ? named(tr("下一页", "Next page"), () =>
              openTracks(c, screen.id, screen.title, list.next),
            )
          : null,
      ]);
  }
}
