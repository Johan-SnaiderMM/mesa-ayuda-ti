import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import argon2 from 'argon2';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import type { Priority, Role, TicketStatus } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

export const CLAVE = 'Clave-de-pruebas-1';
const HASH = await argon2.hash(CLAVE);

export interface Mundo {
  app: INestApplication;
  prisma: PrismaService;
  /** Usuarios ya creados en la base, por nombre corto. */
  u: Record<'admin' | 'agente1' | 'agente2' | 'sol1' | 'sol2', { id: string; email: string; role: Role }>;
  /** Categorías creadas: `hardware` sin SLA propio y `urgente` con SLA de 2 horas. */
  c: { hardware: number; urgente: number };
}

/** Levanta la API completa (con la misma configuración que en producción) y la deja con datos mínimos. */
export async function levantarMundo(): Promise<Mundo> {
  const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = modulo.createNestApplication();
  configureApp(app);
  await app.init();
  const prisma = app.get(PrismaService);
  await vaciar(prisma);

  const crear = (email: string, name: string, role: Role) => prisma.user.create({ data: { email, name, role, passwordHash: HASH }, select: { id: true, email: true, role: true } });
  const [admin, agente1, agente2, sol1, sol2] = [
    await crear('admin@test.local', 'Admin', 'ADMIN'),
    await crear('agente1@test.local', 'Agente Uno', 'AGENT'),
    await crear('agente2@test.local', 'Agente Dos', 'AGENT'),
    await crear('sol1@test.local', 'Solicitante Uno', 'REQUESTER'),
    await crear('sol2@test.local', 'Solicitante Dos', 'REQUESTER'),
  ];
  const hardware = await prisma.category.create({ data: { name: 'Hardware' } });
  const urgente = await prisma.category.create({ data: { name: 'Urgente', slaHoursOverride: 2 } });
  return { app, prisma, u: { admin, agente1, agente2, sol1, sol2 }, c: { hardware: hardware.id, urgente: urgente.id } };
}

export async function vaciar(prisma: PrismaService): Promise<void> {
  await prisma.$executeRawUnsafe('TRUNCATE TABLE comments, ticket_events, tickets, categories, users RESTART IDENTITY CASCADE');
}

/** Inicia sesión por la API y devuelve el encabezado de autorización. */
export async function entrar(app: INestApplication, email: string): Promise<{ Authorization: string }> {
  const respuesta = await request(app.getHttpServer()).post('/api/auth/login').send({ email, password: CLAVE }).expect(200);
  return { Authorization: `Bearer ${(respuesta.body as { accessToken: string }).accessToken}` };
}

const HORA_MS = 3_600_000;
const SLA = { CRITICAL: 4, HIGH: 8, MEDIUM: 24, LOW: 72 } as const;

export interface DatosDeTicket {
  title?: string;
  requester: string;
  assignee?: string | null;
  status?: TicketStatus;
  priority?: Priority;
  category?: number;
  description?: string;
  horasDesdeCreacion?: number;
  /** Cuántas horas después de crearse se resolvió (para tickets en estado RESOLVED o CLOSED). */
  horasParaResolver?: number;
}

/** Crea un ticket directo en la base, para preparar escenarios sin pasar por la API. */
export async function sembrarTicket(m: Mundo, datos: DatosDeTicket) {
  const creado = new Date(Date.now() - (datos.horasDesdeCreacion ?? 0) * HORA_MS);
  const prioridad = datos.priority ?? 'MEDIUM';
  return m.prisma.ticket.create({
    data: {
      title: datos.title ?? 'Ticket de prueba',
      description: datos.description ?? 'Descripción de prueba suficientemente larga.',
      status: datos.status ?? 'OPEN',
      priority: prioridad,
      categoryId: datos.category ?? m.c.hardware,
      requesterId: datos.requester,
      assigneeId: datos.assignee ?? null,
      createdAt: creado,
      dueAt: new Date(creado.getTime() + SLA[prioridad] * HORA_MS),
      resolvedAt: datos.horasParaResolver === undefined ? null : new Date(creado.getTime() + datos.horasParaResolver * HORA_MS),
      closedAt: datos.status === 'CLOSED' && datos.horasParaResolver !== undefined ? new Date(creado.getTime() + (datos.horasParaResolver + 1) * HORA_MS) : null,
    },
  });
}
