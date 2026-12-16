import { h, Icon, T, prefersDark, type IconName, type Child } from "../shared/kit.ts";

export const row = "flex-row items-center gap-2 min-w-0";
export const flex = "flex-1 min-w-0";
export const small = "text-[12px] text-textMuted truncate";
export const bold = "text-[14px] font-semibold truncate";
export const focusRing = (dark = prefersDark()) => (dark ? "#f7f7f5" : "#0a0a0a");
export const line = (text: string, tw = small) => T(text, { tw });
export const space = () => h("Spacer");
export function button(
  label: string,
  onClick: () => void,
  tw: string,
  children: Child[],
  disabled = false,
  key?: string,
) {
  return h(
    "ButtonBase",
    {
      label,
      ...(children.length === 1 && typeof children[0] === "object" && children[0]?.type === "Icon"
        ? { tooltip: label }
        : {}),
      disabled,
      focusRingColor: focusRing(),
      ...(key ? { key } : {}),
      ...(disabled ? {} : { onClick }),
      tw:
        tw +
        " focus-visible:bg-text/15 " +
        (disabled ? "opacity-40" : "cursor-pointer hover:bg-text/10 active:bg-text/15"),
    },
    children,
  );
}

export function icon(
  name: IconName,
  label: string,
  action: () => void,
  disabled = false,
  size = 20,
  active = false,
) {
  return button(
    label,
    action,
    "items-center justify-center shrink-0 " +
      (size > 23 ? "size-11" : "size-8") +
      (active ? " bg-text/10" : ""),
    [Icon(name, size)],
    disabled,
  );
}

export function named(label: string, onClick: () => void, disabled = false, name?: IconName) {
  const warning = name === "trash" ? (prefersDark() ? "#ff938c" : "#aa2520") : undefined;
  return button(
    label,
    onClick,
    row + " h-10 px-2" + (warning ? " bg-[#e03c31]/10" : name ? " justify-start" : ""),
    [
      name ? Icon(name, 18, warning) : null,
      line(label, "text-[14px] font-medium truncate" + (warning ? " text-[" + warning + "]" : "")),
    ],
    disabled,
  );
}

export function primary(label: string, onClick: () => void, disabled = false) {
  return h(
    "ButtonBase",
    {
      label,
      disabled,
      focusRingColor: focusRing(),
      focusRingOffset: 2,
      tw:
        "w-full h-10 items-center justify-center bg-text text-background " +
        (disabled
          ? "opacity-40"
          : "cursor-pointer hover:opacity-85 active:opacity-70 focus-visible:opacity-80"),
      ...(disabled ? {} : { onClick }),
    },
    line(label, "font-semibold text-[14px] truncate"),
  );
}

export function rail(
  label: string,
  value: number,
  min: number,
  max: number,
  onChange: (value: number) => void,
  disabled = false,
) {
  // The thumb occupies its own slot, so it stays inside the rail at either endpoint.
  const progress = Math.min(max, Math.max(min, value)) - min;
  // In 0.4.7 SliderBase and SwitchBase are leaf nodes. Put the hit target over the artwork.
  return h(
    "Row",
    { tw: flex + " h-8 items-center" + (disabled ? " opacity-40" : "") },
    h("Box", { grow: progress, height: 4, tw: "bg-text" }),
    h("Box", { width: 8, height: 16, tw: "bg-text shrink-0" }),
    h("Box", { grow: max - min - progress, height: 4, tw: "bg-text/20" }),
    h("SliderBase", {
      label,
      value,
      min,
      max,
      step: 1,
      disabled,
      focusRingColor: focusRing(),
      tw:
        "absolute inset-0 px-1" +
        (disabled
          ? ""
          : " cursor-pointer hover:bg-text/5 active:bg-text/10 focus-visible:bg-text/10"),
      ...(disabled ? {} : { onChange }),
    }),
  );
}

export function switchControl(
  label: string,
  value: boolean,
  onChange: (value: boolean) => void,
  disabled = false,
) {
  return h(
    "Row",
    { tw: "w-[44px] h-8 items-center justify-center shrink-0" + (disabled ? " opacity-40" : "") },
    h(
      "Row",
      {
        tw: "w-[38px] h-5 p-[3px] " + (value ? "bg-text justify-end" : "bg-text/25 justify-start"),
      },
      h("Box", { width: 14, height: 14, tw: value ? "bg-background" : "bg-text/70" }),
    ),
    h("SwitchBase", {
      label,
      value,
      disabled,
      focusRingColor: focusRing(),
      tw:
        "absolute inset-0" +
        (disabled
          ? ""
          : " cursor-pointer hover:bg-text/10 active:bg-text/15 focus-visible:bg-text/15"),
      ...(disabled ? {} : { onChange }),
    }),
  );
}

export function cover(src: string, size: number, name: IconName = "album") {
  const props = {
    width: size,
    height: size,
    tw: "shrink-0 object-cover",
  };
  return src
    ? h("Image", { ...props, src })
    : h(
        "Column",
        { ...props, center: true, tw: props.tw + " bg-text/10" },
        Icon(name, Math.round(Math.max(14, size * 0.39)), "textMuted"),
      );
}

export function scroll(children: Child[]) {
  return h(
    "Scroll",
    { tw: "flex-1 min-h-0", scrollbars: false },
    h("Column", { tw: "px-4 pb-3" }, children),
  );
}

export function hint(text: string) {
  return line(text, "text-[13px] leading-normal text-textMuted py-3");
}
