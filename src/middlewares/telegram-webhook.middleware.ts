import { timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { hashToken } from '../utils/token.js';

// Telegram sends the secret given to setWebhook in this header, so only Telegram can call the webhook.
const SECRET_HEADER = 'x-telegram-bot-api-secret-token';
const EXPECTED = Buffer.from(hashToken(env.TELEGRAM_WEBHOOK_SECRET));

export const verifyTelegramWebhook = (req: Request, _res: Response, next: NextFunction) => {
  const received = Buffer.from(hashToken(req.get(SECRET_HEADER) ?? ''));
  next(timingSafeEqual(received, EXPECTED) ? undefined : ApiError.unauthorized());
};
