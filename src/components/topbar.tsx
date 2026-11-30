import { GlobalSearch } from "@/components/global-search";
import { QuickAdd, type QuickAddData } from "@/components/quick-add";
import { signOut } from "@/lib/actions/auth";
import { t } from "@/lib/i18n/it";
import type { Role } from "@/lib/permissions";

export function Topbar({ name, role, quickAdd }: { name: string; role: Role; quickAdd: QuickAddData }) {
  return (
    <header className="glass sticky top-3 z-30 mx-3 mt-3 flex h-16 items-center justify-between gap-4 rounded-modal border border-border px-3 shadow-card md:mx-5">
      <div className="flex flex-1 items-center gap-3"><GlobalSearch /><QuickAdd {...quickAdd} /></div>
      <div className="flex items-center gap-3 text-sm">
        <div className="hidden text-right leading-tight sm:block">
          <p className="font-medium">{name}</p>
          <p className="text-xs text-muted">{t.roles[role]}</p>
        </div>
        <form action={signOut}><button className="rounded-control px-2.5 py-1.5 text-muted transition-colors hover:bg-hover hover:text-foreground">{t.common.signOut}</button></form>
      </div>
    </header>
  );
}
