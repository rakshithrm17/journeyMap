export const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export type MonthName = (typeof MONTHS)[number];

export const RECAP_COLORS: readonly string[] = [
  '#2563eb', // Royal Blue
  '#ef4444', // Coral Red
  '#16a34a', // Emerald
  '#f59e0b', // Amber
  '#8b5cf6', // Violet
  '#06b6d4', // Cyan
  '#ec4899', // Rose
  '#14b8a6', // Teal
];

export function pickRecapColor(index: number): string {
  return RECAP_COLORS[Math.abs(index) % RECAP_COLORS.length];
}
