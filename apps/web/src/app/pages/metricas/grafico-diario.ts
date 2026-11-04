import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, input, signal, viewChild } from '@angular/core';
import type { DailyPoint } from '../../core/models';
import { diaCorto, diaMes, techoLimpio } from '../../core/formato';

const MARGEN = { i: 34, d: 14, s: 14, b: 28 } as const;
const ALTO = 240;

/**
 * Tickets creados y resueltos por día: dos líneas de 2 px con leyenda, línea guía que sigue al cursor (o a las flechas del teclado)
 * y un solo tooltip con las dos series. Los mismos datos están disponibles en una tabla, sin depender del cursor.
 */
@Component({
  selector: 'app-grafico-diario',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="leyenda">
      <span class="clave"><i class="linea creados"></i> Creados</span>
      <span class="clave"><i class="linea resueltos"></i> Resueltos</span>
    </div>

    <div
      class="lienzo"
      #lienzo
      tabindex="0"
      role="group"
      aria-label="Gráfico de tickets por día. Con las flechas del teclado recorres los días."
      (pointermove)="mover($event)"
      (pointerleave)="salir()"
      (focus)="enfocar()"
      (blur)="salir()"
      (keydown)="teclear($event)"
    >
      <svg [attr.width]="ancho()" [attr.height]="alto" [attr.viewBox]="'0 0 ' + ancho() + ' ' + alto" role="img" [attr.aria-label]="resumen()">
        @for (marca of marcasY(); track marca.valor) {
          <line class="rejilla" [class.base]="marca.valor === 0" [attr.x1]="margen.i" [attr.x2]="ancho() - margen.d" [attr.y1]="marca.y" [attr.y2]="marca.y" />
          <text class="eje" [attr.x]="margen.i - 8" [attr.y]="marca.y + 4" text-anchor="end">{{ marca.valor }}</text>
        }
        @for (marca of marcasX(); track marca.indice) {
          <text class="eje" [attr.x]="marca.x" [attr.y]="alto - 8" [attr.text-anchor]="marca.ancla">{{ marca.texto }}</text>
        }

        <path class="serie creados" [attr.d]="trazoCreados()" />
        <path class="serie resueltos" [attr.d]="trazoResueltos()" />

        @if (punto(); as p) {
          <line class="guia" [attr.x1]="p.x" [attr.x2]="p.x" [attr.y1]="margen.s" [attr.y2]="alto - margen.b" />
          <circle class="punto creados" [attr.cx]="p.x" [attr.cy]="p.yCreados" r="4" />
          <circle class="punto resueltos" [attr.cx]="p.x" [attr.cy]="p.yResueltos" r="4" />
        } @else if (ultimo(); as u) {
          <circle class="punto creados" [attr.cx]="u.x" [attr.cy]="u.yCreados" r="4" />
          <circle class="punto resueltos" [attr.cx]="u.x" [attr.cy]="u.yResueltos" r="4" />
        }
      </svg>

      @if (punto(); as p) {
        <div class="tooltip" [class.a-la-izquierda]="p.x > ancho() / 2" [style.left.px]="p.x" role="status">
          <span class="fecha">{{ p.fecha }}</span>
          <span class="fila"><i class="linea creados"></i> Creados <b>{{ p.creados }}</b></span>
          <span class="fila"><i class="linea resueltos"></i> Resueltos <b>{{ p.resueltos }}</b></span>
        </div>
      }
    </div>

    <details class="tabla">
      <summary>Ver los datos en una tabla</summary>
      <div class="desplazable">
        <table>
          <caption class="solo-lectores">Tickets creados y resueltos por día</caption>
          <thead>
            <tr>
              <th scope="col">Día</th>
              <th scope="col">Creados</th>
              <th scope="col">Resueltos</th>
            </tr>
          </thead>
          <tbody>
            @for (d of datos(); track d.date) {
              <tr>
                <th scope="row">{{ nombreDelDia(d.date) }}</th>
                <td>{{ d.created }}</td>
                <td>{{ d.resolved }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </details>
  `,
  styles: `
    :host {
      display: block;
      --serie-1: light-dark(#2a78d6, #3987e5);
      --serie-2: light-dark(#eb6834, #d95926);
      --rejilla: light-dark(#e1e0d9, #2c2c2a);
      --linea-base: light-dark(#c3c2b7, #383835);
      --apagado: #898781;
      --superficie: var(--mat-sys-surface-container-low);
    }
    .leyenda {
      display: flex;
      gap: 16px;
      margin-bottom: 8px;
      font: var(--mat-sys-body-medium);
      color: var(--mat-sys-on-surface-variant);
    }
    .clave {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .linea {
      display: inline-block;
      width: 16px;
      height: 2px;
      border-radius: 1px;
    }
    .linea.creados {
      background: var(--serie-1);
    }
    .linea.resueltos {
      background: var(--serie-2);
    }
    .lienzo {
      position: relative;
      width: 100%;
      height: 240px;
      touch-action: pan-y;
      outline-offset: 2px;
      border-radius: 8px;
    }
    /* Fuera del flujo: así su ancho no impide que el contenedor se encoja (el ancho se mide del contenedor, no al revés). */
    svg {
      position: absolute;
      top: 0;
      left: 0;
      overflow: visible;
    }
    .rejilla {
      stroke: var(--rejilla);
      stroke-width: 1;
    }
    .rejilla.base {
      stroke: var(--linea-base);
    }
    .eje {
      fill: var(--apagado);
      font-size: 11px;
    }
    .serie {
      fill: none;
      stroke-width: 2;
      stroke-linejoin: round;
      stroke-linecap: round;
    }
    .serie.creados {
      stroke: var(--serie-1);
    }
    .serie.resueltos {
      stroke: var(--serie-2);
    }
    .guia {
      stroke: var(--apagado);
      stroke-width: 1;
    }
    .punto {
      stroke: var(--superficie);
      stroke-width: 2;
    }
    .punto.creados {
      fill: var(--serie-1);
    }
    .punto.resueltos {
      fill: var(--serie-2);
    }
    .tooltip {
      position: absolute;
      top: 8px;
      z-index: 2;
      display: grid;
      gap: 2px;
      min-width: 150px;
      padding: 8px 12px;
      margin-left: 12px;
      border-radius: 8px;
      font: var(--mat-sys-body-small);
      color: var(--mat-sys-on-surface-variant);
      background: var(--mat-sys-surface-container-highest);
      box-shadow: var(--mat-sys-level2);
      pointer-events: none;
    }
    .tooltip.a-la-izquierda {
      transform: translateX(calc(-100% - 24px));
    }
    .fecha {
      color: var(--mat-sys-on-surface);
      font-weight: 500;
    }
    .fecha::first-letter,
    th[scope='row']::first-letter {
      text-transform: uppercase;
    }
    .fila {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .fila b {
      margin-left: auto;
      padding-left: 12px;
      font: var(--mat-sys-title-small);
      color: var(--mat-sys-on-surface);
    }
    .tabla {
      margin-top: 8px;
      font: var(--mat-sys-body-medium);
    }
    summary {
      cursor: pointer;
      width: fit-content;
      color: var(--mat-sys-primary);
    }
    .desplazable {
      max-height: 260px;
      margin-top: 8px;
      overflow: auto;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-variant-numeric: tabular-nums;
    }
    th,
    td {
      padding: 6px 12px;
      border-bottom: 1px solid var(--mat-sys-outline-variant);
      text-align: right;
    }
    th:first-child,
    th[scope='row'] {
      text-align: left;
      font-weight: 400;
    }
    thead th {
      position: sticky;
      top: 0;
      background: var(--superficie);
      font-weight: 500;
    }
    .solo-lectores {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
  `,
})
export class GraficoDiario {
  readonly datos = input.required<DailyPoint[]>();

  protected readonly margen = MARGEN;
  protected readonly alto = ALTO;
  protected readonly ancho = signal(640);
  private readonly activo = signal<number | null>(null);
  private readonly lienzo = viewChild.required<ElementRef<HTMLElement>>('lienzo');

  private readonly cantidad = computed(() => this.datos().length);
  private readonly anchoUtil = computed(() => Math.max(1, this.ancho() - MARGEN.i - MARGEN.d));
  private readonly tope = computed(() => techoLimpio(Math.max(0, ...this.datos().flatMap((d) => [d.created, d.resolved]))));

  private x(indice: number): number {
    return this.cantidad() <= 1 ? MARGEN.i + this.anchoUtil() / 2 : MARGEN.i + (indice / (this.cantidad() - 1)) * this.anchoUtil();
  }
  private y(valor: number): number {
    return ALTO - MARGEN.b - (valor / this.tope()) * (ALTO - MARGEN.b - MARGEN.s);
  }

  protected readonly marcasY = computed(() => [0, this.tope() / 2, this.tope()].map((valor) => ({ valor, y: this.y(valor) })));

  /** Etiquetas del eje horizontal: tantas como quepan sin pisarse, repartidas parejo. */
  protected readonly marcasX = computed(() => {
    const n = this.cantidad();
    if (n === 0) return [];
    const cuantas = Math.min(n, Math.max(2, Math.min(8, Math.floor(this.ancho() / 90))));
    const indices = [...new Set(Array.from({ length: cuantas }, (_, k) => (cuantas === 1 ? 0 : Math.round((k * (n - 1)) / (cuantas - 1)))))];
    return indices.map((indice, orden) => ({
      indice,
      x: this.x(indice),
      texto: diaMes(this.datos()[indice]!.date),
      ancla: orden === 0 ? 'start' : orden === indices.length - 1 ? 'end' : 'middle',
    }));
  });

  private trazo(campo: 'created' | 'resolved'): string {
    return this.datos()
      .map((d, i) => `${i === 0 ? 'M' : 'L'}${this.x(i).toFixed(1)} ${this.y(d[campo]).toFixed(1)}`)
      .join(' ');
  }
  protected readonly trazoCreados = computed(() => this.trazo('created'));
  protected readonly trazoResueltos = computed(() => this.trazo('resolved'));

  private posicion(indice: number) {
    const d = this.datos()[indice]!;
    return { x: this.x(indice), yCreados: this.y(d.created), yResueltos: this.y(d.resolved), fecha: diaCorto(d.date), creados: d.created, resueltos: d.resolved };
  }
  protected readonly punto = computed(() => {
    const i = this.activo();
    return i === null || i >= this.cantidad() ? null : this.posicion(i);
  });
  protected readonly ultimo = computed(() => (this.cantidad() === 0 ? null : this.posicion(this.cantidad() - 1)));

  protected readonly resumen = computed(() => {
    const datos = this.datos();
    if (datos.length === 0) return 'Sin datos';
    const creados = datos.reduce((suma, d) => suma + d.created, 0);
    const resueltos = datos.reduce((suma, d) => suma + d.resolved, 0);
    return `Tickets por día, del ${diaMes(datos[0]!.date)} al ${diaMes(datos[datos.length - 1]!.date)}: ${creados} creados y ${resueltos} resueltos.`;
  });

  constructor() {
    const destruccion = inject(DestroyRef);
    afterNextRender(() => {
      const elemento = this.lienzo().nativeElement;
      const medir = () => this.ancho.set(Math.max(240, Math.floor(elemento.clientWidth)) || 640);
      medir();
      if (typeof ResizeObserver !== 'undefined') {
        const observador = new ResizeObserver(medir);
        observador.observe(elemento);
        destruccion.onDestroy(() => observador.disconnect());
      }
    });
  }

  protected nombreDelDia(fecha: string): string {
    return diaCorto(fecha);
  }

  protected mover(evento: PointerEvent): void {
    const n = this.cantidad();
    if (n === 0) return;
    const px = evento.clientX - this.lienzo().nativeElement.getBoundingClientRect().left;
    const indice = n === 1 ? 0 : Math.round(((px - MARGEN.i) / this.anchoUtil()) * (n - 1));
    this.activo.set(Math.min(n - 1, Math.max(0, indice)));
  }

  protected salir(): void {
    this.activo.set(null);
  }

  protected enfocar(): void {
    if (this.cantidad() > 0) this.activo.set(this.cantidad() - 1);
  }

  protected teclear(evento: KeyboardEvent): void {
    const n = this.cantidad();
    const actual = this.activo() ?? n - 1;
    const destino = { ArrowLeft: actual - 1, ArrowRight: actual + 1, Home: 0, End: n - 1 }[evento.key];
    if (destino === undefined || n === 0) return;
    evento.preventDefault();
    this.activo.set(Math.min(n - 1, Math.max(0, destino)));
  }
}
