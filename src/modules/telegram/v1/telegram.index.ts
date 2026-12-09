import { Router } from 'express';
import { verifyTelegramWebhook } from '../../../middlewares/telegram-webhook.middleware.js';
import { validate } from '../../../middlewares/validate.middleware.js';
import { telegramController } from './telegram.controller.js';
import { telegramUpdateSchema } from './telegram.schema.js';

const router = Router();

router.post('/webhook', verifyTelegramWebhook, validate({ body: telegramUpdateSchema }), telegramController.webhook);

export default router;
