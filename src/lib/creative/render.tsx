import "server-only";
import fs from "node:fs";
import path from "node:path";
import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import sharp from "sharp";
import { SIZES, type CompositionConfig, type ElementKey } from "./types";

/**
 * Composition engine: text is laid out with real fonts (Montserrat, Latin + Cyrillic + Kazakh Cyrillic)
 * and rasterised by resvg. Generated images are used only as backgrounds, so every letter is exact.
 */

type FontDef = { name: string; data: Buffer; weight: 400 | 700 | 800; style: "normal" };
let fontCache: FontDef[] | null = null;
/** Montserrat static TTFs (OFL), covering Latin, Russian and Kazakh Cyrillic. Stored in assets/fonts. */
function fonts(): FontDef[] {
  if (fontCache) return fontCache;
  const dir = path.join(process.cwd(), "assets/fonts");
  const load = (file: string, weight: 400 | 700 | 800): FontDef => ({ name: "Montserrat", data: fs.readFileSync(path.join(dir, file)), weight, style: "normal" });
  fontCache = [load("Montserrat-Regular.ttf", 400), load("Montserrat-Bold.ttf", 700), load("Montserrat-ExtraBold.ttf", 800)];
  return fontCache;
}

/** Characters the font set cannot draw (emoji etc.). They are removed and reported, never silently mangled. */
const UNSUPPORTED = /[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu;
export function sanitizeText(s: string): { text: string; removed: string[] } {
  const removed = s.match(UNSUPPORTED) ?? [];
  return { text: s.replace(UNSUPPORTED, "").replace(/\s{2,}/g, " ").trim(), removed };
}

export type RenderInputs = {
  background?: string | null; // data URI
  logo?: string | null; // data URI
  photos: string[]; // data URIs (consented only)
  achievements: { name: string; grade?: string | null; result: string; photo?: string | null }[];
};

const off = (c: CompositionConfig, k: ElementKey) => {
  const o = c.offsets[k] ?? { dx: 0, dy: 0, scale: 1 };
  return { transform: `translate(${o.dx}px, ${o.dy}px) scale(${o.scale})`, transformOrigin: "left top" } as const;
};

function PinIcon({ color, size }: { color: string; size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24">
      <path fill={color} d="M12 2C8.1 2 5 5.1 5 9c0 5.2 7 13 7 13s7-7.8 7-13c0-3.9-3.1-7-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z" />
    </svg>
  );
}

function Composition({ c, i }: { c: CompositionConfig; i: RenderInputs }) {
  const { width, height } = SIZES[c.format];
  const story = c.format === "story";
  // Story keeps 250px top/bottom safe zones free of key content (Instagram UI overlays).
  const padX = 72;
  const padTop = story ? 250 : 72;
  const padBottom = story ? 260 : 72;
  const t = c.texts;
  const col = c.colors;
  const hs = c.headlineSize;

  const brandRow = c.showLogo ? (
    <div style={{ display: "flex", alignItems: "center", gap: 18, ...off(c, "logo") }}>
      {i.logo ? (
        <img src={i.logo} height={story ? 96 : 80} style={{ objectFit: "contain" }} />
      ) : (
        <div style={{ display: "flex", width: story ? 96 : 80, height: story ? 96 : 80, borderRadius: 999, background: col.accent, color: col.ctaText, fontSize: story ? 48 : 40, fontWeight: 800, alignItems: "center", justifyContent: "center" }}>Q</div>
      )}
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ fontSize: story ? 34 : 30, fontWeight: 800, color: col.text }}>{t.brand}</div>
        {t.tagline && <div style={{ fontSize: story ? 24 : 22, color: col.text, opacity: 0.85 }}>{t.tagline}</div>}
      </div>
    </div>
  ) : (
    <div style={{ display: "flex" }} />
  );

  const headline = t.headline ? (
    <div style={{ display: "flex", fontSize: hs, fontWeight: 800, lineHeight: 1.08, color: col.text, letterSpacing: -1, ...off(c, "headline") }}>{t.headline}</div>
  ) : null;
  const sub = t.subheadline ? (
    <div style={{ display: "flex", fontSize: Math.round(hs * 0.46), fontWeight: 700, lineHeight: 1.25, color: col.accent, ...off(c, "subheadline") }}>{t.subheadline}</div>
  ) : null;
  const body = t.body ? (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, fontSize: Math.round(hs * 0.38), lineHeight: 1.35, color: col.text, ...off(c, "body") }}>
      {t.body.split("\n").filter(Boolean).map((line, k) => (
        <div key={k} style={{ display: "flex" }}>{line}</div>
      ))}
    </div>
  ) : null;

  const cta = t.cta ? (
    <div style={{ display: "flex", ...off(c, "cta") }}>
      <div style={{ display: "flex", background: col.accent, color: col.ctaText, fontSize: story ? 40 : 34, fontWeight: 800, padding: story ? "30px 52px" : "24px 44px", borderRadius: 999 }}>{t.cta}</div>
    </div>
  ) : null;

  const footer = t.location ? (
    <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: story ? 28 : 26, color: col.text, opacity: 0.95, ...off(c, "footer") }}>
      <PinIcon color={col.accent} size={story ? 34 : 30} />
      {t.location}
    </div>
  ) : null;

  const photosStrip =
    c.layout === "achievements" && i.achievements.length > 0 ? (
      <div style={{ display: "flex", flexWrap: "wrap", gap: 20, ...off(c, "photos") }}>
        {i.achievements.slice(0, story ? 4 : 3).map((a, k) => (
          <div key={k} style={{ display: "flex", flexDirection: "column", width: story ? 440 : 290, background: "rgba(255,255,255,0.12)", borderRadius: 24, padding: 16, gap: 10 }}>
            {a.photo ? (
              <img src={a.photo} width={story ? 408 : 258} height={story ? 300 : 230} style={{ objectFit: "cover", borderRadius: 16 }} />
            ) : null}
            <div style={{ display: "flex", fontSize: story ? 30 : 26, fontWeight: 800, color: col.text }}>{a.name}{a.grade ? `, ${a.grade}` : ""}</div>
            <div style={{ display: "flex", fontSize: story ? 26 : 22, color: col.accent, fontWeight: 700 }}>{a.result}</div>
          </div>
        ))}
      </div>
    ) : i.photos.length > 0 ? (
      <div style={{ display: "flex", gap: 16, ...off(c, "photos") }}>
        {i.photos.slice(0, 3).map((p, k) => (
          <img key={k} src={p} width={story ? 290 : 280} height={story ? 360 : 280} style={{ objectFit: "cover", borderRadius: 24 }} />
        ))}
      </div>
    ) : null;

  const bgLayer = i.background ? (
    <img src={i.background} width={width} height={height} style={{ position: "absolute", left: 0, top: 0, objectFit: "cover" }} />
  ) : (
    <div style={{ position: "absolute", left: 0, top: 0, width, height, display: "flex", backgroundImage: `linear-gradient(160deg, ${col.primary} 0%, ${col.bg} 70%)` }} />
  );
  const overlay = i.background ? (
    <div style={{ position: "absolute", left: 0, top: 0, width, height, display: "flex", backgroundImage: `linear-gradient(180deg, rgba(0,0,0,${c.overlay * 0.6}) 0%, rgba(0,0,0,${c.overlay}) 100%)` }} />
  ) : (
    <div style={{ position: "absolute", right: -160, top: story ? 340 : 180, width: 560, height: 560, borderRadius: 999, display: "flex", background: col.accent, opacity: 0.14 }} />
  );

  if (c.layout === "split") {
    const imgH = Math.round(height * (story ? 0.48 : 0.46));
    return (
      <div style={{ width, height, display: "flex", flexDirection: "column", fontFamily: "Montserrat", background: col.bg, position: "relative" }}>
        <div style={{ display: "flex", width, height: imgH, position: "relative", overflow: "hidden" }}>
          {i.background || i.photos[0] ? (
            <img src={(i.background ?? i.photos[0])!} width={width} height={imgH} style={{ objectFit: "cover" }} />
          ) : (
            <div style={{ display: "flex", width, height: imgH, backgroundImage: `linear-gradient(135deg, ${col.primary}, ${col.accent})` }} />
          )}
          <div style={{ position: "absolute", left: padX, top: story ? 200 : 56, display: "flex" }}>{brandRow}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, padding: `56px ${padX}px ${padBottom}px`, gap: story ? 34 : 24, justifyContent: "space-between" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: story ? 28 : 20 }}>
            {headline}
            {sub}
            {body}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: story ? 28 : 20 }}>
            {cta}
            {footer}
          </div>
        </div>
      </div>
    );
  }

  if (c.layout === "bold") {
    return (
      <div style={{ width, height, display: "flex", fontFamily: "Montserrat", position: "relative", background: col.primary }}>
        <div style={{ position: "absolute", right: -220, bottom: -220, width: 520, height: 520, borderRadius: 999, display: "flex", background: col.accent, opacity: 0.9 }} />
        <div style={{ position: "absolute", right: -80, top: story ? 300 : 120, width: 260, height: 260, borderRadius: 40, display: "flex", background: col.bg, opacity: 0.5 }} />
        <div style={{ position: "absolute", left: 0, top: 0, display: "flex", flexDirection: "column", width, height, boxSizing: "border-box", padding: `${padTop}px ${padX}px ${padBottom}px`, justifyContent: "space-between" }}>
          {brandRow}
          <div style={{ display: "flex", flexDirection: "column", gap: story ? 36 : 26 }}>
            {headline}
            {sub}
            {body}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: story ? 28 : 20 }}>
            {cta}
            {footer}
          </div>
        </div>
      </div>
    );
  }

  // hero + achievements
  return (
    <div style={{ width, height, display: "flex", fontFamily: "Montserrat", position: "relative", background: col.bg }}>
      {bgLayer}
      {overlay}
      <div style={{ position: "absolute", left: 0, top: 0, display: "flex", flexDirection: "column", width, height, boxSizing: "border-box", padding: `${padTop}px ${padX}px ${padBottom}px`, justifyContent: "space-between" }}>
        {brandRow}
        <div style={{ display: "flex", flexDirection: "column", gap: story ? 36 : 24 }}>
          {headline}
          {photosStrip}
          {sub}
          {body}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: story ? 28 : 18 }}>
          {cta}
          {footer}
        </div>
      </div>
    </div>
  );
}

export type RenderResult = { png: Buffer; warnings: string[] };

export async function renderComposition(config: CompositionConfig, inputs: RenderInputs): Promise<RenderResult> {
  const warnings: string[] = [];
  const texts = { ...config.texts };
  for (const k of Object.keys(texts) as (keyof typeof texts)[]) {
    const { text, removed } = sanitizeText(texts[k] ?? "");
    if (removed.length) warnings.push(`${k}: removed unsupported symbols ${[...new Set(removed)].join(" ")}`);
    texts[k] = text;
  }
  const c = { ...config, texts };
  const { width, height } = SIZES[c.format];
  const svg = await satori(<Composition c={c} i={inputs} />, { width, height, fonts: fonts() });
  const png = new Resvg(svg, { fitTo: { mode: "width", value: width }, font: { loadSystemFonts: false } }).render().asPng();
  return { png: Buffer.from(png), warnings };
}

export async function toJpeg(png: Buffer, quality = 92): Promise<Buffer> {
  return sharp(png).flatten({ background: "#ffffff" }).jpeg({ quality, mozjpeg: true }).toBuffer();
}

export const dataUri = (mime: string, data: Buffer) => `data:${mime};base64,${data.toString("base64")}`;
