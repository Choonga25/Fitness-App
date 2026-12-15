/**
 * The 17 main pages (PROJECT_SPEC.md §5), grouped into categories so the
 * navigation stays uncluttered. Used by the desktop sidebar, the mobile
 * bottom bar and its "More" sheet.
 */
import {
  Apple,
  BookOpen,
  CalendarDays,
  CalendarRange,
  Camera,
  ChartLine,
  Dumbbell,
  FileText,
  Footprints,
  HeartPulse,
  LayoutDashboard,
  Library,
  NotebookPen,
  Scale,
  Settings,
  ShoppingCart,
  Target,
  type LucideIcon,
} from "lucide-react";

export type Category = "neutral" | "nutrition" | "training" | "steps" | "cardio" | "body" | "medication";

export interface NavItem {
  title: string;
  href: string;
  icon: LucideIcon;
  category: Category;
  /** One line shown on the page header and in the "More" sheet. */
  description: string;
  /** Roadmap phase in which the page's features are built (DEVELOPMENT.md). */
  phase: number;
  /** Private pages the owner can hide from navigation and the dashboard (§21, §22). */
  sensitive?: boolean;
}

export interface NavGroup {
  title: string;
  items: NavItem[];
}

export const navGroups: NavGroup[] = [
  {
    title: "Today",
    items: [
      {
        title: "Dashboard",
        href: "/dashboard",
        icon: LayoutDashboard,
        category: "neutral",
        phase: 2,
        description: "Your day and week at a glance.",
      },
      {
        title: "Calendar",
        href: "/calendar",
        icon: CalendarDays,
        category: "neutral",
        phase: 6,
        description: "Workouts, meals, cardio and check-ins in one calendar.",
      },
    ],
  },
  {
    title: "Nutrition",
    items: [
      {
        title: "Nutrition",
        href: "/nutrition",
        icon: Apple,
        category: "nutrition",
        phase: 2,
        description: "Food diary, calories and macros.",
      },
      {
        title: "Meal Planner",
        href: "/meal-planner",
        icon: CalendarRange,
        category: "nutrition",
        phase: 5,
        description: "High-protein meal plans built around your targets.",
      },
      {
        title: "Recipe Library",
        href: "/recipes",
        icon: BookOpen,
        category: "nutrition",
        phase: 5,
        description: "Bodybuilding-friendly recipes with full nutrition.",
      },
      {
        title: "Shopping List",
        href: "/shopping-list",
        icon: ShoppingCart,
        category: "nutrition",
        phase: 5,
        description: "Shopping lists and grocery cost estimates.",
      },
    ],
  },
  {
    title: "Training",
    items: [
      {
        title: "Training",
        href: "/training",
        icon: Dumbbell,
        category: "training",
        phase: 3,
        description: "Programmes, weekly plan and workout logging.",
      },
      {
        title: "Exercise Library",
        href: "/exercises",
        icon: Library,
        category: "training",
        phase: 3,
        description: "Exercises with muscle diagrams.",
      },
      {
        title: "Cardio",
        href: "/cardio",
        icon: HeartPulse,
        category: "cardio",
        phase: 4,
        description: "Cardio sessions, goals and history.",
      },
      {
        title: "Steps",
        href: "/steps",
        icon: Footprints,
        category: "steps",
        phase: 4,
        description: "Daily steps and step goals.",
      },
    ],
  },
  {
    title: "Body",
    items: [
      {
        title: "Body Progress",
        href: "/body",
        icon: Scale,
        category: "body",
        phase: 4,
        description: "Body weight, body fat and measurements.",
      },
      {
        title: "Progress Photos",
        href: "/photos",
        icon: Camera,
        category: "body",
        phase: 4,
        description: "Private progress photos and comparisons.",
      },
      {
        title: "Injection Diary",
        href: "/diary",
        icon: NotebookPen,
        category: "medication",
        phase: 6,
        sensitive: true,
        description: "Private record of your clinician-approved schedule.",
      },
    ],
  },
  {
    title: "Insights",
    items: [
      {
        title: "Analytics",
        href: "/analytics",
        icon: ChartLine,
        category: "neutral",
        phase: 7,
        description: "Trends across nutrition, training and body progress.",
      },
      {
        title: "Goals & Calculators",
        href: "/goals",
        icon: Target,
        category: "neutral",
        phase: 2,
        description: "Goals, BMR and TDEE, calorie and macro targets.",
      },
      {
        title: "Coach Reports",
        href: "/reports",
        icon: FileText,
        category: "neutral",
        phase: 7,
        description: "PDF and CSV reports for your coach.",
      },
    ],
  },
  {
    title: "App",
    items: [
      {
        title: "Settings",
        href: "/settings",
        icon: Settings,
        category: "neutral",
        phase: 1,
        description: "Appearance, regional settings, privacy and security.",
      },
    ],
  },
];

export const allNavItems: NavItem[] = navGroups.flatMap((g) => g.items);

/** Bottom bar on mobile: four destinations plus "More". */
export const mobilePrimaryHrefs = ["/dashboard", "/nutrition", "/training", "/body"] as const;

export function findNavItem(pathname: string): NavItem | undefined {
  return allNavItems.find((item) => pathname === item.href || pathname.startsWith(item.href + "/"));
}

/** Removes pages the owner has hidden, e.g. the injection diary (§21). */
export function visibleGroups(hiddenHrefs: readonly string[]): NavGroup[] {
  return navGroups
    .map((g) => ({ ...g, items: g.items.filter((i) => !hiddenHrefs.includes(i.href)) }))
    .filter((g) => g.items.length > 0);
}

/** Tailwind classes for each category accent. Kept literal so Tailwind can see them. */
export const categoryStyles: Record<Category, { text: string; bg: string; soft: string }> = {
  neutral: { text: "text-foreground", bg: "bg-foreground", soft: "bg-muted" },
  nutrition: { text: "text-nutrition", bg: "bg-nutrition", soft: "bg-nutrition/12" },
  training: { text: "text-training", bg: "bg-training", soft: "bg-training/12" },
  steps: { text: "text-steps", bg: "bg-steps", soft: "bg-steps/12" },
  cardio: { text: "text-cardio", bg: "bg-cardio", soft: "bg-cardio/12" },
  body: { text: "text-body", bg: "bg-body", soft: "bg-body/12" },
  medication: { text: "text-medication", bg: "bg-medication", soft: "bg-medication/12" },
};
