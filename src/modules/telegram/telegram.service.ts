import { randomBytes } from 'node:crypto';
import QRCode from 'qrcode';
import { ACTIVITY_ACTIONS, type ActivityAction } from '../../config/activity-actions.js';
import { env } from '../../config/env.js';
import { ActivityStatus } from '../../generated/prisma/enums.js';
import type { NtfyMessage } from '../../integrations/ntfy/ntfy.types.js';
import { TelegramSendError, telegramClient } from '../../integrations/telegram/telegram.client.js';
import { ApiError } from '../../utils/ApiError.js';
import { decrypt, encrypt } from '../../utils/encryption.js';
import { logger } from '../../utils/logger.js';
import type { ClientInfo } from '../../utils/request.js';
import { hashToken } from '../../utils/token.js';
import { activityLogService } from '../activity-log/activity-log.service.js';
import { pushMessages } from '../push/push-messages.js';
import { telegramRepository } from './telegram.repository.js';
import type { TelegramUpdate } from './v1/telegram.schema.js';

const CODE_TTL_MS = 10 * 60 * 1000;
const TEST_INTERVAL_MS = 30 * 1000;
const NOT_ENABLED = 'Telegram notifications are not enabled';
// Telegram answers 403 once the user has blocked the bot.
const BOT_BLOCKED_STATUS = 403;
const START_COMMAND = /^\/start ([\w-]{1,64})$/;

const CONNECTED_TEXT = "✅ Connected. You'll get login and security alerts for your account here.";
const INVALID_LINK_TEXT = 'This link is invalid or has expired. Open your profile in the panel and connect again.';

const TAG_EMOJI: Record<string, string> = { lock: '🔒', warning: '⚠️', rotating_light: '🚨', white_check_mark: '✅' };

const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const formatMessage = ({ title, message, tags }: NtfyMessage) => {
  const emoji = tags.map((tag) => TAG_EMOJI[tag]).filter(Boolean).join('');
  return `${emoji} <b>${escapeHtml(title)}</b>\n${escapeHtml(message)}`.trim();
};

const record = (action: ActivityAction, userId: number, client: ClientInfo, sessionId?: number) =>
  activityLogService.record(
    { action, status: ActivityStatus.success, actorId: userId, targetUserId: userId, sessionId },
    client,
  );

const sendToChat = async (userId: number, chatIdEncrypted: string, message: NtfyMessage) => {
  try {
    await telegramClient.sendMessage(decrypt(chatIdEncrypted), formatMessage(message));
  } catch (err) {
    // The user blocked the bot, so the link can never deliver again.
    if (err instanceof TelegramSendError && err.status === BOT_BLOCKED_STATUS) {
      await telegramRepository.remove(userId);
    }
    throw err;
  }
};

// Returns the linked user's id, or null when the code is missing, wrong, expired or already used.
const linkChat = async (text: string, chatId: string) => {
  const code = START_COMMAND.exec(text)?.[1];
  if (!code) return null;

  const codeHash = hashToken(code);
  const pending = await telegramRepository.findByCodeHash(codeHash);
  if (!pending) return null;

  const { count } = await telegramRepository.link(pending.userId, codeHash, encrypt(chatId), new Date());
  return count === 1 ? pending.userId : null;
};

export const telegramService = {
  // Used by pushService.notify, which runs it in the background.
  send: async (userId: number, message: NtfyMessage) => {
    const link = await telegramRepository.findByUserId(userId);
    if (link?.chatIdEncrypted) {
      await sendToChat(userId, link.chatIdEncrypted, message);
    }
  },

  status: async (userId: number) => ({ enabled: Boolean((await telegramRepository.findByUserId(userId))?.linkedAt) }),

  // The link works once, for 10 minutes. Only its hash is stored.
  connect: async (userId: number) => {
    if ((await telegramRepository.findByUserId(userId))?.linkedAt) {
      throw ApiError.conflict('Telegram notifications are already enabled');
    }

    const code = randomBytes(24).toString('base64url');
    const expiresAt = new Date(Date.now() + CODE_TTL_MS);
    await telegramRepository.saveCode(userId, hashToken(code), expiresAt);

    const link = `https://t.me/${env.TELEGRAM_BOT_USERNAME}?start=${code}`;
    return { link, qrCode: await QRCode.toDataURL(link), expiresAt };
  },

  // Telegram calls this for every message sent to the bot; only "/start <code>" in a private chat links.
  handleUpdate: async ({ message }: TelegramUpdate) => {
    if (message?.chat.type !== 'private' || !message.text?.startsWith('/start')) return;

    const chatId = String(message.chat.id);
    const userId = await linkChat(message.text, chatId);
    if (userId) {
      await record(ACTIVITY_ACTIONS.telegramEnable, userId, {});
    }

    // A failed reply must not make Telegram resend the update, because the code is already used.
    await telegramClient
      .sendMessage(chatId, userId ? CONNECTED_TEXT : INVALID_LINK_TEXT)
      .catch((err) => logger.warn('Telegram reply failed:', err));
  },

  disable: async (userId: number, sessionId: number, client: ClientInfo) => {
    if ((await telegramRepository.remove(userId)).count === 0) {
      throw ApiError.badRequest(NOT_ENABLED);
    }
    await record(ACTIVITY_ACTIONS.telegramDisable, userId, client, sessionId);
  },

  test: async (userId: number, sessionId: number, client: ClientInfo) => {
    const link = await telegramRepository.findByUserId(userId);
    if (!link?.chatIdEncrypted) {
      throw ApiError.badRequest(NOT_ENABLED);
    }
    if ((await telegramRepository.markTest(userId, new Date(Date.now() - TEST_INTERVAL_MS))).count === 0) {
      throw ApiError.tooManyRequests('Please wait a few seconds before sending another test notification');
    }

    try {
      await sendToChat(userId, link.chatIdEncrypted, pushMessages.test());
    } catch (err) {
      // The real reason stays in the server log only.
      logger.warn('Test Telegram notification failed:', err);
      throw ApiError.serviceUnavailable('Could not send the test notification. Please try again later.');
    }

    await record(ACTIVITY_ACTIONS.telegramTest, userId, client, sessionId);
  },
};
