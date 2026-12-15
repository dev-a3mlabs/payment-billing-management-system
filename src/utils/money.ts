import { z } from 'zod';
import type { Prisma } from '../generated/prisma/client.js';

const MAX_AMOUNT = 1_000_000_000;

// Money always travels as a string with 2 decimals, so JavaScript never rounds it.
export const toMoney = (value: Prisma.Decimal) => value.toFixed(2);

export const amountSchema = z
  .union([z.string(), z.number()], 'Amount is required')
  .transform(String)
  .pipe(
    z
      .string()
      .trim()
      .regex(/^\d{1,10}(\.\d{1,2})?$/, 'Amount must be a number with at most 2 decimal places')
      .refine((value) => Number(value) > 0, 'Amount must be greater than 0')
      .refine((value) => Number(value) <= MAX_AMOUNT, 'Amount must be at most 1000000000'),
  );

// Sent by the client, unique per request; a retried request with the same key is not applied twice.
export const idempotencyKeySchema = z
  .string('Idempotency key is required')
  .trim()
  .regex(/^[\w-]{16,64}$/, 'Idempotency key must be 16-64 letters, digits, _ or -');
