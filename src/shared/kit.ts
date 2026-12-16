import { ICON_NAMES, type IconName } from "./icons.ts";

export type { IconName };
export type Child = VNode | string | number | boolean | null | undefined;

export interface VNode {
  type: string;
  props?: Record<string, unknown>;
  key?: string;
  children?: Child[];
}

export function h(
  type: string,
  props?: Record<string, unknown> | null,
  ...children: (Child | Child[])[]
): VNode {
  return {
    type,
    props: props ?? {},
    children: children
      .flat()
      .filter((child): child is Child => child !== null && child !== undefined && child !== false),
  };
}

export function T(text: string, props: Record<string, unknown> = {}): VNode {
  return h("Text", { text, ...props });
}

export function Icon(name: IconName, size = 14, color?: string): VNode {
  return h("Icon", {
    name: ICON_NAMES[name],
    width: size,
    height: size,
    ...(color ? { textColor: color } : {}),
  });
}

interface DarkQuery {
  matches: boolean;
  addEventListener?: (type: "change", listener: () => void) => void;
  removeEventListener?: (type: "change", listener: () => void) => void;
}

let darkQuery: DarkQuery | undefined;
const onThemeChange = () => $metrix.invalidate();

export function prefersDark(): boolean {
  const media = (globalThis as { matchMedia?: (query: string) => DarkQuery }).matchMedia;
  if (!media) {
    disposeTheme();
    return false;
  }
  const query = media("(prefers-color-scheme: dark)");
  if (query !== darkQuery) {
    darkQuery?.removeEventListener?.("change", onThemeChange);
    darkQuery = query;
    darkQuery.addEventListener?.("change", onThemeChange);
  }
  return Boolean(darkQuery.matches);
}

export function disposeTheme(): void {
  darkQuery?.removeEventListener?.("change", onThemeChange);
  darkQuery = undefined;
}
