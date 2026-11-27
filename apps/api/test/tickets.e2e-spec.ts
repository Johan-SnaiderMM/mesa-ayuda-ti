import request from 'supertest';
import type { Priority, TicketStatus } from '../src/generated/prisma/client.js';
import { entrar, levantarMundo, type Mundo } from './helpers.js';

const HORA = 3_600_000;

describe('Tickets (integración, PostgreSQL real)', () => {
  let m: Mundo;
  let sol1: { Authorization: string };
  let agente1: { Authorization: string };
  let admin: { Authorization: string };
  const api = () => request(m.app.getHttpServer());

  /** Crea un ticket directo en la base, para preparar escenarios sin pasar por la API. */
  async function sembrar(datos: { title: string; requester: string; assignee?: string | null; status?: TicketStatus; priority?: Priority; category?: number; description?: string; horasDesdeCreacion?: number }) {
    const creado = new Date(Date.now() - (datos.horasDesdeCreacion ?? 0) * HORA);
    const prioridad = datos.priority ?? 'MEDIUM';
    const horas = { CRITICAL: 4, HIGH: 8, MEDIUM: 24, LOW: 72 }[prioridad];
    return m.prisma.ticket.create({
      data: {
        title: datos.title,
        description: datos.description ?? 'Descripción de prueba suficientemente larga.',
        status: datos.status ?? 'OPEN',
        priority: prioridad,
        categoryId: datos.category ?? m.c.hardware,
        requesterId: datos.requester,
        assigneeId: datos.assignee ?? null,
        createdAt: creado,
        dueAt: new Date(creado.getTime() + horas * HORA),
      },
    });
  }

  beforeAll(async () => {
    m = await levantarMundo();
    [sol1, agente1, admin] = await Promise.all([entrar(m.app, 'sol1@test.local'), entrar(m.app, 'agente1@test.local'), entrar(m.app, 'admin@test.local')]);
  });
  afterAll(async () => {
    await m.app.close();
  });

  describe('crear', () => {
    it('crea un ticket abierto con código, plazo según la prioridad y primer registro del historial', async () => {
      const antes = Date.now();
      const r = await api().post('/api/tickets').set(sol1).send({ title: 'La impresora no imprime', description: 'Se atasca el papel y queda la luz roja.', categoryId: m.c.hardware, priority: 'HIGH' }).expect(201);
      expect(r.body).toMatchObject({ status: 'OPEN', priority: 'HIGH', code: expect.stringMatching(/^TKT-\d{4}$/), overdue: false });
      expect(r.body.requester.id).toBe(m.u.sol1.id);
      expect(r.body.assignee).toBeNull();
      const plazo = new Date(r.body.dueAt as string).getTime() - antes;
      expect(plazo).toBeGreaterThan(8 * HORA - 5_000);
      expect(plazo).toBeLessThan(8 * HORA + 5_000);

      const detalle = await api().get(`/api/tickets/${r.body.id as string}`).set(sol1).expect(200);
      expect(detalle.body.history).toHaveLength(1);
      expect(detalle.body.history[0]).toMatchObject({ fromStatus: null, toStatus: 'OPEN' });
    });

    it('la prioridad por defecto es MEDIUM (24 h)', async () => {
      const r = await api().post('/api/tickets').set(sol1).send({ title: 'Sin prioridad elegida', description: 'No indico la prioridad a propósito.', categoryId: m.c.hardware }).expect(201);
      expect(r.body.priority).toBe('MEDIUM');
    });

    it('una categoría con SLA propio manda sobre la prioridad (2 h en vez de 72 h)', async () => {
      const antes = Date.now();
      const r = await api().post('/api/tickets').set(sol1).send({ title: 'Caso con categoría urgente', description: 'La categoría Urgente tiene SLA de 2 horas.', categoryId: m.c.urgente, priority: 'LOW' }).expect(201);
      const plazo = new Date(r.body.dueAt as string).getTime() - antes;
      expect(plazo).toBeGreaterThan(2 * HORA - 5_000);
      expect(plazo).toBeLessThan(2 * HORA + 5_000);
    });

    it('rechaza una categoría que no existe (400) y datos inválidos (400)', async () => {
      await api().post('/api/tickets').set(sol1).send({ title: 'Categoría fantasma', description: 'Esta categoría no existe en la base.', categoryId: 9999 }).expect(400);
      await api().post('/api/tickets').set(sol1).send({ title: 'x', description: 'corta', categoryId: 'uno' }).expect(400);
      await api().post('/api/tickets').set(sol1).send({ title: 'Título válido', description: 'Descripción válida y larga.', categoryId: m.c.hardware, requesterId: m.u.sol2.id }).expect(400); // no se puede crear a nombre de otro
    });

    it('exige iniciar sesión', async () => {
      await api().post('/api/tickets').send({ title: 'Sin sesión', description: 'No debería crearse nunca.', categoryId: m.c.hardware }).expect(401);
    });
  });

  describe('quién ve qué', () => {
    let delSol1: string;
    let delSol2: string;
    let asignadoA1: string;
    let asignadoA2: string;
    let sinAgente: string;

    beforeAll(async () => {
      await m.prisma.comment.deleteMany();
      await m.prisma.ticketEvent.deleteMany();
      await m.prisma.ticket.deleteMany();
      delSol1 = (await sembrar({ title: 'Ticket de Solicitante Uno', requester: m.u.sol1.id })).id;
      delSol2 = (await sembrar({ title: 'Ticket de Solicitante Dos', requester: m.u.sol2.id })).id;
      asignadoA1 = (await sembrar({ title: 'Asignado al agente uno', requester: m.u.sol2.id, assignee: m.u.agente1.id, status: 'IN_PROGRESS' })).id;
      asignadoA2 = (await sembrar({ title: 'Asignado al agente dos', requester: m.u.sol2.id, assignee: m.u.agente2.id, status: 'IN_PROGRESS' })).id;
      sinAgente = (await sembrar({ title: 'Nadie lo atiende todavía', requester: m.u.sol1.id })).id;
    });

    const ids = (cuerpo: { data: { id: string }[] }) => cuerpo.data.map((t) => t.id).sort();

    it('el solicitante solo ve los suyos', async () => {
      const r = await api().get('/api/tickets').set(sol1).expect(200);
      expect(ids(r.body)).toEqual([delSol1, sinAgente].sort());
      expect(r.body.meta.total).toBe(2);
    });

    it('el agente ve los asignados a él y los que no tienen agente, pero no los de otro agente', async () => {
      const r = await api().get('/api/tickets').set(agente1).expect(200);
      expect(ids(r.body)).toEqual([delSol1, delSol2, asignadoA1, sinAgente].sort());
      expect(ids(r.body)).not.toContain(asignadoA2);
    });

    it('el administrador ve todos', async () => {
      const r = await api().get('/api/tickets').set(admin).expect(200);
      expect(r.body.meta.total).toBe(5);
    });

    it('el detalle de un ticket ajeno responde 404 (no revela que existe), no 403', async () => {
      await api().get(`/api/tickets/${delSol2}`).set(sol1).expect(404);
      await api().get(`/api/tickets/${asignadoA2}`).set(agente1).expect(404);
      await api().get(`/api/tickets/${delSol1}`).set(sol1).expect(200);
      await api().get(`/api/tickets/${asignadoA2}`).set(admin).expect(200);
    });

    it('un id que no es UUID da 400; uno bien formado pero inexistente da 404', async () => {
      await api().get('/api/tickets/no-es-uuid').set(admin).expect(400);
      await api().get('/api/tickets/01a1a529-17f9-72e1-8408-91560531a2b3').set(admin).expect(404);
    });

    it('el solicitante no ve los comentarios internos; el agente sí', async () => {
      await m.prisma.comment.create({ data: { ticketId: delSol1, authorId: m.u.agente1.id, body: 'Se ve para todos', internal: false } });
      await m.prisma.comment.create({ data: { ticketId: delSol1, authorId: m.u.agente1.id, body: 'Nota interna del equipo', internal: true } });

      const comoSolicitante = await api().get(`/api/tickets/${delSol1}`).set(sol1).expect(200);
      expect(comoSolicitante.body.comments.map((c: { body: string }) => c.body)).toEqual(['Se ve para todos']);

      const comoAgente = await api().get(`/api/tickets/${delSol1}`).set(agente1).expect(200);
      expect(comoAgente.body.comments.map((c: { body: string }) => c.body)).toEqual(['Se ve para todos', 'Nota interna del equipo']);
    });
  });

  describe('lista: filtros, búsqueda, orden y paginación', () => {
    beforeAll(async () => {
      await m.prisma.comment.deleteMany();
      await m.prisma.ticketEvent.deleteMany();
      await m.prisma.ticket.deleteMany();
      // 12 tickets del solicitante uno, con prioridades, estados y antigüedades distintas.
      for (let i = 1; i <= 12; i++) {
        await sembrar({
          title: `Caso número ${i}`,
          requester: m.u.sol1.id,
          priority: (['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const)[i % 4],
          status: i % 3 === 0 ? 'RESOLVED' : 'OPEN',
          category: i % 2 === 0 ? m.c.urgente : m.c.hardware,
          horasDesdeCreacion: i * 3,
          description: i === 5 ? 'Se rompió la pantalla del monitor' : 'Texto genérico para el resto de los casos.',
        });
      }
    });

    it('pagina sin repetir ni saltar filas y reporta el total', async () => {
      const p1 = await api().get('/api/tickets?page=1&pageSize=5').set(sol1).expect(200);
      const p2 = await api().get('/api/tickets?page=2&pageSize=5').set(sol1).expect(200);
      const p3 = await api().get('/api/tickets?page=3&pageSize=5').set(sol1).expect(200);
      expect(p1.body.meta).toEqual({ page: 1, pageSize: 5, total: 12, totalPages: 3 });
      expect([p1, p2, p3].map((p) => p.body.data.length)).toEqual([5, 5, 2]);
      const todos = [...p1.body.data, ...p2.body.data, ...p3.body.data].map((t: { id: string }) => t.id);
      expect(new Set(todos).size).toBe(12);
    });

    it('filtra por estado, prioridad y categoría, y los filtros se combinan', async () => {
      const resueltos = await api().get('/api/tickets?status=RESOLVED&pageSize=50').set(sol1).expect(200);
      expect(resueltos.body.meta.total).toBe(4);
      expect(resueltos.body.data.every((t: { status: string }) => t.status === 'RESOLVED')).toBe(true);

      const criticos = await api().get('/api/tickets?priority=CRITICAL&pageSize=50').set(sol1).expect(200);
      expect(criticos.body.data.every((t: { priority: string }) => t.priority === 'CRITICAL')).toBe(true);

      const combinado = await api().get(`/api/tickets?status=OPEN&categoryId=${m.c.urgente}&pageSize=50`).set(sol1).expect(200);
      expect(combinado.body.data.every((t: { status: string; category: { id: number } }) => t.status === 'OPEN' && t.category.id === m.c.urgente)).toBe(true);
    });

    it('busca por texto en el título o la descripción, sin importar mayúsculas', async () => {
      const r = await api().get('/api/tickets?q=PANTALLA').set(sol1).expect(200);
      expect(r.body.data.map((t: { title: string }) => t.title)).toEqual(['Caso número 5']);
      const titulo = await api().get('/api/tickets?q=caso número 1').set(sol1).expect(200);
      expect(titulo.body.meta.total).toBe(4); // 1, 10, 11 y 12
    });

    it('busca por código: «TKT-0007» o solo «7», con el número real del ticket', async () => {
      const objetivo = await m.prisma.ticket.findFirstOrThrow({ where: { title: 'Caso número 7' } });
      const codigo = `TKT-${String(objetivo.number).padStart(4, '0')}`;
      for (const q of [codigo, codigo.toLowerCase(), String(objetivo.number)]) {
        const r = await api().get(`/api/tickets?q=${q}`).set(sol1).expect(200);
        expect(r.body.data.some((t: { id: string; code: string }) => t.id === objetivo.id && t.code === codigo)).toBe(true);
      }
    });

    it('overdue=true devuelve solo los que pasaron su plazo sin resolverse', async () => {
      const r = await api().get('/api/tickets?overdue=true&pageSize=50').set(sol1).expect(200);
      expect(r.body.data.length).toBeGreaterThan(0);
      expect(r.body.data.every((t: { overdue: boolean; status: string }) => t.overdue && t.status !== 'RESOLVED' && t.status !== 'CLOSED')).toBe(true);
    });

    it('ordena por la fecha límite, ascendente o descendente', async () => {
      const asc = await api().get('/api/tickets?sort=dueAt&order=asc&pageSize=50').set(sol1).expect(200);
      const fechas = asc.body.data.map((t: { dueAt: string }) => new Date(t.dueAt).getTime());
      expect(fechas).toEqual([...fechas].sort((a, b) => a - b));
      const desc = await api().get('/api/tickets?sort=dueAt&order=desc&pageSize=50').set(sol1).expect(200);
      expect(desc.body.data[0].id).toBe(asc.body.data.at(-1).id);
    });

    it('rechaza parámetros inválidos con 400', async () => {
      await api().get('/api/tickets?sort=urgencia').set(sol1).expect(400);
      await api().get('/api/tickets?page=0').set(sol1).expect(400);
      await api().get('/api/tickets?pageSize=500').set(sol1).expect(400);
      await api().get('/api/tickets?sort=password').set(sol1).expect(400);
      await api().get('/api/tickets?status=INVENTADO').set(sol1).expect(400);
    });

    it('assignedToMe devuelve solo lo asignado al agente que pregunta', async () => {
      const mio = await sembrar({ title: 'Este es del agente uno', requester: m.u.sol2.id, assignee: m.u.agente1.id, status: 'IN_PROGRESS' });
      const r = await api().get('/api/tickets?assignedToMe=true').set(agente1).expect(200);
      expect(r.body.data.map((t: { id: string }) => t.id)).toEqual([mio.id]);
    });
  });

  describe('lista ordenada por urgencia (el orden por defecto)', () => {
    const nombres = (cuerpo: { data: { title: string }[] }) => cuerpo.data.map((t) => t.title);
    // Vencidos primero (D, C, A), luego los que están a tiempo (B, G, F) y al final los resueltos (E).
    const ESPERADO = ['D crítico vencido', 'C alto vencido', 'A bajo vencido', 'B crítico a tiempo', 'G alto a tiempo', 'F medio a tiempo', 'E crítico resuelto'];

    beforeAll(async () => {
      await m.prisma.comment.deleteMany();
      await m.prisma.ticketEvent.deleteMany();
      await m.prisma.ticket.deleteMany();
      // Se siembran revueltos a propósito: el orden de creación no coincide con el de urgencia.
      await sembrar({ title: 'F medio a tiempo', requester: m.u.sol1.id, priority: 'MEDIUM', horasDesdeCreacion: 2 });
      await sembrar({ title: 'A bajo vencido', requester: m.u.sol1.id, priority: 'LOW', horasDesdeCreacion: 100 }); // plazo 72 h: venció hace 28 h
      await sembrar({ title: 'E crítico resuelto', requester: m.u.sol1.id, priority: 'CRITICAL', status: 'RESOLVED', horasDesdeCreacion: 10 });
      await sembrar({ title: 'G alto a tiempo', requester: m.u.sol1.id, priority: 'HIGH', horasDesdeCreacion: 1 });
      await sembrar({ title: 'C alto vencido', requester: m.u.sol1.id, priority: 'HIGH', horasDesdeCreacion: 20 }); // plazo 8 h: venció hace 12 h
      await sembrar({ title: 'B crítico a tiempo', requester: m.u.sol1.id, priority: 'CRITICAL', horasDesdeCreacion: 1 });
      await sembrar({ title: 'D crítico vencido', requester: m.u.sol1.id, priority: 'CRITICAL', status: 'IN_PROGRESS', assignee: m.u.agente1.id, horasDesdeCreacion: 10 }); // plazo 4 h: venció hace 6 h
    });

    it('sin pedir un orden, devuelve primero lo más urgente', async () => {
      const r = await api().get('/api/tickets?pageSize=50').set(sol1).expect(200);
      expect(nombres(r.body)).toEqual(ESPERADO);
    });

    it('sort=urgency&order=desc es lo mismo que el orden por defecto, y asc lo invierte', async () => {
      const desc = await api().get('/api/tickets?sort=urgency&order=desc&pageSize=50').set(sol1).expect(200);
      expect(nombres(desc.body)).toEqual(ESPERADO);
      const asc = await api().get('/api/tickets?sort=urgency&order=asc&pageSize=50').set(sol1).expect(200);
      expect(nombres(asc.body)).toEqual([...ESPERADO].reverse());
    });

    it('la paginación respeta el orden de urgencia y reporta el total', async () => {
      const p1 = await api().get('/api/tickets?page=1&pageSize=3').set(sol1).expect(200);
      const p2 = await api().get('/api/tickets?page=2&pageSize=3').set(sol1).expect(200);
      const p3 = await api().get('/api/tickets?page=3&pageSize=3').set(sol1).expect(200);
      expect(p1.body.meta).toEqual({ page: 1, pageSize: 3, total: 7, totalPages: 3 });
      expect([...nombres(p1.body), ...nombres(p2.body), ...nombres(p3.body)]).toEqual(ESPERADO);
      expect(p3.body.data).toHaveLength(1);
    });

    it('se combina con los filtros', async () => {
      const criticos = await api().get('/api/tickets?priority=CRITICAL&pageSize=50').set(sol1).expect(200);
      expect(nombres(criticos.body)).toEqual(['D crítico vencido', 'B crítico a tiempo', 'E crítico resuelto']);
      const vencidos = await api().get('/api/tickets?overdue=true&pageSize=50').set(sol1).expect(200);
      expect(nombres(vencidos.body)).toEqual(['D crítico vencido', 'C alto vencido', 'A bajo vencido']);
    });

    it('marca como vencidos solo los que corresponden', async () => {
      const r = await api().get('/api/tickets?pageSize=50').set(sol1).expect(200);
      expect(r.body.data.filter((t: { overdue: boolean }) => t.overdue).map((t: { title: string }) => t.title)).toEqual(['D crítico vencido', 'C alto vencido', 'A bajo vencido']);
    });

    it('una página fuera de rango devuelve la lista vacía con el total correcto', async () => {
      const r = await api().get('/api/tickets?page=9&pageSize=3').set(sol1).expect(200);
      expect(r.body.data).toEqual([]);
      expect(r.body.meta.total).toBe(7);
    });
  });

  describe('editar', () => {
    let abierto: string;
    let enCurso: string;
    let cerrado: string;
    let ajeno: string;

    beforeAll(async () => {
      await m.prisma.comment.deleteMany();
      await m.prisma.ticketEvent.deleteMany();
      await m.prisma.ticket.deleteMany();
      abierto = (await sembrar({ title: 'Ticket abierto del uno', requester: m.u.sol1.id, priority: 'LOW', horasDesdeCreacion: 1 })).id;
      enCurso = (await sembrar({ title: 'Ticket en curso del uno', requester: m.u.sol1.id, status: 'IN_PROGRESS', assignee: m.u.agente1.id })).id;
      cerrado = (await sembrar({ title: 'Ticket cerrado del uno', requester: m.u.sol1.id, status: 'CLOSED', assignee: m.u.agente1.id })).id;
      ajeno = (await sembrar({ title: 'Ticket del solicitante dos', requester: m.u.sol2.id })).id;
    });

    it('el solicitante edita título y descripción de su ticket mientras está abierto', async () => {
      const r = await api().patch(`/api/tickets/${abierto}`).set(sol1).send({ title: 'Título corregido por mí' }).expect(200);
      expect(r.body.title).toBe('Título corregido por mí');
    });

    it('el solicitante NO puede cambiar prioridad ni categoría (403)', async () => {
      await api().patch(`/api/tickets/${abierto}`).set(sol1).send({ priority: 'CRITICAL' }).expect(403);
      await api().patch(`/api/tickets/${abierto}`).set(sol1).send({ categoryId: m.c.urgente }).expect(403);
    });

    it('el solicitante no puede editar un ticket que ya está en curso (409) ni uno ajeno (404)', async () => {
      await api().patch(`/api/tickets/${enCurso}`).set(sol1).send({ title: 'Ya no se puede cambiar' }).expect(409);
      await api().patch(`/api/tickets/${ajeno}`).set(sol1).send({ title: 'Es de otra persona' }).expect(404);
    });

    it('un ticket cerrado no se edita por nadie (409)', async () => {
      await api().patch(`/api/tickets/${cerrado}`).set(admin).send({ title: 'Intento sobre un cerrado' }).expect(409);
    });

    it('el agente cambia la prioridad y el plazo se recalcula desde la creación', async () => {
      const antes = await m.prisma.ticket.findUniqueOrThrow({ where: { id: abierto } });
      const r = await api().patch(`/api/tickets/${abierto}`).set(agente1).send({ priority: 'CRITICAL' }).expect(200);
      expect(r.body.priority).toBe('CRITICAL');
      expect(new Date(r.body.dueAt as string).getTime()).toBe(antes.createdAt.getTime() + 4 * HORA);
    });

    it('cambiar la categoría a una con SLA propio también recalcula el plazo', async () => {
      const antes = await m.prisma.ticket.findUniqueOrThrow({ where: { id: abierto } });
      const r = await api().patch(`/api/tickets/${abierto}`).set(admin).send({ categoryId: m.c.urgente }).expect(200);
      expect(new Date(r.body.dueAt as string).getTime()).toBe(antes.createdAt.getTime() + 2 * HORA);
    });

    it('el agente no puede editar un ticket que está asignado a otro agente (404)', async () => {
      const deOtro = await sembrar({ title: 'Es del agente dos', requester: m.u.sol2.id, assignee: m.u.agente2.id, status: 'IN_PROGRESS' });
      await api().patch(`/api/tickets/${deOtro.id}`).set(agente1).send({ priority: 'LOW' }).expect(404);
    });

    it('rechaza una categoría inexistente (400) y campos desconocidos (400)', async () => {
      await api().patch(`/api/tickets/${abierto}`).set(admin).send({ categoryId: 9999 }).expect(400);
      await api().patch(`/api/tickets/${abierto}`).set(admin).send({ status: 'CLOSED' }).expect(400); // el estado se cambia con su propia acción (sprint 2)
    });
  });

  describe('categorías', () => {
    it('las lista ordenadas, y exige sesión', async () => {
      const r = await api().get('/api/categories').set(sol1).expect(200);
      expect(r.body.map((c: { name: string }) => c.name)).toEqual(['Hardware', 'Urgente']);
      await api().get('/api/categories').expect(401);
    });
  });
});
