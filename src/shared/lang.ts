export type Lang = "zh" | "en";

export interface Env {
  inputs: Record<string, unknown>;
}

let appLanguage: Lang = "en";

export async function initLanguage(): Promise<void> {
  let next: Lang = "en";
  try {
    if (await $metrix.caniuse?.("app.locale")) {
      const locale = await $metrix.system("app.locale");
      if (
        typeof locale === "string" &&
        /^zh(?:$|[-_](?:hans|cn|sg)(?:[-_]|$))/i.test(locale.trim())
      ) {
        next = "zh";
      }
    }
  } catch {
    next = "en";
  }
  if (next !== appLanguage) {
    appLanguage = next;
    $metrix.invalidate();
  }
}

export function langOf(env: Env): Lang {
  const language = env.inputs.lang;
  return language === "zh" || language === "en" ? language : appLanguage;
}

export function t(lang: Lang, zh: string, en: string): string {
  return lang === "zh" ? zh : en;
}
