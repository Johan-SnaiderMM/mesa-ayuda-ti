import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, provideRouter, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { adminGuard } from './auth.guard';
import type { Role } from './models';

function evaluar(rol: Role | null): boolean | UrlTree {
  localStorage.clear();
  if (rol) localStorage.setItem('mesa-ayuda.sesion', JSON.stringify({ accessToken: 't', user: { id: 'u', email: 'u@x.test', name: 'U', role: rol } }));
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  return TestBed.runInInjectionContext(() => adminGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot)) as boolean | UrlTree;
}

describe('adminGuard', () => {
  it('deja pasar al administrador', () => {
    expect(evaluar('ADMIN')).toBe(true);
  });

  it('manda a la lista de tickets a un agente, a un solicitante y a quien no ha iniciado sesión', () => {
    for (const rol of ['AGENT', 'REQUESTER', null] as const) {
      const resultado = evaluar(rol);
      expect(resultado).toBeInstanceOf(UrlTree);
      expect(TestBed.inject(Router).serializeUrl(resultado as UrlTree)).toBe('/tickets');
    }
  });
});
