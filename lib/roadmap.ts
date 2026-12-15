/**
 * What each page will contain, from PROJECT_SPEC.md, shown on pages whose
 * features are still to be built so nothing looks like a working button
 * before it is (§1 "avoid non-functional placeholder buttons").
 */
export const plannedFeatures: Record<string, { spec: string; features: string[] }> = {
  "/dashboard": {
    spec: "§6",
    features: [
      "Calories and macros consumed and remaining, with progress rings",
      "Steps, cardio and today's workout",
      "Latest and 7-day average body weight",
      "Quick actions for food, workouts, cardio, steps, weight and photos",
      "Cards you can rearrange or hide, and a privacy mode",
    ],
  },
  "/calendar": {
    spec: "§22",
    features: [
      "Day, week and month views",
      "Workouts, rest days, planned meals, cardio, measurements and photo check-ins",
      "Colour-coded categories with filters, and private categories you can hide",
      "Calendar export",
    ],
  },
  "/nutrition": {
    spec: "§7",
    features: [
      "Food diary by meal, with custom meal categories",
      "Search Open Food Facts and USDA, with Australian products first",
      "Barcode scanning with the camera or by typing the number",
      "Custom foods, nutrition labels, favourites, recents and saved meals",
      "Copy meals from previous days and review daily, weekly and monthly history",
    ],
  },
  "/meal-planner": {
    spec: "§9",
    features: [
      "Plans for 1, 3, 5 or 7 days or a custom range, built to your calories and macros",
      "Variety mode, meal-prep mode, or a mix of both",
      "Lock, regenerate or swap individual meals and ingredients",
      "Clear totals, with an explanation when targets can't be met exactly",
      "Log planned meals straight into your food diary",
    ],
  },
  "/recipes": {
    spec: "§10",
    features: [
      "At least 50 high-protein starter recipes",
      "Nutrition calculated from documented ingredient data",
      "Prep and cook times, equipment, storage, reheating and substitutions",
      "Create, edit, favourite, search and filter recipes",
    ],
  },
  "/shopping-list": {
    spec: "§11",
    features: [
      "Shopping lists built from meal plans, with repeated ingredients combined",
      "Grouped by aisle category, with tick-off, custom items and quantities",
      "Clearly labelled cost estimates for Coles, Woolworths and Aldi",
      "Export, print and links to supermarket search pages",
    ],
  },
  "/training": {
    spec: "§12, §14, §15",
    features: [
      "Programmes such as push/pull/legs, upper/lower, full body or your own split",
      "Weekly plan with workouts on each day and rest days",
      "Live workout logging with previous-session numbers and a rest timer",
      "Automatic draft saving so an interrupted workout can be resumed",
      "Progressive overload charts, estimated 1RM and personal records",
    ],
  },
  "/exercises": {
    spec: "§13",
    features: [
      "Searchable exercises for every major muscle group",
      "Equipment filters",
      "Original muscle diagrams highlighting primary and secondary muscles",
      "Custom exercises",
    ],
  },
  "/cardio": {
    spec: "§16",
    features: [
      "Incline walking, running, cycling, rowing, swimming and more",
      "Duration, distance, speed, incline, resistance and heart rate",
      "Daily and weekly cardio goals with history charts",
      "Estimated and measured calories kept separate",
    ],
  },
  "/steps": {
    spec: "§17",
    features: [
      "Manual step entry and a daily step goal ring",
      "Weekly and monthly averages and goal completion",
      "Step goals that change over time without rewriting history",
    ],
  },
  "/body": {
    spec: "§19",
    features: [
      "Body weight, body fat and tape measurements, with left and right sides",
      "7-day average weight and weekly and monthly changes",
      "Estimated lean and fat mass, clearly labelled as estimates",
      "Interactive charts with selectable date ranges",
    ],
  },
  "/photos": {
    spec: "§20",
    features: [
      "Front, side and back photos stored privately",
      "Side-by-side and before-and-after comparisons",
      "Location data removed and images compressed before upload",
    ],
  },
  "/diary": {
    spec: "§21",
    features: [
      "Record-keeping for a schedule you enter from your clinician",
      "Scheduled, completed, missed, skipped and rescheduled entries",
      "Weekly totals from completed entries only, and injection site history",
      "Discreet reminders, hidden from the dashboard and reports unless you choose",
    ],
  },
  "/analytics": {
    spec: "§23",
    features: [
      "Trends for weight, nutrition, steps, cardio and training",
      "Time ranges from 7 days to all time",
      "Weekly check-in comparing this week with last week",
      "Missing data shown as missing, never as zero",
    ],
  },
  "/goals": {
    spec: "§8, §25",
    features: [
      "BMR and TDEE calculator (Mifflin-St Jeor, or Katch-McArdle with body fat)",
      "Calorie and macro targets you can override, with dated history",
      "Weight, body fat, step, cardio and workout goals",
      "Warnings for unsafe calorie targets",
    ],
  },
  "/reports": {
    spec: "§24",
    features: [
      "Weekly, fortnightly, monthly or custom reports for your coach",
      "PDF reports with charts and summaries",
      "CSV exports that open in Excel and Google Sheets",
      "Private information only included when you choose it",
    ],
  },
};
