import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import argon2 from 'argon2';
import type { AuthUser } from '../common/auth-user.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { LoginDto } from './dto/login.dto.js';
import type { RegisterDto } from './dto/register.dto.js';

export interface SesionIniciada {
  accessToken: string;
  user: AuthUser;
}

// Hash de relleno: si el correo no existe se verifica igual contra este, para que tardar lo mismo no delate qué correos están registrados.
// Se calcula la primera vez que hace falta y no al importar el módulo: esperar un hash al cargar retrasa el arranque de la API
// (en una función sin servidor, cada arranque en frío).
let hashDeRelleno: Promise<string> | undefined;
const obtenerHashDeRelleno = (): Promise<string> => (hashDeRelleno ??= argon2.hash('relleno-sin-uso'));

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  /** Crea una cuenta de solicitante. Los agentes y administradores los crea un administrador. */
  async register(dto: RegisterDto): Promise<SesionIniciada> {
    const existente = await this.prisma.user.findUnique({ where: { email: dto.email }, select: { id: true } });
    if (existente) throw new ConflictException('Ya existe una cuenta con ese correo');

    const usuario = await this.prisma.user.create({
      data: { email: dto.email, name: dto.name, passwordHash: await argon2.hash(dto.password) },
      select: { id: true, email: true, name: true, role: true },
    });
    return this.emitirSesion(usuario);
  }

  async login(dto: LoginDto): Promise<SesionIniciada> {
    const usuario = await this.prisma.user.findUnique({ where: { email: dto.email } });
    const valido = await argon2.verify(usuario?.passwordHash ?? (await obtenerHashDeRelleno()), dto.password).catch(() => false);
    if (!usuario || !usuario.active || !valido) throw new UnauthorizedException('Correo o contraseña incorrectos');
    return this.emitirSesion({ id: usuario.id, email: usuario.email, name: usuario.name, role: usuario.role });
  }

  private async emitirSesion(user: AuthUser): Promise<SesionIniciada> {
    const accessToken = await this.jwt.signAsync({ sub: user.id, role: user.role });
    return { accessToken, user };
  }
}
