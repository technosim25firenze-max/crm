import { Tabs } from "@/components/ui";
import { t } from "@/lib/i18n/it";

const TABS = ["general", "users", "pipelines", "categories", "integrations", "data"] as const;
export const SettingsTabs = ({ active }: { active: (typeof TABS)[number] }) => (
  <Tabs items={TABS.map((k) => ({ href: `/settings/${k}`, label: t.settings[k], active: active === k }))} />
);
