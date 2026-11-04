import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { AuthService } from './core/auth.service';

describe('App (estructura general)', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ imports: [App], providers: [provideRouter([]), provideHttpClient()] });
  });

  it('sin sesión no muestra la barra de navegación, solo el contenido', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const html = fixture.nativeElement as HTMLElement;
    expect(html.querySelector('mat-toolbar')).toBeNull();
    expect(html.querySelector('main#contenido')).not.toBeNull();
  });

  it('con sesión muestra el nombre del usuario y el enlace para saltar al contenido', async () => {
    localStorage.setItem(
      'mesa-ayuda.sesion',
      JSON.stringify({ accessToken: 't', user: { id: '1', email: 'ana@x.test', name: 'Ana Prueba', role: 'AGENT' } }),
    );
    expect(TestBed.inject(AuthService).isLoggedIn()).toBe(true);
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const html = fixture.nativeElement as HTMLElement;
    expect(html.querySelector('mat-toolbar')).not.toBeNull();
    expect(html.textContent).toContain('Ana Prueba');
    expect(html.querySelector('a.saltar')?.getAttribute('href')).toBe('#contenido');
  });

  describe('enlaces de administración', () => {
    const enlaces = async (role: string) => {
      localStorage.setItem('mesa-ayuda.sesion', JSON.stringify({ accessToken: 't', user: { id: '1', email: 'x@x.test', name: 'Persona', role } }));
      const fixture = TestBed.createComponent(App);
      await fixture.whenStable();
      return [...(fixture.nativeElement as HTMLElement).querySelectorAll('nav a')].map((a) => a.textContent?.trim());
    };

    it('el administrador ve Métricas y Usuarios', async () => {
      expect(await enlaces('ADMIN')).toEqual(['Tickets', 'Nuevo ticket', 'Métricas', 'Usuarios']);
    });

    it('el agente y el solicitante no los ven', async () => {
      expect(await enlaces('AGENT')).toEqual(['Tickets', 'Nuevo ticket']);
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ imports: [App], providers: [provideRouter([]), provideHttpClient()] });
      expect(await enlaces('REQUESTER')).toEqual(['Tickets', 'Nuevo ticket']);
    });
  });
});
