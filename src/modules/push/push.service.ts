import { randomBytes } from 'node:crypto';
import QRCode from 'qrcode';
import { ACTIVITY_ACTIONS, type ActivityAction } from '../../config/activity-actions.js';
import { env } from '../../config/env.js';
import { Prisma } from '../../generated/prisma/client.js';
import { ActivityStatus } from '../../generated/prisma/enums.js';
import { ntfyService } from '../../integrations/ntfy/ntfy.service.js';
import type { NtfyMessage } from '../../integrations/ntfy/ntfy.types.js';
import type { AuthUser } from '../../middlewares/auth.middleware.js';
import { ApiError } from '../../utils/ApiError.js';
import { decrypt, encrypt } from '../../utils/encryption.js';
import { logger } from '../../utils/logger.js';
import type { ClientInfo } from '../../utils/request.js';
import { activityLogService } from '../activity-log/activity-log.service.js';
import { telegramService } from '../telegram/telegram.service.js';
import { pushRepository } from './push.repository.js';
import { pushMessages } from './push-messages.js';

// The ntfy server only lets the backend publish to topics with this prefix.
const TOPIC_PREFIX = 'pb_';
const TEST_INTERVAL_MS = 30 * 1000;
const NOT_ENABLED = 'Phone notifications are not enabled';

// 24 random bytes give a 32-character topic that can't be guessed.
const createTopic = () => `${TOPIC_PREFIX}${randomBytes(24).toString('base64url')}`;

const subscribeInfo = async (topic: string) => {
  const topicUrl = `${env.NTFY_PUBLIC_URL}/${topic}`;
  return { serverUrl: env.NTFY_PUBLIC_URL, topic, topicUrl, qrCode: await QRCode.toDataURL(topicUrl) };
};

const record = (action: ActivityAction, user: AuthUser, client: ClientInfo) =>
  activityLogService.record(
    { action, status: ActivityStatus.success, actorId: user.id, targetUserId: user.id, sessionId: user.sessionId },
    client,
  );

const sendToUser = async (userId: number, message: NtfyMessage) => {
  const subscription = await pushRepository.findByUserId(userId);
  if (subscription) {
    await ntfyService.send(decrypt(subscription.topicEncrypted), message);
  }
};

export const pushService = {
  // Sends to ntfy and Telegram, whichever the user turned on.
  // Runs in the background: a push never fails or slows down the action that caused it.
  // Call it only after the transaction that saved the event has committed.
  notify: (userId: number, message: NtfyMessage) => {
    sendToUser(userId, message).catch((err) => logger.warn('Push notification failed:', err));
    telegramService.send(userId, message).catch((err) => logger.warn('Telegram notification failed:', err));
  },

  status: async (userId: number) => {
    const subscription = await pushRepository.findByUserId(userId);
    if (!subscription) return { enabled: false };

    return { enabled: true, ...(await subscribeInfo(decrypt(subscription.topicEncrypted))) };
  },

  enable: async (user: AuthUser, client: ClientInfo) => {
    const topic = createTopic();
    try {
      await pushRepository.create(user.id, encrypt(topic));
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw ApiError.conflict('Phone notifications are already enabled');
      }
      throw err;
    }

    await record(ACTIVITY_ACTIONS.pushEnable, user, client);
    return subscribeInfo(topic);
  },

  // The topic is deleted, so enabling again gives a new one and the old one stops working.
  disable: async (user: AuthUser, client: ClientInfo) => {
    if ((await pushRepository.remove(user.id)).count === 0) {
      throw ApiError.badRequest(NOT_ENABLED);
    }
    await record(ACTIVITY_ACTIONS.pushDisable, user, client);
  },

  test: async (user: AuthUser, client: ClientInfo) => {
    const subscription = await pushRepository.findByUserId(user.id);
    if (!subscription) {
      throw ApiError.badRequest(NOT_ENABLED);
    }
    if ((await pushRepository.markTest(user.id, new Date(Date.now() - TEST_INTERVAL_MS))).count === 0) {
      throw ApiError.tooManyRequests('Please wait a few seconds before sending another test notification');
    }

    try {
      await ntfyService.send(decrypt(subscription.topicEncrypted), pushMessages.test());
    } catch (err) {
      // The real reason stays in the server log only.
      logger.warn('Test push notification failed:', err);
      throw ApiError.serviceUnavailable('Could not send the test notification. Please try again later.');
    }

    await record(ACTIVITY_ACTIONS.pushTest, user, client);
  },
};
