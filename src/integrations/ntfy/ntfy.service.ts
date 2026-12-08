import { env } from '../../config/env.js';
import { ntfyClient } from './ntfy.client.js';
import type { NtfyMessage } from './ntfy.types.js';

export const ntfyService = {
  // Every push opens the panel when tapped.
  send: (topic: string, message: NtfyMessage) => ntfyClient.publish({ ...message, topic, click: env.APP_URL }),
};
