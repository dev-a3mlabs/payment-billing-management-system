import { Prisma } from '../generated/prisma/client.js';

// Messages raised with SIGNAL by the payment triggers (migration 20261214113653_add_payment_limits_and_transactions).
export const DB_SIGNALS = {
  paymentLimitExceeded: 'PAYMENT_LIMIT_EXCEEDED',
  paymentLimitReduceExceeded: 'PAYMENT_LIMIT_REDUCE_EXCEEDED',
} as const;

type DriverErrorMeta = { driverAdapterError?: { cause?: { originalMessage?: string } } };

export const isDbSignal = (err: unknown, signal: string) =>
  err instanceof Prisma.PrismaClientKnownRequestError &&
  (err.meta as DriverErrorMeta | undefined)?.driverAdapterError?.cause?.originalMessage === signal;

export const isUniqueViolation = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
