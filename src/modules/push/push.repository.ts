import { prisma } from '../../db/prisma.js';

export const pushRepository = {
  findByUserId: (userId: number) => prisma.pushSubscription.findUnique({ where: { userId } }),

  create: (userId: number, topicEncrypted: string) => prisma.pushSubscription.create({ data: { userId, topicEncrypted } }),

  // Returns how many subscriptions were removed (0 or 1).
  remove: (userId: number) => prisma.pushSubscription.deleteMany({ where: { userId } }),

  // Only marks a test when the last one was before since; count is 0 otherwise.
  markTest: (userId: number, since: Date) =>
    prisma.pushSubscription.updateMany({
      where: { userId, OR: [{ lastTestAt: null }, { lastTestAt: { lt: since } }] },
      data: { lastTestAt: new Date() },
    }),
};
