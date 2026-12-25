import { AppSidebar } from "@/components/app-shell/app-sidebar";
import { BottomNav } from "@/components/app-shell/bottom-nav";
import { MobileHeader } from "@/components/app-shell/mobile-header";
import { InAppReminders } from "@/components/medication/in-app-reminders";
import { PreferencesProvider } from "@/components/providers/preferences-provider";

/**
 * Signed-in app shell: collapsible sidebar on tablet and desktop, top bar and
 * bottom navigation on phones (§3). The proxy has already checked the session.
 */
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <PreferencesProvider>
      <div className="flex min-h-dvh">
        <AppSidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <MobileHeader />
          <main
            id="main"
            className="animate-page-enter mx-auto w-full max-w-6xl flex-1 px-4 pt-5 pb-28 md:px-8 md:pt-8 md:pb-12"
          >
            {children}
          </main>
        </div>
      </div>
      <BottomNav />
      <InAppReminders />
    </PreferencesProvider>
  );
}
