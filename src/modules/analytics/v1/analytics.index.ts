import { Router } from 'express';
import { validate } from '../../../middlewares/validate.middleware.js';
import { analyticsController } from './analytics.controller.js';
import {
  analyticsQuerySchema,
  limitUsageQuerySchema,
  ownAnalyticsQuerySchema,
  ownTimeseriesQuerySchema,
  timeseriesQuerySchema,
  topQuerySchema,
} from './analytics.schema.js';

// The logged-in agent's own charts; mounted at /analytics in the agent portal.
export const ownAnalyticsRoutes = Router();

ownAnalyticsRoutes.get('/summary', validate({ query: ownAnalyticsQuerySchema }), analyticsController.summary);
ownAnalyticsRoutes.get('/timeseries', validate({ query: ownTimeseriesQuerySchema }), analyticsController.timeseries);
ownAnalyticsRoutes.get('/by-method', validate({ query: ownAnalyticsQuerySchema }), analyticsController.byMethod);
ownAnalyticsRoutes.get('/by-status', validate({ query: ownAnalyticsQuerySchema }), analyticsController.byStatus);
ownAnalyticsRoutes.get('/peak-hours', validate({ query: ownAnalyticsQuerySchema }), analyticsController.peakHours);

// Charts of managed agents; mounted at /analytics in the admin portal.
export const managedAnalyticsRoutes = Router();

managedAnalyticsRoutes.get('/summary', validate({ query: analyticsQuerySchema }), analyticsController.summary);
managedAnalyticsRoutes.get('/timeseries', validate({ query: timeseriesQuerySchema }), analyticsController.timeseries);
managedAnalyticsRoutes.get('/by-method', validate({ query: analyticsQuerySchema }), analyticsController.byMethod);
managedAnalyticsRoutes.get('/by-status', validate({ query: analyticsQuerySchema }), analyticsController.byStatus);
managedAnalyticsRoutes.get('/peak-hours', validate({ query: analyticsQuerySchema }), analyticsController.peakHours);
managedAnalyticsRoutes.get('/top-agents', validate({ query: topQuerySchema }), analyticsController.topAgents);
managedAnalyticsRoutes.get('/limit-usage', validate({ query: limitUsageQuerySchema }), analyticsController.limitUsage);

// Everything above plus the admin leaderboard; mounted at /analytics in the super admin portal.
export const treeAnalyticsRoutes = Router();

treeAnalyticsRoutes.get('/top-admins', validate({ query: topQuerySchema }), analyticsController.topAdmins);
treeAnalyticsRoutes.use(managedAnalyticsRoutes);
