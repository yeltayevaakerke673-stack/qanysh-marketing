import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { env, requireConfigured } from "@/lib/env";

/**
 * Instagram Graph API — Business Discovery.
 * Returns ONLY public basics of other Business/Creator accounts:
 * profile fields + recent media (caption, type, timestamp, like/comment counts if not hidden).
 * Reach, impressions, saves, shares, stories and audience data of other accounts are NOT available.
 */
export const BUSINESS_DISCOVERY_FIELDS =
  "username,name,biography,website,followers_count,follows_count,media_count,profile_picture_url," +
  "media.limit(30){id,caption,media_type,media_product_type,timestamp,like_count,comments_count,permalink}";

export function usernameFromUrl(input: string): string | null {
  const s = input.trim();
  const m = s.match(/instagram\.com\/([A-Za-z0-9._]{1,30})/i);
  const u = (m ? m[1] : s.replace(/^@/, "")).toLowerCase();
  if (!/^[a-z0-9._]{1,30}$/.test(u) || ["p", "reel", "reels", "stories", "explore"].includes(u)) return null;
  return u;
}

type BD = {
  business_discovery?: {
    username: string;
    name?: string;
    biography?: string;
    website?: string;
    followers_count?: number;
    follows_count?: number;
    media_count?: number;
    profile_picture_url?: string;
    media?: {
      data: {
        id: string;
        caption?: string;
        media_type?: string;
        media_product_type?: string;
        timestamp?: string;
        like_count?: number;
        comments_count?: number;
        permalink?: string;
      }[];
    };
  };
  error?: { message: string };
};

export async function fetchBusinessDiscovery(accountId: number) {
  requireConfigured("instagram");
  const acc = await db.query.igAccounts.findFirst({ where: eq(schema.igAccounts.id, accountId) });
  if (!acc) throw new Error("account not found");
  const url = new URL(`https://graph.facebook.com/${env.meta.apiVersion}/${env.meta.igBusinessAccountId}`);
  url.searchParams.set("fields", `business_discovery.username(${acc.username}){${BUSINESS_DISCOVERY_FIELDS}}`);
  const res = await fetch(url, { headers: { Authorization: `Bearer ${env.meta.accessToken}` }, cache: "no-store" });
  const json = (await res.json()) as BD;
  if (!res.ok || json.error || !json.business_discovery) {
    const msg = json.error?.message ?? `HTTP ${res.status}`;
    // Typical cause: personal or private account (Business Discovery only works for Business/Creator accounts).
    await db.insert(schema.igSnapshots).values({ accountId, source: "business_discovery", error: msg });
    throw new Error(msg);
  }
  const bd = json.business_discovery;
  await db.insert(schema.igSnapshots).values({
    accountId,
    source: "business_discovery",
    name: bd.name ?? null,
    biography: bd.biography ?? null,
    website: bd.website ?? null,
    followers: bd.followers_count ?? null,
    follows: bd.follows_count ?? null,
    mediaCount: bd.media_count ?? null,
    profilePictureUrl: bd.profile_picture_url ?? null,
  });
  for (const m of bd.media?.data ?? []) {
    const v = {
      accountId,
      igId: m.id,
      caption: m.caption ?? null,
      mediaType: m.media_type ?? null,
      productType: m.media_product_type ?? null,
      timestamp: m.timestamp ? new Date(m.timestamp) : null,
      likeCount: m.like_count ?? null,
      commentsCount: m.comments_count ?? null,
      permalink: m.permalink ?? null,
    };
    await db.insert(schema.igMedia).values(v).onConflictDoUpdate({ target: [schema.igMedia.accountId, schema.igMedia.igId], set: v });
  }
  return bd;
}
