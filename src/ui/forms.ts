import { h, type Child } from "../shared/kit.ts";
import type { Resource } from "../tools.ts";
import { flex, hint, line, named, row, scroll } from "./components.ts";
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
  return [ui.header(title, true), scroll([...fields, named(ui.tr("取消", "Cancel"), ui.back)])];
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
) {
  return h(
    "Column",
    { tw: "gap-1.5 py-2" },
    line(label, "text-[14px] font-medium"),
    h(items ? "Select" : "TextInput", {
      label,
      value,
      ...(items ? { items } : {}),
      tw: "w-full",
      onChange: onChange(update),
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
    { tw: row + " py-3" },
    line(label, "text-[14px] font-medium"),
    h("Slider", {
      label,
      value,
      min,
      max,
      step: 1,
      tw: flex,
      onChange: onChange<number>((v) => update(Math.round(v))),
    }),
    line(String(value), "w-7 text-right tabular-nums text-[13px]"),
  );
}
export function toggle(label: string, value: boolean, update: (value: boolean) => void) {
  return h(
    "Row",
    { tw: row + " py-3" },
    line(label, flex + " text-[14px]"),
    h("Switch", { label, value, onChange: onChange(update) }),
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
