import request from 'supertest';
import { CLAVE, entrar, levantarMundo, type Mundo } from './helpers.js';

describe('Autenticación (integración, PostgreSQL real)', () => {
  let m: Mundo;
  const api = () => request(m.app.getHttpServer());

  beforeAll(async () => {
    m = await levantarMundo();
  });
  afterAll(async () => {
    await m.app.close();
  });

  describe('registro', () => {
    it('crea una cuenta de solicitante, normaliza el correo y devuelve un token que sirve', async () => {
      const r = await api().post('/api/auth/register').send({ email: '  Nueva@Test.LOCAL ', name: ' Nueva Persona ', password: 'otra-clave-larga' }).expect(201);
      expect(r.body.user).toMatchObject({ email: 'nueva@test.local', name: 'Nueva Persona', role: 'REQUESTER' });
      expect(r.body.user).not.toHaveProperty('passwordHash');

      const yo = await api().get('/api/auth/me').set('Authorization', `Bearer ${r.body.accessToken}`).expect(200);
      expect(yo.body.email).toBe('nueva@test.local');
    });

    it('guarda la contraseña con argon2, nunca en claro', async () => {
      const fila = await m.prisma.user.findUniqueOrThrow({ where: { email: 'nueva@test.local' } });
      expect(fila.passwordHash).toMatch(/^\$argon2/);
      expect(fila.passwordHash).not.toContain('otra-clave-larga');
    });

    it('no deja registrar dos veces el mismo correo (409), aunque cambien las mayúsculas', async () => {
      await api().post('/api/auth/register').send({ email: 'SOL1@test.local', name: 'Repetida', password: 'otra-clave-larga' }).expect(409);
    });

    it('rechaza datos inválidos con 400: correo mal escrito, clave corta, campos de más', async () => {
      await api().post('/api/auth/register').send({ email: 'no-es-correo', name: 'X', password: 'corta' }).expect(400);
      await api().post('/api/auth/register').send({ email: 'ok@test.local', name: 'Ok Ok', password: 'clave-larga-1', role: 'ADMIN' }).expect(400); // no se puede elegir rol
    });

    it('nadie puede hacerse administrador por la ruta pública', async () => {
      const r = await api().post('/api/auth/register').send({ email: 'otro@test.local', name: 'Otro Nombre', password: 'clave-larga-1' }).expect(201);
      expect(r.body.user.role).toBe('REQUESTER');
    });
  });

  describe('inicio de sesión', () => {
    it('devuelve token y usuario con las credenciales correctas', async () => {
      const r = await api().post('/api/auth/login').send({ email: 'agente1@test.local', password: CLAVE }).expect(200);
      expect(r.body.accessToken).toEqual(expect.any(String));
      expect(r.body.user).toMatchObject({ email: 'agente1@test.local', role: 'AGENT' });
    });

    it('da el MISMO error si la clave es incorrecta o si el correo no existe (no revela qué correos hay)', async () => {
      const claveMala = await api().post('/api/auth/login').send({ email: 'agente1@test.local', password: 'incorrecta' }).expect(401);
      const sinCuenta = await api().post('/api/auth/login').send({ email: 'fantasma@test.local', password: CLAVE }).expect(401);
      expect(claveMala.body.message).toBe(sinCuenta.body.message);
    });

    it('no deja entrar a una cuenta desactivada', async () => {
      await m.prisma.user.update({ where: { id: m.u.sol2.id }, data: { active: false } });
      await api().post('/api/auth/login').send({ email: 'sol2@test.local', password: CLAVE }).expect(401);
      await m.prisma.user.update({ where: { id: m.u.sol2.id }, data: { active: true } });
    });
  });

  describe('rutas protegidas', () => {
    it('responden 401 sin token, con token roto o con un esquema que no es Bearer', async () => {
      await api().get('/api/tickets').expect(401);
      await api().get('/api/tickets').set('Authorization', 'Bearer esto.no.es.un.token').expect(401);
      await api().get('/api/tickets').set('Authorization', 'Basic abc').expect(401);
    });

    it('si desactivan la cuenta, un token que todavía no vence deja de servir de inmediato', async () => {
      const cabecera = await entrar(m.app, 'sol2@test.local');
      await api().get('/api/auth/me').set(cabecera).expect(200);
      await m.prisma.user.update({ where: { id: m.u.sol2.id }, data: { active: false } });
      await api().get('/api/auth/me').set(cabecera).expect(401);
      await m.prisma.user.update({ where: { id: m.u.sol2.id }, data: { active: true } });
    });

    it('la comprobación de salud es pública', async () => {
      await api().get('/api/health').expect(200, { status: 'ok' });
    });
  });
});
