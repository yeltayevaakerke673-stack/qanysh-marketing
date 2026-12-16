"use client";
import { addIgAccounts, uploadIgScreenshot } from "@/app/actions/instagram";
import { ActionForm } from "./forms";

export function AddIgForm({ l, cats }: { l: Record<string, string>; cats: { value: string; label: string }[] }) {
  return (
    <ActionForm action={addIgAccounts} submit={l.add}>
      <textarea name="urls" className="input" rows={3} placeholder="https://www.instagram.com/username/  @username" required />
      <select name="category" className="input">
        {cats.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
      </select>
    </ActionForm>
  );
}

export function IgScreenshotForm({ accountId, l }: { accountId: number; l: Record<string, string> }) {
  return (
    <ActionForm action={uploadIgScreenshot} submit={l.upload}>
      <input type="hidden" name="accountId" value={accountId} />
      <input type="file" name="files" multiple accept="image/png,image/jpeg,image/webp" className="text-sm" required />
      <input name="note" className="input text-xs" placeholder={l.note} />
    </ActionForm>
  );
}
