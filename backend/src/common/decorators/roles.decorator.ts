import { SetMetadata } from '@nestjs/common';
import { RolUsuario } from '../../entities/enums';

export const ROLES_KEY = 'roles';

/**
 * Restrict a route to one or more roles.
 * Admin (rol >= 4) always passes RoleGuard checks.
 */
export const Roles = (...roles: RolUsuario[]) => SetMetadata(ROLES_KEY, roles);
