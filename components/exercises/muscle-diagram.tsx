import type { ReactElement } from "react";
import { cn } from "@/lib/utils";

/**
 * Original front and back body diagrams (PROJECT_SPEC.md §13), drawn for
 * GetJacked. Each muscle shape has a region id; muscle_groups.diagram_region_ids
 * says which shapes belong to which group. Paired muscles are drawn once on
 * the viewer's left and mirrored, giving "<name>-left" and "<name>-right".
 */

type Shape = ReactElement;

const W = 160;

// Body outline, shared by both views.
const silhouette = (
  <g className="fill-muted stroke-border" strokeWidth={1}>
    <ellipse cx={80} cy={24} rx={14} ry={17} />
    <rect x={72} y={38} width={16} height={14} rx={4} />
    <path d="M48 56 Q80 47 112 56 L119 66 Q123 110 113 150 L111 178 Q80 188 49 178 L47 150 Q37 110 41 66 Z" />
    <path d="M50 172 Q80 188 110 172 L115 198 Q80 210 45 198 Z" />
    {[0, 1].map((side) => (
      <g key={side} transform={side ? `translate(${W},0) scale(-1,1)` : undefined}>
        <ellipse cx={37} cy={98} rx={10} ry={30} transform="rotate(8 37 98)" />
        <ellipse cx={30} cy={150} rx={8} ry={27} transform="rotate(6 30 150)" />
        <ellipse cx={26} cy={186} rx={6} ry={9} />
        <ellipse cx={64} cy={234} rx={17} ry={42} />
        <ellipse cx={62} cy={296} rx={11} ry={31} />
        <ellipse cx={60} cy={331} rx={9} ry={5} />
      </g>
    ))}
  </g>
);

// Paired shapes are drawn for the viewer's left side only.
const front: { paired: Record<string, Shape>; single: Record<string, Shape> } = {
  paired: {
    traps: <path d="M58 58 Q68 50 75 50 L75 57 Q66 58 58 58 Z" />,
    chest: <path d="M79 64 L79 92 Q66 97 54 89 Q49 75 57 65 Q68 60 79 64 Z" />,
    "front-delt": <path d="M42 62 Q48 55 57 60 Q56 72 49 81 Q42 78 40 70 Z" />,
    "side-delt": <path d="M36 66 Q38 59 42 60 L42 80 Q36 79 34 72 Z" />,
    biceps: <ellipse cx={37} cy={102} rx={7} ry={18} transform="rotate(8 37 102)" />,
    forearm: <ellipse cx={30} cy={150} rx={6.5} ry={22} transform="rotate(6 30 150)" />,
    obliques: <path d="M56 100 Q63 98 68 100 L68 160 Q60 158 54 150 Q51 124 56 100 Z" />,
    abductors: <ellipse cx={50} cy={200} rx={4.5} ry={12} />,
    quads: <ellipse cx={64} cy={238} rx={12} ry={32} />,
    adductors: <ellipse cx={75} cy={214} rx={4} ry={18} />,
    calves: <ellipse cx={57} cy={294} rx={5} ry={20} />,
  },
  single: {
    neck: <rect x={73} y={40} width={14} height={10} rx={3} />,
    abs: <rect x={70} y={98} width={20} height={62} rx={6} />,
  },
};

const back: typeof front = {
  paired: {
    traps: <path d="M78 50 L78 66 Q66 64 56 60 Q66 52 78 50 Z" />,
    "rear-delt": <path d="M42 62 Q48 55 57 60 Q56 72 49 81 Q42 78 40 70 Z" />,
    "side-delt": <path d="M36 66 Q38 59 42 60 L42 80 Q36 79 34 72 Z" />,
    triceps: <ellipse cx={37} cy={102} rx={7} ry={18} transform="rotate(8 37 102)" />,
    forearm: <ellipse cx={30} cy={150} rx={6.5} ry={22} transform="rotate(6 30 150)" />,
    lats: <path d="M54 78 Q64 80 70 92 L76 142 Q60 134 50 114 Q47 94 54 78 Z" />,
    glutes: <path d="M79 179 L79 205 Q66 211 55 201 Q51 187 59 179 Q69 174 79 179 Z" />,
    abductors: <ellipse cx={51} cy={184} rx={4} ry={10} />,
    hamstrings: <ellipse cx={64} cy={242} rx={11} ry={30} />,
    adductors: <ellipse cx={77} cy={222} rx={3.5} ry={16} />,
    calves: <ellipse cx={62} cy={292} rx={9} ry={22} />,
  },
  single: {
    neck: <rect x={73} y={40} width={14} height={10} rx={3} />,
    rhomboids: <path d="M80 64 L91 74 L80 104 L69 74 Z" />,
    erectors: <rect x={73} y={110} width={14} height={60} rx={5} />,
  },
};

type Role = "primary" | "secondary" | null;

function View({ shapes, roleOf, title }: { shapes: typeof front; roleOf: (regionId: string) => Role; title: string }) {
  const region = (id: string, shape: Shape, mirrored: boolean) => {
    const role = roleOf(id);
    return (
      <g
        key={id}
        data-region={id}
        data-role={role ?? "none"}
        transform={mirrored ? `translate(${W},0) scale(-1,1)` : undefined}
        className={cn(
          role === "primary" && "fill-training",
          role === "secondary" && "fill-training/40",
          !role && "fill-muted-foreground/15",
        )}
      >
        {shape}
      </g>
    );
  };
  return (
    <figure className="flex flex-col items-center gap-1">
      <svg viewBox="0 0 160 340" className="h-56 w-auto sm:h-64" aria-hidden>
        {silhouette}
        {Object.entries(shapes.single).map(([id, s]) => region(id, s, false))}
        {Object.entries(shapes.paired).flatMap(([name, s]) => [
          region(`${name}-left`, s, false),
          region(`${name}-right`, s, true),
        ])}
      </svg>
      <figcaption className="text-xs text-muted-foreground">{title}</figcaption>
    </figure>
  );
}

export interface DiagramMuscle {
  name: string;
  diagram_region_ids: string[];
}

/**
 * Front and back views with primary muscles in the training colour and
 * secondary ones lighter. The muscles are also given as text, so colour is
 * never the only way to tell.
 */
export function MuscleDiagram({
  primary,
  secondary,
  className,
}: {
  primary: DiagramMuscle[];
  secondary: DiagramMuscle[];
  className?: string;
}) {
  const primaryRegions = new Set(primary.flatMap((m) => m.diagram_region_ids));
  const secondaryRegions = new Set(secondary.flatMap((m) => m.diagram_region_ids));
  const roleOf = (id: string): Role =>
    primaryRegions.has(id) ? "primary" : secondaryRegions.has(id) ? "secondary" : null;
  const label = [
    `Primary: ${primary.map((m) => m.name).join(", ") || "none"}.`,
    secondary.length ? `Secondary: ${secondary.map((m) => m.name).join(", ")}.` : "",
  ]
    .join(" ")
    .trim();

  return (
    <div
      className={cn("space-y-3", className)}
      role="img"
      aria-label={`Muscle diagram. ${label}`}
      data-testid="muscle-diagram"
    >
      <div className="flex justify-center gap-6">
        <View shapes={front} roleOf={roleOf} title="Front" />
        <View shapes={back} roleOf={roleOf} title="Back" />
      </div>
      <div className="flex justify-center gap-4 text-xs text-muted-foreground" aria-hidden>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-training" /> Primary
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-training/40" /> Secondary
        </span>
      </div>
    </div>
  );
}

/** Every region id the diagrams draw, for checking the muscle group data. */
export const diagramRegionIds = [front, back].flatMap((v) => [
  ...Object.keys(v.single),
  ...Object.keys(v.paired).flatMap((n) => [`${n}-left`, `${n}-right`]),
]);
