import { Router } from 'express';
import { validate } from '../../../middlewares/validate.middleware.js';
import { transactionController } from './transaction.controller.js';
import {
  createPublicTransactionSchema,
  createTransactionSchema,
  ownTransactionQuerySchema,
  transactionQuerySchema,
} from './transaction.schema.js';

// The logged-in agent's own payments; mounted at /transactions in the agent portal.
export const ownTransactionRoutes = Router();

ownTransactionRoutes.post('/', validate({ body: createTransactionSchema }), transactionController.create);
ownTransactionRoutes.get('/', validate({ query: ownTransactionQuerySchema }), transactionController.listOwn);
ownTransactionRoutes.get('/export', validate({ query: ownTransactionQuerySchema }), transactionController.exportCsv);

// The open test API, without login; mounted at /public/transactions only when DUMMY_PAYMENT_API_ENABLED is on.
export const publicTransactionRoutes = Router();

publicTransactionRoutes.post('/', validate({ body: createPublicTransactionSchema }), transactionController.createPublic);

// Payments of managed agents; mounted at /transactions in the admin and super admin portals.
export const managedTransactionRoutes = Router();

managedTransactionRoutes.get('/', validate({ query: transactionQuerySchema }), transactionController.list);
managedTransactionRoutes.get('/export', validate({ query: transactionQuerySchema }), transactionController.exportCsv);
