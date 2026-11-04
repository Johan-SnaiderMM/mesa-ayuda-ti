import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { LoginPage } from './login';

const RESPUESTA = { accessToken: 't', user: { id: '1', email: 'a@x.test', name: 'Ana', role: 'REQUESTER' } };

describe('LoginPage', () => {
  let fixture: ComponentFixture<LoginPage>;
  let http: HttpTestingController;
  let navegar: ReturnType<typeof vi.spyOn>;

  async function crear(volverA?: string) {
    localStorage.clear();
    TestBed.configureTestingModule({ imports: [LoginPage], providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    navegar = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    fixture = TestBed.createComponent(LoginPage);
    if (volverA !== undefined) fixture.componentRef.setInput('volverA', volverA);
    await fixture.whenStable();
  }

  const html = () => fixture.nativeElement as HTMLElement;
  function escribir(selector: string, valor: string) {
    const campo = html().querySelector<HTMLInputElement>(selector)!;
    campo.value = valor;
    campo.dispatchEvent(new Event('input'));
  }
  const enviar = () => html().querySelector('form')!.dispatchEvent(new Event('submit'));

  it('con el formulario vacío no llama a la API y muestra los errores', async () => {
    await crear();
    enviar();
    await fixture.whenStable();
    http.expectNone('/api/auth/login');
    expect(html().textContent).toContain('Escribe tu correo');
    expect(html().textContent).toContain('Escribe tu contraseña');
  });

  it('con un correo mal escrito tampoco llama a la API', async () => {
    await crear();
    escribir('input[type=email]', 'no-es-correo');
    escribir('input[formcontrolname=password]', 'algo');
    enviar();
    await fixture.whenStable();
    http.expectNone('/api/auth/login');
    expect(html().textContent).toContain('El correo no es válido');
  });

  it('inicia sesión y va a la lista de tickets', async () => {
    await crear();
    escribir('input[type=email]', '  a@x.test ');
    escribir('input[formcontrolname=password]', 'clave-larga');
    enviar();
    const peticion = http.expectOne('/api/auth/login');
    expect(peticion.request.body).toEqual({ email: 'a@x.test', password: 'clave-larga' });
    peticion.flush(RESPUESTA);
    expect(navegar).toHaveBeenCalledWith('/tickets');
  });

  it('vuelve a la ruta que se pedía antes (volverA)', async () => {
    await crear('/tickets/abc?x=1');
    escribir('input[type=email]', 'a@x.test');
    escribir('input[formcontrolname=password]', 'clave-larga');
    enviar();
    http.expectOne('/api/auth/login').flush(RESPUESTA);
    expect(navegar).toHaveBeenCalledWith('/tickets/abc?x=1');
  });

  it.each(['//sitio-malo.test/robo', 'https://sitio-malo.test', 'javascript:alert(1)'])('NUNCA redirige a un sitio externo (%s)', async (destino) => {
    await crear(destino);
    escribir('input[type=email]', 'a@x.test');
    escribir('input[formcontrolname=password]', 'clave-larga');
    enviar();
    http.expectOne('/api/auth/login').flush(RESPUESTA);
    expect(navegar).toHaveBeenCalledWith('/tickets');
  });

  it('muestra el error de la API cuando la clave es incorrecta y deja volver a intentar', async () => {
    await crear();
    escribir('input[type=email]', 'a@x.test');
    escribir('input[formcontrolname=password]', 'mala');
    enviar();
    http.expectOne('/api/auth/login').flush({ message: 'Correo o contraseña incorrectos' }, { status: 401, statusText: 'Unauthorized' });
    await fixture.whenStable();
    expect(html().querySelector('[role=alert]')?.textContent).toContain('Correo o contraseña incorrectos');
    expect(html().querySelector<HTMLButtonElement>('button[type=submit]')?.disabled).toBe(false);
    expect(navegar).not.toHaveBeenCalled();
  });

  it('los botones de demostración entran con la cuenta correspondiente', async () => {
    await crear();
    const botonAgente = [...html().querySelectorAll('button')].find((b) => b.textContent?.includes('Entrar como agente'))!;
    botonAgente.click();
    const peticion = http.expectOne('/api/auth/login');
    expect(peticion.request.body.email).toBe('agente1@demo.mesa-ayuda.test');
    peticion.flush(RESPUESTA);
  });
});
