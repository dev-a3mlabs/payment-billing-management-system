import { prisma } from '../../db/prisma.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { Role } from '../../generated/prisma/enums.js';

type StatWhere = Prisma.TransactionHourlyStatWhereInput;

// Charts read the hourly totals kept by the transactions insert trigger, never the transactions themselves.
const SUMS = { transactionCount: true, totalAmount: true } as const;

export const analyticsRepository = {
  // Deleted admins included, so their past payments still count.
  adminIdsOf: (superAdminId: number) =>
    prisma.user.findMany({ where: { parentId: superAdminId, role: Role.admin }, select: { id: true } }),

  byStatus: (where: StatWhere) => prisma.transactionHourlyStat.groupBy({ by: ['status'], where, _sum: SUMS }),

  byHour: (where: StatWhere) =>
    prisma.transactionHourlyStat.groupBy({ by: ['hourStart', 'status'], where, _sum: SUMS }),

  byDate: (where: StatWhere) => prisma.transactionHourlyStat.groupBy({ by: ['istDate', 'status'], where, _sum: SUMS }),

  byMethod: (where: StatWhere) =>
    prisma.transactionHourlyStat.groupBy({ by: ['paymentMethod'], where, _sum: SUMS }),

  byDayAndHour: (where: StatWhere) =>
    prisma.transactionHourlyStat.groupBy({ by: ['istDayOfWeek', 'istHour'], where, _sum: SUMS }),

  topAgents: (where: StatWhere, take: number) =>
    prisma.transactionHourlyStat.groupBy({
      by: ['agentId'],
      where,
      _sum: SUMS,
      orderBy: [{ _sum: { totalAmount: 'desc' } }, { agentId: 'asc' }],
      take,
    }),

  topAdmins: (where: StatWhere, take: number) =>
    prisma.transactionHourlyStat.groupBy({
      by: ['adminId'],
      where,
      _sum: SUMS,
      orderBy: [{ _sum: { totalAmount: 'desc' } }, { adminId: 'asc' }],
      take,
    }),

  findUsers: (ids: number[]) =>
    prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, uuid: true, username: true } }),

  // Agents closest to running out first.
  limitUsage: (where: Prisma.AgentPaymentLimitWhereInput, take: number) =>
    prisma.agentPaymentLimit.findMany({
      where,
      orderBy: [{ remainingAmount: 'asc' }, { agentId: 'asc' }],
      take,
      select: {
        totalAmount: true,
        usedAmount: true,
        remainingAmount: true,
        updatedAt: true,
        agent: { select: { uuid: true, username: true } },
      },
    }),
};
