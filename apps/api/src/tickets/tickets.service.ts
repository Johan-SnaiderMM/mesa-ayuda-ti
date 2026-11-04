import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthUser } from '../common/auth-user.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { calcularVencimiento, estaVencido } from './domain/sla.js';
import { formatearCodigo } from './domain/ticket-code.js';
import { filtroDeVisibilidad, puedeVerInternos } from './domain/visibilidad.js';
import type { CreateTicketDto } from './dto/create-ticket.dto.js';
import type { ListTicketsQuery } from './dto/list-tickets.query.js';
import type { UpdateTicketDto } from './dto/update-ticket.dto.js';

/** Datos de un ticket para la lista. */
const RESUMEN = {
  id: true,
  number: true,
  title: true,
  status: true,
  priority: true,
  dueAt: true,
  createdAt: true,
  updatedAt: true,
  category: { select: { id: true, name: true } },
  requester: { select: { id: true, name: true } },
  assignee: { select: { id: true, name: true } },
} satisfies Prisma.TicketSelect;

type Resumen = Prisma.TicketGetPayload<{ select: typeof RESUMEN }>;

function aResumen(t: Resumen) {
  return { ...t, code: formatearCodigo(t.number), overdue: estaVencido(t) };
}

@Injectable()
export class TicketsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(usuario: AuthUser, dto: CreateTicketDto) {
    const categoria = await this.prisma.category.findUnique({ where: { id: dto.categoryId } });
    if (!categoria) throw new BadRequestException('La categoría no existe');

    const prioridad = dto.priority ?? 'MEDIUM';
    const ticket = await this.prisma.$transaction(async (tx) => {
      const creado = await tx.ticket.create({
        data: {
          title: dto.title,
          description: dto.description,
          priority: prioridad,
          categoryId: categoria.id,
          requesterId: usuario.id,
          dueAt: calcularVencimiento(new Date(), prioridad, categoria.slaHoursOverride),
        },
        select: RESUMEN,
      });
      await tx.ticketStatusChange.create({ data: { ticketId: creado.id, fromStatus: null, toStatus: 'OPEN', changedById: usuario.id } });
      return creado;
    });
    return aResumen(ticket);
  }

  async list(usuario: AuthUser, query: ListTicketsQuery) {
    const condiciones: Prisma.TicketWhereInput[] = [filtroDeVisibilidad(usuario)];
    if (query.status) condiciones.push({ status: query.status });
    if (query.priority) condiciones.push({ priority: query.priority });
    if (query.categoryId) condiciones.push({ categoryId: query.categoryId });
    if (query.assignedToMe && usuario.role !== 'REQUESTER') condiciones.push({ assigneeId: usuario.id });
    if (query.overdue) condiciones.push({ dueAt: { lt: new Date() }, status: { notIn: ['RESOLVED', 'CLOSED'] } });

    const texto = query.q?.trim();
    if (texto) {
      const codigo = /^(?:tkt-)?(\d+)$/i.exec(texto);
      condiciones.push({
        OR: [
          { title: { contains: texto, mode: 'insensitive' } },
          { description: { contains: texto, mode: 'insensitive' } },
          ...(codigo ? [{ number: Number(codigo[1]) }] : []),
        ],
      });
    }

    const where: Prisma.TicketWhereInput = { AND: condiciones };
    const [total, filas] = await Promise.all([
      this.prisma.ticket.count({ where }),
      this.prisma.ticket.findMany({
        where,
        select: RESUMEN,
        // `id` como desempate: el orden es estable y la paginación no repite ni salta filas.
        orderBy: [{ [query.sort]: query.order }, { id: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);

    return {
      data: filas.map(aResumen),
      meta: { page: query.page, pageSize: query.pageSize, total, totalPages: Math.max(1, Math.ceil(total / query.pageSize)) },
    };
  }

  /** Detalle con comentarios (sin los internos si el usuario es solicitante) e historial. Si no puede verlo, es un 404. */
  async get(usuario: AuthUser, id: string) {
    const ticket = await this.prisma.ticket.findFirst({
      where: { AND: [{ id }, filtroDeVisibilidad(usuario)] },
      select: {
        ...RESUMEN,
        description: true,
        resolvedAt: true,
        closedAt: true,
        comments: {
          where: puedeVerInternos(usuario) ? {} : { internal: false },
          orderBy: { createdAt: 'asc' },
          select: { id: true, body: true, internal: true, createdAt: true, author: { select: { id: true, name: true, role: true } } },
        },
        statusChanges: {
          orderBy: { createdAt: 'asc' },
          select: { id: true, fromStatus: true, toStatus: true, note: true, createdAt: true, changedBy: { select: { id: true, name: true } } },
        },
      },
    });
    if (!ticket) throw new NotFoundException('El ticket no existe');
    return { ...ticket, code: formatearCodigo(ticket.number), overdue: estaVencido(ticket) };
  }

  async update(usuario: AuthUser, id: string, dto: UpdateTicketDto) {
    const actual = await this.prisma.ticket.findFirst({
      where: { AND: [{ id }, filtroDeVisibilidad(usuario)] },
      select: { id: true, status: true, priority: true, categoryId: true, createdAt: true },
    });
    if (!actual) throw new NotFoundException('El ticket no existe');
    if (actual.status === 'CLOSED') throw new ConflictException('Un ticket cerrado no se puede editar');

    if (usuario.role === 'REQUESTER') {
      if (dto.priority !== undefined || dto.categoryId !== undefined) {
        throw new ForbiddenException('Solo un agente puede cambiar la prioridad o la categoría');
      }
      if (actual.status !== 'OPEN') throw new ConflictException('Solo puedes editar tu ticket mientras esté abierto');
    }

    const data: Prisma.TicketUncheckedUpdateInput = {};
    if (dto.title !== undefined) data.title = dto.title;
    if (dto.description !== undefined) data.description = dto.description;

    const cambiaSla = (dto.priority !== undefined && dto.priority !== actual.priority) || (dto.categoryId !== undefined && dto.categoryId !== actual.categoryId);
    if (dto.priority !== undefined) data.priority = dto.priority;
    if (dto.categoryId !== undefined) {
      const categoria = await this.prisma.category.findUnique({ where: { id: dto.categoryId } });
      if (!categoria) throw new BadRequestException('La categoría no existe');
      data.categoryId = categoria.id;
    }
    if (cambiaSla) {
      // El plazo se recalcula desde la creación del ticket con la nueva prioridad o categoría.
      const categoria = await this.prisma.category.findUniqueOrThrow({ where: { id: (data.categoryId as number | undefined) ?? actual.categoryId } });
      data.dueAt = calcularVencimiento(actual.createdAt, dto.priority ?? actual.priority, categoria.slaHoursOverride);
    }

    const ticket = await this.prisma.ticket.update({ where: { id }, data, select: RESUMEN });
    return aResumen(ticket);
  }
}
