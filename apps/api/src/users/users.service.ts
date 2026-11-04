import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import argon2 from 'argon2';
import type { AuthUser } from '../common/auth-user.js';
import type { Prisma, TicketStatus } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { dejaDeAtender, esCuentaDeDemostracion, validarCambioDeCuenta } from './domain/cuentas.js';
import type { CreateUserDto } from './dto/create-user.dto.js';
import type { ListUsersQuery } from './dto/list-users.query.js';
import type { UpdateUserDto } from './dto/update-user.dto.js';

const ACTIVOS: TicketStatus[] = ['OPEN', 'IN_PROGRESS', 'ON_HOLD'];

/** Lo que se muestra de una cuenta: nunca el hash de la contraseña. */
const CUENTA = {
  id: true,
  email: true,
  name: true,
  role: true,
  active: true,
  createdAt: true,
  _count: { select: { requestedTickets: true, assignedTickets: { where: { status: { in: ACTIVOS } } } } },
} satisfies Prisma.UserSelect;

@Injectable()
export class UsersService {
  private readonly modoDemo: boolean;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    this.modoDemo = config.get<boolean>('DEMO_MODE') === true;
  }

  private aCuenta(u: Prisma.UserGetPayload<{ select: typeof CUENTA }>) {
    const { _count, ...resto } = u;
    return {
      ...resto,
      requestedTickets: _count.requestedTickets,
      /** Tickets sin resolver que tiene asignados: hay que reasignarlos antes de desactivar la cuenta o quitarle el rol. */
      assignedActive: _count.assignedTickets,
      /** Cuenta de demostración en una demo pública: no se puede modificar. */
      locked: this.modoDemo && esCuentaDeDemostracion(u.email),
    };
  }

  async list(query: ListUsersQuery) {
    const condiciones: Prisma.UserWhereInput[] = [];
    if (query.role) condiciones.push({ role: query.role });
    if (query.active !== undefined) condiciones.push({ active: query.active });
    const texto = query.q?.trim();
    if (texto) condiciones.push({ OR: [{ name: { contains: texto, mode: 'insensitive' } }, { email: { contains: texto, mode: 'insensitive' } }] });

    const where: Prisma.UserWhereInput = { AND: condiciones };
    const [total, filas] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        select: CUENTA,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);
    return {
      data: filas.map((f) => this.aCuenta(f)),
      meta: { page: query.page, pageSize: query.pageSize, total, totalPages: Math.max(1, Math.ceil(total / query.pageSize)) },
    };
  }

  /** Personas a las que se puede asignar un ticket: agentes y administradores activos. */
  assignable() {
    return this.prisma.user.findMany({
      where: { active: true, role: { in: ['AGENT', 'ADMIN'] } },
      select: { id: true, name: true, role: true },
      orderBy: { name: 'asc' },
    });
  }

  async create(dto: CreateUserDto) {
    const existente = await this.prisma.user.findUnique({ where: { email: dto.email }, select: { id: true } });
    if (existente) throw new ConflictException('Ya existe una cuenta con ese correo');
    try {
      const creada = await this.prisma.user.create({
        data: { email: dto.email, name: dto.name, role: dto.role, passwordHash: await argon2.hash(dto.password) },
        select: CUENTA,
      });
      return this.aCuenta(creada);
    } catch (error) {
      // Dos altas del mismo correo a la vez: la base de datos rechaza la segunda (código P2002 de Prisma).
      if ((error as { code?: string }).code === 'P2002') throw new ConflictException('Ya existe una cuenta con ese correo');
      throw error;
    }
  }

  /**
   * Cambia nombre, rol, estado o contraseña de una cuenta. Las reglas están en `validarCambioDeCuenta` y `dejaDeAtender`:
   * no se toca la propia cuenta, no se modifican las de la demo pública y no se deja sin responsable un ticket que sigue en marcha.
   */
  async update(actor: AuthUser, id: string, dto: UpdateUserDto) {
    if (Object.values(dto).every((valor) => valor === undefined)) throw new BadRequestException('Indica qué quieres cambiar');

    const objetivo = await this.prisma.user.findUnique({ where: { id }, select: { id: true, email: true, role: true, active: true } });
    if (!objetivo) throw new NotFoundException('La cuenta no existe');

    const permiso = validarCambioDeCuenta(actor, objetivo, dto, { modoDemo: this.modoDemo });
    if (!permiso.ok) {
      throw new ForbiddenException(
        permiso.motivo === 'demo' ? 'Las cuentas de demostración no se pueden modificar' : 'No puedes cambiar tu propio rol ni desactivar tu propia cuenta: pídeselo a otro administrador',
      );
    }

    if (dejaDeAtender(objetivo, dto)) {
      const pendientes = await this.prisma.ticket.count({ where: { assigneeId: id, status: { in: ACTIVOS } } });
      if (pendientes > 0) {
        throw new ConflictException(
          `La cuenta tiene ${pendientes} ${pendientes === 1 ? 'ticket activo asignado' : 'tickets activos asignados'}: reasígnalos antes de desactivarla o de quitarle el rol de atención`,
        );
      }
    }

    const data: Prisma.UserUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.role !== undefined) data.role = dto.role;
    if (dto.active !== undefined) data.active = dto.active;
    if (dto.password !== undefined) data.passwordHash = await argon2.hash(dto.password);

    const actualizada = await this.prisma.user.update({ where: { id }, data, select: CUENTA });
    return this.aCuenta(actualizada);
  }
}
