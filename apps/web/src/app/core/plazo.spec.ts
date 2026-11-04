import { textoDePlazo } from './plazo';

const AHORA = new Date('2026-11-05T12:00:00Z');
const en = (ms: number) => new Date(AHORA.getTime() + ms).toISOString();
const MIN = 60_000;
const H = 60 * MIN;
const D = 24 * H;

describe('textoDePlazo', () => {
  it('muestra cuánto falta, en la unidad más natural', () => {
    expect(textoDePlazo({ dueAt: en(20 * MIN), status: 'OPEN' }, AHORA)).toEqual({ texto: 'Vence en 20 min', vencido: false });
    expect(textoDePlazo({ dueAt: en(5 * H), status: 'IN_PROGRESS' }, AHORA)).toEqual({ texto: 'Vence en 5 h', vencido: false });
    expect(textoDePlazo({ dueAt: en(D + 3 * H), status: 'OPEN' }, AHORA).texto).toBe('Vence en 1 d 3 h');
    expect(textoDePlazo({ dueAt: en(5 * D), status: 'OPEN' }, AHORA).texto).toBe('Vence en 5 d');
  });

  it('si ya pasó, lo marca como vencido y dice hace cuánto', () => {
    expect(textoDePlazo({ dueAt: en(-2 * H), status: 'OPEN' }, AHORA)).toEqual({ texto: 'Vencido hace 2 h', vencido: true });
    expect(textoDePlazo({ dueAt: en(-30 * 1000), status: 'ON_HOLD' }, AHORA).texto).toBe('Vencido hace 1 min');
  });

  it('un ticket resuelto o cerrado no tiene plazo, aunque la fecha ya haya pasado', () => {
    expect(textoDePlazo({ dueAt: en(-D), status: 'RESOLVED' }, AHORA)).toEqual({ texto: '—', vencido: false });
    expect(textoDePlazo({ dueAt: en(-D), status: 'CLOSED' }, AHORA)).toEqual({ texto: '—', vencido: false });
  });
});
