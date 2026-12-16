import { h, Icon, type Child } from "../shared/kit.ts";
import type { Resource } from "../tools.ts";
import {
  flex,
  focusRing,
  hint,
  line,
  named,
  row,
  scroll,
  rail,
  switchControl,
} from "./components.ts";
import type { Playback } from "./playback.ts";

export function resourcePage<T>(
  ui: Playback,
  title: string,
  resource: Resource<T>,
  children: (data: T) => Child[],
) {
  const { state } = resource;
  return [
    ui.header(title, true),
    scroll(
      state.kind === "ready"
        ? children(state.data)
        : state.kind === "loading"
          ? [hint(ui.tr("正在加载…", "Loading…"))]
          : [
              hint(
                ui.tr(
                  "无法读取，请检查音箱连接或设备支持情况。",
                  "Unavailable. Check the connection and speaker support.",
                ),
              ),
              named(ui.labels.retry, () => resource.load(), false, "refresh"),
            ],
    ),
  ];
}

export function dialog(ui: Playback, title: string, ...fields: Child[]) {
  return [
    ui.header(title, true),
    scroll([
      ...fields,
      h("Column", { tw: "mt-2 border-t border-text/20" }, named(ui.tr("取消", "Cancel"), ui.back)),
    ]),
  ];
}

function onChange<T>(update: (value: T) => void) {
  return (value: T) => {
    update(value);
    $metrix.invalidate();
  };
}
type Option = { label: string; value: string };
export function field(
  label: string,
  value: string,
  update: (text: string) => void,
  items?: Option[],
  onSubmit?: () => void,
) {
  const props = { label, value, onChange: onChange(update) };
  const frame =
    "h-9 px-2 w-full border border-text/30 hover:border-text/60 focus-visible:border-text bg-text/5";
  const ring = focusRing();
  return h(
    "Column",
    { tw: "gap-1 py-1.5" },
    line(label, "text-[13px] font-semibold"),
    items
      ? h(
          "SelectBase",
          props,
          h(
            "Part",
            {
              name: "trigger",
              focusRingColor: ring,
              tw: frame + " flex-row items-center gap-2 cursor-pointer",
            },
            line(
              items.find((i) => i.value === value)?.label ?? value,
              flex + " truncate text-[14px]",
            ),
            Icon("down", 16),
          ),
          h(
            "Part",
            { name: "popup", tw: "bg-background border border-text/30 p-1" },
            items.map((item) =>
              h(
                "Part",
                {
                  name: "item",
                  value: item.value,
                  tw: "flex-row items-center justify-between gap-2 w-[260px] px-2 h-8 cursor-pointer hover:bg-text/10 focus-visible:bg-text/15",
                },
                line(item.label, flex + " text-[14px] truncate"),
                item.value === value ? Icon("check", 16) : null,
              ),
            ),
          ),
        )
      : h("TextInputBase", {
          ...props,
          focusRingColor: ring,
          ...(onSubmit ? { onSubmit } : {}),
          tw: frame + " text-[14px] tabular-nums",
        }),
  );
}
export function slider(
  label: string,
  value: number,
  min: number,
  max: number,
  update: (value: number) => void,
) {
  return h(
    "Row",
    { tw: row + " h-[50px] border-t border-text/20" },
    line(label, "text-[14px] font-medium"),
    rail(
      label,
      value,
      min,
      max,
      onChange<number>((v) => update(Math.round(v))),
    ),
    line(String(value), "w-7 text-right tabular-nums text-[13px]"),
  );
}
export function toggle(label: string, value: boolean, update: (value: boolean) => void) {
  return h(
    "Row",
    { tw: row + " h-[50px] border-t border-text/20" },
    line(label, flex + " text-[14px]"),
    switchControl(label, value, onChange(update)),
  );
}

export function moveButtons(
  ui: Playback,
  index: number,
  total: number,
  move: (delta: -1 | 1) => void,
  locked = false,
) {
  const { tr, disabled } = ui;
  return [
    named(tr("上移一首", "Move up"), () => move(-1), disabled || locked || index <= 0),
    named(tr("下移一首", "Move down"), () => move(1), disabled || locked || index + 1 >= total),
  ];
}
