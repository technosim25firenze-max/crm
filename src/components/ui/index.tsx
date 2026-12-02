import * as React from "react";
import Link from "@/components/nav-link";
import { ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";

const btn = {
  base: "inline-flex items-center justify-center gap-2 rounded-control text-sm font-medium tracking-[-0.01em] transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none whitespace-nowrap",
  primary: "bg-brand text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.22),0_8px_24px_-8px_var(--brand)] hover:bg-brand-hover",
  secondary: "border border-border bg-surface text-foreground shadow-card hover:bg-hover",
  ghost: "text-muted hover:text-foreground hover:bg-hover",
  danger: "border border-brand/30 bg-surface text-brand hover:bg-brand-soft",
  md: "h-10 px-4",
  sm: "h-8 px-3 text-[13px]",
};
export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export const buttonClass = (variant: ButtonVariant = "primary", size: "md" | "sm" = "md", extra?: string) =>
  cn(btn.base, btn[variant], btn[size], extra);

export function Button({ variant = "primary", size = "md", className, ...props }:
  React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: "md" | "sm" }) {
  return <button className={buttonClass(variant, size, className)} {...props} />;
}

export function LinkButton({ variant = "primary", size = "md", className, ...props }:
  React.ComponentProps<typeof Link> & { variant?: ButtonVariant; size?: "md" | "sm" }) {
  return <Link className={buttonClass(variant, size, className)} {...props} />;
}

const field = "w-full rounded-control border border-border bg-surface px-3 text-sm placeholder:text-muted/70 transition-[border-color,box-shadow] duration-150 focus:border-foreground/30 focus:outline-none focus:ring-4 focus:ring-foreground/5";
export const Input = ({ className, ...p }: React.ComponentProps<"input">) => <input className={cn(field, "h-10", className)} {...p} />;
export const Textarea = ({ className, ...p }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea className={cn(field, "py-2 min-h-20", className)} {...p} />;
export const Select = ({ className, ...p }: React.SelectHTMLAttributes<HTMLSelectElement>) => <select className={cn(field, "h-10", className)} {...p} />;

/** Come `Field`, per i selettori con pulsanti propri: un <label> girerebbe i clic al primo pulsante, chiudendoli. */
export function FieldGroup({ label, error, children, className }: { label: string; error?: string; children: React.ReactNode; className?: string }) {
  return (
    <div role="group" aria-label={label} className={cn("space-y-1.5", className)}>
      <span aria-hidden="true" className="block text-[13px] font-medium text-foreground/80">{label}</span>
      {children}
      {error && <span className="block text-xs text-brand">{error}</span>}
    </div>
  );
}

/** Sezione con titolo dentro un modulo. */
export const FormSection = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="space-y-3 border-t border-border pt-4 first:border-0 first:pt-0">
    <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-muted">{title}</h3>
    <div className="grid gap-3 sm:grid-cols-2">{children}</div>
  </section>
);

/** Piede di un modulo in finestra: i pulsanti restano visibili mentre si scorre. */
export const FormFooter = ({ children }: { children: React.ReactNode }) =>
  <div className="sticky -bottom-6 z-10 -mx-6 -mb-6 flex justify-end gap-2 border-t border-border bg-popover px-6 py-4">{children}</div>;

/** Scelta a "pillole" con radio nascosto. */
export const chipClass = "inline-flex h-8 cursor-pointer items-center rounded-full border border-border px-3 text-[13px] text-muted transition-colors hover:text-foreground has-checked:border-foreground has-checked:bg-foreground has-checked:text-background has-checked:hover:text-background aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-background aria-pressed:hover:text-background has-focus-visible:outline-2 has-focus-visible:outline-brand";

export function Field({ label, error, children, className }: { label: string; error?: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn("block space-y-1.5", className)}>
      <span className="text-[13px] font-medium text-foreground/80">{label}</span>
      {children}
      {error && <span className="block text-xs text-brand">{error}</span>}
    </label>
  );
}

export const Card = ({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) =>
  <div className={cn("glass rounded-card border border-border shadow-card", className)} {...p} />;

const tones = {
  neutral: "bg-subtle text-muted border border-border",
  brand: "bg-brand-soft text-brand",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
};
export const Badge = ({ tone = "neutral", className, ...p }: React.HTMLAttributes<HTMLSpanElement> & { tone?: keyof typeof tones }) =>
  <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium", tones[tone], className)} {...p} />;

export function PageHeader({ title, subtitle, actions, back }: { title: string; subtitle?: string; actions?: React.ReactNode; back?: { href: string; label: string } }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        {back && (
          <Link href={back.href} className="mb-2 -ml-1.5 inline-flex items-center gap-0.5 rounded-control px-1.5 py-1 text-sm text-muted transition-colors hover:bg-hover hover:text-foreground">
            <ChevronLeft size={16} aria-hidden="true" />{back.label}
          </Link>
        )}
        <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.025em]">{title}</h1>
        {subtitle && <p className="mt-1.5 max-w-prose text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-16 text-center">
      <p className="text-sm font-medium">{title}</p>
      {hint && <p className="max-w-sm text-sm text-muted">{hint}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export { Tabs } from "./tabs";

/** Campi secondari di un modulo: chiusi per creare in fretta, comunque inviati. */
export function MoreFields({ open, label = "Altri dettagli", children }: { open?: boolean; label?: string; children: React.ReactNode }) {
  return (
    <details open={open || undefined}>
      <summary className="cursor-pointer text-[13px] font-medium text-muted hover:text-foreground">{label}</summary>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">{children}</div>
    </details>
  );
}
