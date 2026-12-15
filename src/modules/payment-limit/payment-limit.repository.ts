import { prisma } from '../../db/prisma.js';
import type { Prisma } from '../../generated/prisma/client.js';

const ADJUSTMENT_SELECT = {
  id: true,
  uuid: true,
  referenceNo: true,
  type: true,
  amount: true,
  remainingBefore: true,
  remainingAfter: true,
  totalAfter: true,
  note: true,
  createdAt: true,
  createdBy: { select: { username: true, role: true } },
} satisfies Prisma.PaymentLimitAdjustmentSelect;

export const paymentLimitRepository = {
  findBalance: (agentId: number) =>
    prisma.agentPaymentLimit.findUnique({
      where: { agentId },
      select: { totalAmount: true, usedAmount: true, remainingAmount: true, updatedAt: true },
    }),

  findAdjustment: (agentId: number, idempotencyKey: string) =>
    prisma.paymentLimitAdjustment.findUnique({
      where: { agentId_idempotencyKey: { agentId, idempotencyKey } },
      select: ADJUSTMENT_SELECT,
    }),

  // The insert trigger applies the change to the agent's account and fills in the before/after amounts.
  createAdjustment: (data: Prisma.PaymentLimitAdjustmentUncheckedCreateInput) =>
    prisma.paymentLimitAdjustment.create({ data, select: ADJUSTMENT_SELECT }),

  listAdjustments: (agentId: number, cursor: bigint | undefined, take: number) =>
    prisma.paymentLimitAdjustment.findMany({
      where: { agentId, ...(cursor && { id: { lt: cursor } }) },
      orderBy: { id: 'desc' },
      take,
      select: ADJUSTMENT_SELECT,
    }),
};
