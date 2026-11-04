import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { ClaveDialog, NuevaCuentaDialog } from './usuario-dialogs';

interface ConFormulario {
  formulario: { setValue(v: object): void; patchValue(v: object): void };
}

describe('NuevaCuentaDialog', () => {
  let fixture: ComponentFixture<NuevaCuentaDialog>;
  let http: HttpTestingController;
  const cerrar = vi.fn();
  const html = () => fixture.nativeElement as HTMLElement;
  const enviar = () => html().querySelector('form')!.dispatchEvent(new Event('submit'));

  beforeEach(async () => {
    cerrar.mockReset();
    TestBed.configureTestingModule({ imports: [NuevaCuentaDialog], providers: [provideHttpClient(), provideHttpClientTesting(), { provide: MatDialogRef, useValue: { close: cerrar } }] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(NuevaCuentaDialog);
    await fixture.whenStable();
  });
  afterEach(() => http.verify());

  const rellenar = (extra: object = {}) =>
    (fixture.componentInstance as unknown as ConFormulario).formulario.setValue({ name: '  Esteban Ruiz ', email: ' esteban@empresa.com ', role: 'AGENT', password: 'clave-larga-1', ...extra });

  it('con datos inválidos no manda nada y marca los campos', async () => {
    enviar();
    await fixture.whenStable();
    http.expectNone('/api/users');
    expect(html().textContent).toContain('Escribe el nombre');
    expect(html().textContent).toContain('Escribe un correo válido');
    expect(html().textContent).toContain('Mínimo 8 caracteres');
  });

  it('una contraseña de menos de 8 caracteres no se manda', async () => {
    rellenar({ password: 'corta' });
    enviar();
    http.expectNone('/api/users');
  });

  it('crea la cuenta con el rol elegido y los textos recortados, y cierra devolviéndola', async () => {
    rellenar();
    enviar();
    const r = http.expectOne('/api/users');
    expect(r.request.method).toBe('POST');
    expect(r.request.body).toEqual({ name: 'Esteban Ruiz', email: 'esteban@empresa.com', role: 'AGENT', password: 'clave-larga-1' });
    const creada = { id: 'u9', name: 'Esteban Ruiz' };
    r.flush(creada);
    expect(cerrar).toHaveBeenCalledWith(creada);
  });

  it('si la API la rechaza (correo repetido) muestra el motivo en el cuadro y deja reintentar', async () => {
    rellenar();
    enviar();
    http.expectOne('/api/users').flush({ message: 'Ya existe una cuenta con ese correo' }, { status: 409, statusText: 'Conflict' });
    await fixture.whenStable();
    expect(html().querySelector('[role=alert]')?.textContent).toContain('Ya existe una cuenta con ese correo');
    expect(html().querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBe(false);
    expect(cerrar).not.toHaveBeenCalled();
  });
});

describe('ClaveDialog', () => {
  let fixture: ComponentFixture<ClaveDialog>;
  let http: HttpTestingController;
  const cerrar = vi.fn();
  const html = () => fixture.nativeElement as HTMLElement;
  const enviar = () => html().querySelector('form')!.dispatchEvent(new Event('submit'));

  beforeEach(async () => {
    cerrar.mockReset();
    TestBed.configureTestingModule({
      imports: [ClaveDialog],
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: MatDialogRef, useValue: { close: cerrar } }, { provide: MAT_DIALOG_DATA, useValue: { id: 'u1', nombre: 'Carlos Agente' } }],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ClaveDialog);
    await fixture.whenStable();
  });
  afterEach(() => http.verify());

  it('dice a quién se le cambia la contraseña y no manda una corta', async () => {
    expect(html().textContent).toContain('Nueva contraseña para Carlos Agente');
    (fixture.componentInstance as unknown as ConFormulario).formulario.patchValue({ password: '1234' });
    enviar();
    http.expectNone('/api/users/u1');
  });

  it('manda solo la contraseña a esa cuenta y cierra confirmando', async () => {
    (fixture.componentInstance as unknown as ConFormulario).formulario.patchValue({ password: 'Clave-nueva-2' });
    enviar();
    const r = http.expectOne('/api/users/u1');
    expect(r.request.method).toBe('PATCH');
    expect(r.request.body).toEqual({ password: 'Clave-nueva-2' });
    r.flush({});
    expect(cerrar).toHaveBeenCalledWith(true);
  });

  it('si la API la rechaza (por ejemplo, cuenta de la demo) lo muestra y no cierra', async () => {
    (fixture.componentInstance as unknown as ConFormulario).formulario.patchValue({ password: 'Clave-nueva-2' });
    enviar();
    http.expectOne('/api/users/u1').flush({ message: 'Las cuentas de demostración no se pueden modificar' }, { status: 403, statusText: 'Forbidden' });
    await fixture.whenStable();
    expect(html().querySelector('[role=alert]')?.textContent).toContain('demostración');
    expect(cerrar).not.toHaveBeenCalled();
  });
});
