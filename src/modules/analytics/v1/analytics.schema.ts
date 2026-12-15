import { z } from 'zod';
import type { Period } from '../../../utils/ist-date.js';
import {
  PERIOD_ORDER_ERROR,
  periodInOrder,
  periodShape,
  SINGLE_PERIOD_ERROR,
  singlePeriod,
  toPeriod,
  type PeriodInput,
} from '../../../utils/period-query.js';
import { paymentMethodsSchema } from '../../transaction/v1/transaction.schema.js';

export const INTERVALS = ['hour', 'day', 'week', 'month'] as const;
export type Interval = (typeof INTERVALS)[number];

const intervalSchema = z.enum(INTERVALS, `Interval must be one of: ${INTERVALS.join(', ')}`).default('day');
const limitSchema = z.coerce.number().int().min(1).max(50).default(10);
const agentUuidSchema = z.uuid('Agent UUID must be a valid UUID').optional();
const adminUuidSchema = z.uuid('Admin UUID must be a valid UUID').optional();

const fullPeriod = ({ period }: { period: Partial<Period> }) => Boolean(period.from && period.to);
const FULL_PERIOD_ERROR = { message: 'Give both from and to', path: ['from'] };

const withPeriod = <O extends PeriodInput>(schema: z.ZodType<O>) =>
  schema
    .refine(singlePeriod, SINGLE_PERIOD_ERROR)
    .transform(toPeriod('last_30_days'))
    .refine(periodInOrder, PERIOD_ORDER_ERROR)
    .refine(fullPeriod, FULL_PERIOD_ERROR);

// Every chart covers a period (default: the last 30 days) and can be narrowed to some payment methods.
const baseShape = { ...periodShape, paymentMethod: paymentMethodsSchema };

const managedShape = { agentUuid: agentUuidSchema, adminUuid: adminUuidSchema };

export const ownAnalyticsQuerySchema = withPeriod(z.object(baseShape));
export const ownTimeseriesQuerySchema = withPeriod(z.object({ ...baseShape, interval: intervalSchema }));
export const analyticsQuerySchema = withPeriod(z.object({ ...baseShape, ...managedShape }));
export const timeseriesQuerySchema = withPeriod(z.object({ ...baseShape, ...managedShape, interval: intervalSchema }));
export const topQuerySchema = withPeriod(z.object({ ...baseShape, adminUuid: adminUuidSchema, limit: limitSchema }));

export const limitUsageQuerySchema = z.object({ adminUuid: adminUuidSchema, limit: limitSchema });

export type AnalyticsQuery = z.infer<typeof analyticsQuerySchema>;
export type TimeseriesQuery = z.infer<typeof timeseriesQuerySchema>;
export type TopQuery = z.infer<typeof topQuerySchema>;
export type LimitUsageQuery = z.infer<typeof limitUsageQuerySchema>;
