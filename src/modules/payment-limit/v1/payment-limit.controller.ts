import type { Request, Response } from 'express';
import type { AuthRequest } from '../../../middlewares/auth.middleware.js';
import type { PageQuery } from '../../../utils/cursor.js';
import { getClientInfo } from '../../../utils/request.js';
import { sendSuccess } from '../../../utils/response.js';
import { paymentLimitService } from '../payment-limit.service.js';

export const paymentLimitController = {
  getOwnBalance: async (req: Request, res: Response) => {
    const { user } = req as AuthRequest;
    const data = await paymentLimitService.getOwnBalance(user);

    sendSuccess(res, { message: 'Payment limit retrieved successfully', data });
  },

  listOwnAdjustments: async (req: Request, res: Response) => {
    const { user } = req as AuthRequest;
    const data = await paymentLimitService.listOwnAdjustments(user, req.query as unknown as PageQuery);

    sendSuccess(res, { message: 'Payment limit history retrieved successfully', data });
  },

  getAgentBalance: async (req: Request, res: Response) => {
    const { user } = req as AuthRequest;
    const data = await paymentLimitService.getAgentBalance(req.params.uuid as string, user);

    sendSuccess(res, { message: 'Payment limit retrieved successfully', data });
  },

  listAgentAdjustments: async (req: Request, res: Response) => {
    const { user } = req as AuthRequest;
    const data = await paymentLimitService.listAgentAdjustments(
      req.params.uuid as string,
      req.query as unknown as PageQuery,
      user,
    );

    sendSuccess(res, { message: 'Payment limit history retrieved successfully', data });
  },

  adjust: async (req: Request, res: Response) => {
    const { user } = req as AuthRequest;
    const data = await paymentLimitService.adjust(req.params.uuid as string, req.body, user, getClientInfo(req));

    sendSuccess(res, { statusCode: 201, message: 'Payment limit updated successfully', data });
  },
};
