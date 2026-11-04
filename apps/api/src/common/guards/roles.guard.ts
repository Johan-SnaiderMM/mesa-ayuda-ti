import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Role } from '../../generated/prisma/client.js';
import type { AuthUser } from '../auth-user.js';
import { ROLES_KEY } from '../decorators/roles.decorator.js';

/** Guard global: si la ruta declara @Roles(...), el usuario debe tener uno de esos roles. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requeridos = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, [context.getHandler(), context.getClass()]);
    if (!requeridos || requeridos.length === 0) return true;
    const usuario = context.switchToHttp().getRequest<{ user?: AuthUser }>().user;
    if (!usuario || !requeridos.includes(usuario.role)) throw new ForbiddenException('No tienes permiso para esta acción');
    return true;
  }
}
