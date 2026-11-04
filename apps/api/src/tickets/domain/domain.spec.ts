import { calcularVencimiento, estaVencido, SLA_HORAS } from './sla.js';
import { formatearCodigo } from './ticket-code.js';
import { filtroDeVisibilidad, puedeVerInternos } from './visibilidad.js';

const HORA = 3_600_000;

describe('SLA', () => {
  const desde = new Date('2026-11-05T10:00:00Z');

  it('suma las horas de la prioridad', () => {
    expect(calcularVencimiento(desde, 'CRITICAL').getTime() - desde.getTime()).toBe(4 * HORA);
    expect(calcularVencimiento(desde, 'HIGH').getTime() - desde.getTime()).toBe(8 * HORA);
    expect(calcularVencimiento(desde, 'MEDIUM').getTime() - desde.getTime()).toBe(24 * HORA);
    expect(calcularVencimiento(desde, 'LOW').getTime() - desde.getTime()).toBe(72 * HORA);
  });

  it('la prioridad más alta tiene siempre menos horas que la siguiente', () => {
    expect(SLA_HORAS.CRITICAL).toBeLessThan(SLA_HORAS.HIGH);
    expect(SLA_HORAS.HIGH).toBeLessThan(SLA_HORAS.MEDIUM);
    expect(SLA_HORAS.MEDIUM).toBeLessThan(SLA_HORAS.LOW);
  });

  it('usa las horas de la categoría cuando las define (incluso 0 no cuenta como «sin definir»)', () => {
    expect(calcularVencimiento(desde, 'LOW', 12).getTime() - desde.getTime()).toBe(12 * HORA);
    expect(calcularVencimiento(desde, 'LOW', null).getTime() - desde.getTime()).toBe(72 * HORA);
    expect(calcularVencimiento(desde, 'LOW', undefined).getTime() - desde.getTime()).toBe(72 * HORA);
  });

  it('un ticket abierto con la fecha pasada está vencido; uno resuelto o cerrado no', () => {
    const ahora = new Date('2026-11-05T12:00:00Z');
    const pasado = new Date('2026-11-05T11:00:00Z');
    const futuro = new Date('2026-11-05T13:00:00Z');
    expect(estaVencido({ dueAt: pasado, status: 'OPEN' }, ahora)).toBe(true);
    expect(estaVencido({ dueAt: pasado, status: 'IN_PROGRESS' }, ahora)).toBe(true);
    expect(estaVencido({ dueAt: pasado, status: 'ON_HOLD' }, ahora)).toBe(true);
    expect(estaVencido({ dueAt: pasado, status: 'RESOLVED' }, ahora)).toBe(false);
    expect(estaVencido({ dueAt: pasado, status: 'CLOSED' }, ahora)).toBe(false);
    expect(estaVencido({ dueAt: futuro, status: 'OPEN' }, ahora)).toBe(false);
  });
});

describe('código del ticket', () => {
  it('rellena con ceros hasta 4 dígitos y no recorta los números grandes', () => {
    expect(formatearCodigo(1)).toBe('TKT-0001');
    expect(formatearCodigo(42)).toBe('TKT-0042');
    expect(formatearCodigo(9999)).toBe('TKT-9999');
    expect(formatearCodigo(12345)).toBe('TKT-12345');
  });
});

describe('visibilidad de tickets por rol', () => {
  it('el solicitante solo ve los suyos', () => {
    expect(filtroDeVisibilidad({ id: 'u1', role: 'REQUESTER' })).toEqual({ requesterId: 'u1' });
  });

  it('el agente ve los asignados a él y los que no tienen agente', () => {
    expect(filtroDeVisibilidad({ id: 'a1', role: 'AGENT' })).toEqual({ OR: [{ assigneeId: 'a1' }, { assigneeId: null }] });
  });

  it('el administrador lo ve todo', () => {
    expect(filtroDeVisibilidad({ id: 'x', role: 'ADMIN' })).toEqual({});
  });

  it('solo agentes y administradores ven los comentarios internos', () => {
    expect(puedeVerInternos({ role: 'REQUESTER' })).toBe(false);
    expect(puedeVerInternos({ role: 'AGENT' })).toBe(true);
    expect(puedeVerInternos({ role: 'ADMIN' })).toBe(true);
  });
});
