import "server-only";
import { env, requireConfigured } from "@/lib/env";

/** Figma REST API (read-only): list top-level frames of the brand file and export a node as PNG. */
async function figma<T>(path: string): Promise<T> {
  requireConfigured("figma");
  const res = await fetch(`https://api.figma.com/v1/${path}`, { headers: { "X-Figma-Token": env.figma.token! }, cache: "no-store" });
  if (!res.ok) throw new Error(`Figma API HTTP ${res.status}`);
  return (await res.json()) as T;
}

export async function listBrandFrames(): Promise<{ id: string; name: string; page: string }[]> {
  const f = await figma<{ document: { children: { name: string; children?: { id: string; name: string; type: string }[] }[] } }>(
    `files/${env.figma.fileKey}?depth=2`,
  );
  return f.document.children.flatMap((page) =>
    (page.children ?? []).filter((n) => ["FRAME", "COMPONENT", "COMPONENT_SET", "GROUP"].includes(n.type)).map((n) => ({ id: n.id, name: n.name, page: page.name })),
  );
}

export async function exportNodePng(nodeId: string): Promise<Buffer> {
  const r = await figma<{ images: Record<string, string | null> }>(`images/${env.figma.fileKey}?ids=${encodeURIComponent(nodeId)}&format=png&scale=2`);
  const url = r.images[nodeId];
  if (!url) throw new Error("Figma did not return an image for this node");
  const img = await fetch(url);
  if (!img.ok) throw new Error(`Figma image download HTTP ${img.status}`);
  return Buffer.from(await img.arrayBuffer());
}
