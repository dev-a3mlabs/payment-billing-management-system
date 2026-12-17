import { randomUUID } from 'node:crypto';
import { ACTIVITY_ACTIONS } from '../../config/activity-actions.js';
import { ERROR_CODES } from '../../config/error-codes.js';
import { DB_SIGNALS, isDbSignal, isUniqueViolation } from '../../db/db-signal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { ActivityStatus, Role, TransactionStatus, UserStatus, type PaymentMethod } from '../../generated/prisma/enums.js';
import type { AuthUser } from '../../middlewares/auth.middleware.js';
import { ApiError } from '../../utils/ApiError.js';
import { csvLine } from '../../utils/csv.js';
import { istDateTimeOf } from '../../utils/ist-date.js';
import { toMoney } from '../../utils/money.js';
import { createReferenceNo } from '../../utils/reference.js';
import type { ClientInfo } from '../../utils/request.js';
import { activityLogService } from '../activity-log/activity-log.service.js';
import { viewerScope, type ReportScope } from '../login-report/report-scope.js';
import { IDEMPOTENCY_CONFLICT, paymentLimitService } from '../payment-limit/payment-limit.service.js';
import { userRepository } from '../user/user.repository.js';
import { userService } from '../user/user.service.js';
import { transactionRepository } from './transaction.repository.js';
import {
  DAYS_OF_WEEK,
  type CreatePublicTransactionInput,
  type CreateTransactionInput,
  type OwnTransactionQuery,
  type TransactionQuery,
} from './v1/transaction.schema.js';

type Transaction = NonNullable<Awaited<ReturnType<typeof transactionRepository.find>>>;
type PaymentInput = {
  amount: string;
  paymentMethod: PaymentMethod;
  status: TransactionStatus;
  note?: string;
  idempotencyKey: string;
};

const PAGE_SIZE = 10;
const EXPORT_BATCH_SIZE = 5000;
// Excel opens at most 1,048,576 rows.
const MAX_EXPORT_ROWS = 1_000_000;
const MAX_RUNNING_EXPORTS = 2;
const PAYMENT_LIMIT_REACHED = 'Payment limit reached';

const toResponse = ({ id: _id, amount, remainingBefore, remainingAfter, ...rest }: Transaction) => ({
  ...rest,
  amount: toMoney(amount),
  remainingBefore: toMoney(remainingBefore),
  remainingAfter: toMoney(remainingAfter),
});

// Filters on the copied admin_id, so an admin's list never needs a join.
export const transactionScopeWhere = (scope: ReportScope): Prisma.TransactionWhereInput => {
  if (scope.kind === 'self') return { agentId: scope.userId };
  if (scope.kind === 'agentsOf') return { adminId: scope.adminId };
  if (scope.kind === 'treeOf') return { admin: { is: { parentId: scope.superAdminId } } };
  return {};
};

// hourFrom 22 with hourTo 2 wraps past midnight.
const hourWhere = (from = 0, to = 23): Prisma.TransactionWhereInput =>
  from <= to ? { istHour: { gte: from, lte: to } } : { OR: [{ istHour: { gte: from } }, { istHour: { lte: to } }] };

const filterWhere = (query: OwnTransactionQuery): Prisma.TransactionWhereInput[] => {
  const { status, paymentMethod, minAmount, maxAmount, period, hourFrom, hourTo, dayOfWeek, referenceNo } = query;
  return [
    status ? { status: { in: status } } : {},
    paymentMethod ? { paymentMethod: { in: paymentMethod } } : {},
    minAmount || maxAmount ? { amount: { gte: minAmount, lte: maxAmount } } : {},
    period.from || period.to ? { createdAt: { gte: period.from, lt: period.to } } : {},
    hourFrom !== undefined || hourTo !== undefined ? hourWhere(hourFrom, hourTo) : {},
    dayOfWeek ? { istDayOfWeek: { in: dayOfWeek.map((day) => DAYS_OF_WEEK.indexOf(day)) } } : {},
    referenceNo ? { referenceNo } : {},
  ];
};

const list = async (scope: Prisma.TransactionWhereInput, query: OwnTransactionQuery) => {
  const where = { AND: [scope, ...filterWhere(query)] };
  const [rows, total] = await Promise.all([
    transactionRepository.findPage(where, query.page, PAGE_SIZE, query.sort === 'oldest' ? 'asc' : 'desc'),
    transactionRepository.count(where),
  ]);

  return {
    items: rows.map(toResponse),
    pagination: {
      page: query.page,
      pageSize: PAGE_SIZE,
      totalItems: total,
      totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    },
  };
};

// The agent's own payments, or a managed agent's / admin's (checked against the viewer), or the viewer's whole scope.
const managedScope = async (viewer: AuthUser, agentUuid?: string, adminUuid?: string): Promise<Prisma.TransactionWhereInput> => {
  const agent = agentUuid ? await userService.findManagedAgent(agentUuid, viewer) : undefined;
  const admin = adminUuid ? await userService.findManagedAdmin(adminUuid, viewer) : undefined;
  if (agent && admin && agent.adminId !== admin.id) throw ApiError.notFound('Agent not found');

  // Both are already checked against the viewer, so only the narrowest one is needed;
  // adding the viewer's scope too makes MySQL pick a much slower index.
  return agent ? { agentId: agent.id } : admin ? { adminId: admin.id } : transactionScopeWhere(viewerScope(viewer));
};

type ExportRow = Awaited<ReturnType<typeof transactionRepository.findBatch>>[number];
type ExportColumn = [header: string, cell: (row: ExportRow) => string | null];

const EXPORT_COLUMNS: ExportColumn[] = [
  ['Reference No', (row) => row.referenceNo],
  ['Date & Time (IST)', (row) => istDateTimeOf(row.createdAt)],
  ['Agent', (row) => row.agent.username],
  ['Admin', (row) => row.admin.username],
  ['Amount', (row) => toMoney(row.amount)],
  ['Payment Method', (row) => row.paymentMethod],
  ['Status', (row) => row.status],
  ['Remaining Before', (row) => toMoney(row.remainingBefore)],
  ['Remaining After', (row) => toMoney(row.remainingAfter)],
  ['Note', (row) => row.note],
];

// An agent's file has no Agent or Admin column, an admin's no Admin column.
const exportColumns = (role: Role) =>
  EXPORT_COLUMNS.filter(
    ([header]) => (header !== 'Agent' || role !== Role.agent) && (header !== 'Admin' || (role !== Role.agent && role !== Role.admin)),
  );

// Fetches the next batch while the current one is being sent. The BOM makes Excel read the file as UTF-8.
async function* exportLines(where: Prisma.TransactionWhereInput, order: Prisma.SortOrder, columns: ExportColumn[]) {
  yield '﻿' + csvLine(columns.map(([header]) => header));

  let batch = await transactionRepository.findBatch(where, undefined, EXPORT_BATCH_SIZE, order);
  while (batch.length > 0) {
    const last = batch[batch.length - 1];
    const next = batch.length === EXPORT_BATCH_SIZE ? transactionRepository.findBatch(where, last, EXPORT_BATCH_SIZE, order) : undefined;
    // Marks a failure as handled if the download is cancelled before this batch is used.
    next?.catch(() => undefined);

    yield batch.map((row) => csvLine(columns.map(([, cell]) => cell(row)))).join('');
    batch = next ? await next : [];
  }
}

const exportingUsers = new Set<number>();

// The same key with the same details returns the first payment; with other details it's refused.
const findReplay = async (agentId: number, input: PaymentInput) => {
  const existing = await transactionRepository.find(agentId, input.idempotencyKey);
  if (
    existing &&
    (!existing.amount.equals(input.amount) ||
      existing.paymentMethod !== input.paymentMethod ||
      existing.status !== input.status ||
      existing.note !== (input.note ?? null))
  ) {
    throw ApiError.conflict(IDEMPOTENCY_CONFLICT);
  }
  return existing;
};

// A successful payment is rejected by the DB trigger when the amount is more than the agent's remaining
// limit, and otherwise deducted with the account locked. Failed and pending payments deduct nothing.
const recordPayment = async (
  agent: { id: number; adminId: number },
  input: PaymentInput,
  client: ClientInfo,
) => {
  let transaction = await findReplay(agent.id, input);
  if (!transaction) {
    try {
      transaction = await transactionRepository.create({
        referenceNo: createReferenceNo('TXN'),
        idempotencyKey: input.idempotencyKey,
        agentId: agent.id,
        adminId: agent.adminId,
        amount: input.amount,
        paymentMethod: input.paymentMethod,
        status: input.status,
        note: input.note,
        ipAddress: client.ipAddress,
        userAgent: client.userAgent,
      });
    } catch (err) {
      if (isDbSignal(err, DB_SIGNALS.paymentLimitExceeded)) {
        throw ApiError.unprocessable(PAYMENT_LIMIT_REACHED, ERROR_CODES.PAYMENT_LIMIT_EXCEEDED);
      }
      // The same request sent twice at the same moment: the second one returns the first.
      transaction = isUniqueViolation(err) ? await findReplay(agent.id, input) : null;
      if (!transaction) throw err;
    }
  }

  return { transaction: toResponse(transaction), balance: await paymentLimitService.getBalance(agent.id) };
};

export const transactionService = {
  // Dummy payment from the agent panel: always successful.
  create: async (input: CreateTransactionInput, agent: AuthUser, client: ClientInfo) => {
    const { parentId } = await userRepository.findAccount(agent.id);
    if (!parentId) {
      throw ApiError.unprocessable(PAYMENT_LIMIT_REACHED, ERROR_CODES.PAYMENT_LIMIT_EXCEEDED);
    }
    return recordPayment({ id: agent.id, adminId: parentId }, { ...input, status: TransactionStatus.success }, client);
  },

  // The open test API (only when DUMMY_PAYMENT_API_ENABLED is on).
  createPublic: async ({ agentUuid, idempotencyKey, ...input }: CreatePublicTransactionInput, client: ClientInfo) => {
    const agent = await userRepository.findByUuid(agentUuid);
    if (!agent || agent.role !== Role.agent || agent.status !== UserStatus.active || !agent.parentId) {
      throw ApiError.badRequest('Payment could not be processed');
    }
    return recordPayment(
      { id: agent.id, adminId: agent.parentId },
      { ...input, idempotencyKey: idempotencyKey ?? randomUUID() },
      client,
    );
  },

  listOwn: (agent: AuthUser, query: OwnTransactionQuery) => list(transactionScopeWhere(viewerScope(agent)), query),

  // Admins see their own agents, super admins their tree, the main super admin everyone.
  list: async ({ agentUuid, adminUuid, ...query }: TransactionQuery, viewer: AuthUser) =>
    list(await managedScope(viewer, agentUuid, adminUuid), query),

  // Every row matching the list filters (page is ignored), as CSV. Same scope as the list.
  exportCsv: async (
    { agentUuid, adminUuid, ...query }: Partial<TransactionQuery> & OwnTransactionQuery,
    viewer: AuthUser,
    client: ClientInfo,
  ) => {
    const scope = await managedScope(viewer, agentUuid, adminUuid);
    const where = { AND: [scope, ...filterWhere(query)] };
    const total = await transactionRepository.count(where);
    if (total > MAX_EXPORT_ROWS) {
      throw ApiError.unprocessable('Too many transactions to export; choose a shorter period', ERROR_CODES.EXPORT_TOO_LARGE);
    }

    const { page: _page, period, ...filters } = query;
    await activityLogService.record(
      {
        action: ACTIVITY_ACTIONS.transactionExport,
        status: ActivityStatus.success,
        actorId: viewer.id,
        sessionId: viewer.sessionId,
        metadata: { ...filters, agentUuid, adminUuid, from: period.from?.toISOString(), to: period.to?.toISOString(), rows: total },
      },
      client,
    );
    return exportLines(where, query.sort === 'oldest' ? 'asc' : 'desc', exportColumns(viewer.role));
  },

  // One export per user and a few on the whole server, so big exports can't slow the API for everyone.
  withExportSlot: async (userId: number, run: () => Promise<void>) => {
    if (exportingUsers.has(userId) || exportingUsers.size >= MAX_RUNNING_EXPORTS) {
      throw ApiError.tooManyRequests('An export is already running; try again in a minute');
    }
    exportingUsers.add(userId);
    try {
      await run();
    } finally {
      exportingUsers.delete(userId);
    }
  },
};
