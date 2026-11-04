import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { catchError, combineLatest, map, of, switchMap, tap } from 'rxjs';
import { diaMes, formatoHoras, formatoPorcentaje } from '../../core/formato';
import { ETIQUETA_ESTADO, ETIQUETA_PRIORIDAD } from '../../core/labels';
import { MetricsApi } from '../../core/metrics-api.service';
import type { Metrics } from '../../core/models';
import { mensajeDeError } from '../../core/tickets-api.service';
import { Barras, type FilaDeBarra } from '../../shared/barras';
import { GraficoDiario } from './grafico-diario';

type Carga = { datos: Metrics } | { error: string };

export const PERIODOS = [7, 14, 30, 90] as const;

@Component({
  selector: 'app-metricas',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatButtonToggleModule, MatIconModule, MatProgressBarModule, Barras, GraficoDiario],
  template: `
    <section class="pagina">
      <header class="cabecera">
        <div>
          <h1>Métricas</h1>
          @if (datos(); as m) {
            <p class="subtitulo">Del {{ desde() }} al {{ hasta() }} · zona horaria {{ m.period.timeZone }} · todos los tickets del sistema</p>
          }
        </div>
        <mat-button-toggle-group [value]="dias()" (change)="dias.set($event.value)" hideSingleSelectionIndicator aria-label="Periodo de las métricas">
          @for (periodo of periodos; track periodo) {
            <mat-button-toggle [value]="periodo">{{ periodo }} días</mat-button-toggle>
          }
        </mat-button-toggle-group>
      </header>

      <div class="estado-carga" aria-live="polite">
        @if (cargando()) {
          <mat-progress-bar mode="indeterminate" aria-label="Cargando métricas" />
        }
      </div>

      @if (error(); as mensaje) {
        <div class="aviso-error" role="alert">
          <mat-icon aria-hidden="true">error</mat-icon>
          <span>{{ mensaje }}</span>
          <button mat-button type="button" (click)="reintentar()">Reintentar</button>
        </div>
      }

      @if (datos(); as m) {
        <div class="contenido" [class.atenuado]="cargando()">
          <div class="resumen">
            <div class="heroe">
              <span class="etiqueta">Cumplimiento del SLA</span>
              <span class="cifra-heroe">{{ porcentaje(m.summary.slaCompliance) }}</span>
              <span class="nota">
                @if (m.summary.slaCompliance === null) {
                  Todavía no hay tickets resueltos en este periodo.
                } @else {
                  {{ aTiempo() }} de {{ m.summary.resolved }} tickets resueltos llegaron antes de su fecha límite.
                }
              </span>
            </div>

            <dl class="fichas">
              <div class="ficha">
                <dt>Activos</dt>
                <dd>{{ m.summary.active }}</dd>
              </div>
              <div class="ficha" [class.alerta]="m.summary.overdue > 0">
                <dt>Vencidos</dt>
                <dd>
                  @if (m.summary.overdue > 0) {
                    <mat-icon aria-hidden="true">schedule</mat-icon>
                  }
                  {{ m.summary.overdue }}
                </dd>
              </div>
              <div class="ficha">
                <dt>Sin asignar</dt>
                <dd>{{ m.summary.unassigned }}</dd>
              </div>
              <div class="ficha">
                <dt>Creados</dt>
                <dd>{{ m.summary.created }}</dd>
              </div>
              <div class="ficha">
                <dt>Resueltos</dt>
                <dd>{{ m.summary.resolved }}</dd>
              </div>
              <div class="ficha">
                <dt>Tiempo de resolución</dt>
                <dd>{{ horas(m.summary.medianResolutionHours) }}</dd>
                <dd class="detalle">mediana · promedio {{ horas(m.summary.avgResolutionHours) }}</dd>
              </div>
            </dl>
          </div>

          <section class="tarjeta" aria-labelledby="t-dia">
            <h2 id="t-dia">Tickets por día</h2>
            <app-grafico-diario [datos]="m.daily" />
          </section>

          <div class="rejilla">
            <section class="tarjeta" aria-labelledby="t-prioridad">
              <h2 id="t-prioridad">Cumplimiento del SLA por prioridad</h2>
              <p class="ayuda">Proporción de los tickets resueltos en el periodo que llegó a tiempo.</p>
              <app-barras [filas]="filasPrioridad()" [maximo]="1" />
            </section>

            <section class="tarjeta" aria-labelledby="t-estado">
              <h2 id="t-estado">Tickets por estado</h2>
              <p class="ayuda">Foto de hoy, de todos los tickets.</p>
              <app-barras [filas]="filasEstado()" />
            </section>

            <section class="tarjeta" aria-labelledby="t-categoria">
              <h2 id="t-categoria">Tickets nuevos por categoría</h2>
              <p class="ayuda">Creados dentro del periodo.</p>
              <app-barras [filas]="filasCategoria()" />
            </section>
          </div>

          <section class="tarjeta" aria-labelledby="t-agentes">
            <h2 id="t-agentes">Carga por agente</h2>
            <p class="ayuda">Los resueltos se atribuyen a quien tiene asignado el ticket ahora.</p>
            <div class="desplazable">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Agente</th>
                    <th scope="col">Activos</th>
                    <th scope="col">Vencidos</th>
                    <th scope="col">Resueltos</th>
                    <th scope="col">Tiempo medio</th>
                    <th scope="col">A tiempo</th>
                  </tr>
                </thead>
                <tbody>
                  @for (a of m.byAgent; track a.id) {
                    <tr>
                      <th scope="row">{{ a.name }}</th>
                      <td>{{ a.active }}</td>
                      <td [class.alerta]="a.overdue > 0">{{ a.overdue }}</td>
                      <td>{{ a.resolved }}</td>
                      <td>{{ horas(a.avgResolutionHours) }}</td>
                      <td>{{ porcentaje(a.slaCompliance) }}</td>
                    </tr>
                  } @empty {
                    <tr>
                      <td colspan="6" class="vacio">No hay agentes para mostrar.</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </section>
        </div>
      }
    </section>
  `,
  styles: `
    .cabecera {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px 16px;
      margin-bottom: 8px;
    }
    h1 {
      margin: 0;
      font: var(--mat-sys-headline-medium);
    }
    h2 {
      margin: 0 0 4px;
      font: var(--mat-sys-title-medium);
    }
    .subtitulo,
    .ayuda,
    .nota {
      margin: 4px 0 0;
      font: var(--mat-sys-body-medium);
      color: var(--mat-sys-on-surface-variant);
    }
    .ayuda {
      margin: 0 0 16px;
    }
    .estado-carga {
      min-height: 4px;
      margin-bottom: 8px;
    }
    .aviso-error {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 12px 16px;
      margin-bottom: 12px;
      border-radius: 12px;
      background: var(--mat-sys-error-container);
      color: var(--mat-sys-on-error-container);
    }
    .aviso-error span {
      flex: 1;
    }
    .contenido {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 16px;
      transition: opacity 0.15s;
    }
    .atenuado {
      opacity: 0.55;
    }
    .resumen {
      display: grid;
      grid-template-columns: minmax(220px, 300px) minmax(0, 1fr);
      gap: 16px;
    }
    .heroe,
    .tarjeta {
      padding: 16px 20px;
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: 12px;
      background: var(--mat-sys-surface-container-low);
    }
    .heroe {
      display: flex;
      flex-direction: column;
      justify-content: center;
    }
    .etiqueta {
      font: var(--mat-sys-label-large);
      color: var(--mat-sys-on-surface-variant);
    }
    .cifra-heroe {
      font-size: 56px;
      font-weight: 600;
      line-height: 1.1;
      color: var(--mat-sys-on-surface);
    }
    .fichas {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 12px;
      margin: 0;
    }
    .ficha {
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 12px 16px;
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: 12px;
      background: var(--mat-sys-surface-container-low);
    }
    .ficha dt {
      font: var(--mat-sys-label-large);
      color: var(--mat-sys-on-surface-variant);
    }
    .ficha dd {
      display: flex;
      align-items: center;
      gap: 4px;
      margin: 0;
      font: var(--mat-sys-headline-small);
    }
    .ficha dd.detalle {
      font: var(--mat-sys-body-small);
      color: var(--mat-sys-on-surface-variant);
    }
    .ficha.alerta dd:not(.detalle),
    td.alerta {
      color: var(--mat-sys-error);
      font-weight: 600;
    }
    .rejilla {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
      gap: 16px;
    }
    .desplazable {
      overflow-x: auto;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font: var(--mat-sys-body-medium);
      font-variant-numeric: tabular-nums;
    }
    th,
    td {
      padding: 10px 8px;
      border-bottom: 1px solid var(--mat-sys-outline-variant);
      text-align: right;
    }
    td {
      white-space: nowrap;
    }
    th:first-child {
      text-align: left;
      font-weight: 500;
    }
    thead th {
      font: var(--mat-sys-label-large);
      color: var(--mat-sys-on-surface-variant);
    }
    .vacio {
      text-align: center;
      color: var(--mat-sys-on-surface-variant);
    }
    @media (max-width: 760px) {
      .resumen {
        grid-template-columns: 1fr;
      }
      .cifra-heroe {
        font-size: 48px;
      }
    }
  `,
})
export class MetricasPage {
  private readonly api = inject(MetricsApi);

  protected readonly periodos = PERIODOS;
  protected readonly dias = signal<number>(30);
  private readonly reintentos = signal(0);
  protected readonly datos = signal<Metrics | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly cargando = signal(true);

  protected readonly desde = computed(() => diaMes(this.datos()?.period.from ?? ''));
  protected readonly hasta = computed(() => diaMes(this.datos()?.period.to ?? ''));
  /** Cuántos de los resueltos llegaron a tiempo (la API entrega la proporción redondeada a milésimas). */
  protected readonly aTiempo = computed(() => {
    const resumen = this.datos()?.summary;
    return resumen?.slaCompliance == null ? 0 : Math.round(resumen.slaCompliance * resumen.resolved);
  });

  protected readonly filasPrioridad = computed<FilaDeBarra[]>(() =>
    (this.datos()?.byPriority ?? []).map((p) => ({
      etiqueta: ETIQUETA_PRIORIDAD[p.priority],
      detalle: `SLA de ${p.slaHours} h · ${p.resolved} ${p.resolved === 1 ? 'resuelto' : 'resueltos'}`,
      valor: p.slaCompliance ?? 0,
      texto: formatoPorcentaje(p.slaCompliance),
    })),
  );
  protected readonly filasEstado = computed<FilaDeBarra[]>(() => (this.datos()?.byStatus ?? []).map((e) => ({ etiqueta: ETIQUETA_ESTADO[e.status], valor: e.count, texto: String(e.count) })));
  protected readonly filasCategoria = computed<FilaDeBarra[]>(() => (this.datos()?.byCategory ?? []).map((c) => ({ etiqueta: c.name, valor: c.created, texto: String(c.created) })));

  protected readonly porcentaje = formatoPorcentaje;
  protected readonly horas = formatoHoras;

  constructor() {
    // Cambiar el periodo (o reintentar) cancela la petición anterior y pide la nueva; mientras tanto se conserva lo que ya se veía.
    combineLatest([toObservable(this.dias), toObservable(this.reintentos)])
      .pipe(
        tap(() => {
          this.cargando.set(true);
          this.error.set(null);
        }),
        switchMap(([dias]) =>
          this.api.get(dias).pipe(
            map((datos): Carga => ({ datos })),
            catchError((e: unknown) => of<Carga>({ error: mensajeDeError(e, 'No se pudieron cargar las métricas.') })),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((resultado) => {
        this.cargando.set(false);
        if ('datos' in resultado) this.datos.set(resultado.datos);
        else this.error.set(resultado.error);
      });
  }

  protected reintentar(): void {
    this.reintentos.update((n) => n + 1);
  }
}
