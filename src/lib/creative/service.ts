import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { renderComposition, dataUri, type RenderResult } from "./render";
import type { CompositionConfig } from "./types";

/** Loads the assets referenced by a config, enforcing workspace scope and consent rules. */
export async function loadRenderInputs(workspaceId: number, c: CompositionConfig) {
  const ids = [c.backgroundAssetId, c.logoAssetId, ...c.photoAssetIds].filter((x): x is number => x != null);
  const assets = ids.length
    ? await db.select().from(schema.assets).where(and(eq(schema.assets.workspaceId, workspaceId), inArray(schema.assets.id, ids)))
    : [];
  const byId = new Map(assets.map((a) => [a.id, a]));
  const warnings: string[] = [];

  const bg = c.backgroundAssetId ? byId.get(c.backgroundAssetId) : undefined;
  const logo = c.logoAssetId ? byId.get(c.logoAssetId) : undefined;
  const photos: string[] = [];
  for (const id of c.photoAssetIds) {
    const a = byId.get(id);
    if (!a) continue;
    if (!a.consentConfirmed) {
      warnings.push(`photo #${id}: consent not confirmed — not rendered`);
      continue;
    }
    photos.push(dataUri(a.mime, a.data));
  }

  const achievements: { name: string; grade?: string | null; result: string; photo?: string | null }[] = [];
  if (c.achievementIds.length) {
    const rows = await db
      .select()
      .from(schema.achievements)
      .where(and(eq(schema.achievements.workspaceId, workspaceId), inArray(schema.achievements.id, c.achievementIds)));
    const photoIds = rows.map((r) => r.photoAssetId).filter((x): x is number => x != null);
    const photoAssets = photoIds.length
      ? await db.select().from(schema.assets).where(and(eq(schema.assets.workspaceId, workspaceId), inArray(schema.assets.id, photoIds)))
      : [];
    const pa = new Map(photoAssets.map((a) => [a.id, a]));
    for (const r of rows) {
      if (!r.verified || !r.consentConfirmed) {
        warnings.push(`achievement "${r.studentName}": not verified or no consent — not rendered`);
        continue;
      }
      const p = r.photoAssetId ? pa.get(r.photoAssetId) : undefined;
      achievements.push({
        name: r.studentName,
        grade: r.grade,
        result: r.result,
        photo: p && p.consentConfirmed ? dataUri(p.mime, p.data) : null,
      });
    }
  }

  return {
    inputs: {
      background: bg ? dataUri(bg.mime, bg.data) : null,
      logo: logo ? dataUri(logo.mime, logo.data) : null,
      photos,
      achievements,
    },
    warnings,
  };
}

export async function renderConfig(workspaceId: number, c: CompositionConfig): Promise<RenderResult> {
  const { inputs, warnings } = await loadRenderInputs(workspaceId, c);
  const r = await renderComposition(c, inputs);
  return { png: r.png, warnings: [...warnings, ...r.warnings] };
}

/** Variant + its creative, scoped to the workspace. */
export async function getVariant(workspaceId: number, variantId: number) {
  const [row] = await db
    .select({ v: schema.creativeVariants, c: schema.creatives })
    .from(schema.creativeVariants)
    .innerJoin(schema.creatives, eq(schema.creativeVariants.creativeId, schema.creatives.id))
    .where(and(eq(schema.creativeVariants.id, variantId), eq(schema.creatives.workspaceId, workspaceId)));
  return row ?? null;
}

export async function nextCreativeNumber(workspaceId: number) {
  const rows = await db.select({ n: schema.creatives.number }).from(schema.creatives).where(eq(schema.creatives.workspaceId, workspaceId));
  return rows.reduce((m, r) => Math.max(m, r.n), 0) + 1;
}
