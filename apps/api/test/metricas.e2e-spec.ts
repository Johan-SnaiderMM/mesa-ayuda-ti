import request from 'supertest';
import { entrar, levantarMundo, type Mundo, sembrarTicket } from './helpers.js';

const DIA = 24;

describe('Métricas (integración, PostgreSQL real)', () => {
  let m: Mundo;
  let admin: { Authorization: string };
  let agente: { Authorization: string };
  let solicitante: { Authorization: string };
  const api = () => request(m.app.getHttpServer());

  beforeAll(async () => {
    m = await levantarMundo();
    const { sol1, agente1, agente2 } = m.u;
    // Escenario con cifras conocidas (las horas son desde ahora hacia atrás).
    await sembrarTicket(m, { requester: sol1.id, assignee: agente1.id, priority: 'HIGH', status: 'RESOLVED', horasDesdeCreacion: 20, horasParaResolver: 5 }); // a tiempo (SLA 8 h)
    await sembrarTicket(m, { requester: sol1.id, assignee: agente1.id, priority: 'HIGH', status: 'RESOLVED', horasDesdeCreacion: 30, horasParaResolver: 12 }); // tarde
    await sembrarTicket(m, { requester: sol1.id, assignee: agente2.id, priority: 'CRITICAL', status: 'IN_PROGRESS', horasDesdeCreacion: 10 }); // vencido (SLA 4 h)
    await sembrarTicket(m, { requester: m.u.sol2.id, priority: 'LOW', status: 'OPEN', horasDesdeCreacion: 2, category: m.c.urgente }); // sin asignar
    await sembrarTicket(m, { requester: m.u.sol2.id, assignee: agente2.id, priority: 'MEDIUM', status: 'CLOSED', horasDesdeCreacion: 50, horasParaResolver: 3 }); // a tiempo
    await sembrarTicket(m, { requester: sol1.id, assignee: agente1.id, priority: 'LOW', status: 'CLOSED', horasDesdeCreacion: 40 * DIA, horasParaResolver: 10 }); // de hace 40 días: solo entra en el periodo de 90

    // Las sesiones se piden antes de armar las peticiones: dos peticiones de supertest a la vez sobre el mismo servidor se pisan.
    admin = await entrar(m.app, 'admin@test.local');
    agente = await entrar(m.app, 'agente1@test.local');
    solicitante = await entrar(m.app, 'sol1@test.local');
  });
  afterAll(async () => {
    await m.app.close();
  });

  it('solo los administradores pueden verlo: 401 sin sesión, 403 para agentes y solicitantes', async () => {
    await api().get('/api/metrics').expect(401);
    await api().get('/api/metrics').set(agente).expect(403);
    await api().get('/api/metrics').set(solicitante).expect(403);
    await api().get('/api/metrics').set(admin).expect(200);
  });

  it('el periodo es de 30 días por defecto y solo admite 7, 14, 30 o 90', async () => {
    const porDefecto = await api().get('/api/metrics').set(admin).expect(200);
    expect(porDefecto.body.period).toMatchObject({ days: 30, timeZone: 'America/Bogota' });
    expect(porDefecto.body.daily).toHaveLength(30);

    for (const malo of ['5', '0', '-7', 'abc', '30.5']) await api().get('/api/metrics').query({ days: malo }).set(admin).expect(400);
    await api().get('/api/metrics').query({ days: '7' }).set(admin).expect(200);
    await api().get('/api/metrics').query({ days: '90' }).set(admin).expect(200);
  });

  it('calcula el resumen del periodo con las cifras del escenario', async () => {
    const r = await api().get('/api/metrics').query({ days: 30 }).set(admin).expect(200);
    expect(r.body.summary).toEqual({
      active: 2, // el crítico en progreso y el abierto
      overdue: 1, // el crítico
      unassigned: 1, // el abierto
      created: 5, // el de hace 40 días queda fuera
      resolved: 3, // los dos resueltos y el cerrado
      slaCompliance: 0.667, // 2 de 3 a tiempo
      avgResolutionHours: 6.7, // (5 + 12 + 3) / 3
      medianResolutionHours: 5,
    });
  });

  it('con 90 días entra también el ticket antiguo', async () => {
    const r = await api().get('/api/metrics').query({ days: 90 }).set(admin).expect(200);
    expect(r.body.summary).toMatchObject({ created: 6, resolved: 4, active: 2 });
  });

  it('la foto por estado cuenta todos los tickets, sin importar la fecha', async () => {
    const r = await api().get('/api/metrics').set(admin).expect(200);
    expect(r.body.byStatus).toEqual([
      { status: 'OPEN', count: 1 },
      { status: 'IN_PROGRESS', count: 1 },
      { status: 'ON_HOLD', count: 0 },
      { status: 'RESOLVED', count: 2 },
      { status: 'CLOSED', count: 2 },
    ]);
  });

  it('reparte por prioridad, por agente y por categoría', async () => {
    const r = await api().get('/api/metrics').set(admin).expect(200);

    const alta = r.body.byPriority.find((p: { priority: string }) => p.priority === 'HIGH');
    expect(alta).toMatchObject({ slaHours: 8, created: 2, resolved: 2, slaCompliance: 0.5, avgResolutionHours: 8.5 });
    const critica = r.body.byPriority.find((p: { priority: string }) => p.priority === 'CRITICAL');
    expect(critica).toMatchObject({ active: 1, overdue: 1, resolved: 0, slaCompliance: null });

    // Carlos (agente1) resolvió 2 (uno tarde); Diana (agente2) resolvió 1 y tiene el crítico vencido; la administradora está libre.
    expect(r.body.byAgent.map((a: { id: string }) => a.id)).toEqual([m.u.agente1.id, m.u.agente2.id, m.u.admin.id]);
    expect(r.body.byAgent[0]).toMatchObject({ resolved: 2, active: 0, slaCompliance: 0.5 });
    expect(r.body.byAgent[1]).toMatchObject({ resolved: 1, active: 1, overdue: 1, slaCompliance: 1 });
    expect(r.body.byAgent[2]).toMatchObject({ resolved: 0, active: 0, slaCompliance: null });

    expect(r.body.byCategory).toEqual([
      { id: m.c.hardware, name: 'Hardware', created: 4 },
      { id: m.c.urgente, name: 'Urgente', created: 1 },
    ]);
  });

  it('la serie diaria suma lo mismo que el resumen', async () => {
    const r = await api().get('/api/metrics').query({ days: 30 }).set(admin).expect(200);
    const creados = (r.body.daily as { created: number }[]).reduce((s, d) => s + d.created, 0);
    const resueltos = (r.body.daily as { resolved: number }[]).reduce((s, d) => s + d.resolved, 0);
    expect(creados).toBe(r.body.summary.created);
    expect(resueltos).toBe(r.body.summary.resolved);
  });

  it('un agente desactivado sin trabajo no aparece; si resolvió tickets en el periodo, sigue apareciendo', async () => {
    const baja = await m.prisma.user.create({ data: { email: 'baja@test.local', name: 'Agente de baja', role: 'AGENT', active: false, passwordHash: 'x' } });
    await m.prisma.user.update({ where: { id: m.u.agente1.id }, data: { active: false } });
    const r = await api().get('/api/metrics').set(admin).expect(200);
    const ids = r.body.byAgent.map((a: { id: string }) => a.id);
    expect(ids).toContain(m.u.agente1.id); // desactivado, pero resolvió dos tickets
    expect(ids).not.toContain(baja.id); // desactivado y sin nada que mostrar
    await m.prisma.user.update({ where: { id: m.u.agente1.id }, data: { active: true } });
    await m.prisma.user.delete({ where: { id: baja.id } });
  });
});
