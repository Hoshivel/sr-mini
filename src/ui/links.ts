import type { Locale } from "../i18n/messages.ts";

const OFFICIAL_LOCALE_PATHS: Record<Locale, string> = {
  "zh-TW": "/",
  "zh-CN": "/zh-cn/",
  en: "/en/",
  ja: "/ja/",
};

export function buildOfficialPlayUrl(locale: Locale, source = "sr_mini", medium = "in_game"): string {
  const url = new URL(OFFICIAL_LOCALE_PATHS[locale], "https://sr.hoshivel.com");
  url.searchParams.set("utm_source", source);
  url.searchParams.set("utm_medium", medium);
  url.hash = "play";
  return url.toString();
}

export function buildDemoUrl(locale: Locale, source = "sr_mini", medium = "in_game"): string {
  const url = new URL("https://demo.sr.hoshivel.com/");
  url.searchParams.set("lang", locale);
  url.searchParams.set("utm_source", source);
  url.searchParams.set("utm_medium", medium);
  return url.toString();
}

export type EcosystemLinkId = "mc" | "wallpaper" | "demo";

export interface EcosystemLink {
  readonly id: EcosystemLinkId;
  readonly href: string;
}

// sr-demo is a private repository; route players to the public playable demo with current locale.
export function buildEcosystemLinks(locale: Locale): readonly EcosystemLink[] {
  return [
    { id: "mc", href: "https://github.com/Hoshivel/sr-mc" },
    { id: "wallpaper", href: "https://github.com/Hoshivel/sr-wallpaper" },
    { id: "demo", href: buildDemoUrl(locale) },
  ];
}
