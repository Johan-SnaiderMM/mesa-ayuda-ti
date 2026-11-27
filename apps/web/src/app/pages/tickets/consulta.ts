import type { ParamMap } from '@angular/router';
import { ESTADOS, PRIORIDADES } from '../../core/labels';
import type { Priority, SortField, TicketQuery, TicketStatus } from '../../core/models';

/** Por defecto la lista abre con lo más urgente arriba (vencidos, luego prioridad y plazo): lo decide la API. */
export const POR_DEFECTO = { page: 1, pageSize: 10, sort: 'urgency', order: 'desc' } as const satisfies TicketQuery;
export const TAMANOS_DE_PAGINA = [5, 10, 25, 50] as const;
const CAMPOS_DE_ORDEN: readonly SortField[] = ['urgency', 'createdAt', 'dueAt', 'number', 'priority'];

function entero(valor: string | null, minimo: number, maximo: number): number | undefined {
  if (valor === null) return undefined;
  const n = Number(valor);
  return Number.isInteger(n) && n >= minimo && n <= maximo ? n : undefined;
}

/** Lee los filtros de la URL. Lo que no sea válido se ignora (una URL manipulada no rompe la pantalla). */
export function leerConsulta(params: ParamMap): TicketQuery {
  const estado = params.get('status');
  const prioridad = params.get('priority');
  const campo = params.get('sort');
  const q = params.get('q')?.trim();

  return {
    page: entero(params.get('page'), 1, 100_000) ?? POR_DEFECTO.page,
    pageSize: (TAMANOS_DE_PAGINA as readonly number[]).includes(Number(params.get('pageSize'))) ? Number(params.get('pageSize')) : POR_DEFECTO.pageSize,
    status: ESTADOS.includes(estado as TicketStatus) ? (estado as TicketStatus) : undefined,
    priority: PRIORIDADES.includes(prioridad as Priority) ? (prioridad as Priority) : undefined,
    q: q ? q : undefined,
    overdue: params.get('overdue') === '1' ? true : undefined,
    assignedToMe: params.get('mine') === '1' ? true : undefined,
    sort: CAMPOS_DE_ORDEN.includes(campo as SortField) ? (campo as SortField) : POR_DEFECTO.sort,
    order: params.get('order') === 'asc' ? 'asc' : POR_DEFECTO.order,
  };
}

/** Escribe los filtros en la URL, omitiendo los valores por defecto para que la dirección quede corta. */
export function aParametrosDeUrl(query: TicketQuery): Record<string, string | null> {
  return {
    page: query.page && query.page > 1 ? String(query.page) : null,
    pageSize: query.pageSize && query.pageSize !== POR_DEFECTO.pageSize ? String(query.pageSize) : null,
    status: query.status ?? null,
    priority: query.priority ?? null,
    q: query.q?.trim() ? query.q.trim() : null,
    overdue: query.overdue ? '1' : null,
    mine: query.assignedToMe ? '1' : null,
    sort: query.sort && query.sort !== POR_DEFECTO.sort ? query.sort : null,
    order: query.order && query.order !== POR_DEFECTO.order ? query.order : null,
  };
}

/** ¿Hay algún filtro puesto? (para elegir entre «no tienes tickets» y «sin resultados»). */
export function hayFiltros(query: TicketQuery): boolean {
  return Boolean(query.status || query.priority || query.q || query.overdue || query.assignedToMe);
}
