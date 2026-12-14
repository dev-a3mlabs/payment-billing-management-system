import bcrypt from 'bcrypt';
import { z } from 'zod';
import { ACCESS_KEY_DEFINITIONS } from '../src/config/access-keys.js';
import { prisma } from '../src/db/prisma.js';
import { Role } from '../src/generated/prisma/enums.js';
import { logger } from '../src/utils/logger.js';

const seedEnvSchema = z.object({
  SUPER_ADMIN_USERNAME: z.string().min(1, 'SUPER_ADMIN_USERNAME is required'),
  SUPER_ADMIN_EMAIL: z.email('SUPER_ADMIN_EMAIL must be a valid email'),
  SUPER_ADMIN_PASSWORD: z.string().min(8, 'SUPER_ADMIN_PASSWORD must be at least 8 characters'),
  SUPER_ADMIN_FIRST_NAME: z.string().min(1, 'SUPER_ADMIN_FIRST_NAME is required'),
});

const seedSuperAdmin = async () => {
  const parsed = seedEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    logger.error('Invalid seed environment variables:', z.flattenError(parsed.error).fieldErrors);
    process.exitCode = 1;
    return;
  }
  const seedEnv = parsed.data;

  // There is only ever one main super admin; before multiple super admins, the first one was it.
  let main = await prisma.user.findFirst({
    where: { role: Role.super_admin },
    orderBy: [{ isMain: 'desc' }, { id: 'asc' }],
    select: { id: true, username: true, isMain: true },
  });
  if (!main) {
    main = await prisma.user.create({
      data: {
        username: seedEnv.SUPER_ADMIN_USERNAME,
        email: seedEnv.SUPER_ADMIN_EMAIL,
        passwordHash: await bcrypt.hash(seedEnv.SUPER_ADMIN_PASSWORD, 10),
        role: Role.super_admin,
        isMain: true,
        firstName: seedEnv.SUPER_ADMIN_FIRST_NAME,
        mustChangePassword: false,
      },
      select: { id: true, username: true, isMain: true },
    });
    logger.info(`Main super admin created (${main.username})`);
  } else if (!main.isMain) {
    await prisma.user.update({ where: { id: main.id }, data: { isMain: true } });
    logger.info(`${main.username} is now the main super admin`);
  } else {
    logger.info(`Main super admin already exists (${main.username}), skipping create`);
  }

  // Admins created before multiple super admins belong to the main.
  const { count } = await prisma.user.updateMany({
    where: { role: Role.admin, parentId: null },
    data: { parentId: main.id },
  });
  if (count > 0) logger.info(`${count} admins assigned to the main super admin`);

  // Code is the source of truth, so existing keys are updated to match it.
  for (const { key, module, kind, valueType, defaultValue, description } of ACCESS_KEY_DEFINITIONS) {
    const data = { module, kind, valueType, defaultValue, description };
    await prisma.accessKey.upsert({ where: { key }, update: data, create: { key, ...data } });
  }
  logger.info(`${ACCESS_KEY_DEFINITIONS.length} access keys ready`);
};

seedSuperAdmin()
  .catch((err) => {
    logger.error('Seed failed:', err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
