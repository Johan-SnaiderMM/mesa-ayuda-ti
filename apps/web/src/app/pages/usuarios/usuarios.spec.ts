import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, type TestRequest } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatSelect } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { of } from 'rxjs';
import type { Page, UserAccount } from '../../core/models';
import { UsuariosPage } from './usuarios';

function cuenta(extra: Partial<UserAccount> & Pick<UserAccount, 'id' | 'name'>): UserAccount {
  return { email: `${extra.id}@x.test`, role: 'REQUESTER', active: true, createdAt: '2026-10-01T10:00:00Z', requestedTickets: 0, assignedActive: 0, locked: false, ...extra };
}

const ANA = cuenta({ id: 'adm', name: 'Ana Administradora', role: 'ADMIN' });
const CARLOS = cuenta({ id: 'ag1', name: 'Carlos Agente', role: 'AGENT', assignedActive: 2, requestedTickets: 1 });
const LAURA = cuenta({ id: 'dem', name: 'Laura Demo', locked: true });

function pagina(data: UserAccount[], total = data.length): Page<UserAccount> {
  return { data, meta: { page: 1, pageSize: 10, total, totalPages: Math.max(1, Math.ceil(total / 10)) } };
}

/** Lo que la página expone solo a su plantilla. */
interface Interno {
  cambiarRol(c: UserAccount, rol: string, selector: MatSelect): void;
  desactivar(c: UserAccount): void;
  reactivar(c: UserAccount): void;
  filtrar(cambios: object): void;
  cambiarPagina(e: { pageIndex: number; pageSize: number; length: number }): void;
  buscar: { setValue(v: string): void };
}

describe('UsuariosPage', () => {
  let fixture: ComponentFixture<UsuariosPage>;
  let http: HttpTestingController;
  let avisos: ReturnType<typeof vi.spyOn>;
  const html = () => fixture.nativeElement as HTMLElement;
  const interno = () => fixture.componentInstance as unknown as Interno;
  const lista = (params: Record<string, string> = { page: '1', pageSize: '10' }): TestRequest =>
    http.expectOne((r) => r.url === '/api/users' && r.method === 'GET' && Object.entries(params).every(([k, v]) => r.params.get(k) === v));
  const selector = (valor: string) => ({ value: valor }) as unknown as MatSelect;

  async function crear(cuentas: UserAccount[] = [ANA, CARLOS, LAURA]) {
    localStorage.setItem('mesa-ayuda.sesion', JSON.stringify({ accessToken: 't', user: { id: 'adm', email: 'adm@x.test', name: 'Ana Administradora', role: 'ADMIN' } }));
    TestBed.configureTestingModule({ imports: [UsuariosPage], providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    avisos = vi.spyOn(TestBed.inject(MatSnackBar), 'open').mockReturnValue({ onAction: () => of() } as never);
    fixture = TestBed.createComponent(UsuariosPage);
    await fixture.whenStable();
    lista().flush(pagina(cuentas));
    await fixture.whenStable();
  }

  beforeEach(() => localStorage.clear());
  afterEach(() => vi.useRealTimers());

  it('muestra cada cuenta con su rol y estado, marca la propia («tú») y las de la demo («demo»)', async () => {
    await crear();
    const filas = [...html().querySelectorAll('tbody tr')];
    expect(filas).toHaveLength(3);
    expect(filas[0]!.textContent).toContain('Ana Administradora');
    expect(filas[0]!.querySelector('.insignia')?.textContent?.trim()).toBe('tú');
    expect(filas[2]!.querySelector('.insignia')?.textContent?.trim()).toBe('demo');
    expect(filas[1]!.textContent).toContain('2 activos asignados');
    expect(filas[1]!.textContent).toContain('Activa');
  });

  it('no deja cambiar el propio rol ni tocar las cuentas de la demo (selector y menú desactivados)', async () => {
    await crear();
    const filas = [...html().querySelectorAll('tbody tr')];
    const bloqueado = (fila: Element) => fila.querySelector('mat-select')!.classList.contains('mat-mdc-select-disabled');
    const menu = (fila: Element) => fila.querySelector<HTMLButtonElement>('button[aria-label^="Más acciones"]')!.disabled;
    expect([bloqueado(filas[0]!), menu(filas[0]!)]).toEqual([true, false]); // yo: el rol no, pero sí puedo restablecer mi clave
    expect([bloqueado(filas[1]!), menu(filas[1]!)]).toEqual([false, false]); // Carlos: todo
    expect([bloqueado(filas[2]!), menu(filas[2]!)]).toEqual([true, true]); // cuenta de la demo: nada
  });

  it('cambiar el rol manda el cambio, avisa y vuelve a leer la lista', async () => {
    await crear();
    interno().cambiarRol(CARLOS, 'ADMIN', selector('ADMIN'));
    const r = http.expectOne('/api/users/ag1');
    expect(r.request.method).toBe('PATCH');
    expect(r.request.body).toEqual({ role: 'ADMIN' });
    r.flush({ ...CARLOS, role: 'ADMIN' });
    await fixture.whenStable();
    expect(avisos).toHaveBeenCalledWith('Ahora Carlos Agente es administrador', 'Cerrar', expect.anything());
    lista().flush(pagina([ANA, { ...CARLOS, role: 'ADMIN' }, LAURA]));
  });

  it('«cambiar» al mismo rol no manda nada', async () => {
    await crear();
    interno().cambiarRol(CARLOS, 'AGENT', selector('AGENT'));
    http.expectNone('/api/users/ag1');
  });

  it('si la API rechaza el cambio muestra el motivo y devuelve el selector a su valor', async () => {
    await crear();
    const sel = selector('REQUESTER');
    interno().cambiarRol(CARLOS, 'REQUESTER', sel);
    http.expectOne('/api/users/ag1').flush({ message: 'La cuenta tiene 2 tickets activos asignados: reasígnalos antes' }, { status: 409, statusText: 'Conflict' });
    await fixture.whenStable();
    expect(html().querySelector('[role=alert]')?.textContent).toContain('2 tickets activos asignados');
    expect(sel.value).toBe('AGENT');
    lista().flush(pagina([ANA, CARLOS, LAURA])); // y recarga para mostrar lo que hay de verdad
  });

  it('desactivar manda active:false y ofrece «Deshacer», que la reactiva', async () => {
    await crear();
    avisos.mockReturnValue({ onAction: () => of(undefined) } as never); // el usuario pulsa «Deshacer»
    interno().desactivar(CARLOS);
    const baja = http.expectOne('/api/users/ag1');
    expect(baja.request.body).toEqual({ active: false });
    baja.flush({ ...CARLOS, active: false });
    await fixture.whenStable();
    expect(avisos).toHaveBeenCalledWith('Cuenta de Carlos Agente desactivada', 'Deshacer', expect.anything());

    const alta = http.expectOne('/api/users/ag1'); // «Deshacer»
    expect(alta.request.body).toEqual({ active: true });
    alta.flush(CARLOS);
    await fixture.whenStable();
    // Cada cambio recargó la lista; la recarga anterior quedó cancelada por la nueva, solo se responde a las vivas.
    http.match((r) => r.url === '/api/users' && r.method === 'GET').filter((r) => !r.cancelled).forEach((r) => r.flush(pagina([ANA, CARLOS, LAURA])));
  });

  it('filtrar por rol o por estado vuelve a la primera página y manda el filtro (active=false incluido)', async () => {
    await crear();
    interno().filtrar({ role: 'AGENT' });
    await fixture.whenStable();
    lista({ page: '1', role: 'AGENT' }).flush(pagina([CARLOS]));
    await fixture.whenStable();
    interno().filtrar({ active: false });
    await fixture.whenStable();
    lista({ page: '1', role: 'AGENT', active: 'false' }).flush(pagina([]));
    await fixture.whenStable();
    expect(html().textContent).toContain('Sin resultados');
  });

  it('el buscador espera a que termines de escribir antes de pedir', async () => {
    await crear();
    vi.useFakeTimers();
    interno().buscar.setValue('ana');
    vi.advanceTimersByTime(100);
    http.expectNone((r) => r.params.get('q') === 'ana');
    vi.advanceTimersByTime(300);
    await fixture.whenStable();
    lista({ page: '1', q: 'ana' }).flush(pagina([ANA]));
  });

  it('cambiar de página o de tamaño pide esa página', async () => {
    await crear();
    interno().cambiarPagina({ pageIndex: 1, pageSize: 25, length: 60 });
    await fixture.whenStable();
    lista({ page: '2', pageSize: '25' }).flush(pagina([ANA], 60));
  });

  it('si falla la carga muestra el error con «Reintentar»', async () => {
    localStorage.setItem('mesa-ayuda.sesion', JSON.stringify({ accessToken: 't', user: { id: 'adm', email: 'adm@x.test', name: 'Ana', role: 'ADMIN' } }));
    TestBed.configureTestingModule({ imports: [UsuariosPage], providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(UsuariosPage);
    await fixture.whenStable();
    lista().flush({ message: 'Caído' }, { status: 500, statusText: 'Server Error' });
    await fixture.whenStable();
    expect(html().querySelector('[role=alert]')?.textContent).toContain('Caído');
    [...html().querySelectorAll<HTMLButtonElement>('[role=alert] button')].find((b) => b.textContent?.includes('Reintentar'))!.click();
    await fixture.whenStable();
    lista().flush(pagina([ANA]));
  });
});
