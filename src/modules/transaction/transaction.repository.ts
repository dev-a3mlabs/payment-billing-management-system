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

const EXPORT_SELECT = {
  id: true,
  referenceNo: true,
  amount: true,
  paymentMethod: true,
  status: true,
  remainingBefore: true,
  remainingAfter: true,
  note: true,
  createdAt: true,
  agent: { select: { username: true } },
  admin: { select: { username: true } },
} satisfies Prisma.TransactionSelect;

export const transactionRepository = {
  find: (agentId: number, idempotencyKey: string) =>
    prisma.transaction.findUnique({
      where: { agentId_idempotencyKey: { agentId, idempotencyKey } },
      select: TRANSACTION_SELECT,
    }),

  // The insert trigger checks and deducts the agent's remaining limit and fills in the before/after amounts.
  create: (data: Prisma.TransactionUncheckedCreateInput) => prisma.transaction.create({ data, select: TRANSACTION_SELECT }),

  // By payment time, then id so payments at the same moment keep a fixed order.
  findPage: (where: Prisma.TransactionWhereInput, page: number, pageSize: number, order: Prisma.SortOrder) =>
    prisma.transaction.findMany({
      where,
      orderBy: [{ createdAt: order }, { id: order }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: TRANSACTION_SELECT,
    }),

  // Export batches: each one continues after the last row's time and id, so every batch is as fast as the first.
  findBatch: (
    where: Prisma.TransactionWhereInput,
    after: { createdAt: Date; id: bigint } | undefined,
    take: number,
    order: Prisma.SortOrder,
  ) => {
    const past = order === 'desc' ? 'lt' : 'gt';
    return prisma.transaction.findMany({
      where: after
        ? {
            AND: [
              where,
              { OR: [{ createdAt: { [past]: after.createdAt } }, { createdAt: after.createdAt, id: { [past]: after.id } }] },
            ],
          }
        : where,
      orderBy: [{ createdAt: order }, { id: order }],
      take,
      select: EXPORT_SELECT,
    });
  },

  count: (where: Prisma.TransactionWhereInput) => prisma.transaction.count({ where }),
};
