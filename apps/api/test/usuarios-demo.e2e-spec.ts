import request from 'supertest';
import { entrar, levantarMundo, type Mundo } from './helpers.js';

// La configuración se lee al importar la aplicación, así que la variable se fija antes de los imports (vi.hoisted los precede).
vi.hoisted(() => {
  process.env['DEMO_MODE'] = 'true';
});

/** En una demo pública (DEMO_MODE=true) las cuentas de demostración no se pueden modificar; las demás sí. */
describe('Modo demostración (integración, PostgreSQL real)', () => {
  let m: Mundo;
  let admin: { Authorization: string };
  let demoId: string;
  const api = () => request(m.app.getHttpServer());

  beforeAll(async () => {
    m = await levantarMundo();
    demoId = (await m.prisma.user.create({ data: { email: 'agente1@demo.mesa-ayuda.test', name: 'Agente de demostración', role: 'AGENT', passwordHash: 'sin-uso' } })).id;
    admin = await entrar(m.app, 'admin@test.local');
  });
  afterAll(async () => {
    await m.app.close();
    delete process.env['DEMO_MODE'];
  });

  it('la lista marca las cuentas de demostración como bloqueadas y las demás no', async () => {
    const r = await api().get('/api/users').query({ pageSize: 50 }).set(admin).expect(200);
    const bloqueo = Object.fromEntries((r.body.data as { email: string; locked: boolean }[]).map((u) => [u.email, u.locked]));
    expect(bloqueo['agente1@demo.mesa-ayuda.test']).toBe(true);
    expect(bloqueo['agente1@test.local']).toBe(false);
  });

  it('no se puede cambiar nada de una cuenta de demostración (403): nombre, rol, estado ni contraseña', async () => {
    for (const cambio of [{ name: 'Otro Nombre' }, { role: 'ADMIN' }, { active: false }, { password: 'Clave-nueva-2' }]) {
      const r = await api().patch(`/api/users/${demoId}`).set(admin).send(cambio).expect(403);
      expect(r.body.message).toContain('demostración');
    }
    expect(await m.prisma.user.findUniqueOrThrow({ where: { id: demoId } })).toMatchObject({ name: 'Agente de demostración', role: 'AGENT', active: true, passwordHash: 'sin-uso' });
  });

  it('las cuentas que no son de la demo se siguen pudiendo cambiar', async () => {
    await api().patch(`/api/users/${m.u.sol1.id}`).set(admin).send({ name: 'Solicitante Cambiado' }).expect(200);
  });
});
