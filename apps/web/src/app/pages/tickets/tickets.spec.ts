import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { Page, TicketSummary } from '../../core/models';
import { TicketsPage } from './tickets';

const ticket = (n: number, extra: Partial<TicketSummary> = {}): TicketSummary => ({
  id: `id-${n}`,
  number: n,
  code: `TKT-000${n}`,
  title: `Ticket número ${n}`,
  status: 'OPEN',
  priority: 'HIGH',
  dueAt: new Date(Date.now() + 5 * 3_600_000).toISOString(),
  overdue: false,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  category: { id: 1, name: 'Hardware' },
  requester: { id: 'u1', name: 'Laura' },
  assignee: null,
  ...extra,
});

const pagina = (data: TicketSummary[], total = data.length): Page<TicketSummary> => ({ data, meta: { page: 1, pageSize: 10, total, totalPages: Math.max(1, Math.ceil(total / 10)) } });

describe('TicketsPage', () => {
  let fixture: ComponentFixture<TicketsPage>;
  let http: HttpTestingController;
  const html = () => fixture.nativeElement as HTMLElement;

  async function crear(rol: 'REQUESTER' | 'AGENT' = 'AGENT') {
    localStorage.setItem('mesa-ayuda.sesion', JSON.stringify({ accessToken: 't', user: { id: 'u', email: 'a@x.test', name: 'Ana', role: rol } }));
    TestBed.configureTestingModule({ imports: [TicketsPage], providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(TicketsPage);
    await fixture.whenStable();
  }
  const pedida = () => http.expectOne((r) => r.url === '/api/tickets');

  beforeEach(() => localStorage.clear());

  it('pide la primera página con el orden por defecto y la muestra en una tabla', async () => {
    await crear();
    const p = pedida();
    expect(p.request.params.get('page')).toBe('1');
    expect(p.request.params.get('pageSize')).toBe('10');
    expect(p.request.params.get('sort')).toBe('urgency');
    expect(p.request.params.get('order')).toBe('desc');
    p.flush(pagina([ticket(1), ticket(2, { status: 'IN_PROGRESS', assignee: { id: 'a', name: 'Carlos' } })]));
    await fixture.whenStable();

    const filas = html().querySelectorAll('tr.mat-mdc-row');
    expect(filas).toHaveLength(2);
    expect(filas[0].textContent).toContain('TKT-0001');
    expect(filas[0].textContent).toContain('Abierto');
    expect(filas[0].textContent).toContain('Sin asignar');
    expect(filas[1].textContent).toContain('En progreso');
    expect(filas[1].textContent).toContain('Carlos');
  });

  it('avisa que la lista está ordenada por urgencia y no ofrece el botón para volver a ese orden', async () => {
    await crear();
    pedida().flush(pagina([ticket(1)]));
    await fixture.whenStable();
    expect(html().querySelector('.orden')?.textContent).toContain('Ordenados por urgencia');
    expect(html().textContent).not.toContain('Ordenar por urgencia');
  });

  it('si ordenas por otra columna aparece «Ordenar por urgencia» y al pulsarlo vuelve a pedir ese orden', async () => {
    await crear();
    pedida().flush(pagina([]));
    await TestBed.inject(Router).navigate([], { queryParams: { sort: 'createdAt', order: 'asc' } });
    await fixture.whenStable();
    const ultima = http.match((r) => r.url === '/api/tickets').filter((r) => !r.cancelled).at(-1)!;
    expect(ultima.request.params.get('sort')).toBe('createdAt');
    ultima.flush(pagina([ticket(1)]));
    await fixture.whenStable();
    expect(html().textContent).not.toContain('Ordenados por urgencia');

    [...html().querySelectorAll('button')].find((b) => b.textContent?.includes('Ordenar por urgencia'))!.click();
    await fixture.whenStable();
    const siguiente = http.match((r) => r.url === '/api/tickets').filter((r) => !r.cancelled).at(-1)!;
    expect(siguiente.request.params.get('sort')).toBe('urgency');
    expect(siguiente.request.params.get('order')).toBe('desc');
    siguiente.flush(pagina([ticket(1)]));
  });

  it('marca como vencido el ticket que pasó su plazo', async () => {
    await crear();
    pedida().flush(pagina([ticket(1, { overdue: true, dueAt: new Date(Date.now() - 2 * 3_600_000).toISOString() })]));
    await fixture.whenStable();
    expect(html().querySelector('.vencido')?.textContent).toContain('Vencido hace 2 h');
  });

  it('el solicitante ve «Mis tickets» y no tiene la opción «Asignados a mí»', async () => {
    await crear('REQUESTER');
    pedida().flush(pagina([ticket(1)]));
    await fixture.whenStable();
    expect(html().querySelector('h1')?.textContent).toContain('Mis tickets');
    expect(html().textContent).not.toContain('Asignados a mí');
    expect(html().textContent).not.toContain('Solicitante'); // la columna solo la ve el personal
  });

  it('el agente ve la columna Solicitante y la opción «Asignados a mí»', async () => {
    await crear('AGENT');
    pedida().flush(pagina([ticket(1)]));
    await fixture.whenStable();
    expect(html().querySelector('h1')?.textContent).toContain('Tickets');
    expect(html().textContent).toContain('Asignados a mí');
    expect(html().querySelectorAll('th')[4]?.textContent).toContain('Solicitante');
  });

  it('sin tickets y sin filtros invita a crear el primero', async () => {
    await crear();
    pedida().flush(pagina([]));
    await fixture.whenStable();
    expect(html().textContent).toContain('Todavía no hay tickets');
    expect(html().textContent).toContain('Crear el primero');
  });

  it('sin resultados con filtros ofrece limpiarlos', async () => {
    await crear();
    await TestBed.inject(Router).navigate([], { queryParams: { status: 'CLOSED' } });
    await fixture.whenStable();
    const pedidas = http.match((r) => r.url === '/api/tickets');
    // La petición anterior (sin filtros) quedó cancelada al cambiar la URL: solo la última sigue viva.
    expect(pedidas.filter((r) => r.cancelled).length).toBeGreaterThanOrEqual(1);
    pedidas.filter((r) => !r.cancelled).forEach((r) => r.flush(pagina([])));
    await fixture.whenStable();
    expect(html().textContent).toContain('Sin resultados');
    expect(html().textContent).toContain('Limpiar filtros');
  });

  it('muestra un aviso con «Reintentar» si la API falla, y se recupera al reintentar', async () => {
    await crear();
    pedida().flush(null, { status: 502, statusText: 'Bad Gateway' }); // un 502 del proxy no trae JSON
    await fixture.whenStable();
    expect(html().querySelector('[role=alert]')?.textContent).toContain('No se pudieron cargar los tickets');

    [...html().querySelectorAll('button')].find((b) => b.textContent?.includes('Reintentar'))!.click();
    await fixture.whenStable(); // el reintento viaja por un efecto: hay que dejarlo correr
    pedida().flush(pagina([ticket(7)]));
    await fixture.whenStable();
    expect(html().querySelector('[role=alert]')).toBeNull();
    expect(html().textContent).toContain('TKT-0007');
  });

  it('los filtros de la URL se mandan a la API (estado, búsqueda, vencidos)', async () => {
    await crear();
    pedida().flush(pagina([]));
    await TestBed.inject(Router).navigate([], { queryParams: { status: 'ON_HOLD', q: 'vpn', overdue: '1', page: '2' } });
    await fixture.whenStable();
    const ultima = http.match((r) => r.url === '/api/tickets').filter((r) => !r.cancelled).at(-1)!;
    expect(ultima.request.params.get('status')).toBe('ON_HOLD');
    expect(ultima.request.params.get('q')).toBe('vpn');
    expect(ultima.request.params.get('overdue')).toBe('true');
    expect(ultima.request.params.get('page')).toBe('2');
    ultima.flush(pagina([]));
  });
});
