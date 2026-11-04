import 'dotenv/config';
import { defineConfig } from 'vitest/config';

// Pruebas de integración: levantan la API completa contra un PostgreSQL REAL (la base *_test), sin simular nada.
// Necesitan la base arriba: `npm run db:local` en la raíz del repo (o docker compose up -d db).
const baseDePruebas = process.env['TEST_DATABASE_URL'] ?? 'postgresql://mesa:mesa@localhost:5433/mesa_ayuda_test';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    globalSetup: ['./test/global-setup.ts'],
    fileParallelism: false, // todos los archivos comparten la misma base: se corren de a uno
    testTimeout: 20_000,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: baseDePruebas,
      JWT_SECRET: 'secreto-solo-para-pruebas-automaticas-0123456789',
      JWT_EXPIRES_IN: '1h',
      CORS_ORIGIN: 'http://localhost:4200',
    },
  },
});
