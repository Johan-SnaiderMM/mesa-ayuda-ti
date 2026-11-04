import request from 'supertest';
import { entrar, levantarMundo, sembrarTicket, type Mundo } from './helpers.js';

const HORA = 3_600_000;
type Cabecera = { Authorization: string };

describe('Flujo de trabajo del ticket (integración, PostgreSQL real)', () => {
  let m: Mundo;
  let sol1: Cabecera;
  let sol2: Cabecera;
  let agente1: Cabecera;
  let agente2: Cabecera;
  let admin: Cabecera;
  const api = () => request(m.app.getHttpServer());

  const estado = (id: string, h: Cabecera, cuerpo: object) => api().patch(`/api/tickets/${id}/status`).set(h).send(cuerpo);
  const asignar = (id: string, h: Cabecera, assigneeId: string | null | undefined) => api().patch(`/api/tickets/${id}/assignee`).set(h).send(assigneeId === undefined ? {} : { assigneeId });
  const comentar = (id: string, h: Cabecera, cuerpo: object) => api().post(`/api/tickets/${id}/comments`).set(h).send(cuerpo);
  const detalle = async (id: string, h: Cabecera) => (await api().get(`/api/tickets/${id}`).set(h).expect(200)).body;

  beforeAll(async () => {
    m = await levantarMundo();
    [sol1, sol2, agente1, agente2, admin] = await Promise.all(['sol1', 'sol2', 'agente1', 'agente2', 'admin'].map((n) => entrar(m.app, `${n}@test.local`)));
  });
  afterAll(async () => {
    await m.app.close();
  });
  beforeEach(async () => {
    await m.prisma.comment.deleteMany();
    await m.prisma.ticketEvent.deleteMany();
    await m.prisma.ticket.deleteMany();
  });

  describe('ciclo de vida completo', () => {
    it('abierto → en progreso → en espera → en progreso → resuelto → cerrado, con historial y fechas', async () => {
      const t = await sembrarTicket(m, { requester: m.u.sol1.id });

      // 1) El agente empieza a atender: queda asignado a él automáticamente.
      let d = (await estado(t.id, agente1, { status: 'IN_PROGRESS' }).expect(200)).body;
      expect(d.status).toBe('IN_PROGRESS');
      expect(d.assignee.id).toBe(m.u.agente1.id);

      // 2) En espera: exige el motivo.
      await estado(t.id, agente1, { status: 'ON_HOLD' }).expect(400);
      d = (await estado(t.id, agente1, { status: 'ON_HOLD', note: 'Esperando el repuesto del proveedor' }).expect(200)).body;
      expect(d.status).toBe('ON_HOLD');

      // 3) Retoma (no pide nota).
      d = (await estado(t.id, agente1, { status: 'IN_PROGRESS' }).expect(200)).body;
      expect(d.status).toBe('IN_PROGRESS');

      // 4) Resuelve: exige la solución y guarda la fecha.
      await estado(t.id, agente1, { status: 'RESOLVED' }).expect(400);
      d = (await estado(t.id, agente1, { status: 'RESOLVED', note: '  Se cambió la fuente de poder.  ' }).expect(200)).body;
      expect(d.status).toBe('RESOLVED');
      expect(d.resolvedAt).not.toBeNull();
      expect(d.overdue).toBe(false);

      // 5) El solicitante confirma y lo cierra.
      d = (await estado(t.id, sol1, { status: 'CLOSED' }).expect(200)).body;
      expect(d.status).toBe('CLOSED');
      expect(d.closedAt).not.toBeNull();

      // El historial cuenta toda la historia, en orden, con quién hizo cada cosa.
      const cambios = (d.history as { type: string; fromStatus: string | null; toStatus: string | null; note: string | null; changedBy: { id: string } }[]).filter((e) => e.type === 'STATUS_CHANGE');
      expect(cambios.map((c) => `${c.fromStatus}>${c.toStatus}`)).toEqual(['OPEN>IN_PROGRESS', 'IN_PROGRESS>ON_HOLD', 'ON_HOLD>IN_PROGRESS', 'IN_PROGRESS>RESOLVED', 'RESOLVED>CLOSED']);
      expect(cambios[1].note).toBe('Esperando el repuesto del proveedor');
      expect(cambios[3].note).toBe('Se cambió la fuente de poder.'); // sin los espacios de los bordes
      expect(cambios[4].changedBy.id).toBe(m.u.sol1.id);
      expect((d.history as { type: string }[]).some((e) => e.type === 'ASSIGNMENT')).toBe(true); // la auto-asignación quedó registrada
    });
  });

  describe('transiciones que no existen (409)', () => {
    it.each([
      ['OPEN', 'RESOLVED'],
      ['OPEN', 'CLOSED'],
      ['OPEN', 'ON_HOLD'],
      ['IN_PROGRESS', 'CLOSED'],
      ['IN_PROGRESS', 'OPEN'],
      ['ON_HOLD', 'RESOLVED'],
      ['RESOLVED', 'ON_HOLD'],
    ] as const)('de %s a %s', async (desde, hasta) => {
      const t = await sembrarTicket(m, { requester: m.u.sol1.id, status: desde, assignee: desde === 'OPEN' ? null : m.u.agente1.id });
      const r = await estado(t.id, admin, { status: hasta, note: 'nota' }).expect(409);
      expect(r.body.message).toContain('No se puede pasar de');
    });

    it('un ticket cerrado ya no cambia, ni para el administrador', async () => {
      const t = await sembrarTicket(m, { requester: m.u.sol1.id, status: 'CLOSED', assignee: m.u.agente1.id });
      for (const hasta of ['OPEN', 'IN_PROGRESS', 'RESOLVED']) {
        const r = await estado(t.id, admin, { status: hasta, note: 'nota' }).expect(409);
        expect(r.body.message).toContain('ya no cambia');
      }
    });

    it('pasar al mismo estado en el que ya está también es un 409', async () => {
      const t = await sembrarTicket(m, { requester: m.u.sol1.id, status: 'IN_PROGRESS', assignee: m.u.agente1.id });
      await estado(t.id, agente1, { status: 'IN_PROGRESS' }).expect(409);
    });

    it('un estado inventado o campos de más dan 400', async () => {
      const t = await sembrarTicket(m, { requester: m.u.sol1.id });
      await estado(t.id, agente1, { status: 'VOLANDO' }).expect(400);
      await estado(t.id, agente1, { status: 'IN_PROGRESS', assigneeId: m.u.agente2.id }).expect(400);
    });

    it('dos personas que hacen el mismo cambio a la vez: una gana y la otra recibe 409 (no se registra dos veces)', async () => {
      const t = await sembrarTicket(m, { requester: m.u.sol1.id });
      // El administrador siempre ve el ticket, así que el que pierde la carrera recibe un 409 y no un 404.
      const [a, b] = await Promise.all([estado(t.id, agente1, { status: 'IN_PROGRESS' }), estado(t.id, admin, { status: 'IN_PROGRESS' })]);
      expect([a.status, b.status].sort((x, y) => x - y)).toEqual([200, 409]);
      const cambios = await m.prisma.ticketEvent.count({ where: { ticketId: t.id, type: 'STATUS_CHANGE', toStatus: 'IN_PROGRESS' } });
      expect(cambios).toBe(1);
    });
  });

  describe('lo que puede hacer cada rol', () => {
    it('el solicitante NO puede empezar, poner en espera ni resolver su propio ticket (403)', async () => {
      const abierto = await sembrarTicket(m, { requester: m.u.sol1.id });
      await estado(abierto.id, sol1, { status: 'IN_PROGRESS' }).expect(403);
      const enCurso = await sembrarTicket(m, { requester: m.u.sol1.id, status: 'IN_PROGRESS', assignee: m.u.agente1.id });
      await estado(enCurso.id, sol1, { status: 'RESOLVED', note: 'lo resolví yo' }).expect(403);
      await estado(enCurso.id, sol1, { status: 'ON_HOLD', note: 'espera' }).expect(403);
    });

    it('un solicitante no puede tocar el ticket de otro (404)', async () => {
      const t = await sembrarTicket(m, { requester: m.u.sol1.id, status: 'RESOLVED', assignee: m.u.agente1.id });
      await estado(t.id, sol2, { status: 'CLOSED' }).expect(404);
    });

    it('un agente no puede cambiar el estado de un ticket que es de otro agente (404)', async () => {
      const t = await sembrarTicket(m, { requester: m.u.sol1.id, status: 'IN_PROGRESS', assignee: m.u.agente2.id });
      await estado(t.id, agente1, { status: 'RESOLVED', note: 'intento' }).expect(404);
    });

    it('el detalle trae solo las acciones que ese usuario puede hacer', async () => {
      const t = await sembrarTicket(m, { requester: m.u.sol1.id, status: 'RESOLVED', assignee: m.u.agente1.id });
      const comoSolicitante = (await detalle(t.id, sol1)).permissions;
      expect(comoSolicitante).toEqual({ transitions: ['CLOSED', 'IN_PROGRESS'], canAssign: false, canEdit: false, canComment: true, canCommentInternal: false });
      const comoAgente = (await detalle(t.id, agente1)).permissions;
      expect(comoAgente).toEqual({ transitions: ['CLOSED', 'IN_PROGRESS'], canAssign: true, canEdit: true, canComment: true, canCommentInternal: true });

      const abierto = await sembrarTicket(m, { requester: m.u.sol1.id });
      expect((await detalle(abierto.id, sol1)).permissions).toMatchObject({ transitions: [], canEdit: true });
      expect((await detalle(abierto.id, agente1)).permissions.transitions).toEqual(['IN_PROGRESS']);

      const cerrado = await sembrarTicket(m, { requester: m.u.sol1.id, status: 'CLOSED', assignee: m.u.agente1.id });
      expect((await detalle(cerrado.id, admin)).permissions).toEqual({ transitions: [], canAssign: false, canEdit: false, canComment: false, canCommentInternal: true });
    });
  });

  describe('reapertura', () => {
    it('el solicitante reabre un ticket resuelto con un motivo: vuelve a en progreso, conserva al agente y reinicia el plazo', async () => {
      const t = await sembrarTicket(m, { requester: m.u.sol1.id, status: 'RESOLVED', assignee: m.u.agente1.id, priority: 'HIGH', horasDesdeCreacion: 30 });
      await m.prisma.ticket.update({ where: { id: t.id }, data: { resolvedAt: new Date() } });

      await estado(t.id, sol1, { status: 'IN_PROGRESS' }).expect(400); // sin motivo
      const antes = Date.now();
      const d = (await estado(t.id, sol1, { status: 'IN_PROGRESS', note: 'Sigue sin imprimir' }).expect(200)).body;

      expect(d.status).toBe('IN_PROGRESS');
      expect(d.assignee.id).toBe(m.u.agente1.id);
      expect(d.resolvedAt).toBeNull();
      expect(d.overdue).toBe(false);
      const plazo = new Date(d.dueAt as string).getTime() - antes;
      expect(plazo).toBeGreaterThan(8 * HORA - 5_000);
      expect(plazo).toBeLessThan(8 * HORA + 5_000);
    });
  });

  describe('asignación', () => {
    it('un agente se asigna un ticket abierto; queda registrado y pasa a verlo en «asignados a mí»', async () => {
      const t = await sembrarTicket(m, { requester: m.u.sol1.id });
      const d = (await asignar(t.id, agente1, m.u.agente1.id).expect(200)).body;
      expect(d.assignee.id).toBe(m.u.agente1.id);
      expect(d.history.at(-1)).toMatchObject({ type: 'ASSIGNMENT', note: 'Asignado a Agente Uno' });
      const lista = (await api().get('/api/tickets?assignedToMe=true').set(agente1).expect(200)).body;
      expect(lista.data.map((x: { id: string }) => x.id)).toEqual([t.id]);
    });

    it('un agente NO puede asignárselo a otra persona (403); el administrador sí', async () => {
      const t = await sembrarTicket(m, { requester: m.u.sol1.id });
      await asignar(t.id, agente1, m.u.agente2.id).expect(403);
      const d = (await asignar(t.id, admin, m.u.agente2.id).expect(200)).body;
      expect(d.assignee.id).toBe(m.u.agente2.id);
    });

    it('al reasignar, el agente anterior deja de verlo (404) y el nuevo lo ve', async () => {
      const t = await sembrarTicket(m, { requester: m.u.sol1.id, status: 'IN_PROGRESS', assignee: m.u.agente1.id });
      await api().get(`/api/tickets/${t.id}`).set(agente2).expect(404);
      await asignar(t.id, admin, m.u.agente2.id).expect(200);
      await api().get(`/api/tickets/${t.id}`).set(agente1).expect(404);
      await api().get(`/api/tickets/${t.id}`).set(agente2).expect(200);
    });

    it('el solicitante no puede asignar (403)', async () => {
      const t = await sembrarTicket(m, { requester: m.u.sol1.id });
      await asignar(t.id, sol1, m.u.agente1.id).expect(403);
    });

    it('solo se puede asignar a personal de atención activo: a un solicitante, a un inexistente o a un desactivado da 400', async () => {
      const t = await sembrarTicket(m, { requester: m.u.sol1.id });
      await asignar(t.id, admin, m.u.sol2.id).expect(400);
      await asignar(t.id, admin, '01a1a529-17f9-72e1-8408-91560531a2b3').expect(400);
      await m.prisma.user.update({ where: { id: m.u.agente2.id }, data: { active: false } });
      await asignar(t.id, admin, m.u.agente2.id).expect(400);
      await m.prisma.user.update({ where: { id: m.u.agente2.id }, data: { active: true } });
    });

    it('quitar la asignación: se puede en un ticket abierto, no en uno en marcha (409)', async () => {
      const abierto = await sembrarTicket(m, { requester: m.u.sol1.id, assignee: m.u.agente1.id });
      const d = (await asignar(abierto.id, admin, null).expect(200)).body;
      expect(d.assignee).toBeNull();
      expect(d.history.at(-1).note).toContain('Se quitó la asignación de Agente Uno');

      const enCurso = await sembrarTicket(m, { requester: m.u.sol1.id, status: 'IN_PROGRESS', assignee: m.u.agente1.id });
      await asignar(enCurso.id, admin, null).expect(409);
    });

    it('un ticket cerrado no se reasigna (409)', async () => {
      const t = await sembrarTicket(m, { requester: m.u.sol1.id, status: 'CLOSED', assignee: m.u.agente1.id });
      await asignar(t.id, admin, m.u.agente2.id).expect(409);
    });

    it('asignar a quien ya lo tiene no hace nada ni deja rastro en el historial', async () => {
      const t = await sembrarTicket(m, { requester: m.u.sol1.id, status: 'IN_PROGRESS', assignee: m.u.agente1.id });
      await asignar(t.id, admin, m.u.agente1.id).expect(200);
      expect(await m.prisma.ticketEvent.count({ where: { ticketId: t.id } })).toBe(0);
    });

    it('rechaza un cuerpo sin assigneeId o con un id que no es UUID (400)', async () => {
      const t = await sembrarTicket(m, { requester: m.u.sol1.id });
      await asignar(t.id, admin, undefined).expect(400);
      await asignar(t.id, admin, 'no-es-uuid').expect(400);
    });
  });

  describe('comentarios', () => {
    it('el solicitante y el agente conversan; cada comentario trae su autor', async () => {
      const t = await sembrarTicket(m, { requester: m.u.sol1.id, status: 'IN_PROGRESS', assignee: m.u.agente1.id });
      const c1 = (await comentar(t.id, sol1, { body: '  ¿Alguna novedad?  ' }).expect(201)).body;
      expect(c1).toMatchObject({ body: '¿Alguna novedad?', internal: false, author: { id: m.u.sol1.id, role: 'REQUESTER' } });
      await comentar(t.id, agente1, { body: 'Estoy revisándolo.' }).expect(201);
      const d = await detalle(t.id, sol1);
      expect(d.comments.map((c: { body: string }) => c.body)).toEqual(['¿Alguna novedad?', 'Estoy revisándolo.']);
    });

    it('el solicitante no puede escribir comentarios internos (403); el personal sí, y el solicitante no los ve', async () => {
      const t = await sembrarTicket(m, { requester: m.u.sol1.id, status: 'IN_PROGRESS', assignee: m.u.agente1.id });
      await comentar(t.id, sol1, { body: 'Intento interno', internal: true }).expect(403);
      await comentar(t.id, agente1, { body: 'Nota solo para el equipo', internal: true }).expect(201);
      expect((await detalle(t.id, sol1)).comments).toHaveLength(0);
      expect((await detalle(t.id, agente1)).comments).toHaveLength(1);
    });

    it('un comentario vacío o demasiado largo da 400', async () => {
      const t = await sembrarTicket(m, { requester: m.u.sol1.id });
      await comentar(t.id, sol1, { body: '   ' }).expect(400);
      await comentar(t.id, sol1, { body: 'x'.repeat(4001) }).expect(400);
      await comentar(t.id, sol1, {}).expect(400);
    });

    it('no se puede comentar en un ticket cerrado (409) ni en uno que no se ve (404)', async () => {
      const cerrado = await sembrarTicket(m, { requester: m.u.sol1.id, status: 'CLOSED', assignee: m.u.agente1.id });
      await comentar(cerrado.id, sol1, { body: 'Tarde' }).expect(409);
      const ajeno = await sembrarTicket(m, { requester: m.u.sol1.id });
      await comentar(ajeno.id, sol2, { body: 'Metiche' }).expect(404);
    });

    it('un comentario no cambia el estado ni crea eventos en el historial', async () => {
      const t = await sembrarTicket(m, { requester: m.u.sol1.id });
      await comentar(t.id, sol1, { body: 'Solo un comentario' }).expect(201);
      expect(await m.prisma.ticketEvent.count({ where: { ticketId: t.id } })).toBe(0);
      expect((await detalle(t.id, sol1)).status).toBe('OPEN');
    });
  });

  describe('personas asignables', () => {
    it('el personal ve a los agentes y administradores activos; el solicitante no puede consultarlo (403)', async () => {
      const r = await api().get('/api/users/assignable').set(agente1).expect(200);
      expect(r.body.map((u: { name: string }) => u.name)).toEqual(['Admin', 'Agente Dos', 'Agente Uno']);
      expect(r.body.every((u: { role: string }) => u.role !== 'REQUESTER')).toBe(true);
      await api().get('/api/users/assignable').set(sol1).expect(403);
    });

    it('no incluye a los desactivados', async () => {
      await m.prisma.user.update({ where: { id: m.u.agente2.id }, data: { active: false } });
      const r = await api().get('/api/users/assignable').set(admin).expect(200);
      expect(r.body.map((u: { name: string }) => u.name)).not.toContain('Agente Dos');
      await m.prisma.user.update({ where: { id: m.u.agente2.id }, data: { active: true } });
    });
  });
});
