import type { TicketStatus } from './models';

const MINUTO = 60_000;
const HORA = 60 * MINUTO;
const DIA = 24 * HORA;

function duracion(ms: number): string {
  const abs = Math.abs(ms);
  if (abs < HORA) return `${Math.max(1, Math.round(abs / MINUTO))} min`;
  if (abs < DIA) return `${Math.round(abs / HORA)} h`;
  const dias = Math.floor(abs / DIA);
  const horas = Math.round((abs - dias * DIA) / HORA);
  return horas > 0 && dias < 3 ? `${dias} d ${horas} h` : `${dias} d`;
}

export interface TextoDePlazo {
  texto: string;
  vencido: boolean;
}

/** Texto corto del plazo de un ticket: «Vence en 3 h», «Vencido hace 2 d». Si ya se resolvió o cerró, no aplica. */
export function textoDePlazo(ticket: { dueAt: string; status: TicketStatus }, ahora: Date = new Date()): TextoDePlazo {
  if (ticket.status === 'RESOLVED' || ticket.status === 'CLOSED') return { texto: '—', vencido: false };
  const restante = new Date(ticket.dueAt).getTime() - ahora.getTime();
  return restante < 0 ? { texto: `Vencido hace ${duracion(restante)}`, vencido: true } : { texto: `Vence en ${duracion(restante)}`, vencido: false };
}
