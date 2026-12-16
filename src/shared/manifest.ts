import { escapeXml } from "./xml.ts";

interface BarInput {
  name: string;
  type: "string" | "select" | "bool";
  label?: string;
  default?: string;
  placeholder?: string;
  help?: string;
  required?: boolean;
  zh?: { label?: string; help?: string; placeholder?: string };
  options?: { value: string; label: string; zh?: string }[];
}

export interface BarManifest {
  id: string;
  title: string;
  version?: string;
  minAppVersion?: string;
  description?: string;
  locales?: Record<string, { title?: string; description?: string }>;
  icon?: string;
  category?: string;
  refresh?: string;
  material?: "glass" | "solid";
  openMode?: "flyout" | "dialog" | "window";
  /** Exports `render().widget` to the system widget picker (Metrix.Bar 0.2.0+). */
  widget?: boolean;
  notch?: boolean;
  homepage?: string;
  license?: string;
  permissions?: {
    network?: string[];
  };
  inputs?: BarInput[];
  docs?: string;
  docsLocales?: Record<string, string>;
  apis?: string[];
}

function attributes(values: Record<string, string | boolean | undefined>) {
  return Object.entries(values)
    .filter(([, value]) => value !== undefined && value !== false)
    .map(([name, value]) => `${name}="${escapeXml(String(value))}"`)
    .join(" ");
}

function cdata(value: string): string {
  return value.replaceAll("]]>", "]]]]><![CDATA[>");
}

export function renderBar(manifest: BarManifest, script: string): string {
  const root = attributes({
    "protocol-version": "0",
    id: manifest.id,
    title: manifest.title,
    version: manifest.version,
    "min-app-version": manifest.minAppVersion,
    description: manifest.description,
    icon: manifest.icon,
    category: manifest.category,
    refresh: manifest.refresh,
    material: manifest.material,
    "open-mode": manifest.openMode,
    notch: manifest.notch,
    widget: manifest.widget,
    homepage: manifest.homepage,
    license: manifest.license,
  });
  const sections = [`<bar ${root}>`];
  for (const [lang, locale] of Object.entries(manifest.locales ?? {})) {
    sections.push(`  <locale ${attributes({ lang, ...locale })} />`);
  }

  const network = manifest.permissions?.network ?? [];
  if (network.length) {
    sections.push(
      "  <permissions>",
      ...network.map((origin) => `    <network origin="${escapeXml(origin)}" />`),
      "  </permissions>",
    );
  }

  if (manifest.inputs?.length) {
    const inputs = manifest.inputs.map((input) => {
      const { zh, options = [], ...fields } = input;
      const attrs = attributes(fields);
      const locale = attributes(zh ?? {});
      const choices = options.map(({ value, label, zh }) => {
        const attrs = attributes({ value, label });
        return zh
          ? `      <option ${attrs}><locale lang="zh-Hans" label="${escapeXml(zh)}" /></option>`
          : `      <option ${attrs} />`;
      });
      if (!locale && options.length === 0) return `    <input ${attrs} />`;
      const lines = [`    <input ${attrs}>`];
      if (locale) lines.push(`      <locale lang="zh-Hans" ${locale} />`);
      return [...lines, ...choices, "    </input>"].join("\n");
    });
    sections.push("  <inputs>", ...inputs, "  </inputs>");
  }

  if (manifest.docs) {
    const locales = Object.entries(manifest.docsLocales ?? {}).map(
      ([lang, text]) => `    <locale lang="${escapeXml(lang)}"><![CDATA[${cdata(text)}]]></locale>`,
    );
    sections.push(
      ...(locales.length > 0
        ? [`  <docs><![CDATA[${cdata(manifest.docs)}]]>`, ...locales, "  </docs>"]
        : [`  <docs><![CDATA[${cdata(manifest.docs)}]]></docs>`]),
    );
  }

  const apis = manifest.apis?.length ? ` apis="${escapeXml(manifest.apis.join(" "))}"` : "";
  sections.push(`  <script${apis}><![CDATA[${cdata(script)}]]></script>`);
  sections.push("</bar>", "");

  return sections.join("\n");
}

export const languageInput: BarInput = {
  name: "lang",
  type: "select",
  label: "Language",
  zh: { label: "语言" },
  default: "auto",
  options: [
    { value: "auto", label: "Follow Metrix.Bar", zh: "跟随 Metrix.Bar" },
    { value: "en", label: "English" },
    { value: "zh", label: "简体中文" },
  ],
};
