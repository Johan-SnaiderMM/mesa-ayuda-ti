import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export interface FilaDeBarra {
  etiqueta: string;
  /** Texto secundario junto a la etiqueta (por ejemplo, «SLA 4 h»). */
  detalle?: string;
  valor: number;
  /** Lo que se escribe en la punta de la barra. */
  texto: string;
}

/**
 * Barras horizontales de una sola serie: la etiqueta a la izquierda y el valor en la punta, así que no hace falta
 * pasar el cursor para leer nada. Barra delgada, extremo redondeado y arranque recto sobre la línea base.
 */
@Component({
  selector: 'app-barras',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="barras">
      @for (fila of filas(); track fila.etiqueta) {
        <li>
          <span class="etiqueta">{{ fila.etiqueta }} @if (fila.detalle) {<small>{{ fila.detalle }}</small>}</span>
          <span class="pista" aria-hidden="true"><span class="barra" [style.width.%]="ancho(fila.valor)"></span></span>
          <span class="valor">{{ fila.texto }}</span>
        </li>
      } @empty {
        <li class="vacio">Sin datos en este periodo.</li>
      }
    </ul>
  `,
  styles: `
    .barras {
      display: grid;
      gap: 12px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li {
      display: grid;
      grid-template-columns: minmax(92px, 34%) 1fr auto;
      align-items: center;
      gap: 12px;
      font: var(--mat-sys-body-medium);
    }
    .etiqueta {
      color: var(--mat-sys-on-surface);
    }
    small {
      display: block;
      font: var(--mat-sys-body-small);
      color: var(--mat-sys-on-surface-variant);
    }
    .pista {
      display: block;
      height: 12px;
    }
    .barra {
      display: block;
      height: 12px;
      min-width: 2px;
      border-radius: 0 4px 4px 0;
      background: var(--serie-1, light-dark(#2a78d6, #3987e5));
    }
    .valor {
      min-width: 4.5em;
      font-weight: 500;
      text-align: right;
      font-variant-numeric: tabular-nums;
    }
    .vacio {
      display: block;
      color: var(--mat-sys-on-surface-variant);
    }
  `,
})
export class Barras {
  readonly filas = input.required<FilaDeBarra[]>();
  /** Valor que ocupa todo el ancho; si no se da, el mayor de las filas. */
  readonly maximo = input<number>();

  private readonly tope = computed(() => this.maximo() ?? Math.max(0, ...this.filas().map((f) => f.valor)));

  protected ancho(valor: number): number {
    const tope = this.tope();
    return tope > 0 ? Math.min(100, (valor / tope) * 100) : 0;
  }
}
