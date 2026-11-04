import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { TicketStatus } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { calcularMetricas } from './domain/metricas.js';

const DIA_MS = 86_400_000;
const ESTADOS: readonly TicketStatus[] = ['OPEN', 'IN_PROGRESS', 'ON_HOLD', 'RESOLVED', 'CLOSED'];
const ACTIVOS: TicketStatus[] = ['OPEN', 'IN_PROGRESS', 'ON_HOLD'];

@Injectable()
export class MetricsService {
  private readonly zona: string;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    this.zona = config.getOrThrow<string>('TIMEZONE');
  }

  /**
   * Métricas de todos los tickets del sistema (por eso solo las ve un administrador).
   * Se leen únicamente los tickets que pueden afectar al periodo: los creados o resueltos en él y todos los que siguen activos.
   * El corte se amplía un día a cada lado y el recorte exacto por día lo hace `calcularMetricas` con la zona horaria.
   */
  async get(dias: number) {
    const ahora = new Date();
    const desde = new Date(ahora.getTime() - (dias + 1) * DIA_MS);

    const [tickets, porEstado, personal, categorias] = await Promise.all([
      this.prisma.ticket.findMany({
        where: { OR: [{ createdAt: { gte: desde } }, { resolvedAt: { gte: desde } }, { status: { in: ACTIVOS } }] },
        select: { status: true, priority: true, categoryId: true, assigneeId: true, createdAt: true, dueAt: true, resolvedAt: true },
      }),
      this.prisma.ticket.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.user.findMany({ where: { role: { in: ['AGENT', 'ADMIN'] } }, select: { id: true, name: true, active: true } }),
      this.prisma.category.findMany({ select: { id: true, name: true } }),
    ]);

    const conteo = new Map(porEstado.map((fila) => [fila.status, fila._count._all]));
    return {
      ...calcularMetricas(tickets, { ahora, dias, zona: this.zona, personal, categorias }),
      /** Foto de hoy de todos los tickets, de cualquier fecha. */
      byStatus: ESTADOS.map((status) => ({ status, count: conteo.get(status) ?? 0 })),
    };
  }
}
