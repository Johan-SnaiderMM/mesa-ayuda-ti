import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Barras, type FilaDeBarra } from './barras';

describe('Barras', () => {
  let fixture: ComponentFixture<Barras>;
  const anchos = () => [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.barra')].map((b) => b.style.width);

  function crear(filas: FilaDeBarra[], maximo?: number) {
    fixture = TestBed.createComponent(Barras);
    fixture.componentRef.setInput('filas', filas);
    if (maximo !== undefined) fixture.componentRef.setInput('maximo', maximo);
    fixture.detectChanges();
  }

  it('la barra más larga ocupa todo el ancho y las demás son proporcionales', () => {
    crear([
      { etiqueta: 'Red', valor: 20, texto: '20' },
      { etiqueta: 'Hardware', valor: 10, texto: '10' },
    ]);
    expect(anchos()).toEqual(['100%', '50%']);
  });

  it('con un máximo explícito (por ejemplo 1 = 100 %) las barras se miden contra él', () => {
    crear([{ etiqueta: 'Alta', valor: 0.89, texto: '89 %' }], 1);
    expect(anchos()).toEqual(['89%']);
  });

  it('escribe la etiqueta, el detalle y el valor en la punta', () => {
    crear([{ etiqueta: 'Crítica', detalle: 'SLA de 4 h · 4 resueltos', valor: 1, texto: '100 %' }]);
    const texto = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(texto).toContain('Crítica');
    expect(texto).toContain('SLA de 4 h · 4 resueltos');
    expect(texto).toContain('100 %');
  });

  it('con todo en cero no divide entre cero, y sin filas lo dice', () => {
    crear([{ etiqueta: 'Resuelto', valor: 0, texto: '0' }]);
    expect(anchos()).toEqual(['0%']);
    crear([]);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Sin datos en este periodo');
  });
});
