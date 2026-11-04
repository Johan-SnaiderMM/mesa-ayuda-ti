import type { AuthUser } from '../../common/auth-user.js';
import type { TicketStatus } from '../../generated/prisma/client.js';
import { TRANSICIONES } from './estados.js';

type Quien = Pick<AuthUser, 'id' | 'role'>;
export interface DatosDeTicket {
  status: TicketStatus;
  requesterId: string;
  assigneeId: string | null;
}

const esPersonal = (usuario: Quien) => usuario.role === 'AGENT' || usuario.role === 'ADMIN';

/**
 * A qué estados puede llevar el ticket este usuario:
 * - agentes y administradores: cualquier transición válida de la máquina de estados;
 * - el solicitante dueño: solo confirmar la solución (cerrar) o reabrir cuando ya está resuelto.
 */
export function transicionesPermitidas(usuario: Quien, ticket: DatosDeTicket): TicketStatus[] {
  if (esPersonal(usuario)) return [...TRANSICIONES[ticket.status]];
  if (usuario.id === ticket.requesterId && ticket.status === 'RESOLVED') return ['CLOSED', 'IN_PROGRESS'];
  return [];
}

export type ResultadoAsignacion = { ok: true } | { ok: false; motivo: 'sin-permiso' | 'cerrado' | 'necesita-agente' | 'solo-a-si-mismo' };

/**
 * Reglas de asignación:
 * - solo personal de atención asigna; un agente solo se asigna a sí mismo (o se quita), el administrador asigna a cualquiera;
 * - un ticket cerrado no se reasigna;
 * - un ticket que ya está en marcha (no OPEN) no puede quedarse sin agente.
 */
export function validarAsignacion(usuario: Quien, ticket: DatosDeTicket, destinoId: string | null): ResultadoAsignacion {
  if (!esPersonal(usuario)) return { ok: false, motivo: 'sin-permiso' };
  if (ticket.status === 'CLOSED') return { ok: false, motivo: 'cerrado' };
  if (destinoId === null && ticket.status !== 'OPEN') return { ok: false, motivo: 'necesita-agente' };
  if (usuario.role === 'AGENT' && destinoId !== null && destinoId !== usuario.id) return { ok: false, motivo: 'solo-a-si-mismo' };
  return { ok: true };
}

/** Se puede comentar mientras el ticket no esté cerrado. */
export function puedeComentar(ticket: Pick<DatosDeTicket, 'status'>): boolean {
  return ticket.status !== 'CLOSED';
}

/** Solo el personal puede escribir comentarios internos. */
export function puedeComentarInterno(usuario: Quien): boolean {
  return esPersonal(usuario);
}
