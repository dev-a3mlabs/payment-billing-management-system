import type { Prisma } from '../../generated/prisma/client.js';
import { Role } from '../../generated/prisma/enums.js';

// Whose data a user may see: the main super admin sees everyone else, a super admin their own admins and
// those admins' agents, an admin their own agents, and anyone their own.
export type ReportScope =
  | { kind: 'all' }
  | { kind: 'treeOf'; superAdminId: number }
  | { kind: 'agentsOf'; adminId: number }
  | { kind: 'self'; userId: number };

const MANAGED_ROLES: Role[] = [Role.super_admin, Role.admin, Role.agent];

export const scopeFor = (user: { id: number; role: Role; isMain: boolean }): Exclude<ReportScope, { kind: 'self' }> => {
  if (user.role === Role.admin) return { kind: 'agentsOf', adminId: user.id };
  return user.isMain ? { kind: 'all' } : { kind: 'treeOf', superAdminId: user.id };
};

// Like scopeFor, but an agent sees only their own data.
export const viewerScope = (user: { id: number; role: Role; isMain: boolean }): ReportScope =>
  user.role === Role.agent ? { kind: 'self', userId: user.id } : scopeFor(user);

// The users a scope covers. The main super admin is never in any scope.
export const scopeUserWhere = (scope: Exclude<ReportScope, { kind: 'self' }>): Prisma.UserWhereInput => {
  if (scope.kind === 'agentsOf') return { parentId: scope.adminId, role: Role.agent };
  if (scope.kind === 'treeOf') {
    return {
      OR: [
        { parentId: scope.superAdminId, role: Role.admin },
        { role: Role.agent, parent: { is: { parentId: scope.superAdminId } } },
      ],
    };
  }
  return { role: { in: MANAGED_ROLES }, isMain: false };
};

// Filter for any table with a userId and a user relation, so every query is limited in the database itself.
export const scopeWhere = (scope: ReportScope) =>
  scope.kind === 'self' ? { userId: scope.userId } : { user: { is: scopeUserWhere(scope) } };
