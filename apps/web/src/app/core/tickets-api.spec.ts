import { HttpClient, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { aParametros, mensajeDeError, TicketsApi } from './tickets-api.service';

describe('aParametros', () => {
  it('omite lo que no está definido, está vacío o es false', () => {
    const p = aParametros({ page: 2, pageSize: 10, q: '', status: undefined, overdue: false, assignedToMe: true, sort: 'dueAt', order: 'asc' });
    expect(p.keys().sort()).toEqual(['assignedToMe', 'order', 'page', 'pageSize', 'sort']);
    expect(p.get('assignedToMe')).toBe('true');
    expect(p.get('page')).toBe('2');
  });
});

describe('TicketsApi', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] }));

  it('pide la lista con los filtros como parámetros', () => {
    const api = TestBed.inject(TicketsApi);
    const control = TestBed.inject(HttpTestingController);
    api.list({ page: 3, status: 'OPEN', q: 'impresora' }).subscribe();
    const peticion = control.expectOne((r) => r.url === '/api/tickets');
    expect(peticion.request.params.get('page')).toBe('3');
    expect(peticion.request.params.get('status')).toBe('OPEN');
    expect(peticion.request.params.get('q')).toBe('impresora');
    expect(TestBed.inject(HttpClient)).toBeTruthy();
  });

  it('crea un ticket con POST', () => {
    const api = TestBed.inject(TicketsApi);
    const control = TestBed.inject(HttpTestingController);
    api.create({ title: 'Título', description: 'Descripción larga', categoryId: 2, priority: 'HIGH' }).subscribe();
    const peticion = control.expectOne('/api/tickets');
    expect(peticion.request.method).toBe('POST');
    expect(peticion.request.body).toMatchObject({ categoryId: 2, priority: 'HIGH' });
  });
});

describe('mensajeDeError', () => {
  it('une la lista de mensajes de validación de la API', () => {
    expect(mensajeDeError({ error: { message: ['El título es corto', 'Elige una categoría'] } })).toBe('El título es corto · Elige una categoría');
  });
  it('usa el mensaje de texto de la API', () => {
    expect(mensajeDeError({ error: { message: 'Ya existe una cuenta con ese correo' } })).toBe('Ya existe una cuenta con ese correo');
  });
  it('avisa cuando no hay conexión', () => {
    expect(mensajeDeError({ status: 0 })).toBe('No hay conexión con el servidor.');
  });
  it('cae al mensaje por defecto con cualquier otra cosa', () => {
    expect(mensajeDeError(null, 'Mensaje propio')).toBe('Mensaje propio');
    expect(mensajeDeError({ status: 500 })).toContain('Inténtalo de nuevo');
  });
});
