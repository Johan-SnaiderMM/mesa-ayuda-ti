import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AuthUser } from '../auth-user.js';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';

interface PeticionConUsuario {
  headers: Record<string, string | string[] | undefined>;
  user?: AuthUser;
}

/**
 * Guard global: toda ruta exige un token JWT válido, salvo las marcadas con @Public().
 * Además carga al usuario desde la base en cada petición: si lo desactivan o le cambian el rol, el efecto es inmediato.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const esPublica = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [context.getHandler(), context.getClass()]);
    if (esPublica) return true;

    const peticion = context.switchToHttp().getRequest<PeticionConUsuario>();
    const encabezado = peticion.headers['authorization'];
    const [tipo, token] = (Array.isArray(encabezado) ? encabezado[0] : (encabezado ?? '')).split(' ');
    if (tipo !== 'Bearer' || !token) throw new UnauthorizedException('Falta el token de acceso');

    let idUsuario: string;
    try {
      const payload = await this.jwt.verifyAsync<{ sub: string }>(token);
      idUsuario = payload.sub;
    } catch {
      throw new UnauthorizedException('Token inválido o vencido');
    }

    const usuario = await this.prisma.user.findUnique({
      where: { id: idUsuario },
      select: { id: true, email: true, name: true, role: true, active: true },
    });
    if (!usuario?.active) throw new UnauthorizedException('La cuenta no existe o está desactivada');

    peticion.user = { id: usuario.id, email: usuario.email, name: usuario.name, role: usuario.role };
    return true;
  }
}
