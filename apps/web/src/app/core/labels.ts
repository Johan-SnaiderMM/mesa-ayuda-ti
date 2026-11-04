import type { Priority, Role, TicketStatus } from './models';

export const ESTADOS: readonly TicketStatus[] = ['OPEN', 'IN_PROGRESS', 'ON_HOLD', 'RESOLVED', 'CLOSED'];
export const PRIORIDADES: readonly Priority[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

export const ETIQUETA_ESTADO: Readonly<Record<TicketStatus, string>> = {
  OPEN: 'Abierto',
  IN_PROGRESS: 'En progreso',
  ON_HOLD: 'En espera',
  RESOLVED: 'Resuelto',
  CLOSED: 'Cerrado',
};

export const ETIQUETA_PRIORIDAD: Readonly<Record<Priority, string>> = {
  LOW: 'Baja',
  MEDIUM: 'Media',
  HIGH: 'Alta',
  CRITICAL: 'Crítica',
};

export const ETIQUETA_ROL: Readonly<Record<Role, string>> = {
  REQUESTER: 'Solicitante',
  AGENT: 'Agente',
  ADMIN: 'Administrador',
};

/** Horas para resolver según la prioridad (las mismas que calcula la API). */
export const SLA_HORAS: Readonly<Record<Priority, number>> = { CRITICAL: 4, HIGH: 8, MEDIUM: 24, LOW: 72 };

export interface AccionDeEstado {
  etiqueta: string;
  icono: string;
  /** Título del cuadro donde se pide la nota. */
  titulo: string;
  /** ¿Hay que escribir un motivo o una solución? (las mismas reglas que valida la API) */
  notaObligatoria: boolean;
  pista: string;
  /** Aviso que se muestra cuando la API confirma el cambio. */
  confirmacion: string;
}

/** Botón que corresponde a cada cambio de estado posible. */
export function accionDeEstado(desde: TicketStatus, hasta: TicketStatus, esDuenio: boolean): AccionDeEstado {
  if (desde === 'OPEN' && hasta === 'IN_PROGRESS') return { etiqueta: 'Empezar a atender', icono: 'play_arrow', titulo: 'Empezar a atender', notaObligatoria: false, pista: 'Opcional: deja un comentario sobre cómo vas a abordarlo', confirmacion: 'Ticket en progreso' };
  if (hasta === 'ON_HOLD') return { etiqueta: 'Poner en espera', icono: 'pause', titulo: 'Poner en espera', notaObligatoria: true, pista: '¿Qué estás esperando? (un repuesto, una respuesta, un permiso…)', confirmacion: 'Ticket puesto en espera' };
  if (desde === 'ON_HOLD' && hasta === 'IN_PROGRESS') return { etiqueta: 'Retomar', icono: 'play_arrow', titulo: 'Retomar el ticket', notaObligatoria: false, pista: 'Opcional', confirmacion: 'Ticket retomado' };
  if (hasta === 'RESOLVED') return { etiqueta: 'Marcar como resuelto', icono: 'check_circle', titulo: 'Marcar como resuelto', notaObligatoria: true, pista: 'Describe la solución aplicada', confirmacion: 'Ticket marcado como resuelto' };
  if (hasta === 'CLOSED') return { etiqueta: esDuenio ? 'Confirmar y cerrar' : 'Cerrar ticket', icono: 'lock', titulo: 'Cerrar el ticket', notaObligatoria: false, pista: 'Opcional', confirmacion: 'Ticket cerrado' };
  return { etiqueta: 'Reabrir', icono: 'replay', titulo: 'Reabrir el ticket', notaObligatoria: true, pista: '¿Por qué sigue sin resolverse?', confirmacion: 'Ticket reabierto' };
}
