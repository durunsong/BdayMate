// Roles are stored on the account and carried in the session by the admin plugin.
// Anything that is not exactly the admin role is treated as a regular user.
export const roles = { user: '普通用户', admin: '管理员' } as const;
export type Role = keyof typeof roles;
export const adminRole = 'admin';
export const adminHome = '/admin';
export const userHome = '/dashboard';

export function isAdmin(role: unknown): boolean {
  return role === adminRole;
}

/** Single sign-in entry: the role alone decides which system the account lands in. */
export function homePathFor(role: unknown): string {
  return isAdmin(role) ? adminHome : userHome;
}

export function roleLabel(role: unknown): string {
  return typeof role === 'string' && role in roles
    ? roles[role as Role]
    : roles.user;
}
