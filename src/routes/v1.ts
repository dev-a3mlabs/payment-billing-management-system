import { Router } from 'express';
import { env } from '../config/env.js';
import { sendSuccess } from '../utils/response.js';
import superAdminRoutes from '../modules/super-admin/v1/super-admin.index.js';
import adminRoutes from '../modules/admin/v1/admin.index.js';
import agentRoutes from '../modules/agent/v1/agent.index.js';
import telegramRoutes from '../modules/telegram/v1/telegram.index.js';
import { publicTransactionRoutes } from '../modules/transaction/v1/transaction.index.js';

const router = Router();

// Public
router.get('/hello', (_req, res) => {
  sendSuccess(res, { message: 'Hello World' });
});

router.use('/super-admin', superAdminRoutes);
router.use('/admin', adminRoutes);
router.use('/agent', agentRoutes);
router.use('/telegram', telegramRoutes);

// Local testing only: without the flag the route doesn't exist (404).
if (env.DUMMY_PAYMENT_API_ENABLED) {
  router.use('/public/transactions', publicTransactionRoutes);
}

export default router;
