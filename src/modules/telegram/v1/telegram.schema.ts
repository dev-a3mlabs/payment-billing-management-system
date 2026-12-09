import { z } from 'zod';

// Only the fields we use from a Telegram update; everything else is dropped.
export const telegramUpdateSchema = z.object({
  message: z
    .object({
      chat: z.object({ id: z.number().int(), type: z.string() }),
      text: z.string().optional(),
    })
    .optional(),
});

export type TelegramUpdate = z.infer<typeof telegramUpdateSchema>;
