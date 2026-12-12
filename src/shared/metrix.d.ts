declare const $metrix: {
  settings?: { open(options: { section: "inputs" }): Promise<void> };
  readonly platform?: string;
  outputs?(): { notch?: "compact" | "minimal" | "expanded"; widget?: { families?: string[] } };
  permissions?: {
    list(): Promise<{ network: string[] }>;
    request(options: { network: string[] }): Promise<{ granted: boolean; network: string[] }>;
  };
  caniuse(name: string): Promise<boolean>;
  system(command: "app.locale"): Promise<string>;
  registerShortcut?(accelerator: string): Promise<void>;
  unregisterShortcut?(accelerator: string): Promise<void>;
  invalidate(): void;
  toast(message: string): void;
};
