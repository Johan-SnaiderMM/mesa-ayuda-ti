import request from 'supertest';
import { levantarMundo, type Mundo } from './helpers.js';

describe('Cabeceras de seguridad (integración)', () => {
  let m: Mundo;

  beforeAll(async () => {
    m = await levantarMundo();
  });
  afterAll(async () => {
    await m.app.close();
  });

  it('las respuestas llevan las cabeceras de helmet y no revelan el framework', async () => {
    const r = await request(m.app.getHttpServer()).get('/api/health').expect(200);
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['strict-transport-security']).toContain('max-age');
    expect(r.headers['content-security-policy']).toContain("default-src 'self'");
    expect(r.headers['x-powered-by']).toBeUndefined();
  });

  it('también las llevan las respuestas de error', async () => {
    const r = await request(m.app.getHttpServer()).get('/api/tickets').expect(401);
    expect(r.headers['x-content-type-options']).toBe('nosniff');
  });
});
