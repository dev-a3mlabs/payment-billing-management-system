import { z } from 'zod';
import { PaymentMethod, TransactionStatus } from '../../../generated/prisma/enums.js';
import { amountSchema, idempotencyKeySchema } from '../../../utils/money.js';
import { listPeriodShape, PERIOD_ORDER_ERROR, periodInOrder, SINGLE_PERIOD_ERROR, singlePeriod, toPeriod } from '../../../utils/period-query.js';
import { noteSchema } from '../../payment-limit/v1/payment-limit.schema.js';

const PAYMENT_METHODS = Object.values(PaymentMethod);
const STATUSES = Object.values(TransactionStatus);
export const DAYS_OF_WEEK = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

const paymentMethodSchema = z.enum(PaymentMethod, `Payment method must be one of: ${PAYMENT_METHODS.join(', ')}`);
const statusSchema = z.enum(TransactionStatus, `Status must be one of: ${STATUSES.join(', ')}`);

// "upi,cash" or ?paymentMethod=upi&paymentMethod=cash.
const listOf = <T extends string>(values: readonly T[], label: string) =>
  z
    .union([z.string(), z.array(z.string())])
    .transform((value) =>
      (Array.isArray(value) ? value.join(',') : value)
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean),
    )
    .pipe(
      z
        .array(z.enum(values as [T, ...T[]], `${label} must be one or more of: ${values.join(', ')}`))
        .min(1, `${label} is empty`),
    );

const hourSchema = (label: string) =>
  z.coerce.number(`${label} must be an hour from 0 to 23`).int().min(0).max(23, `${label} must be an hour from 0 to 23`);

export const paymentMethodsSchema = listOf(PAYMENT_METHODS, 'Payment method').optional();

const filterShape = {
  page: z.coerce.number('Page must be a number').int().min(1, 'Page must be 1 or more').default(1),
  status: listOf(STATUSES, 'Status').optional(),
  paymentMethod: paymentMethodsSchema,
  minAmount: amountSchema.optional(),
  maxAmount: amountSchema.optional(),
  // IST hours; hourFrom 22 and hourTo 2 means 10 pm to 2:59 am.
  hourFrom: hourSchema('Hour from').optional(),
  hourTo: hourSchema('Hour to').optional(),
  dayOfWeek: listOf(DAYS_OF_WEEK, 'Day of week').optional(),
  referenceNo: z.string().trim().max(24, 'Reference number is too long').optional(),
  sort: z.enum(['newest', 'oldest'], 'Sort must be newest or oldest').default('newest'),
};

const amountRangeIsValid = ({ minAmount, maxAmount }: { minAmount?: string; maxAmount?: string }) =>
  !minAmount || !maxAmount || Number(minAmount) <= Number(maxAmount);
const AMOUNT_RANGE_ERROR = { message: 'Min amount must not be more than max amount', path: ['minAmount'] };

export const ownTransactionQuerySchema = z
  .object({ ...listPeriodShape, ...filterShape })
  .refine(singlePeriod, SINGLE_PERIOD_ERROR)
  .refine(amountRangeIsValid, AMOUNT_RANGE_ERROR)
  .transform(toPeriod('last_30_days'))
  .refine(periodInOrder, PERIOD_ORDER_ERROR);

export const transactionQuerySchema = z
  .object({
    ...listPeriodShape,
    ...filterShape,
    agentUuid: z.uuid('Agent UUID must be a valid UUID').optional(),
    adminUuid: z.uuid('Admin UUID must be a valid UUID').optional(),
  })
  .refine(singlePeriod, SINGLE_PERIOD_ERROR)
  .refine(amountRangeIsValid, AMOUNT_RANGE_ERROR)
  .transform(toPeriod('last_30_days'))
  .refine(periodInOrder, PERIOD_ORDER_ERROR);

export const createTransactionSchema = z.object({
  amount: amountSchema,
  paymentMethod: paymentMethodSchema,
  note: noteSchema,
  idempotencyKey: idempotencyKeySchema,
});

// The open test API: the agent is chosen in the body, and failed or pending can be simulated.
export const createPublicTransactionSchema = z.object({
  agentUuid: z.uuid('Agent UUID must be a valid UUID'),
  amount: amountSchema,
  paymentMethod: paymentMethodSchema,
  status: statusSchema.default(TransactionStatus.success),
  note: noteSchema,
  idempotencyKey: idempotencyKeySchema.optional(),
});

export type CreateTransactionInput = z.infer<typeof createTransactionSchema>;
export type CreatePublicTransactionInput = z.infer<typeof createPublicTransactionSchema>;
export type OwnTransactionQuery = z.infer<typeof ownTransactionQuerySchema>;
export type TransactionQuery = z.infer<typeof transactionQuerySchema>;
