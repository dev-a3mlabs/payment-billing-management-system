import type { Request, Response } from 'express';
import type { AuthRequest } from '../../../middlewares/auth.middleware.js';
import { sendSuccess } from '../../../utils/response.js';
import { analyticsService } from '../analytics.service.js';

type Handler = (user: AuthRequest['user'], query: never) => Promise<unknown>;

// Every chart endpoint is the same: the logged-in user and the validated query in, chart data out.
const chart = (handler: Handler) => async (req: Request, res: Response) => {
  const { user } = req as AuthRequest;
  const data = await handler(user, req.query as never);

  sendSuccess(res, { message: 'Analytics retrieved successfully', data });
};

export const analyticsController = {
  summary: chart(analyticsService.summary),
  timeseries: chart(analyticsService.timeseries),
  byMethod: chart(analyticsService.byMethod),
  byStatus: chart(analyticsService.byStatus),
  peakHours: chart(analyticsService.peakHours),
  topAgents: chart(analyticsService.topAgents),
  topAdmins: chart(analyticsService.topAdmins),
  limitUsage: chart(analyticsService.limitUsage),
};
