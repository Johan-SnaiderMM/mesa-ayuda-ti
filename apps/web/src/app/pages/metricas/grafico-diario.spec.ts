import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { DailyPoint } from '../../core/models';
import { GraficoDiario } from './grafico-diario';

const DATOS: DailyPoint[] = [
  { date: '2026-11-02', created: 2, resolved: 1 },
  { date: '2026-11-03', created: 4, resolved: 2 },
  { date: '2026-11-04', created: 5, resolved: 1 },
];

describe('GraficoDiario', () => {
  let fixture: ComponentFixture<GraficoDiario>;
  const html = () => fixture.nativeElement as HTMLElement;
  const lienzo = () => html().querySelector<HTMLElement>('.lienzo')!;
  const tooltip = () => html().querySelector('.tooltip')?.textContent?.replace(/\s+/g, ' ').trim();
  const tecla = (key: string) => lienzo().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

  async function crear(datos: DailyPoint[] = DATOS) {
    fixture = TestBed.createComponent(GraficoDiario);
    fixture.componentRef.setInput('datos', datos);
    await fixture.whenStable();
  }

  it('dibuja una línea por serie, con leyenda, y un resumen para lectores de pantalla', async () => {
    await crear();
    expect(html().querySelectorAll('path.serie')).toHaveLength(2);
    expect(html().querySelector('.leyenda')?.textContent).toContain('Creados');
    expect(html().querySelector('.leyenda')?.textContent).toContain('Resueltos');
    expect(html().querySelector('svg')?.getAttribute('aria-label')).toBe('Tickets por día, del 02/11 al 04/11: 11 creados y 4 resueltos.');
  });

  it('el eje vertical llega a un tope redondo con tres marcas (0, mitad y tope)', async () => {
    await crear();
    const marcas = [...html().querySelectorAll('text.eje')].map((t) => t.textContent?.trim()).filter((t) => /^\d+$/.test(t ?? ''));
    expect(marcas).toEqual(['0', '3', '6']); // el máximo es 5 → la mitad (3) y el tope (6) son enteros limpios
  });

  it('no muestra tooltip hasta que se enfoca; al enfocar muestra el último día, y las flechas recorren los días', async () => {
    await crear();
    expect(tooltip()).toBeUndefined();

    lienzo().dispatchEvent(new FocusEvent('focus'));
    await fixture.whenStable();
    expect(tooltip()).toContain('4 nov');
    expect(tooltip()).toContain('Creados 5');
    expect(tooltip()).toContain('Resueltos 1');

    tecla('ArrowLeft');
    await fixture.whenStable();
    expect(tooltip()).toContain('3 nov');
    expect(tooltip()).toContain('Creados 4');

    tecla('Home');
    await fixture.whenStable();
    expect(tooltip()).toContain('2 nov');
    tecla('ArrowLeft'); // ya está en el primero: no se sale del rango
    await fixture.whenStable();
    expect(tooltip()).toContain('2 nov');

    tecla('End');
    await fixture.whenStable();
    tecla('ArrowRight');
    await fixture.whenStable();
    expect(tooltip()).toContain('4 nov');
  });

  it('al salir (pierde el foco) el tooltip desaparece', async () => {
    await crear();
    lienzo().dispatchEvent(new FocusEvent('focus'));
    await fixture.whenStable();
    expect(tooltip()).toBeDefined();
    lienzo().dispatchEvent(new FocusEvent('blur'));
    await fixture.whenStable();
    expect(tooltip()).toBeUndefined();
  });

  it('las otras teclas no hacen nada', async () => {
    await crear();
    tecla('a');
    await fixture.whenStable();
    expect(tooltip()).toBeUndefined();
  });

  it('los mismos datos están en una tabla, sin depender del cursor', async () => {
    await crear();
    const filas = [...html().querySelectorAll('tbody tr')].map((f) => [...f.querySelectorAll('th, td')].map((c) => c.textContent?.trim()).join(' '));
    expect(filas).toEqual(['lun, 2 nov 2 1', 'mar, 3 nov 4 2', 'mié, 4 nov 5 1']);
  });

  it('con un solo día no se rompe (no divide entre cero)', async () => {
    await crear([{ date: '2026-11-04', created: 3, resolved: 0 }]);
    expect(html().querySelector('path.serie')?.getAttribute('d')).toMatch(/^M[\d.]+ [\d.]+$/);
    expect(html().querySelectorAll('path.serie')).toHaveLength(2);
  });

  it('sin datos no dibuja líneas ni falla', async () => {
    await crear([]);
    expect(html().querySelector('svg')?.getAttribute('aria-label')).toBe('Sin datos');
    expect(html().querySelectorAll('tbody tr')).toHaveLength(0);
  });
});
