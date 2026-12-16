import { openGroup, groupChanges, toggleRoom, type GroupEdit } from "../rooms.ts";
import { h, Icon } from "../shared/kit.ts";
import { membersOf } from "../sonos.ts";
import { line, button, icon, cover, named, hint, scroll, row, flex, bold } from "./components.ts";
import type { Playback } from "./playback.ts";

export function permissions({ controller, tr }: Playback) {
  const access = tr("连接其他音箱", "Connect speakers");
  const grantRooms = () => controller.grant(controller.missing);
  if (!controller.missing.length) return null;
  return $metrix.permissions
    ? named(access, grantRooms, false, "speaker")
    : hint(
        tr(
          "请在支持网络授权的 Metrix.Bar 中连接其他音箱。",
          "Use a version of Metrix.Bar with network permissions to connect other speakers.",
        ),
      );
}

export function systemPage(ui: Playback) {
  const { controller, state: active, tr, header, nav, volume, play, track, disabled } = ui;
  const { group } = ui.labels;
  return [
    header(tr("我的系统", "Your System")),
    scroll([
      permissions(ui),
      ...controller.leaders.map((r) => {
        const state = controller.targets.get(r.host);
        const members = membersOf(controller.rooms, r.host);
        const name = members.map((m) => m.name).join(" + ");
        return h(
          "Column",
          { tw: "py-3 gap-2 border-b border-border" },
          h(
            "Row",
            { tw: row },
            button(
              name,
              () => controller.select(r.host),
              row + " " + flex,
              [
                line(name, flex + " text-[18px] font-semibold truncate"),
                r.host === active.host ? Icon("check", 17) : null,
              ],
              !state || controller.busy,
            ),
            icon(
              "group",
              group + " · " + r.name,
              () => openGroup(controller, r.host),
              !state || disabled,
            ),
          ),
          state
            ? h(
                "Row",
                { tw: row },
                button(
                  tr("控制", "Control") + " · " + name,
                  () => controller.select(r.host),
                  row + " " + flex,
                  [
                    cover(controller.art(state.art), 44),
                    h(
                      "Column",
                      { tw: flex },
                      line(track(state), bold),
                      state.artist ? line(state.artist) : null,
                    ),
                  ],
                  controller.busy,
                ),
                play(state),
              )
            : controller.allowed(r.host)
              ? hint(tr("暂时无法读取该房间", "Room unavailable"))
              : null,
          state ? volume(state.host, state, members.length > 1, name) : null,
          ...members.map((m) => {
            const level = controller.levels.get(m.host);
            return level
              ? h("Column", { tw: "pl-4" }, line(m.name), volume(m.host, level, false, m.name))
              : null;
          }),
        );
      }),
    ]),
    nav(),
  ];
}

export function groupPage(ui: Playback, edit: GroupEdit) {
  const { controller, tr, header, volume, disabled } = ui;
  const { group } = ui.labels;
  const { all, canApply } = groupChanges(controller, edit);
  return [
    header(
      group,
      true,
      named(
        tr("应用", "Apply"),
        () => controller.applyGroup(edit),
        controller.busy || disabled || !canApply,
      ),
    ),
    scroll([
      permissions(ui),
      controller.rooms.length >= 3
        ? named(
            tr("所有房间", "Everywhere"),
            () => toggleRoom(controller, edit),
            false,
            all ? "check" : "circle",
          )
        : null,
      ...controller.rooms.map((r) => {
        const checked = edit.wanted.has(r.host);
        const level =
          controller.levels.get(r.host) ??
          (r.coordinator ? undefined : controller.targets.get(r.host));
        return h(
          "Column",
          { tw: "py-2 border-b border-border" },
          named(
            r.name,
            () => toggleRoom(controller, edit, r.host),
            r.host === edit.host,
            checked ? "check" : "circle",
          ),
          checked && level ? volume(r.host, level, false, r.name) : null,
        );
      }),
    ]),
  ];
}
