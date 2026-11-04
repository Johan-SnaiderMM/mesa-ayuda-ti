import request from 'supertest';
import { levantarMundo, type Mundo } from './helpers.js';

/** En un despliegue normal (sin DEMO_MODE ni CRON_SECRET) la ruta de reinicio no existe: no hay forma de vaciar los datos. */
describe('Reinicio de la demo desactivado (integración, PostgreSQL real)', () => {
  let m: Mundo;

  beforeAll(async () => {
    m = await levantarMundo();
  });
  afterAll(async () => {
    await m.app.close();
  });

  it('responde 404 aunque se mande un secreto, con GET y con POST, y no borra nada', async () => {
    const api = () => request(m.app.getHttpServer());
    await api().get('/api/demo/reset').expect(404);
    await api().get('/api/demo/reset').set('Authorization', 'Bearer cualquier-secreto-que-se-adivine').expect(404);
    await api().post('/api/demo/reset').set('Authorization', 'Bearer ').expect(404);
    expect(await m.prisma.user.count()).toBe(5);
  });
});
