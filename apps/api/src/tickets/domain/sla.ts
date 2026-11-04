import type { Priority, TicketStatus } from '../../generated/prisma/client.js';

const HORA_MS = 3_600_000;

/** Horas máximas para resolver un ticket según su prioridad. */
export const SLA_HORAS: Readonly<Record<Priority, number>> = {
  CRITICAL: 4,
  HIGH: 8,
  MEDIUM: 24,
  LOW: 72,
};

/**
 * Fecha límite para resolver: se cuenta desde `desde` con las horas de la prioridad,
 * o con `horasDeLaCategoria` si la categoría define las suyas.
 */
export function calcularVencimiento(desde: Date, prioridad: Priority, horasDeLaCategoria?: number | null): Date {
  const horas = horasDeLaCategoria ?? SLA_HORAS[prioridad];
  return new Date(desde.getTime() + horas * HORA_MS);
}

/** Un ticket está vencido si ya pasó su fecha límite y todavía no se resuelve ni se cierra. */
export function estaVencido(ticket: { dueAt: Date; status: TicketStatus }, ahora: Date = new Date()): boolean {
  if (ticket.status === 'RESOLVED' || ticket.status === 'CLOSED') return false;
  return ticket.dueAt.getTime() < ahora.getTime();
}
