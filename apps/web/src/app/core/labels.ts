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
