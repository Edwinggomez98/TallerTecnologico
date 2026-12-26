import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { RolUsuario, isAdminRole } from '../../entities/enums';
import { AuthUser } from '../decorators/current-user.decorator';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<RolUsuario[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    // No @Roles() metadata → any authenticated user is allowed
    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user as AuthUser | undefined;

    if (!user) {
      throw new ForbiddenException('Usuario no autenticado');
    }

    // Admins always bypass role restrictions
    if (isAdminRole(user.rol)) {
      return true;
    }

    // Non-admin users (Cajero/Técnico) may access a route only if it
    // explicitly allows any staff-level role.
    const allowsStaffTier = requiredRoles.some(
      (role) =>
        Number(role) === Number(RolUsuario.CAJERO) ||
        Number(role) === Number(RolUsuario.TECNICO) ||
        Number(role) === Number(RolUsuario.ADMIN_ALT),
    );

    // Cajero/Técnico are interchangeable in the MVP.
    if (allowsStaffTier) {
      return true;
    }

    // Otherwise the route only requires ADMIN → a non-admin has no access.
    throw new ForbiddenException('No tienes permisos para realizar esta acción');
  }
}
