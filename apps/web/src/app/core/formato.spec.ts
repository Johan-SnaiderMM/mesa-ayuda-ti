import { diaCorto, diaMes, formatoHoras, formatoPorcentaje, techoLimpio } from './formato';

describe('formato de cifras', () => {
  it('muestra el porcentaje redondeado, o un guion si no hay datos', () => {
    expect(formatoPorcentaje(0.811)).toBe('81 %');
    expect(formatoPorcentaje(1)).toBe('100 %');
    expect(formatoPorcentaje(0)).toBe('0 %');
    expect(formatoPorcentaje(null)).toBe('—');
  });

  it('muestra las horas en la unidad que se lee mejor', () => {
    expect(formatoHoras(0.5)).toBe('30 min');
    expect(formatoHoras(28.4)).toBe('28,4 h');
    expect(formatoHoras(5)).toBe('5 h');
    expect(formatoHoras(72)).toBe('3 d');
    expect(formatoHoras(null)).toBe('—');
  });

  it('el tope del eje es redondo y su mitad es un entero limpio', () => {
    expect(techoLimpio(0)).toBe(4);
    expect(techoLimpio(3)).toBe(4);
    expect(techoLimpio(8)).toBe(8);
    expect(techoLimpio(9)).toBe(10);
    expect(techoLimpio(11)).toBe(12);
    expect(techoLimpio(23)).toBe(30);
    expect(techoLimpio(80)).toBe(80);
    expect(techoLimpio(130)).toBe(140);
    for (const valor of [0, 1, 5, 9, 17, 23, 60, 101, 480]) {
      const tope = techoLimpio(valor);
      expect(tope).toBeGreaterThanOrEqual(valor);
      expect(Number.isInteger(tope / 2)).toBe(true);
    }
  });

  it('los días se escriben sin depender de la zona horaria del navegador', () => {
    expect(diaMes('2026-11-04')).toBe('04/11');
    expect(diaCorto('2026-11-04')).toBe('mié, 4 nov');
    expect(diaCorto('2026-01-01')).toContain('1');
  });
});
