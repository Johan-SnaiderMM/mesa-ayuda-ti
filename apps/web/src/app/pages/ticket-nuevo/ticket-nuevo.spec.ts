import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideRouter, Router } from '@angular/router';
import { TicketNuevoPage } from './ticket-nuevo';

describe('TicketNuevoPage', () => {
  let fixture: ComponentFixture<TicketNuevoPage>;
  let http: HttpTestingController;
  let navegar: ReturnType<typeof vi.spyOn>;

  const html = () => fixture.nativeElement as HTMLElement;
  const enviar = () => html().querySelector('form')!.dispatchEvent(new Event('submit'));
  function escribir(selector: string, valor: string) {
    const campo = html().querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
    campo.value = valor;
    campo.dispatchEvent(new Event('input'));
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({ imports: [TicketNuevoPage], providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    vi.spyOn(TestBed.inject(MatSnackBar), 'open').mockReturnValue(undefined as never);
    fixture = TestBed.createComponent(TicketNuevoPage);
    await fixture.whenStable();
    http.expectOne('/api/categories').flush([
      { id: 1, name: 'Hardware' },
      { id: 2, name: 'Red' },
    ]);
    await fixture.whenStable();
  });

  it('con el formulario vacío no crea nada y explica qué falta', async () => {
    enviar();
    await fixture.whenStable();
    http.expectNone('/api/tickets');
    const texto = html().textContent ?? '';
    expect(texto).toContain('El título debe tener al menos 5 caracteres');
    expect(texto).toContain('Describe el problema con al menos 10 caracteres');
    expect(texto).toContain('Elige una categoría');
  });

  it('rechaza un título o una descripción demasiado cortos', async () => {
    escribir('input[formcontrolname=title]', 'abc');
    escribir('textarea[formcontrolname=description]', 'corta');
    enviar();
    await fixture.whenStable();
    http.expectNone('/api/tickets');
  });

  it('la prioridad por defecto es Media y la pista dice 24 h', () => {
    expect(html().textContent).toContain('Se espera resolverlo en 24 h');
  });

  it('con datos válidos manda el ticket (sin espacios sobrantes) y va a su detalle', async () => {
    const componente = fixture.componentInstance as unknown as { formulario: { patchValue: (v: object) => void } };
    componente.formulario.patchValue({ title: '  Teclado con teclas pegadas  ', description: '  La barra espaciadora falla desde ayer.  ', categoryId: 1, priority: 'HIGH' });
    enviar();
    const peticion = http.expectOne('/api/tickets');
    expect(peticion.request.body).toEqual({ title: 'Teclado con teclas pegadas', description: 'La barra espaciadora falla desde ayer.', categoryId: 1, priority: 'HIGH' });
    peticion.flush({ id: 'abc-123', code: 'TKT-0042' });
    expect(navegar).toHaveBeenCalledWith(['/tickets', 'abc-123']);
  });

  it('si la API rechaza el ticket, muestra el motivo y deja corregir', async () => {
    const componente = fixture.componentInstance as unknown as { formulario: { patchValue: (v: object) => void } };
    componente.formulario.patchValue({ title: 'Título válido', description: 'Descripción suficientemente larga.', categoryId: 2 });
    enviar();
    http.expectOne('/api/tickets').flush({ message: ['La categoría no existe'] }, { status: 400, statusText: 'Bad Request' });
    await fixture.whenStable();
    expect(html().querySelector('[role=alert]')?.textContent).toContain('La categoría no existe');
    expect(html().querySelector<HTMLButtonElement>('button[type=submit]')?.disabled).toBe(false);
    expect(navegar).not.toHaveBeenCalled();
  });
});
