import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { aParametrosDeUsuarios, UsersApi } from './users-api.service';

describe('aParametrosDeUsuarios', () => {
  it('manda los filtros que tienen valor, incluido active=false, y omite los vacíos', () => {
    const params = aParametrosDeUsuarios({ page: 2, pageSize: 10, q: '', role: 'AGENT', active: false });
    expect(params.get('page')).toBe('2');
    expect(params.get('role')).toBe('AGENT');
    expect(params.get('active')).toBe('false');
    expect(params.has('q')).toBe(false);
  });

  it('sin filtros no manda nada', () => {
    expect(aParametrosDeUsuarios({}).keys()).toEqual([]);
  });
});

describe('UsersApi', () => {
  let api: UsersApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(UsersApi);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('pide la lista con los filtros en la URL', () => {
    api.list({ page: 1, pageSize: 10, role: 'ADMIN' }).subscribe();
    const r = http.expectOne((req) => req.url === '/api/users');
    expect(r.request.method).toBe('GET');
    expect(r.request.params.get('role')).toBe('ADMIN');
    r.flush({ data: [], meta: { page: 1, pageSize: 10, total: 0, totalPages: 1 } });
  });

  it('crea con POST y cambia con PATCH a la cuenta indicada', () => {
    api.create({ email: 'a@b.co', name: 'Ana Ruiz', role: 'AGENT', password: 'clave-larga-1' }).subscribe();
    const alta = http.expectOne('/api/users');
    expect(alta.request.method).toBe('POST');
    expect(alta.request.body).toEqual({ email: 'a@b.co', name: 'Ana Ruiz', role: 'AGENT', password: 'clave-larga-1' });
    alta.flush({});

    api.update('u1', { active: false }).subscribe();
    const cambio = http.expectOne('/api/users/u1');
    expect(cambio.request.method).toBe('PATCH');
    expect(cambio.request.body).toEqual({ active: false });
    cambio.flush({});
  });
});
