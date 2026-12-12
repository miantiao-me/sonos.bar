import { h, type VNode } from "./kit.ts";

// System widgets accept only a display subset of the panel components and are
// never redrawn as time passes: times are absolute, nothing is interactive.

export type Family = "small" | "medium" | "large";
export function widgets(build: (family: Family) => VNode): Record<Family, VNode> {
  return { small: build("small"), medium: build("medium"), large: build("large") };
}

export function wText(text: string, props: Record<string, unknown> = {}): VNode {
  return h("Text", { text, maxLines: 1, ...props });
}
