import type { Request, Response } from 'express';
import type { AuthRequest } from '../../../middlewares/auth.middleware.js';
import { getClientInfo } from '../../../utils/request.js';
import { sendSuccess } from '../../../utils/response.js';
import { pushService } from '../push.service.js';

export const pushController = {
  status: async (req: Request, res: Response) => {
    const { user } = req as AuthRequest;
    const data = await pushService.status(user.id);

    sendSuccess(res, { message: 'Phone notification settings retrieved successfully', data });
  },

  enable: async (req: Request, res: Response) => {
    const { user } = req as AuthRequest;
    const data = await pushService.enable(user, getClientInfo(req));

    sendSuccess(res, { statusCode: 201, message: 'Phone notifications enabled successfully', data });
  },

  test: async (req: Request, res: Response) => {
    const { user } = req as AuthRequest;
    await pushService.test(user, getClientInfo(req));

    sendSuccess(res, { message: 'Test notification sent successfully' });
  },

  disable: async (req: Request, res: Response) => {
    const { user } = req as AuthRequest;
    await pushService.disable(user, getClientInfo(req));

    sendSuccess(res, { message: 'Phone notifications disabled successfully' });
  },
};
