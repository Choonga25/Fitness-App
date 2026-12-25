import type { Metadata } from "next";
import { PageHeader } from "@/components/app-shell/page-header";
import { AccountSection } from "@/components/settings/account-section";
import { AppearanceSection } from "@/components/settings/appearance-section";
import { NotificationsSection } from "@/components/settings/notifications-section";
import { PrivacySection } from "@/components/settings/privacy-section";
import { RegionalSection } from "@/components/settings/regional-section";
import { SecuritySection } from "@/components/settings/security-section";
import { findNavItem } from "@/lib/navigation";

const item = findNavItem("/settings")!;

export const metadata: Metadata = { title: item.title };

export default function SettingsPage() {
  return (
    <>
      <PageHeader item={item} />
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-5">
          <AppearanceSection />
          <RegionalSection />
        </div>
        <div className="space-y-5">
          <PrivacySection />
          <NotificationsSection />
          <SecuritySection />
          <AccountSection />
        </div>
      </div>
    </>
  );
}
