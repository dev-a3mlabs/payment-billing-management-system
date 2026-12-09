import type { Request, Response } from 'express';
import type { AuthRequest } from '../../../middlewares/auth.middleware.js';
import { getClientInfo } from '../../../utils/request.js';
import { sendSuccess } from '../../../utils/response.js';
import { telegramService } from '../telegram.service.js';
import type { TelegramUpdate } from './telegram.schema.js';

export const telegramController = {
  status: async (req: Request, res: Response) => {
    const { user } = req as AuthRequest;
    const data = await telegramService.status(user.id);

    sendSuccess(res, { message: 'Telegram notification settings retrieved successfully', data });
  },

  connect: async (req: Request, res: Response) => {
    const { user } = req as AuthRequest;
    const data = await telegramService.connect(user.id);

    sendSuccess(res, { statusCode: 201, message: 'Telegram link created successfully', data });
  },

  test: async (req: Request, res: Response) => {
    const { user } = req as AuthRequest;
    await telegramService.test(user.id, user.sessionId, getClientInfo(req));

    sendSuccess(res, { message: 'Test notification sent successfully' });
  },

  disable: async (req: Request, res: Response) => {
    const { user } = req as AuthRequest;
    await telegramService.disable(user.id, user.sessionId, getClientInfo(req));

    sendSuccess(res, { message: 'Telegram notifications disabled successfully' });
  },

  webhook: async (req: Request, res: Response) => {
    await telegramService.handleUpdate(req.body as TelegramUpdate);

    sendSuccess(res, { message: 'Update received' });
  },
};
