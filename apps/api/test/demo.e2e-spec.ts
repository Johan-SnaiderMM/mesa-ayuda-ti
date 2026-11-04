import request from 'supertest';
import { CLAVE_DEMO } from '../src/demo/sembrar.js';
import { levantarMundo, type Mundo } from './helpers.js';

const SECRETO = 'secreto-de-prueba-para-el-cron-1234';

// La configuración se lee al importar la aplicación, así que las variables se fijan antes de los imports (vi.hoisted los precede).
vi.hoisted(() => {
  process.env['DEMO_MODE'] = 'true';
  process.env['CRON_SECRET'] = 'secreto-de-prueba-para-el-cron-1234';
});

describe('Reinicio de la demo pública (integración, PostgreSQL real)', () => {
  let m: Mundo;
  const api = () => request(m.app.getHttpServer());

  beforeAll(async () => {
    m = await levantarMundo();
  });
  afterAll(async () => {
    await m.app.close();
    delete process.env['DEMO_MODE'];
    delete process.env['CRON_SECRET'];
  });

  it('sin el secreto, o con uno equivocado (aunque sea de otro largo), responde 401 y no toca los datos', async () => {
    await api().get('/api/demo/reset').expect(401);
    await api().get('/api/demo/reset').set('Authorization', 'Bearer otro-secreto').expect(401);
    await api().get('/api/demo/reset').set('Authorization', `Bearer ${SECRETO}x`).expect(401);
    await api().get('/api/demo/reset').set('Authorization', SECRETO).expect(401); // sin la palabra Bearer
    expect(await m.prisma.user.count({ where: { email: 'admin@test.local' } })).toBe(1); // los datos del escenario siguen ahí
  });

  it('con el secreto vacía las tablas y carga los datos de demostración (GET, como el cron de Vercel)', async () => {
    const r = await api().get('/api/demo/reset').set('Authorization', `Bearer ${SECRETO}`).expect(200);
    expect(r.body).toEqual({ usuarios: 6, categorias: 5, tickets: 66 });
    expect(await m.prisma.user.count()).toBe(6);
    expect(await m.prisma.ticket.count()).toBe(66);
    expect(await m.prisma.ticketEvent.count()).toBeGreaterThan(66);
    expect(await m.prisma.user.count({ where: { email: 'admin@test.local' } })).toBe(0); // lo anterior se borró
  });

  it('los tickets de la demo empiezan otra vez en TKT-0001 y las cuentas entran con la clave de demostración', async () => {
    const primero = await m.prisma.ticket.findFirstOrThrow({ orderBy: { number: 'asc' } });
    expect(primero.number).toBe(1);
    const sesion = await api().post('/api/auth/login').send({ email: 'admin@demo.mesa-ayuda.test', password: CLAVE_DEMO }).expect(200);
    expect(sesion.body.user.role).toBe('ADMIN');
  });

  it('se puede repetir (también con POST) y deja siempre lo mismo', async () => {
    const r = await api().post('/api/demo/reset').set('Authorization', `Bearer ${SECRETO}`).expect(201);
    expect(r.body).toEqual({ usuarios: 6, categorias: 5, tickets: 66 });
    expect(await m.prisma.ticket.count()).toBe(66);
  });

  it('las cuentas de la demo quedan protegidas: nadie las modifica aunque entre como administrador', async () => {
    const sesion = await api().post('/api/auth/login').send({ email: 'admin@demo.mesa-ayuda.test', password: CLAVE_DEMO }).expect(200);
    const admin = { Authorization: `Bearer ${sesion.body.accessToken as string}` };
    const lista = await api().get('/api/users').set(admin).expect(200);
    const carlos = (lista.body.data as { id: string; email: string; locked: boolean }[]).find((u) => u.email === 'agente1@demo.mesa-ayuda.test')!;
    expect(carlos.locked).toBe(true);
    await api().patch(`/api/users/${carlos.id}`).set(admin).send({ active: false }).expect(403);
  });
});
