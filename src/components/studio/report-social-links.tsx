import { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Facebook, Github, Instagram, Linkedin, Plus, Trash2, Youtube, MessageCircle, AtSign, Music2, Globe } from "lucide-react";
import type { ReportSocialLink, ReportSocialPlatform } from "@/lib/docbit/types.ts";
import { Button, Select } from "@/components/ui/primitives";

const PLATFORMS: { id: ReportSocialPlatform; label: string; domains: string[]; icon: typeof Instagram }[] = [
  { id: "website", label: "Website", domains: [], icon: Globe },
  { id: "instagram", label: "Instagram", domains: ["instagram.com"], icon: Instagram },
  { id: "facebook", label: "Facebook", domains: ["facebook.com", "fb.com"], icon: Facebook },
  { id: "linkedin", label: "LinkedIn", domains: ["linkedin.com"], icon: Linkedin },
  { id: "x", label: "X", domains: ["x.com", "twitter.com"], icon: AtSign },
  { id: "youtube", label: "YouTube", domains: ["youtube.com", "youtu.be"], icon: Youtube },
  { id: "whatsapp", label: "WhatsApp", domains: ["wa.me", "whatsapp.com"], icon: MessageCircle },
  { id: "github", label: "GitHub", domains: ["github.com"], icon: Github },
  { id: "tiktok", label: "TikTok", domains: ["tiktok.com"], icon: Music2 },
];

function validPlatformUrl(platform: ReportSocialPlatform, value: string): boolean {
  try {
    const url = new URL(value.trim());
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return false;
    const config = PLATFORMS.find((item) => item.id === platform);
    if (!config) return false;
    if (platform === "website") return url.hostname.includes(".");
    return config.domains.some((domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`));
  } catch { return false; }
}

export function ReportSocialLinks({ links, onApply }: { links: ReportSocialLink[]; onApply: (links: ReportSocialLink[]) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<ReportSocialLink[]>(links);
  const [error, setError] = useState("");
  const [confirmExit, setConfirmExit] = useState(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(links);
  function openEditor() {
    setDraft(links);
    setError("");
    setConfirmExit(false);
    setOpen(true);
  }
  function requestClose() {
    if (dirty) { setConfirmExit(true); return; }
    setOpen(false);
  }
  function add() {
    const platform = PLATFORMS.find((item) => !draft.some((link) => link.platform === item.id))?.id ?? "instagram";
    setDraft((items) => [...items, { id: `${platform}-${Date.now()}`, platform, url: "" }]);
  }
  function update(id: string, patch: Partial<ReportSocialLink>) {
    setDraft((items) => items.map((item) => item.id === id ? { ...item, ...patch } : item));
  }
  function apply() {
    setConfirmExit(false);
    const active = draft.filter((item) => item.url.trim());
    const invalid = active.find((item) => !validPlatformUrl(item.platform, item.url));
    if (invalid) { setError(`Enter a valid ${PLATFORMS.find((item) => item.id === invalid.platform)?.label} URL (https://…).`); return; }
    if (new Set(active.map((item) => item.platform)).size !== active.length) { setError("Add each social platform only once."); return; }
    onApply(active); setOpen(false);
  }
  return <>
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={openEditor} className="inline-flex h-10 items-center gap-2 rounded-lg border border-border px-3 text-sm font-medium text-foreground hover:bg-muted"><Globe size={16}/> {links.length ? `Edit links (${links.length})` : "Add social & web links"}</button>
      {links.map((link) => { const item = PLATFORMS.find((platform) => platform.id === link.platform)!; const Icon = item.icon; return <span key={link.id} title={`${item.label}: ${link.url}`} className="inline-flex size-8 items-center justify-center rounded-full bg-muted text-muted-foreground"><Icon size={15}/></span>; })}
    </div>
    <Dialog.Root open={open} onOpenChange={(next) => { if (!next) requestClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fade-in fixed inset-0 z-[70] bg-slate-950/40 backdrop-blur-[2px]" />
        <Dialog.Content aria-describedby={undefined} className="sheet-in docbit-sheet-above-nav docbit-sheet-edge fixed inset-x-0 bottom-0 z-[80] flex max-h-[82dvh] flex-col overflow-hidden rounded-t-2xl border border-b-0 border-border bg-card shadow-2xl outline-none lg:inset-y-0 lg:right-0 lg:left-auto lg:bottom-auto lg:h-full lg:max-h-none lg:w-[420px] lg:rounded-none lg:rounded-l-2xl lg:border-b lg:border-r-0">
          <div className="docbit-sheet-header border-b border-border px-5 py-4"><Dialog.Title className="font-semibold text-foreground">Social & Web</Dialog.Title><p className="mt-0.5 text-xs text-muted-foreground">Add your website and public social profile links.</p></div>
          <div onFocusCapture={() => setConfirmExit(false)} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 lg:p-5">
            {draft.map((link) => { const selected = PLATFORMS.find((item) => item.id === link.platform)!; const Icon = selected.icon; return <div key={link.id} className="rounded-xl border border-border p-3"><div className="mb-2 flex items-center gap-2"><Icon size={17} className="text-muted-foreground"/><span className="text-sm font-medium text-foreground">{selected.id === "website" ? "Website" : "Social profile"}</span><button type="button" aria-label="Remove social link" onClick={() => setDraft((items) => items.filter((item) => item.id !== link.id))} className="ml-auto rounded p-1.5 text-rose-600 hover:bg-rose-50"><Trash2 size={15}/></button></div><label className="grid gap-1.5 text-xs font-medium text-muted-foreground"><span>Platform</span><Select inline aria-label="Platform" value={link.platform} onChange={(event) => update(link.id, { platform: event.target.value as ReportSocialPlatform })}>{PLATFORMS.map((platform) => <option key={platform.id} value={platform.id}>{platform.label}</option>)}</Select></label><label className="mt-3 grid gap-1.5 text-xs font-medium text-muted-foreground"><span>{selected.id === "website" ? "Website URL" : "Profile URL"}</span><input type="url" value={link.url} onChange={(event) => update(link.id, { url: event.target.value })} placeholder={selected.id === "website" ? "https://example.com" : "https://…"} className="h-10 rounded-lg border border-border px-3 text-sm text-foreground outline-none focus:border-ring focus:ring-1 focus:ring-ring" /></label></div>; })}
            <button type="button" onClick={add} disabled={draft.length >= PLATFORMS.length} className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-dashed border-border text-sm font-medium text-foreground hover:bg-muted disabled:opacity-40"><Plus size={16}/> Add platform</button>
            {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
          </div>
          {confirmExit ? <div className="space-y-3 border-t border-border p-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))] lg:p-5" role="alert">
            <p className="text-sm font-semibold text-foreground">Apply changes before closing?</p>
            <p className="text-xs text-muted-foreground">Your link changes have not been applied.</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="danger" onClick={() => { setConfirmExit(false); setOpen(false); }} className="h-11 flex-1 rounded-lg px-2 text-sm font-semibold">Discard</Button>
              <button type="button" onClick={apply} className="h-11 flex-1 rounded-lg bg-primary px-2 text-sm font-semibold text-primary-foreground">Apply links</button>
            </div>
          </div> : <div className="flex gap-2 border-t border-border p-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))] lg:p-5"><button type="button" onClick={requestClose} className="h-11 flex-1 rounded-lg border border-border text-sm font-medium text-foreground">Cancel</button><button type="button" onClick={apply} className="h-11 flex-1 rounded-lg bg-primary text-sm font-semibold text-primary-foreground">Apply links</button></div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  </>;
}
