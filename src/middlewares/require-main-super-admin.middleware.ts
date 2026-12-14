import type { RequestHandler } from 'express';
import { ApiError } from '../utils/ApiError.js';
import type { AuthRequest } from './auth.middleware.js';

// Only the main super admin manages other super admins.
export const requireMainSuperAdmin: RequestHandler = (req, _res, next) => {
  if (!(req as AuthRequest).user.isMain) {
    throw ApiError.forbidden();
  }
  next();
};
