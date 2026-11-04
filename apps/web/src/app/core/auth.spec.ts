import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, UrlTree } from '@angular/router';
import { authGuard, invitadoGuard } from './auth.guard';
import { authInterceptor } from './auth.interceptor';
import { AuthService } from './auth.service';

const SESION = { accessToken: 'token-de-prueba', user: { id: '1', email: 'ana@x.test', name: 'Ana', role: 'AGENT' as const } };

function configurar() {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting()],
  });
}

describe('AuthService', () => {
  beforeEach(() => {
    localStorage.clear();
    configurar();
  });

  it('empieza sin sesión', () => {
    const auth = TestBed.inject(AuthService);
    expect(auth.isLoggedIn()).toBe(false);
    expect(auth.user()).toBeNull();
    expect(auth.token()).toBeNull();
  });

  it('al iniciar sesión guarda el token y el usuario, también en localStorage', () => {
    const auth = TestBed.inject(AuthService);
    const http = TestBed.inject(HttpTestingController);
    let usuario: unknown;
    auth.login('ana@x.test', 'clave').subscribe((u) => (usuario = u));

    const peticion = http.expectOne('/api/auth/login');
    expect(peticion.request.method).toBe('POST');
    expect(peticion.request.body).toEqual({ email: 'ana@x.test', password: 'clave' });
    peticion.flush(SESION);

    expect(usuario).toEqual(SESION.user);
    expect(auth.isLoggedIn()).toBe(true);
    expect(auth.isStaff()).toBe(true);
    expect(JSON.parse(localStorage.getItem('mesa-ayuda.sesion') ?? '{}').accessToken).toBe('token-de-prueba');
  });

  it('un solicitante no es personal de atención', () => {
    localStorage.setItem('mesa-ayuda.sesion', JSON.stringify({ ...SESION, user: { ...SESION.user, role: 'REQUESTER' } }));
    expect(TestBed.inject(AuthService).isStaff()).toBe(false);
  });

  it('recuerda la sesión al recargar la página', () => {
    localStorage.setItem('mesa-ayuda.sesion', JSON.stringify(SESION));
    expect(TestBed.inject(AuthService).user()?.name).toBe('Ana');
  });

  it('ignora una sesión guardada que esté dañada', () => {
    localStorage.setItem('mesa-ayuda.sesion', '{esto no es json');
    expect(TestBed.inject(AuthService).isLoggedIn()).toBe(false);
    localStorage.setItem('mesa-ayuda.sesion', JSON.stringify({ accessToken: 'solo-token' }));
    TestBed.resetTestingModule();
    configurar();
    expect(TestBed.inject(AuthService).isLoggedIn()).toBe(false);
  });

  it('al cerrar sesión borra todo y manda al inicio de sesión', () => {
    localStorage.setItem('mesa-ayuda.sesion', JSON.stringify(SESION));
    const auth = TestBed.inject(AuthService);
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    auth.logout();
    expect(auth.isLoggedIn()).toBe(false);
    expect(localStorage.getItem('mesa-ayuda.sesion')).toBeNull();
    expect(navegar).toHaveBeenCalledWith(['/login'], undefined);
  });
});

describe('authInterceptor', () => {
  beforeEach(() => {
    localStorage.clear();
    configurar();
  });

  it('agrega el token a las peticiones a la API', () => {
    localStorage.setItem('mesa-ayuda.sesion', JSON.stringify(SESION));
    const http = TestBed.inject(HttpClient);
    const control = TestBed.inject(HttpTestingController);
    http.get('/api/tickets').subscribe();
    expect(control.expectOne('/api/tickets').request.headers.get('Authorization')).toBe('Bearer token-de-prueba');
  });

  it('no manda el token a direcciones que no son de la API', () => {
    localStorage.setItem('mesa-ayuda.sesion', JSON.stringify(SESION));
    const http = TestBed.inject(HttpClient);
    const control = TestBed.inject(HttpTestingController);
    http.get('https://otro-sitio.test/datos').subscribe();
    expect(control.expectOne('https://otro-sitio.test/datos').request.headers.has('Authorization')).toBe(false);
  });

  it('si la API responde 401 con sesión iniciada, cierra la sesión', () => {
    localStorage.setItem('mesa-ayuda.sesion', JSON.stringify(SESION));
    const auth = TestBed.inject(AuthService);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const http = TestBed.inject(HttpClient);
    const control = TestBed.inject(HttpTestingController);
    http.get('/api/tickets').subscribe({ error: () => undefined });
    control.expectOne('/api/tickets').flush({ message: 'Token inválido' }, { status: 401, statusText: 'Unauthorized' });
    expect(auth.isLoggedIn()).toBe(false);
  });

  it('un 401 al iniciar sesión (clave incorrecta) NO cierra nada ni redirige', () => {
    const auth = TestBed.inject(AuthService);
    const logout = vi.spyOn(auth, 'logout');
    let fallo = false;
    auth.login('ana@x.test', 'mala').subscribe({ error: () => (fallo = true) });
    TestBed.inject(HttpTestingController).expectOne('/api/auth/login').flush({ message: 'Correo o contraseña incorrectos' }, { status: 401, statusText: 'Unauthorized' });
    expect(fallo).toBe(true);
    expect(logout).not.toHaveBeenCalled();
  });
});

describe('guardas de ruta', () => {
  beforeEach(() => {
    localStorage.clear();
    configurar();
  });

  const ejecutar = (guarda: typeof authGuard, url = '/tickets') =>
    TestBed.runInInjectionContext(() => guarda({} as never, { url } as never));

  it('authGuard deja pasar con sesión', () => {
    localStorage.setItem('mesa-ayuda.sesion', JSON.stringify(SESION));
    expect(ejecutar(authGuard)).toBe(true);
  });

  it('authGuard sin sesión manda a /login y recuerda la ruta pedida', () => {
    const resultado = ejecutar(authGuard, '/tickets?status=OPEN') as UrlTree;
    expect(TestBed.inject(Router).serializeUrl(resultado)).toBe('/login?volverA=%2Ftickets%3Fstatus%3DOPEN');
  });

  it('invitadoGuard deja ver /login sin sesión y redirige a /tickets con sesión', () => {
    expect(ejecutar(invitadoGuard)).toBe(true);
    localStorage.setItem('mesa-ayuda.sesion', JSON.stringify(SESION));
    TestBed.resetTestingModule();
    configurar();
    const resultado = ejecutar(invitadoGuard) as UrlTree;
    expect(TestBed.inject(Router).serializeUrl(resultado)).toBe('/tickets');
  });
});
