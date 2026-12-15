import { Router } from 'express';
import { validate } from '../../../middlewares/validate.middleware.js';
import { pageQuerySchema } from '../../../utils/cursor.js';
import { agentUuidParamsSchema } from '../../admin/v1/admin.schema.js';
import { paymentLimitController } from './payment-limit.controller.js';
import { adjustPaymentLimitSchema } from './payment-limit.schema.js';

// The logged-in agent's own limit; mounted at /payment-limit in the agent portal.
export const ownPaymentLimitRoutes = Router();

ownPaymentLimitRoutes.get('/', paymentLimitController.getOwnBalance);
ownPaymentLimitRoutes.get('/adjustments', validate({ query: pageQuerySchema }), paymentLimitController.listOwnAdjustments);

// A managed agent's limit; mounted at /agents in the admin and super admin portals.
export const agentPaymentLimitRoutes = Router();

agentPaymentLimitRoutes.get(
  '/:uuid/payment-limit',
  validate({ params: agentUuidParamsSchema }),
  paymentLimitController.getAgentBalance,
);
agentPaymentLimitRoutes.get(
  '/:uuid/payment-limit/adjustments',
  validate({ params: agentUuidParamsSchema, query: pageQuerySchema }),
  paymentLimitController.listAgentAdjustments,
);
agentPaymentLimitRoutes.post(
  '/:uuid/payment-limit/adjustments',
  validate({ params: agentUuidParamsSchema, body: adjustPaymentLimitSchema }),
  paymentLimitController.adjust,
);
