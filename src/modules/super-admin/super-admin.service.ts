import { randomInt } from 'node:crypto';
import { ACTIVITY_ACTIONS } from '../../config/activity-actions.js';
import { ERROR_CODES } from '../../config/error-codes.js';
import { SESSION_REVOKE_REASONS } from '../../config/session-revoke-reasons.js';
import { withTransaction } from '../../db/transaction.js';
import { ActivityStatus, Role, UserStatus } from '../../generated/prisma/enums.js';
import type { AuthUser } from '../../middlewares/auth.middleware.js';
import { ApiError } from '../../utils/ApiError.js';
import { accessService } from '../access/access.service.js';
import { activityLogService } from '../activity-log/activity-log.service.js';
import { scopeFor, scopeUserWhere } from '../login-report/report-scope.js';
import { mfaService } from '../mfa/mfa.service.js';
import { pushMessages } from '../push/push-messages.js';
import { pushService } from '../push/push.service.js';
import { userRepository } from '../user/user.repository.js';
import { changedFields, userService, type AccountChange } from '../user/user.service.js';
import { sessionService } from '../session/session.service.js';
import { userSecurityService } from '../user-security/user-security.service.js';
import { superAdminRepository } from './super-admin.repository.js';
import type { ClientInfo } from '../../utils/request.js';
import type {
  ChangeUserStatusInput,
  CreateSuperAdminInput,
  CreateUserInput,
  UpdateAccountInput,
  UpdateUserGrantsInput,
  UpdateUserPermissionsInput,
} from './v1/super-admin.schema.js';

const MAX_USERNAME_LENGTH = 30;
const SUGGESTION_COUNT = 3;
const PAGE_SIZE = 10;

// Every suffix ends with a digit, so a candidate never ends with a dot.
const buildUsernameCandidates = (username: string) => {
  const suffixes = ['1', '_1', '.1', '2', '_2', '.2', '3', '_3'];
  for (let i = 0; i < 4; i++) {
    suffixes.push(String(randomInt(10, 1000)), `_${randomInt(10, 1000)}`);
  }

  const candidates = suffixes.map((suffix) => username.slice(0, MAX_USERNAME_LENGTH - suffix.length) + suffix);
  return [...new Set(candidates)].filter((candidate) => candidate !== username);
};

// The main super admin manages everyone else; a super admin manages their own admins and those admins' agents.
const managedWhere = (superAdmin: AuthUser) => scopeUserWhere(scopeFor(superAdmin));

const findManagedUser = async (uuid: string, superAdmin: AuthUser) => {
  const user = await userRepository.findManaged(uuid, managedWhere(superAdmin));
  if (!user) {
    throw ApiError.notFound('User not found');
  }
  return user;
};

const findManagedAdmin = async (uuid: string, superAdmin: AuthUser) => {
  const user = await findManagedUser(uuid, superAdmin);
  if (user.role !== Role.admin) {
    throw ApiError.notFound('User not found');
  }
  return user;
};

export const superAdminService = {
  checkUsername: async (username: string) => {
    if (!(await userRepository.isUsernameTaken(username))) {
      return { username, available: true, suggestions: [] };
    }

    const candidates = buildUsernameCandidates(username);
    const taken = new Set(await superAdminRepository.findTakenUsernames(candidates));
    const suggestions = candidates.filter((candidate) => !taken.has(candidate)).slice(0, SUGGESTION_COUNT);

    return { username, available: false, suggestions };
  },

  // An admin belongs to the super admin who creates it; an agent to the chosen admin.
  createUser: async (input: CreateUserInput, creator: AuthUser) => {
    let parentId = creator.id;
    if (input.role === Role.agent) {
      const admin = await userRepository.findManaged(input.adminUuid, managedWhere(creator));
      if (!admin || admin.role !== Role.admin || admin.status !== UserStatus.active) {
        throw ApiError.badRequest('Admin not found or not active', ERROR_CODES.INVALID_ADMIN);
      }
      parentId = admin.id;
    }

    return userService.create({
      username: input.username,
      password: input.password,
      role: input.role,
      createdById: creator.id,
      parentId,
    });
  },

  // Main super admin only. A new super admin is never the main one.
  createSuperAdmin: (input: CreateSuperAdminInput, main: AuthUser) =>
    userService.create({
      username: input.username,
      password: input.password,
      role: Role.super_admin,
      createdById: main.id,
    }),

  // Main super admin only.
  listSuperAdmins: async () => {
    const superAdmins = await userRepository.findAllByRole(Role.super_admin, { isMain: false });
    const counts = await userRepository.countChildrenByParent(superAdmins.map((superAdmin) => superAdmin.id));
    const adminCounts = new Map(counts.map((row) => [row.parentId, row._count._all]));

    return sessionService.withActiveDevices(
      superAdmins.map((superAdmin) => ({ ...superAdmin, adminCount: adminCounts.get(superAdmin.id) ?? 0 })),
    );
  },

  listAdmins: async (requester: AuthUser) =>
    sessionService.withActiveDevices(await userRepository.findAllByRole(Role.admin, managedWhere(requester))),

  listAgents: async (requester: AuthUser) =>
    sessionService.withActiveDevices(await userRepository.findAllByRole(Role.agent, managedWhere(requester))),

  listAdminAgents: async (adminUuid: string, page: number, requester: AuthUser) => {
    const admin = await userRepository.findManaged(adminUuid, managedWhere(requester));
    if (!admin || admin.role !== Role.admin) {
      throw ApiError.notFound('Admin not found');
    }

    const [agents, total] = await Promise.all([
      userRepository.findAgentsByParent(admin.id, page, PAGE_SIZE),
      userRepository.countAgentsByParent(admin.id),
    ]);

    return {
      agents: await sessionService.withActiveDevices(agents),
      pagination: {
        page,
        pageSize: PAGE_SIZE,
        totalItems: total,
        totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
      },
    };
  },

  listPermissions: () => accessService.listDefinitions(),

  getUserPermissions: async (uuid: string, superAdmin: AuthUser) =>
    accessService.getUserValues(await findManagedUser(uuid, superAdmin)),

  updateUserPermissions: async (
    uuid: string,
    { values }: UpdateUserPermissionsInput,
    superAdmin: AuthUser,
    client: ClientInfo,
  ) => {
    const user = await findManagedUser(uuid, superAdmin);
    await accessService.setUserValues(user, values, superAdmin, client);
    return accessService.getUserValues(user);
  },

  resetUserPermission: async (uuid: string, key: string, superAdmin: AuthUser) => {
    const user = await findManagedUser(uuid, superAdmin);
    await accessService.resetUserValue(user, key, Role.super_admin);
    return accessService.getUserValues(user);
  },

  unlockUserPermission: async (uuid: string, key: string, superAdmin: AuthUser, client: ClientInfo) => {
    const user = await findManagedUser(uuid, superAdmin);
    await accessService.unlockUserValue(user, key, superAdmin.id, client);
    return accessService.getUserValues(user);
  },

  getUserGrants: async (uuid: string, superAdmin: AuthUser) =>
    accessService.getGrants(await findManagedAdmin(uuid, superAdmin)),

  updateUserGrants: async (uuid: string, { keys }: UpdateUserGrantsInput, superAdmin: AuthUser, client: ClientInfo) => {
    const admin = await findManagedAdmin(uuid, superAdmin);
    await accessService.setGrants(admin, keys, superAdmin, client);
    return accessService.getGrants(admin);
  },

  changeUserStatus: async (uuid: string, { status }: ChangeUserStatusInput, superAdmin: AuthUser, client: ClientInfo) =>
    userService.changeStatus(await findManagedUser(uuid, superAdmin), status, superAdmin.id, client),

  getUserSessions: async (uuid: string, superAdmin: AuthUser) =>
    sessionService.list((await findManagedUser(uuid, superAdmin)).id),

  revokeUserSessions: async (uuid: string, superAdmin: AuthUser, client: ClientInfo) =>
    sessionService.revokeAll((await findManagedUser(uuid, superAdmin)).id, superAdmin, client),

  revokeUserSession: async (uuid: string, sessionUuid: string, superAdmin: AuthUser, client: ClientInfo) =>
    sessionService.revokeOne(
      (await findManagedUser(uuid, superAdmin)).id,
      sessionUuid,
      SESSION_REVOKE_REASONS.revokedByAdmin,
      superAdmin,
      client,
    ),

  unlockUser: async (uuid: string, superAdmin: AuthUser, client: ClientInfo) =>
    userSecurityService.unlock((await findManagedUser(uuid, superAdmin)).id, superAdmin.id, client),

  getUserMfa: async (uuid: string, superAdmin: AuthUser) =>
    mfaService.getStatus(await findManagedUser(uuid, superAdmin)),

  resetUserMfa: async (uuid: string, superAdmin: AuthUser, client: ClientInfo) =>
    mfaService.reset((await findManagedUser(uuid, superAdmin)).id, superAdmin.id, client),

  deleteUser: async (uuid: string, superAdmin: AuthUser, client: ClientInfo) =>
    userService.changeStatus(await findManagedUser(uuid, superAdmin), UserStatus.deleted, superAdmin.id, client),

  // Keeps this device logged in and logs out the others.
  updateAccount: async (input: UpdateAccountInput, superAdmin: AuthUser, client: ClientInfo) => {
    const fields = await withTransaction(async (tx) => {
      const account = await userRepository.findAccount(superAdmin.id, tx);

      const change: AccountChange = {};
      if (input.username !== undefined && input.username !== account.username) change.username = input.username;
      if (input.email !== undefined && input.email !== account.email) change.email = input.email;
      if (
        input.countryCode !== undefined &&
        input.mobileNumber !== undefined &&
        (input.countryCode !== account.countryCode || input.mobileNumber !== account.mobileNumber)
      ) {
        change.countryCode = input.countryCode;
        change.mobileNumber = input.mobileNumber;
      }
      if (Object.keys(change).length === 0) {
        throw ApiError.badRequest('New value must be different from the current one');
      }

      await userService.assertAccountAvailable(change, tx);
      await userService.applyAccountChange(account.id, change, tx, superAdmin.sessionId);

      await activityLogService.record(
        {
          action: ACTIVITY_ACTIONS.accountChange,
          status: ActivityStatus.success,
          actorId: superAdmin.id,
          targetUserId: superAdmin.id,
          sessionId: superAdmin.sessionId,
          metadata: { fields: changedFields(change) },
        },
        client,
        tx,
      );

      return changedFields(change);
    });

    pushService.notify(superAdmin.id, pushMessages.accountChanged(fields, new Date()));
  },
};
