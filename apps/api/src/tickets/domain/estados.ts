import type { TicketStatus } from '../../generated/prisma/client.js';

/**
 * Máquina de estados del ticket: desde cada estado, a cuáles se puede pasar.
 *
 *   OPEN ──► IN_PROGRESS ──► RESOLVED ──► CLOSED
 *               │  ▲            │
 *               ▼  │            └──► IN_PROGRESS  (reapertura)
 *             ON_HOLD
 */
export const TRANSICIONES: Readonly<Record<TicketStatus, readonly TicketStatus[]>> = {
  OPEN: ['IN_PROGRESS'],
  IN_PROGRESS: ['ON_HOLD', 'RESOLVED'],
  ON_HOLD: ['IN_PROGRESS'],
  RESOLVED: ['CLOSED', 'IN_PROGRESS'],
  CLOSED: [],
};

export function esTransicionValida(desde: TicketStatus, hasta: TicketStatus): boolean {
  return TRANSICIONES[desde].includes(hasta);
}

/**
 * Hay que dejar por escrito el porqué cuando el ticket se pone en espera, se resuelve (la solución)
 * o se reabre (el motivo). Así el historial siempre explica los cambios importantes.
 */
export function exigeNota(desde: TicketStatus, hasta: TicketStatus): boolean {
  return hasta === 'ON_HOLD' || hasta === 'RESOLVED' || (desde === 'RESOLVED' && hasta === 'IN_PROGRESS');
}

/** Estados en los que el ticket debe tener un agente a cargo (todos menos OPEN). */
export function exigeAgente(estado: TicketStatus): boolean {
  return estado !== 'OPEN';
}
