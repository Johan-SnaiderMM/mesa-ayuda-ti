/**
 * Levanta un PostgreSQL 17 real SIN Docker, para desarrollar y probar en local.
 * Guarda los datos en `.data/postgres` (carpeta ignorada por git) y crea dos bases:
 *   - mesa_ayuda       → la que usa la API al desarrollar
 *   - mesa_ayuda_test  → la que usan las pruebas de integración
 *
 * Uso:  npm run db:local      (déjalo corriendo en una terminal; Ctrl+C para apagarlo)
 * Si prefieres Docker:  docker compose up -d db   (mismos usuario, clave y puerto)
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import EmbeddedPostgres from "embedded-postgres";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const carpeta = path.join(raiz, ".data", "postgres");
const PUERTO = Number(process.env.DB_PORT ?? 5433);

const pg = new EmbeddedPostgres({
  databaseDir: carpeta,
  user: "mesa",
  password: "mesa",
  port: PUERTO,
  persistent: true,
});

if (!existsSync(path.join(carpeta, "PG_VERSION"))) {
  console.log("Primera vez: creando el clúster de PostgreSQL en .data/postgres …");
  await pg.initialise();
}
await pg.start();

for (const nombre of ["mesa_ayuda", "mesa_ayuda_test"]) {
  try {
    await pg.createDatabase(nombre);
    console.log(`Base creada: ${nombre}`);
  } catch {
    // ya existía
  }
}
console.log(`\nPostgreSQL listo en postgresql://mesa:mesa@localhost:${PUERTO}/mesa_ayuda  (Ctrl+C para apagar)\n`);

const apagar = async () => {
  console.log("\nApagando PostgreSQL …");
  await pg.stop();
  process.exit(0);
};
process.on("SIGINT", apagar);
process.on("SIGTERM", apagar);
setInterval(() => {}, 1 << 30); // mantiene vivo el proceso
