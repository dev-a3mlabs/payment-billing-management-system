import { prisma } from '../../db/prisma.js';

export const telegramRepository = {
  findByUserId: (userId: number) => prisma.telegramLink.findUnique({ where: { userId } }),

  findByCodeHash: (codeHash: string) => prisma.telegramLink.findUnique({ where: { codeHash } }),

  // A new code replaces any unused one.
  saveCode: (userId: number, codeHash: string, codeExpiresAt: Date) =>
    prisma.telegramLink.upsert({
      where: { userId },
      create: { userId, codeHash, codeExpiresAt },
      update: { codeHash, codeExpiresAt },
    }),

  // Only links while the code is still valid; count is 0 otherwise. The code can't be used again.
  link: (userId: number, codeHash: string, chatIdEncrypted: string, now: Date) =>
    prisma.telegramLink.updateMany({
      where: { userId, codeHash, codeExpiresAt: { gt: now } },
      data: { chatIdEncrypted, linkedAt: now, codeHash: null, codeExpiresAt: null },
    }),

  // Returns how many links were removed (0 or 1).
  remove: (userId: number) => prisma.telegramLink.deleteMany({ where: { userId, linkedAt: { not: null } } }),

  // Only marks a test when the last one was before since; count is 0 otherwise.
  markTest: (userId: number, since: Date) =>
    prisma.telegramLink.updateMany({
      where: { userId, OR: [{ lastTestAt: null }, { lastTestAt: { lt: since } }] },
      data: { lastTestAt: new Date() },
    }),
};
