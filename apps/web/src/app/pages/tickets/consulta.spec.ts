import { convertToParamMap } from '@angular/router';
import { aParametrosDeUrl, hayFiltros, leerConsulta, POR_DEFECTO } from './consulta';

const leer = (params: Record<string, string>) => leerConsulta(convertToParamMap(params));

describe('leerConsulta (URL → filtros)', () => {
  it('sin parámetros usa los valores por defecto', () => {
    expect(leer({})).toMatchObject({ page: 1, pageSize: POR_DEFECTO.pageSize, sort: 'urgency', order: 'desc' });
    expect(leer({}).status).toBeUndefined();
  });

  it('el orden por defecto es por urgencia, y se puede pedir otro, incluido el de fecha de creación', () => {
    expect(POR_DEFECTO.sort).toBe('urgency');
    expect(leer({ sort: 'urgency' }).sort).toBe('urgency');
    expect(leer({ sort: 'createdAt' }).sort).toBe('createdAt');
    expect(leer({ sort: 'priority', order: 'asc' })).toMatchObject({ sort: 'priority', order: 'asc' });
  });

  it('lee estado, prioridad, búsqueda, banderas, orden y página', () => {
    expect(leer({ status: 'OPEN', priority: 'HIGH', q: ' impresora ', overdue: '1', mine: '1', sort: 'dueAt', order: 'asc', page: '3', pageSize: '25' })).toEqual({
      page: 3,
      pageSize: 25,
      status: 'OPEN',
      priority: 'HIGH',
      q: 'impresora',
      overdue: true,
      assignedToMe: true,
      sort: 'dueAt',
      order: 'asc',
    });
  });

  it('ignora valores inválidos en vez de romper la pantalla', () => {
    const c = leer({ status: 'INVENTADO', priority: 'x', page: '-4', pageSize: '9999', sort: 'password', order: 'sideways', overdue: 'si', q: '   ' });
    expect(c).toMatchObject({ page: 1, pageSize: 10, sort: 'urgency', order: 'desc' });
    expect(c.status).toBeUndefined();
    expect(c.priority).toBeUndefined();
    expect(c.overdue).toBeUndefined();
    expect(c.q).toBeUndefined();
  });

  it('page no acepta decimales ni texto', () => {
    expect(leer({ page: '2.5' }).page).toBe(1);
    expect(leer({ page: 'dos' }).page).toBe(1);
  });
});

describe('aParametrosDeUrl (filtros → URL)', () => {
  it('omite los valores por defecto para que la dirección quede corta', () => {
    const u = aParametrosDeUrl({ ...POR_DEFECTO });
    expect(Object.values(u).every((v) => v === null)).toBe(true);
  });

  it('escribe solo lo que se salió de lo normal', () => {
    expect(aParametrosDeUrl({ page: 2, pageSize: 25, status: 'RESOLVED', q: 'vpn', overdue: true, sort: 'dueAt', order: 'asc' })).toEqual({
      page: '2',
      pageSize: '25',
      status: 'RESOLVED',
      priority: null,
      q: 'vpn',
      overdue: '1',
      mine: null,
      sort: 'dueAt',
      order: 'asc',
    });
  });

  it('ordenar por fecha de creación (ya no es el orden por defecto) sí queda escrito en la URL', () => {
    expect(aParametrosDeUrl({ ...POR_DEFECTO, sort: 'createdAt' })['sort']).toBe('createdAt');
    expect(aParametrosDeUrl({ ...POR_DEFECTO, sort: 'urgency' })['sort']).toBeNull();
  });

  it('lo que se escribe se puede volver a leer igual (ida y vuelta)', () => {
    const original = { page: 4, pageSize: 5 as const, status: 'ON_HOLD' as const, priority: 'CRITICAL' as const, q: 'red', assignedToMe: true, sort: 'priority' as const, order: 'asc' as const };
    const url = aParametrosDeUrl(original);
    const ida = Object.fromEntries(Object.entries(url).filter(([, v]) => v !== null)) as Record<string, string>;
    expect(leer(ida)).toMatchObject(original);
  });
});

describe('hayFiltros', () => {
  it('es falso con los valores por defecto (aunque cambien la página, el tamaño o el orden)', () => {
    expect(hayFiltros({ ...POR_DEFECTO })).toBe(false);
    expect(hayFiltros({ page: 3, pageSize: 25, sort: 'dueAt', order: 'asc' })).toBe(false);
  });
  it('es verdadero con cualquier filtro', () => {
    expect(hayFiltros({ status: 'OPEN' })).toBe(true);
    expect(hayFiltros({ q: 'x' })).toBe(true);
    expect(hayFiltros({ overdue: true })).toBe(true);
    expect(hayFiltros({ assignedToMe: true })).toBe(true);
  });
});
