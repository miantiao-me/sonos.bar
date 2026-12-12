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

export function field(label: string, value: string, update: (text: string) => void) {
  return h(
    "Column",
    { tw: "gap-1.5 py-2" },
    line(label, "text-[14px] font-medium"),
    h("TextInput", {
      label,
      value,
      tw: "w-full",
      onChange: (text: string) => {
        update(text);
        $metrix.invalidate();
      },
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
      onChange: (v: number) => {
        update(Math.round(v));
        $metrix.invalidate();
      },
    }),
    line(String(value), "w-7 text-right tabular-nums text-[13px]"),
  );
}
export function toggle(label: string, value: boolean, update: (value: boolean) => void) {
  return h(
    "Row",
    { tw: row + " py-3" },
    line(label, flex + " text-[14px]"),
    h("Switch", {
      label,
      value,
      onChange: (v: boolean) => {
        update(v);
        $metrix.invalidate();
      },
    }),
  );
}
export function select(
  label: string,
  value: string,
  options: { label: string; value: string }[],
  update: (value: string) => void,
) {
  return h(
    "Column",
    { tw: "gap-1.5 py-2" },
    line(label, "text-[14px] font-medium"),
    h("Select", {
      label,
      value,
      items: options,
      onChange: (v: string) => {
        update(v);
        $metrix.invalidate();
      },
    }),
  );
}
