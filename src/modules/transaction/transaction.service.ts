import { randomUUID } from 'node:crypto';
import { ERROR_CODES } from '../../config/error-codes.js';
import { DB_SIGNALS, isDbSignal, isUniqueViolation } from '../../db/db-signal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { Role, TransactionStatus, UserStatus, type PaymentMethod } from '../../generated/prisma/enums.js';
import type { AuthUser } from '../../middlewares/auth.middleware.js';
import { ApiError } from '../../utils/ApiError.js';
import { toPage } from '../../utils/cursor.js';
import { toMoney } from '../../utils/money.js';
import { createReferenceNo } from '../../utils/reference.js';
import type { ClientInfo } from '../../utils/request.js';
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
  const rows = await transactionRepository.list(
    { AND: [scope, ...filterWhere(query)] },
    query.cursor,
    query.limit + 1,
    query.sort === 'oldest' ? 'asc' : 'desc',
  );
  return toPage(rows, query.limit, toResponse);
};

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
  list: async ({ agentUuid, adminUuid, ...query }: TransactionQuery, viewer: AuthUser) => {
    const scope: Prisma.TransactionWhereInput[] = [transactionScopeWhere(viewerScope(viewer))];
    if (agentUuid) scope.push({ agentId: (await userService.findManagedAgent(agentUuid, viewer)).id });
    if (adminUuid) scope.push({ adminId: (await userService.findManagedAdmin(adminUuid, viewer)).id });
    return list({ AND: scope }, query);
  },
};
