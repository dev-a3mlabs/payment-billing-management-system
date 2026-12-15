import { ERROR_CODES } from '../../config/error-codes.js';
import { DB_SIGNALS, isDbSignal, isUniqueViolation } from '../../db/db-signal.js';
import { Role } from '../../generated/prisma/enums.js';
import type { AuthUser } from '../../middlewares/auth.middleware.js';
import { ApiError } from '../../utils/ApiError.js';
import { toPage, type PageQuery } from '../../utils/cursor.js';
import { toMoney } from '../../utils/money.js';
import { createReferenceNo } from '../../utils/reference.js';
import type { ClientInfo } from '../../utils/request.js';
import { userService } from '../user/user.service.js';
import { paymentLimitRepository } from './payment-limit.repository.js';
import type { AdjustPaymentLimitInput } from './v1/payment-limit.schema.js';

type Adjustment = NonNullable<Awaited<ReturnType<typeof paymentLimitRepository.findAdjustment>>>;

export const IDEMPOTENCY_CONFLICT = 'This idempotency key was already used for a different request';

// A super admin's username is shown only to super admins; agents and admins see just the role.
const toAdjustmentResponse = (adjustment: Adjustment, viewerRole: Role) => {
  const { id: _id, amount, remainingBefore, remainingAfter, totalAfter, createdBy, ...rest } = adjustment;
  const hideUsername = createdBy.role === Role.super_admin && viewerRole !== Role.super_admin;
  return {
    ...rest,
    amount: toMoney(amount),
    remainingBefore: toMoney(remainingBefore),
    remainingAfter: toMoney(remainingAfter),
    totalAfter: toMoney(totalAfter),
    createdBy: { role: createdBy.role, username: hideUsername ? null : createdBy.username },
  };
};

// An agent with no account yet has nothing to receive.
const getBalance = async (agentId: number) => {
  const balance = await paymentLimitRepository.findBalance(agentId);
  if (!balance) {
    return { totalAmount: '0.00', usedAmount: '0.00', remainingAmount: '0.00', updatedAt: null };
  }
  return {
    totalAmount: toMoney(balance.totalAmount),
    usedAmount: toMoney(balance.usedAmount),
    remainingAmount: toMoney(balance.remainingAmount),
    updatedAt: balance.updatedAt,
  };
};

const listAdjustments = async (agentId: number, { cursor, limit }: PageQuery, viewerRole: Role) =>
  toPage(await paymentLimitRepository.listAdjustments(agentId, cursor, limit + 1), limit, (adjustment) =>
    toAdjustmentResponse(adjustment, viewerRole),
  );

// The same key with the same details returns the first result; with other details it's refused.
const findReplay = async (agentId: number, { idempotencyKey, type, amount, note }: AdjustPaymentLimitInput) => {
  const existing = await paymentLimitRepository.findAdjustment(agentId, idempotencyKey);
  if (existing && (existing.type !== type || !existing.amount.equals(amount) || existing.note !== (note ?? null))) {
    throw ApiError.conflict(IDEMPOTENCY_CONFLICT);
  }
  return existing;
};

export const paymentLimitService = {
  getBalance,

  getOwnBalance: (agent: AuthUser) => getBalance(agent.id),

  listOwnAdjustments: (agent: AuthUser, query: PageQuery) => listAdjustments(agent.id, query, agent.role),

  getAgentBalance: async (agentUuid: string, viewer: AuthUser) =>
    getBalance((await userService.findManagedAgent(agentUuid, viewer)).id),

  listAgentAdjustments: async (agentUuid: string, query: PageQuery, viewer: AuthUser) =>
    listAdjustments((await userService.findManagedAgent(agentUuid, viewer)).id, query, viewer.role),

  // Add: the new total is what was left plus the amount, and used starts from 0. Reduce: never below 0.
  // The DB trigger does the math with the agent's account locked.
  adjust: async (agentUuid: string, input: AdjustPaymentLimitInput, actor: AuthUser, client: ClientInfo) => {
    const agent = await userService.findManagedAgent(agentUuid, actor);

    let adjustment = await findReplay(agent.id, input);
    if (!adjustment) {
      try {
        adjustment = await paymentLimitRepository.createAdjustment({
          referenceNo: createReferenceNo('LMT'),
          idempotencyKey: input.idempotencyKey,
          agentId: agent.id,
          adminId: agent.adminId,
          type: input.type,
          amount: input.amount,
          note: input.note,
          createdById: actor.id,
          ipAddress: client.ipAddress,
        });
      } catch (err) {
        if (isDbSignal(err, DB_SIGNALS.paymentLimitReduceExceeded)) {
          throw ApiError.unprocessable('Amount is more than the remaining limit', ERROR_CODES.PAYMENT_LIMIT_EXCEEDED);
        }
        // The same request sent twice at the same moment: the second one returns the first.
        adjustment = isUniqueViolation(err) ? await findReplay(agent.id, input) : null;
        if (!adjustment) throw err;
      }
    }

    return { adjustment: toAdjustmentResponse(adjustment, actor.role), balance: await getBalance(agent.id) };
  },
};
