import { z } from 'zod';
import { addDays, DATE_RANGES, istDayStart, isValidDate, resolveDateRange, type DateRange, type Period } from './ist-date.js';

const dateTimeSchema = (label: string) =>
  z
    .string()
    .trim()
    .refine(
      (value) => isValidDate(value) || (value.includes('T') && !Number.isNaN(Date.parse(value))),
      `${label} must be a date (YYYY-MM-DD) or a date-time (ISO 8601)`,
    );

// Add to a query schema with z.object({ ...periodShape, ... }), then .refine(...singlePeriod).transform(toPeriod()).
export const periodShape = {
  range: z.enum(DATE_RANGES, `Range must be one of: ${DATE_RANGES.join(', ')}`).optional(),
  date: z.string().trim().refine(isValidDate, 'Date must be a date (YYYY-MM-DD)').optional(),
  from: dateTimeSchema('From').optional(),
  to: dateTimeSchema('To').optional(),
};

// Lists can also show every payment; charts always need a bounded period.
export const ALL_TIME = 'all_time';
const LIST_RANGES = [...DATE_RANGES, ALL_TIME] as const;
export const listPeriodShape = {
  ...periodShape,
  range: z.enum(LIST_RANGES, `Range must be one of: ${LIST_RANGES.join(', ')}`).optional(),
};

export type PeriodInput = { range?: DateRange | typeof ALL_TIME; date?: string; from?: string; to?: string };

export const singlePeriod = ({ range, date, from, to }: PeriodInput) => [range, date, from ?? to].filter(Boolean).length <= 1;
export const SINGLE_PERIOD_ERROR = { message: 'Use only one of: range, date, or from/to', path: ['range'] };

// A plain date in from/to means the whole IST day: from its start, to the end of the to day.
const resolvePeriod = ({ range, date, from, to }: PeriodInput, defaultRange?: DateRange): Partial<Period> => {
  if (range === ALL_TIME) return {};
  if (range) return resolveDateRange(range);
  if (date) return { from: istDayStart(date), to: istDayStart(addDays(date, 1)) };
  if (from || to) {
    return {
      from: from ? (isValidDate(from) ? istDayStart(from) : new Date(from)) : undefined,
      to: to ? (isValidDate(to) ? istDayStart(addDays(to, 1)) : new Date(Date.parse(to) + 1)) : undefined,
    };
  }
  return defaultRange ? resolveDateRange(defaultRange) : {};
};

// Replaces range / date / from / to with one `period`.
export const toPeriod =
  (defaultRange?: DateRange) =>
  <Q extends PeriodInput>({ range, date, from, to, ...rest }: Q) => ({
    ...rest,
    period: resolvePeriod({ range, date, from, to }, defaultRange),
  });

export const periodInOrder = ({ period }: { period: Partial<Period> }) => !period.from || !period.to || period.from < period.to;
export const PERIOD_ORDER_ERROR = { message: 'From must be before to', path: ['from'] };
