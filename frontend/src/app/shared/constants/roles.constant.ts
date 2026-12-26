// Role constants matching backend enum values
export const ROLES = {
  CAJERO: 1,
  TECNICO: 2,
  ADMIN_ALT: 3,
  ADMIN: 5,
} as const;

export type RoleType = typeof ROLES[keyof typeof ROLES];