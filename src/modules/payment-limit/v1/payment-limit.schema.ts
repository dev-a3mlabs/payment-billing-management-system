import { z } from 'zod';
import { PaymentLimitAdjustmentType } from '../../../generated/prisma/enums.js';
import { amountSchema, idempotencyKeySchema } from '../../../utils/money.js';

export const noteSchema = z
  .string()
  .trim()
  .max(255, 'Note must be at most 255 characters')
  .optional()
  .transform((note) => note || undefined);

export const adjustPaymentLimitSchema = z.object({
  type: z.enum(PaymentLimitAdjustmentType, `Type must be one of: ${Object.values(PaymentLimitAdjustmentType).join(', ')}`),
  amount: amountSchema,
  note: noteSchema,
  idempotencyKey: idempotencyKeySchema,
});

export type AdjustPaymentLimitInput = z.infer<typeof adjustPaymentLimitSchema>;
