import request from 'supertest';
import { CLAVE, entrar, levantarMundo, type Mundo, sembrarTicket } from './helpers.js';

type Cabecera = { Authorization: string };

describe('Administración de usuarios (integración, PostgreSQL real)', () => {
  let m: Mundo;
  let admin: Cabecera;
  let agente: Cabecera;
  let solicitante: Cabecera;
  const api = () => request(m.app.getHttpServer());
  const ingresar = (email: string, password = CLAVE) => api().post('/api/auth/login').send({ email, password });

  beforeAll(async () => {
    m = await levantarMundo();
    const { sol1, sol2, agente2 } = m.u;
    await sembrarTicket(m, { requester: sol1.id, assignee: agente2.id, status: 'IN_PROGRESS' }); // Diana tiene uno en marcha
    await sembrarTicket(m, { requester: sol1.id, assignee: agente2.id, status: 'RESOLVED', horasParaResolver: 2, horasDesdeCreacion: 5 }); // y uno ya resuelto
    await sembrarTicket(m, { requester: sol2.id });
    // Las sesiones se piden antes de armar las peticiones: dos peticiones de supertest a la vez sobre el mismo servidor se pisan.
    admin = await entrar(m.app, 'admin@test.local');
    agente = await entrar(m.app, 'agente1@test.local');
    solicitante = await entrar(m.app, 'sol1@test.local');
  });
  afterAll(async () => {
    await m.app.close();
  });

  describe('quién puede', () => {
    it('solo los administradores: 401 sin sesión, 403 para agentes y solicitantes', async () => {
      const cuenta = { email: 'nueva@test.local', name: 'Nueva Cuenta', role: 'AGENT', password: 'clave-larga-1' };
      await api().get('/api/users').expect(401);
      for (const quien of [agente, solicitante]) {
        await api().get('/api/users').set(quien).expect(403);
        await api().post('/api/users').set(quien).send(cuenta).expect(403);
        await api().patch(`/api/users/${m.u.sol2.id}`).set(quien).send({ active: false }).expect(403);
      }
      expect((await m.prisma.user.findUniqueOrThrow({ where: { id: m.u.sol2.id } })).active).toBe(true); // y no se tocó nada
    });
  });

  describe('lista', () => {
    it('trae las cuentas ordenadas por nombre, con cuántos tickets tiene cada una y sin el hash de la contraseña', async () => {
      const r = await api().get('/api/users').set(admin).expect(200);
      expect(r.body.data.map((u: { name: string }) => u.name)).toEqual(['Admin', 'Agente Dos', 'Agente Uno', 'Solicitante Dos', 'Solicitante Uno']);
      expect(r.body.meta).toEqual({ page: 1, pageSize: 10, total: 5, totalPages: 1 });
      for (const u of r.body.data) {
        expect(u).not.toHaveProperty('passwordHash');
        expect(u).toMatchObject({ locked: false, active: true });
      }
      const dos = r.body.data.find((u: { id: string }) => u.id === m.u.agente2.id);
      expect(dos).toMatchObject({ role: 'AGENT', assignedActive: 1, requestedTickets: 0 }); // el resuelto no cuenta como activo
      const uno = r.body.data.find((u: { id: string }) => u.id === m.u.sol1.id);
      expect(uno).toMatchObject({ role: 'REQUESTER', requestedTickets: 2, assignedActive: 0 });
    });

    it('filtra por rol, por estado y por texto (nombre o correo, sin importar mayúsculas)', async () => {
      const agentes = await api().get('/api/users').query({ role: 'AGENT' }).set(admin).expect(200);
      expect(agentes.body.data).toHaveLength(2);

      const inactivas = await api().get('/api/users').query({ active: 'false' }).set(admin).expect(200);
      expect(inactivas.body.data).toHaveLength(0);
      const activas = await api().get('/api/users').query({ active: 'true' }).set(admin).expect(200);
      expect(activas.body.data).toHaveLength(5);

      const porNombre = await api().get('/api/users').query({ q: 'UNO' }).set(admin).expect(200);
      expect(porNombre.body.data.map((u: { name: string }) => u.name)).toEqual(['Agente Uno', 'Solicitante Uno']);
      const porCorreo = await api().get('/api/users').query({ q: 'sol2@' }).set(admin).expect(200);
      expect(porCorreo.body.data.map((u: { id: string }) => u.id)).toEqual([m.u.sol2.id]);
    });

    it('pagina y rechaza filtros inválidos con 400', async () => {
      const pagina = await api().get('/api/users').query({ pageSize: 2, page: 3 }).set(admin).expect(200);
      expect(pagina.body.data).toHaveLength(1);
      expect(pagina.body.meta).toEqual({ page: 3, pageSize: 2, total: 5, totalPages: 3 });

      await api().get('/api/users').query({ pageSize: 100 }).set(admin).expect(400);
      await api().get('/api/users').query({ role: 'ROOT' }).set(admin).expect(400);
      await api().get('/api/users').query({ active: 'quizá' }).set(admin).expect(400);
    });
  });

  describe('alta', () => {
    it('crea la cuenta con el rol elegido, normaliza el correo, guarda la clave con argon2 y la persona puede entrar', async () => {
      const r = await api().post('/api/users').set(admin).send({ email: '  Carlos.Nuevo@Test.LOCAL ', name: ' Carlos Nuevo ', role: 'AGENT', password: 'clave-temporal-1' }).expect(201);
      expect(r.body).toMatchObject({ email: 'carlos.nuevo@test.local', name: 'Carlos Nuevo', role: 'AGENT', active: true, requestedTickets: 0, assignedActive: 0, locked: false });
      expect(r.body).not.toHaveProperty('passwordHash');

      const fila = await m.prisma.user.findUniqueOrThrow({ where: { email: 'carlos.nuevo@test.local' } });
      expect(fila.passwordHash).toMatch(/^\$argon2/);
      expect(fila.passwordHash).not.toContain('clave-temporal-1');

      const sesion = await ingresar('carlos.nuevo@test.local', 'clave-temporal-1').expect(200);
      expect(sesion.body.user.role).toBe('AGENT');
      const personas = await api().get('/api/users/assignable').set(agente).expect(200); // y ya se le puede asignar tickets
      expect(personas.body.map((p: { name: string }) => p.name)).toContain('Carlos Nuevo');
    });

    it('no deja repetir el correo (409), aunque cambien las mayúsculas', async () => {
      await api().post('/api/users').set(admin).send({ email: 'SOL1@test.local', name: 'Repetida', role: 'REQUESTER', password: 'clave-larga-1' }).expect(409);
    });

    it('dos altas del mismo correo a la vez: una gana (201) y la otra recibe 409, nunca un error 500', async () => {
      const alta = () => request(m.app.getHttpServer()).post('/api/users').set(admin).send({ email: 'carrera@test.local', name: 'Carrera Doble', role: 'REQUESTER', password: 'clave-larga-1' });
      const [a, b] = await Promise.all([alta().then((r) => r.status), alta().then((r) => r.status)]);
      expect([a, b].sort((x, y) => x - y)).toEqual([201, 409]);
    });

    it('rechaza con 400: correo mal escrito, clave corta, nombre de una letra, rol ausente o inventado y campos de más', async () => {
      const buena = { email: 'ok@test.local', name: 'Persona Ok', role: 'REQUESTER', password: 'clave-larga-1' };
      for (const mala of [{ email: 'no-es-correo' }, { password: 'corta' }, { name: 'X' }, { role: undefined }, { role: 'SUPERUSUARIO' }, { active: false }]) {
        await api().post('/api/users').set(admin).send({ ...buena, ...mala }).expect(400);
      }
      expect(await m.prisma.user.count({ where: { email: 'ok@test.local' } })).toBe(0);
    });
  });

  describe('cambios', () => {
    it('cambia el nombre (sin espacios sobrantes)', async () => {
      const r = await api().patch(`/api/users/${m.u.sol2.id}`).set(admin).send({ name: '  Mateo Renombrado ' }).expect(200);
      expect(r.body.name).toBe('Mateo Renombrado');
    });

    it('un cambio de rol vale al instante, incluso con el token que la persona ya tenía', async () => {
      const suSesion = await entrar(m.app, 'sol2@test.local');
      await api().get('/api/users/assignable').set(suSesion).expect(403); // solicitante

      await api().patch(`/api/users/${m.u.sol2.id}`).set(admin).send({ role: 'AGENT' }).expect(200);
      await api().get('/api/users/assignable').set(suSesion).expect(200); // ahora es agente, con el mismo token

      await api().patch(`/api/users/${m.u.sol2.id}`).set(admin).send({ role: 'REQUESTER' }).expect(200);
      await api().get('/api/users/assignable').set(suSesion).expect(403);
    });

    it('desactivar una cuenta le cierra la sesión al instante y no la deja volver a entrar; reactivarla sí', async () => {
      const suSesion = await entrar(m.app, 'sol2@test.local');
      await api().get('/api/tickets').set(suSesion).expect(200);

      const r = await api().patch(`/api/users/${m.u.sol2.id}`).set(admin).send({ active: false }).expect(200);
      expect(r.body.active).toBe(false);
      await api().get('/api/tickets').set(suSesion).expect(401);
      await ingresar('sol2@test.local').expect(401);

      await api().patch(`/api/users/${m.u.sol2.id}`).set(admin).send({ active: true }).expect(200);
      await ingresar('sol2@test.local').expect(200);
    });

    it('restablecer la contraseña: la anterior deja de servir y la nueva sí', async () => {
      await api().patch(`/api/users/${m.u.sol2.id}`).set(admin).send({ password: 'Clave-nueva-2' }).expect(200);
      await ingresar('sol2@test.local', CLAVE).expect(401);
      await ingresar('sol2@test.local', 'Clave-nueva-2').expect(200);
      const fila = await m.prisma.user.findUniqueOrThrow({ where: { id: m.u.sol2.id } });
      expect(fila.passwordHash).toMatch(/^\$argon2/);
    });

    it('rechaza con 400: cuerpo vacío, correo (no se puede cambiar), rol inventado, clave corta e id mal escrito', async () => {
      const ruta = `/api/users/${m.u.sol1.id}`;
      await api().patch(ruta).set(admin).send({}).expect(400);
      await api().patch(ruta).set(admin).send({ email: 'otro@test.local' }).expect(400);
      await api().patch(ruta).set(admin).send({ role: 'ROOT' }).expect(400);
      await api().patch(ruta).set(admin).send({ password: 'corta' }).expect(400);
      await api().patch('/api/users/no-es-un-id').set(admin).send({ name: 'Otro Nombre' }).expect(400);
    });

    it('un id que no existe responde 404', async () => {
      await api().patch('/api/users/0190a5c0-0000-7000-8000-000000000000').set(admin).send({ name: 'Nadie Aquí' }).expect(404);
    });
  });

  describe('protecciones', () => {
    it('nadie se quita su propio rol ni desactiva su propia cuenta (403); sí puede cambiarse el nombre', async () => {
      const yo = `/api/users/${m.u.admin.id}`;
      await api().patch(yo).set(admin).send({ role: 'AGENT' }).expect(403);
      await api().patch(yo).set(admin).send({ active: false }).expect(403);
      await api().patch(yo).set(admin).send({ name: 'Administradora' }).expect(200);
      expect(await m.prisma.user.findUniqueOrThrow({ where: { id: m.u.admin.id } })).toMatchObject({ role: 'ADMIN', active: true });
    });

    it('no se desactiva ni se baja de rol a quien tiene tickets activos (409); un resuelto ya no cuenta', async () => {
      const diana = `/api/users/${m.u.agente2.id}`;
      const r = await api().patch(diana).set(admin).send({ active: false }).expect(409);
      expect(r.body.message).toContain('1 ticket activo asignado');
      await api().patch(diana).set(admin).send({ role: 'REQUESTER' }).expect(409);
      expect(await m.prisma.user.findUniqueOrThrow({ where: { id: m.u.agente2.id } })).toMatchObject({ role: 'AGENT', active: true });

      // Pasar de agente a administrador sigue siendo personal de atención: se permite.
      await api().patch(diana).set(admin).send({ role: 'ADMIN' }).expect(200);
      await api().patch(diana).set(admin).send({ role: 'AGENT' }).expect(200);

      // Cuando su ticket en marcha se resuelve, ya se puede desactivar.
      await m.prisma.ticket.updateMany({ where: { assigneeId: m.u.agente2.id, status: 'IN_PROGRESS' }, data: { status: 'RESOLVED', resolvedAt: new Date() } });
      await api().patch(diana).set(admin).send({ active: false }).expect(200);
      await api().patch(diana).set(admin).send({ active: true }).expect(200);
    });

    it('un solicitante con tickets propios sí se puede desactivar: sus tickets quedan', async () => {
      await api().patch(`/api/users/${m.u.sol1.id}`).set(admin).send({ active: false }).expect(200);
      expect(await m.prisma.ticket.count({ where: { requesterId: m.u.sol1.id } })).toBe(2);
      await api().patch(`/api/users/${m.u.sol1.id}`).set(admin).send({ active: true }).expect(200);
    });
  });
});
