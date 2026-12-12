import { h, Icon, T, type IconName, type Child } from "../shared/kit.ts";

export const row = "flex-row items-center gap-2 min-w-0";
export const flex = "flex-1 min-w-0";
export const small = "text-[12px] text-textMuted truncate";
export const bold = "text-[14px] font-semibold truncate";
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
      tooltip: label,
      disabled,
      ...(key ? { key } : {}),
      ...(disabled ? {} : { onClick }),
      tw:
        tw +
        " rounded-lg focus-visible:bg-surfacePressed " +
        (disabled ? "opacity-40" : "cursor-pointer hover:bg-surfaceHover active:bg-surfacePressed"),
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
      (active ? " bg-surfacePressed" : ""),
    [Icon(name, size)],
    disabled,
  );
}

export function named(label: string, onClick: () => void, disabled = false, name?: IconName) {
  return button(
    label,
    onClick,
    row + " px-2 py-2.5",
    [name ? Icon(name, 18) : null, line(label, "text-[14px] font-medium truncate")],
    disabled,
  );
}

export function cover(src: string, size: number, name: IconName = "album") {
  const props = {
    width: size,
    height: size,
    tw: "shrink-0 object-cover " + (size > 40 ? "rounded-lg" : "rounded"),
  };
  return src
    ? h("Image", { ...props, src })
    : h(
        "Column",
        { ...props, center: true, tw: props.tw + " bg-surfacePressed" },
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
