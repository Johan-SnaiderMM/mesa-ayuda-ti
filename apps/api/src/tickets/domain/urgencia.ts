import type { Priority, TicketStatus } from '../../generated/prisma/client.js';
import { estaVencido } from './sla.js';

/** Qué tan grave es cada prioridad (más alto = más grave). */
const PESO_PRIORIDAD: Readonly<Record<Priority, number>> = { LOW: 0, MEDIUM: 1, HIGH: 2, CRITICAL: 3 };

/** Lo mínimo que necesita saber la urgencia de un ticket. */
export interface TicketUrgible {
  id: string;
  status: TicketStatus;
  priority: Priority;
  dueAt: Date;
}

function estaActivo(ticket: Pick<TicketUrgible, 'status'>): boolean {
  return ticket.status !== 'RESOLVED' && ticket.status !== 'CLOSED';
}

/**
 * Compara dos tickets por urgencia: el más urgente va primero (resultado negativo).
 *
 * 1. Los que siguen pendientes van antes que los resueltos o cerrados.
 * 2. Entre los pendientes, los vencidos (pasó su plazo) van antes que los que están a tiempo.
 * 3. A igualdad, la prioridad más alta primero.
 * 4. A igualdad, el plazo más cercano primero.
 * 5. Desempate por `id`, para que el orden sea estable y la paginación no repita ni salte filas.
 */
export function compararPorUrgencia(a: TicketUrgible, b: TicketUrgible, ahora: Date = new Date()): number {
  const pendienteA = estaActivo(a);
  const pendienteB = estaActivo(b);
  if (pendienteA !== pendienteB) return pendienteA ? -1 : 1;

  if (pendienteA) {
    const vencidoA = estaVencido(a, ahora);
    const vencidoB = estaVencido(b, ahora);
    if (vencidoA !== vencidoB) return vencidoA ? -1 : 1;
  }

  const porPrioridad = PESO_PRIORIDAD[b.priority] - PESO_PRIORIDAD[a.priority];
  if (porPrioridad !== 0) return porPrioridad;

  const porPlazo = a.dueAt.getTime() - b.dueAt.getTime();
  if (porPlazo !== 0) return porPlazo;

  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}
