import axios from 'axios';
import { env } from '../../config/env.js';

const http = axios.create({
  baseURL: `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}`,
  timeout: 5000,
});

export class TelegramSendError extends Error {
  constructor(readonly status?: number, reason?: string) {
    super(`Telegram send failed: ${status ?? reason}`);
  }
}

export const telegramClient = {
  // text is HTML; the caller escapes anything it did not write itself.
  sendMessage: async (chatId: string, text: string) => {
    try {
      await http.post('/sendMessage', { chat_id: chatId, text, parse_mode: 'HTML' });
    } catch (err) {
      if (!axios.isAxiosError(err)) throw err;

      // Rethrown as a plain Error so the token in the URL and the chat id never reach the logs.
      throw new TelegramSendError(err.response?.status, err.code);
    }
  },
};
