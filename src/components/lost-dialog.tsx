"use client";
import { useState } from "react";
import { Button } from "@/components/ui";
import * as Dialog from "@radix-ui/react-dialog";
import { t } from "@/lib/i18n/it";

/** Motivo del "non interessato": un clic sul motivo conferma. */
export function LostDialog({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (reason: string) => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[2px] [animation:fade-in_var(--duration)_ease-out]" />
        <Dialog.Content onOpenAutoFocus={() => setBusy(false)} className="fixed left-1/2 top-1/2 z-50 w-[calc(100vw-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-modal border border-border bg-popover p-6 shadow-pop [animation:pop-in_220ms_var(--ease-out)]">
          <Dialog.Title className="text-base font-semibold">{t.sales.lostTitle}</Dialog.Title>
          <Dialog.Description className="sr-only">{t.sales.lostReason}</Dialog.Description>
          <div className="mt-4 grid gap-1.5">
            {t.sales.lostReasons.map((r) => <Button key={r} variant="secondary" disabled={busy} className="justify-start" onClick={() => { setBusy(true); onPick(r); }}>{r}</Button>)}
          </div>
          <div className="mt-4 flex justify-end"><Button variant="ghost" onClick={onClose}>{t.common.cancel}</Button></div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
