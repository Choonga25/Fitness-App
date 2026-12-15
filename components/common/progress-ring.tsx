"use client";

import { cn } from "@/lib/utils";

/**
 * Circular progress indicator used across the dashboard (§3, §6).
 * Progress over 100% shows a full ring and is announced as the true value.
 * A missing value (null) is shown as missing rather than as zero (§23).
 */
export function ProgressRing({
  value,
  max,
  label,
  size = 120,
  thickness = 12,
  colorClassName = "text-foreground",
  children,
}: {
  value: number | null;
  max: number;
  label: string;
  size?: number;
  thickness?: number;
  colorClassName?: string;
  children?: React.ReactNode;
}) {
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  const ratio = value === null || max <= 0 ? 0 : Math.min(Math.max(value / max, 0), 1);
  const percent = value === null || max <= 0 ? null : Math.round((value / max) * 100);

  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value ?? undefined}
      aria-valuetext={percent === null ? "No data" : `${percent}%`}
      className="relative inline-grid place-items-center"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={thickness}
          className={cn("stroke-current opacity-15", colorClassName)}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={thickness}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - ratio)}
          className={cn("stroke-current transition-[stroke-dashoffset] duration-700 ease-out", colorClassName)}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}
