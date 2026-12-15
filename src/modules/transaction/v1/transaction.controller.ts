import type { Request, Response } from 'express';
import type { AuthRequest } from '../../../middlewares/auth.middleware.js';
import { getClientInfo } from '../../../utils/request.js';
import { sendSuccess } from '../../../utils/response.js';
import { transactionService } from '../transaction.service.js';
import type { OwnTransactionQuery, TransactionQuery } from './transaction.schema.js';

export const transactionController = {
  create: async (req: Request, res: Response) => {
    const { user } = req as AuthRequest;
    const data = await transactionService.create(req.body, user, getClientInfo(req));

    sendSuccess(res, { statusCode: 201, message: 'Payment recorded successfully', data });
  },

  createPublic: async (req: Request, res: Response) => {
    const data = await transactionService.createPublic(req.body, getClientInfo(req));

    sendSuccess(res, { statusCode: 201, message: 'Payment recorded successfully', data });
  },

  listOwn: async (req: Request, res: Response) => {
    const { user } = req as AuthRequest;
    const data = await transactionService.listOwn(user, req.query as unknown as OwnTransactionQuery);

    sendSuccess(res, { message: 'Transactions retrieved successfully', data });
  },

  list: async (req: Request, res: Response) => {
    const { user } = req as AuthRequest;
    const data = await transactionService.list(req.query as unknown as TransactionQuery, user);

    sendSuccess(res, { message: 'Transactions retrieved successfully', data });
  },
};
