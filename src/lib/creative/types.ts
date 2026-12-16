export type Format = "post" | "story";
export type LayoutKey = "hero" | "split" | "achievements" | "bold";
export type ElementKey = "logo" | "headline" | "subheadline" | "body" | "photos" | "cta" | "footer";

export type Offset = { dx: number; dy: number; scale: number };

export type CompositionConfig = {
  format: Format;
  layout: LayoutKey;
  colors: { bg: string; primary: string; accent: string; text: string; ctaText: string };
  texts: {
    headline: string;
    subheadline: string;
    body: string;
    cta: string;
    brand: string;
    tagline: string;
    location: string;
  };
  headlineSize: number;
  backgroundAssetId: number | null;
  /** 0..0.9 darkening overlay on background images, for readability. */
  overlay: number;
  showLogo: boolean;
  logoAssetId: number | null;
  /** Only assets with consentConfirmed=true are rendered. */
  photoAssetIds: number[];
  /** Only verified + consented achievements are rendered. */
  achievementIds: number[];
  offsets: Partial<Record<ElementKey, Offset>>;
};

export const SIZES: Record<Format, { width: number; height: number }> = {
  post: { width: 1080, height: 1350 },
  story: { width: 1080, height: 1920 },
};

export const BRAND_DEFAULT = {
  bg: "#0b1f4d",
  primary: "#2348c7",
  accent: "#ffc83d",
  text: "#ffffff",
  ctaText: "#0b1f4d",
};

export function defaultConfig(format: Format, texts: Partial<CompositionConfig["texts"]> = {}, layout: LayoutKey = "hero"): CompositionConfig {
  return {
    format,
    layout,
    colors: { ...BRAND_DEFAULT },
    texts: {
      headline: "",
      subheadline: "",
      body: "",
      cta: "Записаться на пробный урок →",
      brand: "Qanysh Olympiad Academy",
      tagline: "Олимпиадная математика для 2–6 классов",
      location: "Алматы, рядом со школами №90 и №147",
      ...texts,
    },
    headlineSize: format === "post" ? 76 : 92,
    backgroundAssetId: null,
    overlay: 0.45,
    showLogo: true,
    logoAssetId: null,
    photoAssetIds: [],
    achievementIds: [],
    offsets: {},
  };
}
