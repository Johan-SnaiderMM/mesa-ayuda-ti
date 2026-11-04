import type { Priority, TicketStatus } from '../../generated/prisma/client.js';
import { estaVencido, SLA_HORAS } from '../../tickets/domain/sla.js';

const HORA_MS = 3_600_000;

/** De la más urgente a la menos: así se muestran en el panel. */
const PRIORIDADES: readonly Priority[] = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];
const ESTADOS_ACTIVOS: readonly TicketStatus[] = ['OPEN', 'IN_PROGRESS', 'ON_HOLD'];

/** Lo mínimo que se necesita de cada ticket para calcular las métricas. */
export interface TicketParaMetricas {
  status: TicketStatus;
  priority: Priority;
  categoryId: number;
  assigneeId: string | null;
  createdAt: Date;
  dueAt: Date;
  /** Solo tiene fecha mientras el ticket sigue resuelto o cerrado; al reabrirlo se borra. */
  resolvedAt: Date | null;
}

export interface PersonalParaMetricas {
  id: string;
  name: string;
  active: boolean;
}

export interface OpcionesMetricas {
  ahora: Date;
  /** Cuántos días cuenta el periodo: los últimos `dias`, contando hoy. */
  dias: number;
  /** Zona horaria de la organización (por ejemplo America/Bogota): decide en qué día cae cada ticket. */
  zona: string;
  personal: PersonalParaMetricas[];
  categorias: { id: number; name: string }[];
}

export interface Resumen {
  /** Tickets sin resolver ahora mismo (abiertos, en progreso o en espera), de cualquier fecha. */
  active: number;
  /** De los activos, los que ya pasaron su fecha límite. */
  overdue: number;
  /** De los activos, los que nadie atiende. */
  unassigned: number;
  /** Creados dentro del periodo. */
  created: number;
  /** Resueltos dentro del periodo (por la fecha en que quedaron resueltos). */
  resolved: number;
  /** De los resueltos, la proporción (0 a 1) que llegó antes de su fecha límite. `null` si no hay resueltos. */
  slaCompliance: number | null;
  avgResolutionHours: number | null;
  medianResolutionHours: number | null;
}

export interface FilaPrioridad {
  priority: Priority;
  /** Horas que da el SLA a esta prioridad. */
  slaHours: number;
  created: number;
  resolved: number;
  active: number;
  overdue: number;
  avgResolutionHours: number | null;
  slaCompliance: number | null;
}

export interface FilaAgente {
  id: string;
  name: string;
  /** Tickets sin resolver que tiene asignados ahora. */
  active: number;
  overdue: number;
  resolved: number;
  avgResolutionHours: number | null;
  slaCompliance: number | null;
}

export interface FilaCategoria {
  id: number;
  name: string;
  created: number;
}

export interface PuntoDiario {
  /** Día en la zona de la organización, AAAA-MM-DD. */
  date: string;
  created: number;
  resolved: number;
}

export interface Metricas {
  period: { days: number; from: string; to: string; timeZone: string };
  summary: Resumen;
  byPriority: FilaPrioridad[];
  byAgent: FilaAgente[];
  byCategory: FilaCategoria[];
  daily: PuntoDiario[];
}

const formateadores = new Map<string, Intl.DateTimeFormat>();

/** Día (AAAA-MM-DD) en que cae un instante según la zona horaria: a las 22:00 en Bogotá ya es el día siguiente en UTC. */
export function diaLocal(fecha: Date, zona: string): string {
  let formateador = formateadores.get(zona);
  if (!formateador) {
    formateador = new Intl.DateTimeFormat('en-US', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit' });
    formateadores.set(zona, formateador);
  }
  const partes = Object.fromEntries(formateador.formatToParts(fecha).map((p) => [p.type, p.value]));
  return `${partes['year']}-${partes['month']}-${partes['day']}`;
}

/** Los últimos `dias` días, del más antiguo al más reciente; el último es hoy. */
export function ultimosDias(ahora: Date, dias: number, zona: string): string[] {
  const [anio, mes, dia] = diaLocal(ahora, zona).split('-').map(Number) as [number, number, number];
  // Aritmética de calendario en UTC: no depende del horario de verano de ninguna zona.
  return Array.from({ length: dias }, (_, i) => new Date(Date.UTC(anio, mes - 1, dia - (dias - 1 - i))).toISOString().slice(0, 10));
}

const redondear = (valor: number, decimales: number): number => {
  const factor = 10 ** decimales;
  return Math.round(valor * factor) / factor;
};

function promedio(valores: number[]): number | null {
  return valores.length === 0 ? null : valores.reduce((suma, v) => suma + v, 0) / valores.length;
}

function mediana(valores: number[]): number | null {
  if (valores.length === 0) return null;
  const ordenados = [...valores].sort((a, b) => a - b);
  const mitad = Math.floor(ordenados.length / 2);
  return ordenados.length % 2 === 1 ? ordenados[mitad]! : (ordenados[mitad - 1]! + ordenados[mitad]!) / 2;
}

interface Fila extends TicketParaMetricas {
  activo: boolean;
  vencido: boolean;
  creadoEnPeriodo: boolean;
  resueltoEnPeriodo: boolean;
  diaCreado: string;
  diaResuelto: string | null;
}

/** Tiempos y cumplimiento de un grupo de tickets ya resueltos. */
function estadisticasDeResueltos(resueltos: Fila[]) {
  const horas = resueltos.map((t) => Math.max(0, (t.resolvedAt!.getTime() - t.createdAt.getTime()) / HORA_MS));
  const aTiempo = resueltos.filter((t) => t.resolvedAt!.getTime() <= t.dueAt.getTime()).length;
  const avg = promedio(horas);
  const mediano = mediana(horas);
  return {
    resolved: resueltos.length,
    avgResolutionHours: avg === null ? null : redondear(avg, 1),
    medianResolutionHours: mediano === null ? null : redondear(mediano, 1),
    slaCompliance: resueltos.length === 0 ? null : redondear(aTiempo / resueltos.length, 3),
  };
}

/**
 * Calcula el panel a partir de los tickets que importan: los creados o resueltos en el periodo y todos los que siguen sin resolver.
 * Es una función pura (recibe `ahora`), por eso se puede probar con fechas exactas.
 */
export function calcularMetricas(tickets: TicketParaMetricas[], opciones: OpcionesMetricas): Metricas {
  const { ahora, dias, zona } = opciones;
  const diasDelPeriodo = ultimosDias(ahora, dias, zona);
  const delPeriodo = new Set(diasDelPeriodo);

  const filas: Fila[] = tickets.map((t) => {
    const activo = ESTADOS_ACTIVOS.includes(t.status);
    // Resuelto = ya no está activo y conserva su fecha de resolución (un cerrado sin fecha no se puede medir).
    const diaResuelto = !activo && t.resolvedAt ? diaLocal(t.resolvedAt, zona) : null;
    const diaCreado = diaLocal(t.createdAt, zona);
    return {
      ...t,
      activo,
      vencido: estaVencido(t, ahora),
      diaCreado,
      diaResuelto,
      creadoEnPeriodo: delPeriodo.has(diaCreado),
      resueltoEnPeriodo: diaResuelto !== null && delPeriodo.has(diaResuelto),
    };
  });

  const resueltos = filas.filter((f) => f.resueltoEnPeriodo);
  const general = estadisticasDeResueltos(resueltos);
  const summary: Resumen = {
    active: filas.filter((f) => f.activo).length,
    overdue: filas.filter((f) => f.vencido).length,
    unassigned: filas.filter((f) => f.activo && f.assigneeId === null).length,
    created: filas.filter((f) => f.creadoEnPeriodo).length,
    resolved: general.resolved,
    slaCompliance: general.slaCompliance,
    avgResolutionHours: general.avgResolutionHours,
    medianResolutionHours: general.medianResolutionHours,
  };

  const byPriority: FilaPrioridad[] = PRIORIDADES.map((priority) => {
    const suyas = filas.filter((f) => f.priority === priority);
    const stats = estadisticasDeResueltos(suyas.filter((f) => f.resueltoEnPeriodo));
    return {
      priority,
      slaHours: SLA_HORAS[priority],
      created: suyas.filter((f) => f.creadoEnPeriodo).length,
      resolved: stats.resolved,
      active: suyas.filter((f) => f.activo).length,
      overdue: suyas.filter((f) => f.vencido).length,
      avgResolutionHours: stats.avgResolutionHours,
      slaCompliance: stats.slaCompliance,
    };
  });

  // Se atribuye al responsable actual del ticket. Aparecen los agentes activos aunque no hayan hecho nada
  // (para ver quién está libre) y los desactivados solo si todavía tienen trabajo o resolvieron algo en el periodo.
  const byAgent: FilaAgente[] = opciones.personal
    .flatMap((persona): FilaAgente[] => {
      const suyas = filas.filter((f) => f.assigneeId === persona.id);
      const stats = estadisticasDeResueltos(suyas.filter((f) => f.resueltoEnPeriodo));
      const fila: FilaAgente = {
        id: persona.id,
        name: persona.name,
        active: suyas.filter((f) => f.activo).length,
        overdue: suyas.filter((f) => f.vencido).length,
        resolved: stats.resolved,
        avgResolutionHours: stats.avgResolutionHours,
        slaCompliance: stats.slaCompliance,
      };
      return persona.active || fila.active > 0 || fila.resolved > 0 ? [fila] : [];
    })
    .sort((a, b) => b.resolved - a.resolved || b.active - a.active || a.name.localeCompare(b.name, 'es'));

  const creadosPorCategoria = new Map<number, number>();
  for (const f of filas) if (f.creadoEnPeriodo) creadosPorCategoria.set(f.categoryId, (creadosPorCategoria.get(f.categoryId) ?? 0) + 1);
  const byCategory: FilaCategoria[] = opciones.categorias
    .map((c) => ({ id: c.id, name: c.name, created: creadosPorCategoria.get(c.id) ?? 0 }))
    .filter((c) => c.created > 0)
    .sort((a, b) => b.created - a.created || a.name.localeCompare(b.name, 'es'));

  const creadosPorDia = new Map<string, number>();
  const resueltosPorDia = new Map<string, number>();
  for (const f of filas) {
    if (f.creadoEnPeriodo) creadosPorDia.set(f.diaCreado, (creadosPorDia.get(f.diaCreado) ?? 0) + 1);
    if (f.resueltoEnPeriodo) resueltosPorDia.set(f.diaResuelto!, (resueltosPorDia.get(f.diaResuelto!) ?? 0) + 1);
  }
  const daily: PuntoDiario[] = diasDelPeriodo.map((date) => ({ date, created: creadosPorDia.get(date) ?? 0, resolved: resueltosPorDia.get(date) ?? 0 }));

  return { period: { days: dias, from: diasDelPeriodo[0]!, to: diasDelPeriodo[diasDelPeriodo.length - 1]!, timeZone: zona }, summary, byPriority, byAgent, byCategory, daily };
}
