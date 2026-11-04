import { LimitadorDeVentana } from './ventana.js';

describe('LimitadorDeVentana', () => {
  const MINUTO = 60_000;

  it('permite hasta el máximo y rechaza la siguiente', () => {
    const l = new LimitadorDeVentana();
    for (let i = 0; i < 3; i++) expect(l.consumir('ip', 3, MINUTO, 1000).permitido).toBe(true);
    expect(l.consumir('ip', 3, MINUTO, 1000).permitido).toBe(false);
    expect(l.consumir('ip', 3, MINUTO, 1000).permitido).toBe(false);
  });

  it('dice cuántos segundos faltan para poder reintentar (siempre al menos 1)', () => {
    const l = new LimitadorDeVentana();
    l.consumir('ip', 1, MINUTO, 0);
    expect(l.consumir('ip', 1, MINUTO, 10_000)).toEqual({ permitido: false, reintentarEnSegundos: 50 });
    expect(l.consumir('ip', 1, MINUTO, 59_999).reintentarEnSegundos).toBe(1);
  });

  it('al vencer la ventana el contador vuelve a empezar', () => {
    const l = new LimitadorDeVentana();
    l.consumir('ip', 1, MINUTO, 0);
    expect(l.consumir('ip', 1, MINUTO, 30_000).permitido).toBe(false);
    expect(l.consumir('ip', 1, MINUTO, MINUTO).permitido).toBe(true); // justo al vencer
    expect(l.consumir('ip', 1, MINUTO, MINUTO + 1).permitido).toBe(false);
  });

  it('cada clave tiene su propio contador (otra IP u otra ruta no se ve afectada)', () => {
    const l = new LimitadorDeVentana();
    l.consumir('1.1.1.1|login', 1, MINUTO, 0);
    expect(l.consumir('1.1.1.1|login', 1, MINUTO, 1).permitido).toBe(false);
    expect(l.consumir('2.2.2.2|login', 1, MINUTO, 1).permitido).toBe(true);
    expect(l.consumir('1.1.1.1|tickets', 1, MINUTO, 1).permitido).toBe(true);
  });

  it('borra las ventanas vencidas y no crece sin límite', () => {
    const l = new LimitadorDeVentana();
    for (let i = 0; i < 100; i++) l.consumir(`ip-${i}`, 5, MINUTO, 0);
    expect(l.tamano).toBe(100);
    l.consumir('nueva', 5, MINUTO, 2 * MINUTO); // pasó más de un minuto: se limpia
    expect(l.tamano).toBe(1);
  });
});
