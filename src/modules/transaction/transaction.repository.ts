import { prisma } from '../../db/prisma.js';
import type { Prisma } from '../../generated/prisma/client.js';

const TRANSACTION_SELECT = {
  id: true,
  uuid: true,
  referenceNo: true,
  amount: true,
  currency: true,
  paymentMethod: true,
  status: true,
  remainingBefore: true,
  remainingAfter: true,
  note: true,
  createdAt: true,
  agent: { select: { uuid: true, username: true } },
} satisfies Prisma.TransactionSelect;

export const transactionRepository = {
  find: (agentId: number, idempotencyKey: string) =>
    prisma.transaction.findUnique({
      where: { agentId_idempotencyKey: { agentId, idempotencyKey } },
      select: TRANSACTION_SELECT,
    }),

  // The insert trigger checks and deducts the agent's remaining limit and fills in the before/after amounts.
  create: (data: Prisma.TransactionUncheckedCreateInput) => prisma.transaction.create({ data, select: TRANSACTION_SELECT }),

  // Keyset paging on id: newest first (desc) or oldest first (asc).
  list: (where: Prisma.TransactionWhereInput, cursor: bigint | undefined, take: number, order: Prisma.SortOrder) =>
    prisma.transaction.findMany({
      where: { AND: [where, cursor ? { id: order === 'desc' ? { lt: cursor } : { gt: cursor } } : {}] },
      orderBy: { id: order },
      take,
      select: TRANSACTION_SELECT,
    }),
};
