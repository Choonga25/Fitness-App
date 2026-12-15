import Image from "next/image";
import { appConfig } from "@/config/app.config";
import { cn } from "@/lib/utils";

export function Brand({ collapsed = false, className }: { collapsed?: boolean; className?: string }) {
  return (
    <span className={cn("flex items-center gap-2.5 font-semibold tracking-tight", className)}>
      <Image src={appConfig.logo} alt="" width={28} height={28} className="size-7 shrink-0" priority />
      <span className={cn("text-[1.05rem]", collapsed && "sr-only")}>{appConfig.name}</span>
    </span>
  );
}
