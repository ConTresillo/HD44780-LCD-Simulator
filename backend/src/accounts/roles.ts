export const ROLES = ['guest', 'member', 'verified', 'admin', 'blocked'] as const;
export type Role = (typeof ROLES)[number];
/** Roles an admin can give to an account. */
export const ACCOUNT_ROLES = ['member', 'verified', 'admin', 'blocked'] as const satisfies readonly Role[];
export type AccountRole = (typeof ACCOUNT_ROLES)[number];

export type Permission = 'assistant:use' | 'admin:read' | 'admin:manage-users';

const GRANTS: Record<Role, readonly Permission[]> = {
  blocked: [],
  guest: ['assistant:use'],
  member: ['assistant:use'],
  verified: ['assistant:use'],
  admin: ['assistant:use', 'admin:read', 'admin:manage-users'],
};

export const can = (role: Role, permission: Permission): boolean => GRANTS[role].includes(permission);

/** Whoever is making a request, signed in or not. */
export interface Principal {
  subject: string;
  role: Role;
  userId: number | null;
  name: string | null;
  email: string | null;
}
