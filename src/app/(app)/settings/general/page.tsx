import { createClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth";
import { Card, PageHeader } from "@/components/ui";
import { SettingsTabs } from "@/components/settings-tabs";
import { FeeSettingsForm } from "@/components/fee-settings-form";
import { loadFeeSettings } from "@/lib/settings";
import { t } from "@/lib/i18n/it";

export const metadata = { title: t.settings.general };

export default async function GeneralSettings() {
  const me = await requirePermission("settings.view");
  const settings = await loadFeeSettings(await createClient());
  return (
    <>
      <PageHeader title={t.settings.title} />
      <SettingsTabs active="general" />
      <Card className="max-w-2xl p-5">
        <h2 className="text-sm font-semibold">Compenso marketing</h2>
        <p className="mb-4 mt-1 text-sm text-muted">Si applica in automatico agli incassi dei clienti arrivati da Meta o dai social (compresi Instagram DM e moduli Meta). Su ogni lead o cliente puoi forzare «Sì» o «No».</p>
        <FeeSettingsForm value={settings} canEdit={me.role === "owner"} />
      </Card>
    </>
  );
}
