/**
 * Carga los datos de demostración (100 % ficticios) en la base de DATABASE_URL: `npx prisma db seed`.
 * La lógica está en src/demo/sembrar.ts. Es idempotente: vacía las tablas de la mesa de ayuda y las vuelve a llenar.
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { CLAVE_DEMO, sembrarDemo } from "../src/demo/sembrar.js";
import { PrismaClient } from "../src/generated/prisma/client.js";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

sembrarDemo(prisma)
  .then((r) => {
    console.log(`Seed listo: ${r.usuarios} usuarios, ${r.categorias} categorías, ${r.tickets} tickets (con historial).`);
    console.log(`Clave de demostración de todas las cuentas: ${CLAVE_DEMO}`);
  })
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
