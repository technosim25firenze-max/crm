"use client";
import * as Dialog from "@radix-ui/react-dialog";
import { useState } from "react";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";
import { buttonClass, type ButtonVariant } from "./index";
import { t } from "@/lib/i18n/it";

/** Finestra modale con pulsante di apertura. `children` può essere una funzione per chiudere la finestra dopo il salvataggio. */
export function Modal({ trigger, title, description, variant = "primary", size = "md", triggerClassName, menu = false, open: controlled, onOpenChange, children }: {
  /** Apertura comandata da fuori (es. clic su una colonna): in questo caso non serve `trigger`. */
  open?: boolean; onOpenChange?: (open: boolean) => void;
  triggerClassName?: string; menu?: boolean; trigger?: React.ReactNode; title: string; description?: string; variant?: ButtonVariant; size?: "md" | "sm";
  children: React.ReactNode | ((close: () => void) => React.ReactNode);
}) {
  const [own, setOwn] = useState(false);
  const open = controlled ?? own;
  const setOpen = (next: boolean) => { setOwn(next); onOpenChange?.(next); };
  // Se il salvataggio porta a un'altra pagina, la finestra (es. dal "+ Nuovo" in alto) si chiude.
  const pathname = usePathname();
  const [at, setAt] = useState(pathname);
  if (at !== pathname) { setAt(pathname); setOwn(false); }
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      {trigger != null && <Dialog.Trigger className={menu ? buttonClass("ghost", "md", `h-9 w-full justify-start rounded-md px-3 ${variant === "danger" ? "text-brand hover:text-brand" : "text-foreground"}`) : buttonClass(variant, size, triggerClassName)}>{trigger}</Dialog.Trigger>}
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-ink/25 backdrop-blur-[2px] [animation:fade-in_var(--duration)_ease-out]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[90vh] w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-modal border border-border bg-popover shadow-pop [animation:pop-in_220ms_var(--ease-out)]">
          <div className="flex items-start justify-between gap-4 border-b border-border px-6 py-4">
            <div>
              <Dialog.Title className="text-lg font-semibold tracking-[-0.01em]">{title}</Dialog.Title>
              {description ? <Dialog.Description className="mt-1 text-sm text-muted">{description}</Dialog.Description>
                : <Dialog.Description className="sr-only">{title}</Dialog.Description>}
            </div>
            <Dialog.Close aria-label={t.common.close} className="rounded-control p-1.5 text-muted hover:bg-hover"><X size={18} /></Dialog.Close>
          </div>
          <div className="overflow-y-auto p-6">{typeof children === "function" ? children(() => setOpen(false)) : children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
