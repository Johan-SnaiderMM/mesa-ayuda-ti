import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, type TestRequest } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { Metrics } from '../../core/models';
import { MetricasPage } from './metricas';

function metricas(extra: Partial<Metrics> = {}): Metrics {
  return {
    period: { days: 30, from: '2026-10-06', to: '2026-11-04', timeZone: 'America/Bogota' },
    summary: { active: 13, overdue: 5, unassigned: 6, created: 66, resolved: 53, slaCompliance: 0.811, avgResolutionHours: 28.4, medianResolutionHours: 16.2 },
    byPriority: [
      { priority: 'CRITICAL', slaHours: 4, created: 5, resolved: 4, active: 1, overdue: 0, avgResolutionHours: 2.1, slaCompliance: 1 },
      { priority: 'HIGH', slaHours: 8, created: 14, resolved: 9, active: 5, overdue: 2, avgResolutionHours: 5.8, slaCompliance: 0.889 },
      { priority: 'MEDIUM', slaHours: 24, created: 32, resolved: 26, active: 6, overdue: 3, avgResolutionHours: 19.8, slaCompliance: 0.808 },
      { priority: 'LOW', slaHours: 72, created: 15, resolved: 0, active: 1, overdue: 0, avgResolutionHours: null, slaCompliance: null },
    ],
    byAgent: [
      { id: 'a1', name: 'Diana Agente', active: 2, overdue: 1, resolved: 28, avgResolutionHours: 22.7, slaCompliance: 0.821 },
      { id: 'a2', name: 'Carlos Agente', active: 3, overdue: 0, resolved: 21, avgResolutionHours: 33.8, slaCompliance: 0.81 },
    ],
    byCategory: [
      { id: 3, name: 'Red', created: 18 },
      { id: 1, name: 'Hardware', created: 17 },
    ],
    daily: [
      { date: '2026-11-03', created: 4, resolved: 2 },
      { date: '2026-11-04', created: 5, resolved: 1 },
    ],
    byStatus: [
      { status: 'OPEN', count: 6 },
      { status: 'IN_PROGRESS', count: 5 },
      { status: 'ON_HOLD', count: 2 },
      { status: 'RESOLVED', count: 8 },
      { status: 'CLOSED', count: 45 },
    ],
    ...extra,
  };
}

describe('MetricasPage', () => {
  let fixture: ComponentFixture<MetricasPage>;
  let http: HttpTestingController;
  const html = () => fixture.nativeElement as HTMLElement;
  const texto = () => (html().textContent ?? '').replace(/\s+/g, ' ');
  const peticion = (dias: number): TestRequest => http.expectOne((r) => r.url === '/api/metrics' && r.params.get('days') === String(dias));

  async function crear() {
    TestBed.configureTestingModule({ imports: [MetricasPage], providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(MetricasPage);
    await fixture.whenStable();
  }

  it('pide 30 días por defecto y muestra el cumplimiento del SLA como cifra principal', async () => {
    await crear();
    peticion(30).flush(metricas());
    await fixture.whenStable();
    expect(html().querySelector('.cifra-heroe')?.textContent?.trim()).toBe('81 %');
    expect(texto()).toContain('43 de 53 tickets resueltos llegaron antes de su fecha límite');
    expect(texto()).toContain('Del 06/10 al 04/11');
    expect(texto()).toContain('America/Bogota');
  });

  it('muestra las fichas: activos, vencidos (con alerta), sin asignar, creados, resueltos y tiempo de resolución', async () => {
    await crear();
    peticion(30).flush(metricas());
    await fixture.whenStable();
    const fichas = Object.fromEntries([...html().querySelectorAll('.ficha')].map((f) => [f.querySelector('dt')?.textContent?.trim(), f.querySelector('dd')?.textContent?.replace(/\s+/g, ' ').trim()]));
    // (los espacios duros del formato se normalizan a espacios normales al leer el texto)
    expect(fichas).toMatchObject({ Activos: '13', 'Sin asignar': '6', Creados: '66', Resueltos: '53', 'Tiempo de resolución': '16,2 h' });
    expect(fichas['Vencidos']).toMatch(/5$/);
    expect(html().querySelector('.ficha.alerta')?.textContent).toContain('Vencidos');
    expect(texto()).toContain('mediana · promedio 28,4');
  });

  it('sin vencidos la ficha no se marca como alerta', async () => {
    await crear();
    peticion(30).flush(metricas({ summary: { ...metricas().summary, overdue: 0 } }));
    await fixture.whenStable();
    expect(html().querySelector('.ficha.alerta')).toBeNull();
  });

  it('reparte por prioridad, por estado y por categoría, y deja un guion donde no hay resueltos', async () => {
    await crear();
    peticion(30).flush(metricas());
    await fixture.whenStable();
    const secciones = [...html().querySelectorAll('section.tarjeta')].map((s) => (s.textContent ?? '').replace(/\s+/g, ' '));
    const porPrioridad = secciones.find((s) => s.includes('SLA por prioridad'))!;
    expect(porPrioridad).toContain('Crítica');
    expect(porPrioridad).toContain('100 %');
    expect(porPrioridad).toContain('89 %');
    expect(porPrioridad).toContain('SLA de 72 h · 0 resueltos');
    expect(porPrioridad).toContain('—');
    const porEstado = secciones.find((s) => s.includes('por estado'))!;
    expect(porEstado).toContain('Cerrado');
    expect(porEstado).toContain('45');
    expect(secciones.find((s) => s.includes('por categoría'))).toContain('Red');
  });

  it('lista a cada agente con sus cifras', async () => {
    await crear();
    peticion(30).flush(metricas());
    await fixture.whenStable();
    const filas = [...html().querySelectorAll('section[aria-labelledby=t-agentes] tbody tr')].map((f) => [...f.querySelectorAll('th, td')].map((c) => (c.textContent ?? '').replace(/\s+/g, ' ').trim()).join(' | '));
    expect(filas[0]).toBe('Diana Agente | 2 | 1 | 28 | 22,7 h | 82 %');
    expect(filas[1]).toBe('Carlos Agente | 3 | 0 | 21 | 33,8 h | 81 %');
    expect(html().querySelectorAll('td.alerta')).toHaveLength(1); // solo Diana tiene un vencido
  });

  it('sin tickets resueltos en el periodo lo dice en vez de mostrar un porcentaje inventado', async () => {
    await crear();
    peticion(30).flush(metricas({ summary: { active: 0, overdue: 0, unassigned: 0, created: 0, resolved: 0, slaCompliance: null, avgResolutionHours: null, medianResolutionHours: null }, byAgent: [] }));
    await fixture.whenStable();
    expect(html().querySelector('.cifra-heroe')?.textContent?.trim()).toBe('—');
    expect(texto()).toContain('Todavía no hay tickets resueltos en este periodo');
    expect(texto()).toContain('No hay agentes para mostrar');
  });

  it('cambiar el periodo pide el nuevo sin vaciar lo que ya se veía', async () => {
    await crear();
    peticion(30).flush(metricas());
    await fixture.whenStable();

    const botones = [...html().querySelectorAll<HTMLButtonElement>('mat-button-toggle button')];
    botones.find((b) => b.textContent?.includes('7 días'))!.click();
    await fixture.whenStable();

    const nueva = peticion(7);
    expect(html().querySelector('.contenido')?.classList).toContain('atenuado'); // mientras tanto conserva la página anterior, atenuada
    expect(html().querySelector('.cifra-heroe')).not.toBeNull();
    nueva.flush(metricas({ period: { days: 7, from: '2026-10-29', to: '2026-11-04', timeZone: 'America/Bogota' }, summary: { ...metricas().summary, slaCompliance: 0.9 } }));
    await fixture.whenStable();
    expect(html().querySelector('.contenido')?.classList).not.toContain('atenuado');
    expect(html().querySelector('.cifra-heroe')?.textContent?.trim()).toBe('90 %');
    expect(texto()).toContain('Del 29/10 al 04/11');
  });

  it('si la API falla muestra el error y «Reintentar» vuelve a pedirlo', async () => {
    await crear();
    peticion(30).flush({ message: 'No se pudo' }, { status: 500, statusText: 'Server Error' });
    await fixture.whenStable();
    expect(html().querySelector('[role=alert]')?.textContent).toContain('No se pudo');

    [...html().querySelectorAll<HTMLButtonElement>('[role=alert] button')].find((b) => b.textContent?.includes('Reintentar'))!.click();
    await fixture.whenStable();
    peticion(30).flush(metricas());
    await fixture.whenStable();
    expect(html().querySelector('[role=alert]')).toBeNull();
    expect(html().querySelector('.cifra-heroe')).not.toBeNull();
  });
});
