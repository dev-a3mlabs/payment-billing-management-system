// Dates in filters and charts are IST days. IST is UTC+05:30 all year, so a fixed offset is exact.
const IST_OFFSET_MS = 330 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export type Period = { from: Date; to: Date }; // to is exclusive

// "2026-12-14" → the moment that IST day starts.
export const istDayStart = (date: string) => new Date(Date.parse(`${date}T00:00:00+05:30`));

// The IST calendar date ("2026-12-14") of a moment.
export const istDateOf = (moment: Date) => new Date(moment.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);

// The IST date and time ("2026-12-14 18:05:09") of a moment.
export const istDateTimeOf = (moment: Date) =>
  new Date(moment.getTime() + IST_OFFSET_MS).toISOString().slice(0, 19).replace('T', ' ');

export const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

export const isValidDate = (date: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(`${date}T00:00:00Z`)) && addDays(date, 0) === date;

export const DATE_RANGES = ['today', 'yesterday', 'last_7_days', 'last_30_days', 'this_month', 'last_month'] as const;
export type DateRange = (typeof DATE_RANGES)[number];

// Whole IST days, from the start of the first day to the start of the day after the last.
export const resolveDateRange = (range: DateRange, now = new Date()): Period => {
  const today = istDateOf(now);
  const monthStart = `${today.slice(0, 8)}01`;
  const days = (first: string, afterLast: string) => ({ from: istDayStart(first), to: istDayStart(afterLast) });

  if (range === 'today') return days(today, addDays(today, 1));
  if (range === 'yesterday') return days(addDays(today, -1), today);
  if (range === 'last_7_days') return days(addDays(today, -6), addDays(today, 1));
  if (range === 'last_30_days') return days(addDays(today, -29), addDays(today, 1));
  if (range === 'this_month') return days(monthStart, addDays(today, 1));
  return days(`${addDays(monthStart, -1).slice(0, 8)}01`, monthStart);
};
