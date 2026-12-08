import axios from 'axios';
import { env } from '../../config/env.js';
import type { NtfyPublishRequest } from './ntfy.types.js';

const http = axios.create({
  baseURL: env.NTFY_BASE_URL,
  headers: { Authorization: `Bearer ${env.NTFY_ACCESS_TOKEN}`, 'Content-Type': 'application/json' },
  timeout: 5000,
});

export const ntfyClient = {
  // JSON publishing, so titles and city names with any characters are sent safely.
  publish: async (request: NtfyPublishRequest) => {
    try {
      await http.post('/', request);
    } catch (err) {
      if (!axios.isAxiosError(err)) throw err;

      // Rethrown as a plain Error so the token in err.config and the topic never reach the logs.
      throw new Error(`ntfy publish failed: ${err.response?.status ?? err.code}`);
    }
  },
};
