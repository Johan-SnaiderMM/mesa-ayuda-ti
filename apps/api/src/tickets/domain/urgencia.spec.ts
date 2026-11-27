import type { Priority, TicketStatus } from '../../generated/prisma/client.js';
import { compararPorUrgencia, type TicketUrgible } from './urgencia.js';

const HORA = 3_600_000;
const ahora = new Date('2026-11-27T12:00:00Z');

/** Ticket con el plazo a `horasParaVencer` desde ahora (negativo = ya venció). */
function t(id: string, priority: Priority, horasParaVencer: number, status: TicketStatus = 'OPEN'): TicketUrgible {
  return { id, priority, status, dueAt: new Date(ahora.getTime() + horasParaVencer * HORA) };
}

const ordenar = (tickets: TicketUrgible[]) => [...tickets].sort((a, b) => compararPorUrgencia(a, b, ahora)).map((x) => x.id);

describe('compararPorUrgencia', () => {
  it('los vencidos van antes que los que están a tiempo, aunque su prioridad sea menor', () => {
    expect(ordenar([t('critico-a-tiempo', 'CRITICAL', 2), t('bajo-vencido', 'LOW', -1)])).toEqual(['bajo-vencido', 'critico-a-tiempo']);
  });

  it('entre los vencidos, la prioridad más alta primero', () => {
    expect(ordenar([t('bajo', 'LOW', -30), t('critico', 'CRITICAL', -1), t('alto', 'HIGH', -12)])).toEqual(['critico', 'alto', 'bajo']);
  });

  it('entre los que están a tiempo, la prioridad más alta primero', () => {
    expect(ordenar([t('medio', 'MEDIUM', 10), t('alto', 'HIGH', 20), t('bajo', 'LOW', 5)])).toEqual(['alto', 'medio', 'bajo']);
  });

  it('con la misma prioridad, el plazo más cercano primero', () => {
    expect(ordenar([t('tarde', 'HIGH', 7), t('pronto', 'HIGH', 1), t('medio', 'HIGH', 4)])).toEqual(['pronto', 'medio', 'tarde']);
  });

  it('los resueltos y cerrados van al final, aunque sean críticos o estén «vencidos» en el papel', () => {
    const lista = [t('resuelto-critico', 'CRITICAL', -5, 'RESOLVED'), t('cerrado', 'HIGH', -5, 'CLOSED'), t('bajo-abierto', 'LOW', 40), t('en-espera', 'MEDIUM', -2, 'ON_HOLD')];
    expect(ordenar(lista)).toEqual(['en-espera', 'bajo-abierto', 'resuelto-critico', 'cerrado']);
  });

  it('un ticket en espera o en progreso cuenta como pendiente', () => {
    expect(ordenar([t('a-tiempo', 'CRITICAL', 3), t('en-progreso-vencido', 'LOW', -3, 'IN_PROGRESS')])).toEqual(['en-progreso-vencido', 'a-tiempo']);
  });

  it('si todo es igual, desempata por id y el orden es estable', () => {
    const iguales = [t('c', 'HIGH', 3), t('a', 'HIGH', 3), t('b', 'HIGH', 3)];
    expect(ordenar(iguales)).toEqual(['a', 'b', 'c']);
    expect(ordenar([...iguales].reverse())).toEqual(['a', 'b', 'c']);
  });

  it('el mismo ticket consigo mismo da 0', () => {
    const x = t('x', 'MEDIUM', 1);
    expect(compararPorUrgencia(x, x, ahora)).toBe(0);
  });
});
