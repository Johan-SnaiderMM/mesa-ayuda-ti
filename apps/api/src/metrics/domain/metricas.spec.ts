import { calcularMetricas, diaLocal, type OpcionesMetricas, type TicketParaMetricas, ultimosDias } from './metricas.js';

const HORA = 3_600_000;
const ZONA = 'America/Bogota';
/** Miércoles 4 de noviembre de 2026, 10:00 en Bogotá (UTC-5). */
const AHORA = new Date('2026-11-04T15:00:00Z');
const hace = (horas: number) => new Date(AHORA.getTime() - horas * HORA);

function ticket(extra: Partial<TicketParaMetricas> = {}): TicketParaMetricas {
  const createdAt = extra.createdAt ?? hace(1);
  return { status: 'OPEN', priority: 'MEDIUM', categoryId: 1, assigneeId: null, createdAt, dueAt: new Date(createdAt.getTime() + 24 * HORA), resolvedAt: null, ...extra };
}

/** Un ticket resuelto: se creó hace `creadoHace` horas, tardó `tardo` horas y tenía `plazo` horas de SLA. */
function resuelto(creadoHace: number, tardo: number, plazo: number, extra: Partial<TicketParaMetricas> = {}): TicketParaMetricas {
  const createdAt = hace(creadoHace);
  return ticket({ status: 'RESOLVED', createdAt, dueAt: new Date(createdAt.getTime() + plazo * HORA), resolvedAt: new Date(createdAt.getTime() + tardo * HORA), ...extra });
}

const OPCIONES: OpcionesMetricas = {
  ahora: AHORA,
  dias: 7,
  zona: ZONA,
  personal: [],
  categorias: [
    { id: 1, name: 'Hardware' },
    { id: 2, name: 'Red' },
    { id: 3, name: 'Software' },
  ],
};

describe('días en la zona horaria de la organización', () => {
  it('a las 22:00 en Bogotá todavía es ese día aunque en UTC ya sea el siguiente', () => {
    const noche = new Date('2026-11-05T03:00:00Z');
    expect(diaLocal(noche, ZONA)).toBe('2026-11-04');
    expect(diaLocal(noche, 'UTC')).toBe('2026-11-05');
  });

  it('el día cambia exactamente a la medianoche local', () => {
    expect(diaLocal(new Date('2026-11-04T04:59:59Z'), ZONA)).toBe('2026-11-03');
    expect(diaLocal(new Date('2026-11-04T05:00:00Z'), ZONA)).toBe('2026-11-04');
  });

  it('los últimos días terminan hoy y cruzan el cambio de año', () => {
    expect(ultimosDias(new Date('2026-01-02T15:00:00Z'), 5, ZONA)).toEqual(['2025-12-29', '2025-12-30', '2025-12-31', '2026-01-01', '2026-01-02']);
  });

  it('respeta el 29 de febrero de un año bisiesto', () => {
    expect(ultimosDias(new Date('2028-03-01T15:00:00Z'), 3, ZONA)).toEqual(['2028-02-28', '2028-02-29', '2028-03-01']);
  });
});

describe('resumen', () => {
  it('cuenta los activos, los vencidos y los que nadie atiende', () => {
    const { summary } = calcularMetricas(
      [
        ticket({ createdAt: hace(1) }), // abierto, sin asignar, dentro de plazo
        ticket({ status: 'IN_PROGRESS', assigneeId: 'a1', createdAt: hace(30), dueAt: hace(6) }), // vencido
        ticket({ status: 'ON_HOLD', assigneeId: 'a1', createdAt: hace(400), dueAt: hace(300) }), // vencido y anterior al periodo
        resuelto(40, 5, 8, { assigneeId: 'a1' }),
      ],
      OPCIONES,
    );
    expect(summary.active).toBe(3);
    expect(summary.overdue).toBe(2);
    expect(summary.unassigned).toBe(1);
    expect(summary.created).toBe(3); // el de hace 400 h queda fuera del periodo de 7 días
  });

  it('un ticket resuelto o cerrado nunca cuenta como vencido, aunque su fecha límite ya pasó', () => {
    const { summary } = calcularMetricas([resuelto(60, 10, 8), resuelto(60, 10, 8, { status: 'CLOSED' })], OPCIONES);
    expect(summary.overdue).toBe(0);
    expect(summary.active).toBe(0);
  });

  it('con datos vacíos todo es cero y los promedios son nulos (no NaN)', () => {
    const m = calcularMetricas([], OPCIONES);
    expect(m.summary).toEqual({ active: 0, overdue: 0, unassigned: 0, created: 0, resolved: 0, slaCompliance: null, avgResolutionHours: null, medianResolutionHours: null });
    expect(m.daily).toHaveLength(7);
    expect(m.daily.every((d) => d.created === 0 && d.resolved === 0)).toBe(true);
    expect(m.byPriority.every((p) => p.slaCompliance === null && p.avgResolutionHours === null)).toBe(true);
  });
});

describe('cumplimiento del SLA y tiempos de resolución', () => {
  it('es la proporción de resueltos que llegó a tiempo, con promedio y mediana de horas', () => {
    const { summary } = calcularMetricas(
      [
        resuelto(20, 2, 4), // a tiempo, 2 h
        resuelto(30, 10, 8), // tarde, 10 h
        resuelto(40, 6, 8), // a tiempo, 6 h
      ],
      OPCIONES,
    );
    expect(summary.resolved).toBe(3);
    expect(summary.slaCompliance).toBe(0.667);
    expect(summary.avgResolutionHours).toBe(6);
    expect(summary.medianResolutionHours).toBe(6);
  });

  it('resolver justo en la fecha límite cuenta como a tiempo', () => {
    expect(calcularMetricas([resuelto(20, 8, 8)], OPCIONES).summary.slaCompliance).toBe(1);
  });

  it('la mediana con una cantidad par es el promedio de los dos del medio, y se redondea a un decimal', () => {
    const m = calcularMetricas([resuelto(20, 1, 8), resuelto(20, 1, 8), resuelto(20, 2, 8), resuelto(20, 10, 24)], OPCIONES).summary;
    expect(m.medianResolutionHours).toBe(1.5);
    expect(m.avgResolutionHours).toBe(3.5);
    expect(calcularMetricas([resuelto(20, 1, 8), resuelto(20, 1, 8), resuelto(20, 2, 8)], OPCIONES).summary.avgResolutionHours).toBe(1.3);
  });

  it('un ticket creado antes del periodo pero resuelto dentro cuenta como resuelto, no como creado', () => {
    const { summary } = calcularMetricas([resuelto(300, 280, 400)], OPCIONES); // creado hace 12 días, resuelto hace 20 horas
    expect(summary.resolved).toBe(1);
    expect(summary.created).toBe(0);
  });

  it('un ticket resuelto antes del periodo no cuenta', () => {
    const { summary } = calcularMetricas([resuelto(400, 10, 24)], OPCIONES); // resuelto hace ~16 días
    expect(summary.resolved).toBe(0);
    expect(summary.slaCompliance).toBeNull();
  });

  it('un ticket reabierto vuelve a ser activo y deja de contar como resuelto', () => {
    const { summary } = calcularMetricas([ticket({ status: 'IN_PROGRESS', assigneeId: 'a1', createdAt: hace(50), resolvedAt: null })], OPCIONES);
    expect(summary.active).toBe(1);
    expect(summary.resolved).toBe(0);
  });

  it('un cerrado sin fecha de resolución no se puede medir: no se cuenta como resuelto', () => {
    const { summary } = calcularMetricas([ticket({ status: 'CLOSED', createdAt: hace(30), resolvedAt: null })], OPCIONES);
    expect(summary.resolved).toBe(0);
    expect(summary.active).toBe(0);
  });
});

describe('por prioridad', () => {
  it('va de la más urgente a la menos, con las horas del SLA, y deja en nulo las que no tienen datos', () => {
    const { byPriority } = calcularMetricas([resuelto(20, 2, 4, { priority: 'CRITICAL' }), ticket({ priority: 'LOW' }), resuelto(30, 30, 24, { priority: 'MEDIUM' })], OPCIONES);
    expect(byPriority.map((p) => [p.priority, p.slaHours])).toEqual([
      ['CRITICAL', 4],
      ['HIGH', 8],
      ['MEDIUM', 24],
      ['LOW', 72],
    ]);
    expect(byPriority[0]).toMatchObject({ resolved: 1, slaCompliance: 1, avgResolutionHours: 2 });
    expect(byPriority[1]).toMatchObject({ created: 0, resolved: 0, slaCompliance: null, avgResolutionHours: null });
    expect(byPriority[2]).toMatchObject({ resolved: 1, slaCompliance: 0 });
    expect(byPriority[3]).toMatchObject({ created: 1, active: 1, resolved: 0 });
  });
});

describe('por agente', () => {
  const personal = [
    { id: 'a1', name: 'Ana', active: true },
    { id: 'a2', name: 'Bruno', active: true },
    { id: 'a3', name: 'Carla', active: false },
    { id: 'a4', name: 'Diego', active: false },
  ];

  it('muestra a los activos aunque no hayan hecho nada, y a los desactivados solo si todavía tienen trabajo', () => {
    const { byAgent } = calcularMetricas(
      [
        resuelto(20, 3, 8, { assigneeId: 'a1' }),
        resuelto(30, 20, 8, { assigneeId: 'a1' }), // tarde
        ticket({ status: 'IN_PROGRESS', assigneeId: 'a1', createdAt: hace(5), dueAt: hace(1) }), // vencido
        ticket({ status: 'IN_PROGRESS', assigneeId: 'a3', createdAt: hace(5) }), // Carla está desactivada pero sigue con un ticket
      ],
      { ...OPCIONES, personal },
    );
    expect(byAgent.map((a) => a.name)).toEqual(['Ana', 'Carla', 'Bruno']); // Diego (desactivado y sin nada) no aparece
    expect(byAgent[0]).toEqual({ id: 'a1', name: 'Ana', active: 1, overdue: 1, resolved: 2, avgResolutionHours: 11.5, slaCompliance: 0.5 });
    expect(byAgent[1]).toMatchObject({ name: 'Carla', active: 1, resolved: 0, slaCompliance: null });
    expect(byAgent[2]).toMatchObject({ name: 'Bruno', active: 0, resolved: 0 });
  });

  it('ordena por resueltos y, a igualdad, por quién tiene más trabajo, y luego por nombre', () => {
    const { byAgent } = calcularMetricas([resuelto(20, 3, 8, { assigneeId: 'a2' }), resuelto(20, 3, 8, { assigneeId: 'a2' }), resuelto(20, 3, 8, { assigneeId: 'a1' })], { ...OPCIONES, personal: personal.slice(0, 2) });
    expect(byAgent.map((a) => a.name)).toEqual(['Bruno', 'Ana']);
  });
});

describe('por categoría y por día', () => {
  it('las categorías van de la más frecuente a la menos y no aparecen las que no tienen tickets nuevos', () => {
    const { byCategory } = calcularMetricas([ticket({ categoryId: 2 }), ticket({ categoryId: 2 }), ticket({ categoryId: 1 }), ticket({ categoryId: 3, createdAt: hace(500) })], OPCIONES);
    expect(byCategory).toEqual([
      { id: 2, name: 'Red', created: 2 },
      { id: 1, name: 'Hardware', created: 1 },
    ]);
  });

  it('la serie diaria tiene un punto por día, del más antiguo a hoy, y suma lo mismo que el resumen', () => {
    const m = calcularMetricas([ticket({ createdAt: hace(1) }), ticket({ createdAt: hace(26) }), ticket({ createdAt: hace(26) }), resuelto(30, 6, 8), resuelto(100, 90, 120)], OPCIONES);
    expect(m.daily.map((d) => d.date)).toEqual(['2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04']);
    expect(m.daily.reduce((s, d) => s + d.created, 0)).toBe(m.summary.created);
    expect(m.daily.reduce((s, d) => s + d.resolved, 0)).toBe(m.summary.resolved);
    expect(m.period).toEqual({ days: 7, from: '2026-10-29', to: '2026-11-04', timeZone: ZONA });
  });

  it('un ticket resuelto a las 22:00 de Bogotá cuenta en ese día y no en el siguiente de UTC', () => {
    // 03:00 UTC del 4 de noviembre = 22:00 del 3 de noviembre en Bogotá
    const resueltoDeNoche = ticket({ status: 'RESOLVED', createdAt: new Date('2026-11-03T20:00:00Z'), resolvedAt: new Date('2026-11-04T03:00:00Z'), dueAt: new Date('2026-11-04T20:00:00Z') });
    const { daily } = calcularMetricas([resueltoDeNoche], OPCIONES);
    expect(daily.find((d) => d.date === '2026-11-03')).toMatchObject({ created: 1, resolved: 1 });
    expect(daily.find((d) => d.date === '2026-11-04')).toMatchObject({ created: 0, resolved: 0 });
  });
});
