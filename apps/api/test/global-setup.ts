import { execSync } from 'node:child_process';

/** Antes de las pruebas: deja la base de pruebas con todas las migraciones aplicadas. */
export default function setup(): void {
  const url = process.env['TEST_DATABASE_URL'] ?? 'postgresql://mesa:mesa@localhost:5433/mesa_ayuda_test';
  try {
    execSync('npx prisma migrate deploy', { stdio: 'pipe', env: { ...process.env, DATABASE_URL: url } });
  } catch (error) {
    const detalle = error instanceof Error && 'stderr' in error ? String((error as { stderr: unknown }).stderr) : String(error);
    throw new Error(
      `No pude preparar la base de pruebas (${url.replace(/:[^:@/]*@/, ':***@')}).\n` +
        `¿Está corriendo PostgreSQL? Ejecuta «npm run db:local» en la raíz del repo.\n\n${detalle}`,
    );
  }
}
