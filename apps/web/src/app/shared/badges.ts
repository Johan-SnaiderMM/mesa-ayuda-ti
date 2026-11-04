import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { ETIQUETA_ESTADO, ETIQUETA_PRIORIDAD } from '../core/labels';
import type { Priority, TicketStatus } from '../core/models';

const TONO_ESTADO: Readonly<Record<TicketStatus, string>> = {
  OPEN: 'azul',
  IN_PROGRESS: 'violeta',
  ON_HOLD: 'ambar',
  RESOLVED: 'verde',
  CLOSED: 'gris',
};

const TONO_PRIORIDAD: Readonly<Record<Priority, string>> = {
  LOW: 'gris',
  MEDIUM: 'azul',
  HIGH: 'ambar',
  CRITICAL: 'rojo',
};

/** Etiqueta de color con el estado del ticket. El color nunca va solo: siempre lleva el texto. */
@Component({
  selector: 'app-estado',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="insignia" [attr.data-tono]="tono()">{{ texto() }}</span>`,
})
export class EstadoBadge {
  readonly valor = input.required<TicketStatus>();
  protected readonly texto = computed(() => ETIQUETA_ESTADO[this.valor()]);
  protected readonly tono = computed(() => TONO_ESTADO[this.valor()]);
}

@Component({
  selector: 'app-prioridad',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="insignia" [attr.data-tono]="tono()">{{ texto() }}</span>`,
})
export class PrioridadBadge {
  readonly valor = input.required<Priority>();
  protected readonly texto = computed(() => ETIQUETA_PRIORIDAD[this.valor()]);
  protected readonly tono = computed(() => TONO_PRIORIDAD[this.valor()]);
}
