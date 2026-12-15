import { Brand } from "@/components/app-shell/brand";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="pt-safe pb-safe flex min-h-dvh flex-col items-center justify-center bg-gradient-to-b from-background to-muted/60 px-4 py-10">
      <div className="mb-8">
        <Brand className="text-lg" />
      </div>
      <main className="animate-page-enter w-full max-w-sm">{children}</main>
    </div>
  );
}
