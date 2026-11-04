/**
 * Datos de ejemplo 100 % ficticios para la demo y el desarrollo.
 * Todas las cuentas usan la misma clave de demostración (DEMO_PASSWORD) y correos @demo.mesa-ayuda.test.
 * Es idempotente: se puede correr varias veces sin duplicar (vacía y vuelve a llenar las tablas de la mesa de ayuda).
 */
import "dotenv/config";
import argon2 from "argon2";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, Priority, Role, TicketStatus } from "../src/generated/prisma/client.js";

export const DEMO_PASSWORD = "Demo-2026!";

const SLA_HORAS: Record<Priority, number> = { CRITICAL: 4, HIGH: 8, MEDIUM: 24, LOW: 72 };
const HORA = 3_600_000;

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

async function main() {
  const passwordHash = await argon2.hash(DEMO_PASSWORD);

  await prisma.$transaction([
    prisma.comment.deleteMany(),
    prisma.ticketEvent.deleteMany(),
    prisma.ticket.deleteMany(),
    prisma.category.deleteMany(),
    prisma.user.deleteMany(),
  ]);

  const usuarios = await Promise.all(
    [
      { email: "admin@demo.mesa-ayuda.test", name: "Ana Administradora", role: Role.ADMIN },
      { email: "agente1@demo.mesa-ayuda.test", name: "Carlos Agente", role: Role.AGENT },
      { email: "agente2@demo.mesa-ayuda.test", name: "Diana Agente", role: Role.AGENT },
      { email: "solicitante1@demo.mesa-ayuda.test", name: "Laura Solicitante", role: Role.REQUESTER },
      { email: "solicitante2@demo.mesa-ayuda.test", name: "Mateo Solicitante", role: Role.REQUESTER },
      { email: "solicitante3@demo.mesa-ayuda.test", name: "Sofía Solicitante", role: Role.REQUESTER },
    ].map((u) => prisma.user.create({ data: { ...u, passwordHash } })),
  );
  const [admin, agente1, agente2, sol1, sol2, sol3] = usuarios;

  const categorias = await Promise.all(
    ["Hardware", "Software", "Red", "Cuentas y accesos", "Impresoras"].map((name) => prisma.category.create({ data: { name } })),
  );
  const [hardware, software, red, cuentas, impresoras] = categorias;

  type Semilla = {
    title: string;
    description: string;
    priority: Priority;
    status: TicketStatus;
    category: (typeof categorias)[number];
    requester: (typeof usuarios)[number];
    assignee?: (typeof usuarios)[number];
    hoursAgo: number;
  };

  const semillas: Semilla[] = [
    { title: "El computador no enciende", description: "Se fue la luz y desde entonces el equipo no prende.", priority: "HIGH", status: "OPEN", category: hardware, requester: sol1, hoursAgo: 2 },
    { title: "Sin internet en la oficina 2", description: "Ningún equipo de la oficina 2 navega; el wifi aparece conectado.", priority: "CRITICAL", status: "IN_PROGRESS", category: red, requester: sol2, assignee: agente1, hoursAgo: 3 },
    { title: "No puedo entrar a mi correo", description: "Dice que mi contraseña es incorrecta aunque no la he cambiado.", priority: "MEDIUM", status: "IN_PROGRESS", category: cuentas, requester: sol3, assignee: agente2, hoursAgo: 10 },
    { title: "La impresora del segundo piso no imprime", description: "Atasca el papel y muestra una luz roja.", priority: "LOW", status: "OPEN", category: impresoras, requester: sol1, hoursAgo: 30 },
    { title: "Instalar Office en el equipo nuevo", description: "Necesito Word y Excel en el computador que me entregaron ayer.", priority: "LOW", status: "RESOLVED", category: software, requester: sol2, assignee: agente1, hoursAgo: 60 },
    { title: "Pantalla con rayas verticales", description: "Aparecen rayas al mover ventanas; pasó después de un golpe.", priority: "MEDIUM", status: "ON_HOLD", category: hardware, requester: sol3, assignee: agente2, hoursAgo: 45 },
    { title: "Acceso a la carpeta compartida de contabilidad", description: "Mi jefe pidió acceso de lectura a la carpeta de contabilidad.", priority: "MEDIUM", status: "CLOSED", category: cuentas, requester: sol1, assignee: agente1, hoursAgo: 120 },
    { title: "El sistema se congela al abrir el programa de inventario", description: "Se queda en blanco unos 30 segundos y luego responde.", priority: "HIGH", status: "OPEN", category: software, requester: sol2, hoursAgo: 6 },
    { title: "Cambiar el teclado que tiene teclas pegadas", description: "La barra espaciadora y la letra E fallan.", priority: "LOW", status: "RESOLVED", category: hardware, requester: sol3, assignee: agente2, hoursAgo: 90 },
    { title: "VPN no conecta desde casa", description: "Dice 'tiempo de espera agotado' al conectar.", priority: "HIGH", status: "IN_PROGRESS", category: red, requester: sol1, assignee: agente1, hoursAgo: 5 },
  ];

  for (const s of semillas) {
    const createdAt = new Date(Date.now() - s.hoursAgo * HORA);
    const dueAt = new Date(createdAt.getTime() + SLA_HORAS[s.priority] * HORA);
    const hecho = s.status === "RESOLVED" || s.status === "CLOSED";
    const ticket = await prisma.ticket.create({
      data: {
        title: s.title,
        description: s.description,
        priority: s.priority,
        status: s.status,
        categoryId: s.category.id,
        requesterId: s.requester.id,
        assigneeId: s.assignee?.id,
        dueAt,
        createdAt,
        resolvedAt: hecho ? new Date(createdAt.getTime() + (SLA_HORAS[s.priority] - 1) * HORA) : null,
        closedAt: s.status === "CLOSED" ? new Date(createdAt.getTime() + SLA_HORAS[s.priority] * HORA) : null,
      },
    });

    // Historial: abierto → (si corresponde) en progreso → resuelto → cerrado
    const camino: TicketStatus[] = ["OPEN"];
    if (s.status !== "OPEN") camino.push("IN_PROGRESS");
    if (s.status === "ON_HOLD") camino.push("ON_HOLD");
    if (s.status === "RESOLVED" || s.status === "CLOSED") camino.push("RESOLVED");
    if (s.status === "CLOSED") camino.push("CLOSED");
    let previo: TicketStatus | null = null;
    for (const [i, estado] of camino.entries()) {
      await prisma.ticketEvent.create({
        data: {
          ticketId: ticket.id,
          fromStatus: previo,
          toStatus: estado,
          changedById: i === 0 ? s.requester.id : (s.assignee ?? admin).id,
          createdAt: new Date(createdAt.getTime() + i * HORA),
        },
      });
      previo = estado;
    }

    if (s.assignee) {
      await prisma.ticketEvent.create({
        data: { ticketId: ticket.id, type: "ASSIGNMENT", note: `Asignado a ${s.assignee.name}`, changedById: admin.id, createdAt: new Date(createdAt.getTime() + 0.5 * HORA) },
      });
      await prisma.comment.create({
        data: { ticketId: ticket.id, authorId: s.assignee.id, body: "Recibido, lo reviso y te cuento.", createdAt: new Date(createdAt.getTime() + HORA) },
      });
      await prisma.comment.create({
        data: { ticketId: ticket.id, authorId: s.assignee.id, body: "Nota interna: revisar garantía del equipo antes de repararlo.", internal: true, createdAt: new Date(createdAt.getTime() + 2 * HORA) },
      });
    }
  }

  console.log(`Seed listo: ${usuarios.length} usuarios, ${categorias.length} categorías, ${semillas.length} tickets.`);
  console.log(`Clave de demostración de todas las cuentas: ${DEMO_PASSWORD}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
