"use client";
import { useRouter } from "next/navigation";
import { useNav } from "@/components/nav-provider";
import { Select } from "@/components/ui";
import { SOURCE_CHOICES } from "@/lib/sources";

/** Filtro per origine del cliente: al cambio ricarica la pagina mantenendo scheda e periodo. */
export function OriginSelect({ current, keep }: { current: string; keep: Record<string, string> }) {
  const router = useRouter();
  const nav = useNav();
  return (
    <Select aria-label="Origine" value={nav?.target ? new URL(nav.target, "http://x").searchParams.get("origin") ?? "" : current} className="w-60"
      onChange={(e) => { const href = `/finance?${new URLSearchParams({ ...keep, ...(e.target.value ? { origin: e.target.value } : {}) })}`; if (nav) nav.go(href); else router.push(href); }}>
      <option value="">Tutte le origini</option>
      <option value="meta">Meta (tutto)</option>
      {SOURCE_CHOICES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
    </Select>
  );
}
