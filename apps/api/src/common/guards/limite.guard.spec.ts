import { type ExecutionContext, HttpException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Limite } from '../limite/limite.decorator.js';
import { LimiteGuard } from './limite.guard.js';

class RutasDePrueba {
  @Limite(2, 60_000)
  estricta() {}
  general() {}
}

function contexto(metodo: 'estricta' | 'general', ip: string, cabeceras: Record<string, string> = {}): ExecutionContext {
  return {
    getHandler: () => RutasDePrueba.prototype[metodo],
    getClass: () => RutasDePrueba,
    switchToHttp: () => ({ getRequest: () => ({ ip }), getResponse: () => ({ setHeader: (n: string, v: string) => (cabeceras[n] = v) }) }),
  } as unknown as ExecutionContext;
}

describe('LimiteGuard', () => {
  const crear = () => {
    const guard = new LimiteGuard(new Reflector());
    guard.omitir = false;
    return guard;
  };

  it('aplica la regla de la ruta y responde 429 con «Retry-After» al pasarse', () => {
    const guard = crear();
    const cabeceras: Record<string, string> = {};
    expect(guard.canActivate(contexto('estricta', '1.1.1.1'))).toBe(true);
    expect(guard.canActivate(contexto('estricta', '1.1.1.1'))).toBe(true);
    try {
      guard.canActivate(contexto('estricta', '1.1.1.1', cabeceras));
      expect.unreachable('debía rechazar la tercera petición');
    } catch (error) {
      expect((error as HttpException).getStatus()).toBe(429);
    }
    expect(Number(cabeceras['Retry-After'])).toBeGreaterThan(0);
  });

  it('otra IP, o otra ruta, tiene su propio contador', () => {
    const guard = crear();
    for (let i = 0; i < 2; i++) guard.canActivate(contexto('estricta', '1.1.1.1'));
    expect(guard.canActivate(contexto('estricta', '2.2.2.2'))).toBe(true);
    expect(guard.canActivate(contexto('general', '1.1.1.1'))).toBe(true);
  });

  it('una ruta sin regla propia usa el límite general de 120 por minuto', () => {
    const guard = crear();
    for (let i = 0; i < 120; i++) expect(guard.canActivate(contexto('general', '3.3.3.3'))).toBe(true);
    expect(() => guard.canActivate(contexto('general', '3.3.3.3'))).toThrow(HttpException);
  });

  it('en las pruebas automáticas no limita nada', () => {
    const guard = new LimiteGuard(new Reflector());
    expect(guard.omitir).toBe(true); // vitest pone NODE_ENV=test
    for (let i = 0; i < 300; i++) expect(guard.canActivate(contexto('estricta', '4.4.4.4'))).toBe(true);
  });
});
