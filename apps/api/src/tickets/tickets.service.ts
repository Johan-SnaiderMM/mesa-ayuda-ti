import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthUser } from '../common/auth-user.js';
import type { Prisma, TicketStatus } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { esTransicionValida, exigeNota, TRANSICIONES } from './domain/estados.js';
import { puedeComentar, puedeComentarInterno, transicionesPermitidas, validarAsignacion } from './domain/permisos.js';
import { calcularVencimiento, estaVencido } from './domain/sla.js';
import { formatearCodigo } from './domain/ticket-code.js';
import { compararPorUrgencia } from './domain/urgencia.js';
import { filtroDeVisibilidad, puedeVerInternos } from './domain/visibilidad.js';
import type { AssignDto } from './dto/assign.dto.js';
import type { ChangeStatusDto } from './dto/change-status.dto.js';
import type { CreateCommentDto } from './dto/create-comment.dto.js';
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

const ETIQUETA_ESTADO: Readonly<Record<TicketStatus, string>> = {
  OPEN: 'Abierto',
  IN_PROGRESS: 'En progreso',
  ON_HOLD: 'En espera',
  RESOLVED: 'Resuelto',
  CLOSED: 'Cerrado',
};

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
      await tx.ticketEvent.create({ data: { ticketId: creado.id, type: 'STATUS_CHANGE', fromStatus: null, toStatus: 'OPEN', changedById: usuario.id } });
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
    if (query.sort === 'urgency') return this.listarPorUrgencia(where, query);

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

  /**
   * Lista ordenada por urgencia. «Vencido» depende de la hora actual, así que la base no puede ordenarlo con un `orderBy`:
   * se leen solo cuatro columnas de los tickets que coinciden, se ordenan en memoria (`compararPorUrgencia`) y se
   * piden completos únicamente los de la página. Es razonable para el tamaño de una mesa de ayuda; con decenas de
   * miles de tickets abiertos habría que pasar el orden a SQL.
   */
  private async listarPorUrgencia(where: Prisma.TicketWhereInput, query: ListTicketsQuery) {
    const ahora = new Date();
    const candidatos = await this.prisma.ticket.findMany({ where, select: { id: true, status: true, priority: true, dueAt: true } });
    candidatos.sort((a, b) => (query.order === 'asc' ? -1 : 1) * compararPorUrgencia(a, b, ahora));

    const ids = candidatos.slice((query.page - 1) * query.pageSize, query.page * query.pageSize).map((t) => t.id);
    const filas = await this.prisma.ticket.findMany({ where: { id: { in: ids } }, select: RESUMEN });
    const porId = new Map(filas.map((f) => [f.id, f]));
    const pagina = ids.flatMap((id) => porId.get(id) ?? []);

    return {
      data: pagina.map(aResumen),
      meta: { page: query.page, pageSize: query.pageSize, total: candidatos.length, totalPages: Math.max(1, Math.ceil(candidatos.length / query.pageSize)) },
    };
  }

  /**
   * Detalle con comentarios (sin los internos si el usuario es solicitante), historial y lo que este usuario puede hacer
   * (`permissions`): la web muestra solo esas acciones. Si no puede ver el ticket, es un 404.
   */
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
        events: {
          orderBy: { createdAt: 'asc' },
          select: { id: true, type: true, fromStatus: true, toStatus: true, note: true, createdAt: true, changedBy: { select: { id: true, name: true } } },
        },
      },
    });
    if (!ticket) throw new NotFoundException('El ticket no existe');

    const { events, ...resto } = ticket;
    const datos = { status: ticket.status, requesterId: ticket.requester.id, assigneeId: ticket.assignee?.id ?? null };
    const staff = usuario.role !== 'REQUESTER';
    return {
      ...resto,
      code: formatearCodigo(ticket.number),
      overdue: estaVencido(ticket),
      history: events,
      permissions: {
        transitions: transicionesPermitidas(usuario, datos),
        canAssign: staff && ticket.status !== 'CLOSED',
        canEdit: ticket.status !== 'CLOSED' && (staff || (ticket.status === 'OPEN' && usuario.id === ticket.requester.id)),
        canComment: puedeComentar(datos),
        canCommentInternal: puedeComentarInterno(usuario),
      },
    };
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

  /**
   * Cambia el estado respetando la máquina de estados:
   * - 409 si la transición no existe (por ejemplo, de abierto a cerrado);
   * - 403 si existe pero este usuario no puede hacerla;
   * - 400 si falta la nota que se exige (en espera, resuelto o reabierto);
   * - empezar a atender sin agente asigna al que lo hace; resolver y cerrar guardan su fecha; reabrir reinicia el plazo.
   */
  async changeStatus(usuario: AuthUser, id: string, dto: ChangeStatusDto) {
    const ticket = await this.prisma.ticket.findFirst({
      where: { AND: [{ id }, filtroDeVisibilidad(usuario)] },
      select: { id: true, status: true, priority: true, requesterId: true, assigneeId: true, category: { select: { slaHoursOverride: true } } },
    });
    if (!ticket) throw new NotFoundException('El ticket no existe');

    const desde = ticket.status;
    const hasta = dto.status;
    if (!esTransicionValida(desde, hasta)) {
      const posibles = TRANSICIONES[desde].map((e) => ETIQUETA_ESTADO[e]).join(', ');
      throw new ConflictException(
        `No se puede pasar de «${ETIQUETA_ESTADO[desde]}» a «${ETIQUETA_ESTADO[hasta]}».` + (posibles ? ` Desde ahí solo se puede ir a: ${posibles}.` : ' Un ticket cerrado ya no cambia.'),
      );
    }
    if (!transicionesPermitidas(usuario, ticket).includes(hasta)) throw new ForbiddenException('No tienes permiso para este cambio de estado');

    const nota = dto.note?.trim() || null;
    if (exigeNota(desde, hasta) && !nota) {
      throw new BadRequestException(hasta === 'RESOLVED' ? 'Describe la solución aplicada' : hasta === 'ON_HOLD' ? 'Explica por qué se pone en espera' : 'Explica por qué reabres el ticket');
    }

    const ahora = new Date();
    const data: Prisma.TicketUncheckedUpdateManyInput = { status: hasta };
    const autoAsignar = hasta === 'IN_PROGRESS' && !ticket.assigneeId;
    if (autoAsignar) data.assigneeId = usuario.id;
    if (hasta === 'RESOLVED') data.resolvedAt = ahora;
    if (hasta === 'CLOSED') data.closedAt = ahora;
    if (desde === 'RESOLVED' && hasta === 'IN_PROGRESS') {
      // Reabierto: deja de estar resuelto y el plazo vuelve a correr desde ahora.
      data.resolvedAt = null;
      data.dueAt = calcularVencimiento(ahora, ticket.priority, ticket.category.slaHoursOverride);
    }

    await this.prisma.$transaction(async (tx) => {
      // La condición `status: desde` evita pisar un cambio hecho al mismo tiempo por otra persona.
      const { count } = await tx.ticket.updateMany({ where: { id, status: desde }, data });
      if (count === 0) throw new ConflictException('El ticket cambió de estado mientras lo editabas. Recarga la página.');
      await tx.ticketEvent.create({ data: { ticketId: id, type: 'STATUS_CHANGE', fromStatus: desde, toStatus: hasta, note: nota, changedById: usuario.id } });
      if (autoAsignar) {
        await tx.ticketEvent.create({ data: { ticketId: id, type: 'ASSIGNMENT', note: `Asignado a ${usuario.name}`, changedById: usuario.id } });
      }
    });
    return this.get(usuario, id);
  }

  /** Asigna el ticket a un agente (o quita la asignación con `null`). Las reglas están en `validarAsignacion`. */
  async assign(usuario: AuthUser, id: string, dto: AssignDto) {
    const ticket = await this.prisma.ticket.findFirst({
      where: { AND: [{ id }, filtroDeVisibilidad(usuario)] },
      select: { id: true, status: true, requesterId: true, assigneeId: true, assignee: { select: { name: true } } },
    });
    if (!ticket) throw new NotFoundException('El ticket no existe');

    const resultado = validarAsignacion(usuario, ticket, dto.assigneeId);
    if (!resultado.ok) {
      switch (resultado.motivo) {
        case 'sin-permiso':
          throw new ForbiddenException('Solo el personal de atención puede asignar tickets');
        case 'solo-a-si-mismo':
          throw new ForbiddenException('Un agente solo puede asignarse el ticket a sí mismo');
        case 'cerrado':
          throw new ConflictException('Un ticket cerrado ya no se reasigna');
        case 'necesita-agente':
          throw new ConflictException('Un ticket en marcha necesita un agente: elige otro en vez de quitar la asignación');
      }
    }

    const destino = dto.assigneeId
      ? await this.prisma.user.findFirst({ where: { id: dto.assigneeId, active: true, role: { in: ['AGENT', 'ADMIN'] } }, select: { id: true, name: true } })
      : null;
    if (dto.assigneeId && !destino) throw new BadRequestException('Esa persona no existe o no puede atender tickets');

    if ((ticket.assigneeId ?? null) === (destino?.id ?? null)) return this.get(usuario, id); // ya estaba así: nada que registrar

    await this.prisma.$transaction([
      this.prisma.ticket.update({ where: { id }, data: { assigneeId: destino?.id ?? null } }),
      this.prisma.ticketEvent.create({
        data: {
          ticketId: id,
          type: 'ASSIGNMENT',
          note: destino ? `Asignado a ${destino.name}` : `Se quitó la asignación${ticket.assignee ? ` de ${ticket.assignee.name}` : ''}`,
          changedById: usuario.id,
        },
      }),
    ]);
    return this.get(usuario, id);
  }

  async comment(usuario: AuthUser, id: string, dto: CreateCommentDto) {
    const ticket = await this.prisma.ticket.findFirst({
      where: { AND: [{ id }, filtroDeVisibilidad(usuario)] },
      select: { id: true, status: true },
    });
    if (!ticket) throw new NotFoundException('El ticket no existe');
    if (!puedeComentar(ticket)) throw new ConflictException('El ticket está cerrado y ya no admite comentarios');
    const interno = dto.internal ?? false;
    if (interno && !puedeComentarInterno(usuario)) throw new ForbiddenException('Solo el personal puede escribir comentarios internos');

    return this.prisma.comment.create({
      data: { ticketId: id, authorId: usuario.id, body: dto.body, internal: interno },
      select: { id: true, body: true, internal: true, createdAt: true, author: { select: { id: true, name: true, role: true } } },
    });
  }
}
