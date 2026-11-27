import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSortModule, Sort } from '@angular/material/sort';
import { MatTableModule } from '@angular/material/table';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, combineLatest, debounceTime, distinctUntilChanged, map, of, switchMap, tap } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { ESTADOS, ETIQUETA_ESTADO, ETIQUETA_PRIORIDAD, PRIORIDADES } from '../../core/labels';
import type { Page, SortField, TicketQuery, TicketSummary } from '../../core/models';
import { textoDePlazo } from '../../core/plazo';
import { mensajeDeError, TicketsApi } from '../../core/tickets-api.service';
import { EstadoBadge, PrioridadBadge } from '../../shared/badges';
import { aParametrosDeUrl, hayFiltros, leerConsulta, TAMANOS_DE_PAGINA } from './consulta';

type Carga = { page: Page<TicketSummary> } | { error: string };

@Component({
  selector: 'app-tickets',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    DatePipe,
    MatTableModule,
    MatPaginatorModule,
    MatSortModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatSlideToggleModule,
    MatButtonModule,
    MatIconModule,
    MatProgressBarModule,
    EstadoBadge,
    PrioridadBadge,
  ],
  template: `
    <section class="pagina">
      <header class="cabecera">
        <h1>{{ esStaff() ? 'Tickets' : 'Mis tickets' }}</h1>
        <a mat-flat-button routerLink="/tickets/nuevo"><mat-icon aria-hidden="true">add</mat-icon> Nuevo ticket</a>
      </header>

      <form class="filtros" role="search" aria-label="Filtrar tickets" (submit)="$event.preventDefault()">
        <mat-form-field appearance="outline" class="busqueda" subscriptSizing="dynamic">
          <mat-label>Buscar</mat-label>
          <mat-icon matPrefix aria-hidden="true">search</mat-icon>
          <input matInput type="search" [formControl]="buscar" placeholder="Título, descripción o código (TKT-0007)" />
        </mat-form-field>

        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Estado</mat-label>
          <mat-select [value]="consulta().status ?? ''" (selectionChange)="cambiar({ status: $event.value || undefined })">
            <mat-option value="">Todos</mat-option>
            @for (estado of estados; track estado) {
              <mat-option [value]="estado">{{ etiquetaEstado[estado] }}</mat-option>
            }
          </mat-select>
        </mat-form-field>

        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Prioridad</mat-label>
          <mat-select [value]="consulta().priority ?? ''" (selectionChange)="cambiar({ priority: $event.value || undefined })">
            <mat-option value="">Todas</mat-option>
            @for (prioridad of prioridades; track prioridad) {
              <mat-option [value]="prioridad">{{ etiquetaPrioridad[prioridad] }}</mat-option>
            }
          </mat-select>
        </mat-form-field>

        <mat-slide-toggle [checked]="!!consulta().overdue" (change)="cambiar({ overdue: $event.checked || undefined })">Solo vencidos</mat-slide-toggle>
        @if (esStaff()) {
          <mat-slide-toggle [checked]="!!consulta().assignedToMe" (change)="cambiar({ assignedToMe: $event.checked || undefined })">Asignados a mí</mat-slide-toggle>
        }
        @if (conFiltros()) {
          <button mat-button type="button" (click)="limpiar()"><mat-icon aria-hidden="true">filter_alt_off</mat-icon> Limpiar</button>
        }
      </form>

      <p class="orden">
        @if (porUrgencia()) {
          <mat-icon aria-hidden="true">priority_high</mat-icon>
          <span>Ordenados por urgencia: primero los vencidos, luego los de mayor prioridad y plazo más cercano. Los resueltos y cerrados van al final.</span>
        } @else {
          <button mat-button type="button" (click)="ordenarPorUrgencia()"><mat-icon aria-hidden="true">priority_high</mat-icon> Ordenar por urgencia</button>
        }
      </p>

      <div class="estado-carga" aria-live="polite">
        @if (cargando()) {
          <mat-progress-bar mode="indeterminate" aria-label="Cargando tickets" />
        }
      </div>

      @if (error(); as mensaje) {
        <div class="aviso-error" role="alert">
          <mat-icon aria-hidden="true">error</mat-icon>
          <span>{{ mensaje }}</span>
          <button mat-button type="button" (click)="reintentar()">Reintentar</button>
        </div>
      }

      @if (pagina(); as p) {
        @if (p.data.length === 0 && !cargando()) {
          <div class="vacio">
            @if (conFiltros()) {
              <h2>Sin resultados</h2>
              <p>Ningún ticket coincide con esos filtros.</p>
              <button mat-stroked-button type="button" (click)="limpiar()">Limpiar filtros</button>
            } @else {
              <h2>Todavía no hay tickets</h2>
              <p>Cuando crees uno, aparecerá aquí.</p>
              <a mat-flat-button routerLink="/tickets/nuevo">Crear el primero</a>
            }
          </div>
        } @else {
          <div class="tabla" [class.atenuada]="cargando()">
            <table mat-table [dataSource]="p.data" matSort matSortDisableClear [matSortActive]="porUrgencia() ? '' : (consulta().sort ?? 'createdAt')" [matSortDirection]="consulta().order ?? 'desc'" (matSortChange)="ordenar($event)" aria-label="Lista de tickets">
              <ng-container matColumnDef="code">
                <th mat-header-cell *matHeaderCellDef mat-sort-header="number" class="oculto-movil">Código</th>
                <td mat-cell *matCellDef="let t" class="oculto-movil">{{ t.code }}</td>
              </ng-container>

              <ng-container matColumnDef="title">
                <th mat-header-cell *matHeaderCellDef>Título</th>
                <td mat-cell *matCellDef="let t">
                  <a class="titulo" [routerLink]="['/tickets', t.id]">{{ t.title }}</a>
                  <span class="secundario"><span class="solo-movil">{{ t.code }} · </span>{{ t.category.name }}</span>
                </td>
              </ng-container>

              <ng-container matColumnDef="status">
                <th mat-header-cell *matHeaderCellDef>Estado</th>
                <td mat-cell *matCellDef="let t">
                  <app-estado [valor]="t.status" />
                  <span class="solo-movil apilado"><app-prioridad [valor]="t.priority" /></span>
                </td>
              </ng-container>

              <ng-container matColumnDef="priority">
                <th mat-header-cell *matHeaderCellDef mat-sort-header="priority" class="oculto-movil">Prioridad</th>
                <td mat-cell *matCellDef="let t" class="oculto-movil"><app-prioridad [valor]="t.priority" /></td>
              </ng-container>

              <ng-container matColumnDef="requester">
                <th mat-header-cell *matHeaderCellDef class="oculto-movil">Solicitante</th>
                <td mat-cell *matCellDef="let t" class="oculto-movil">{{ t.requester.name }}</td>
              </ng-container>

              <ng-container matColumnDef="assignee">
                <th mat-header-cell *matHeaderCellDef class="oculto-movil">Asignado a</th>
                <td mat-cell *matCellDef="let t" class="oculto-movil">{{ t.assignee?.name ?? 'Sin asignar' }}</td>
              </ng-container>

              <ng-container matColumnDef="due">
                <th mat-header-cell *matHeaderCellDef mat-sort-header="dueAt">Plazo</th>
                <td mat-cell *matCellDef="let t">
                  @let plazo = plazoDe(t);
                  <span [class.vencido]="plazo.vencido" [attr.title]="t.dueAt | date: 'dd/MM/yyyy HH:mm'">
                    @if (plazo.vencido) {
                      <mat-icon class="icono-plazo" aria-hidden="true">schedule</mat-icon>
                    }
                    {{ plazo.texto }}
                  </span>
                </td>
              </ng-container>

              <ng-container matColumnDef="created">
                <th mat-header-cell *matHeaderCellDef mat-sort-header="createdAt" class="oculto-movil">Creado</th>
                <td mat-cell *matCellDef="let t" class="oculto-movil">{{ t.createdAt | date: 'dd/MM/yyyy HH:mm' }}</td>
              </ng-container>

              <tr mat-header-row *matHeaderRowDef="columnas()"></tr>
              <tr mat-row *matRowDef="let fila; columns: columnas()"></tr>
            </table>
          </div>

          <mat-paginator
            [length]="p.meta.total"
            [pageIndex]="consulta().page! - 1"
            [pageSize]="consulta().pageSize!"
            [pageSizeOptions]="tamanos"
            showFirstLastButtons
            aria-label="Páginas de tickets"
            (page)="cambiarPagina($event)"
          />
        }
      }
    </section>
  `,
  styles: `
    .cabecera {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      margin-bottom: 16px;
    }
    h1 {
      margin: 0;
      font: var(--mat-sys-headline-medium);
    }
    .filtros {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px 16px;
      margin-bottom: 8px;
    }
    .busqueda {
      flex: 1 1 280px;
      min-width: 220px;
    }
    .orden {
      display: flex;
      align-items: center;
      gap: 8px;
      margin: 0 0 8px;
      font: var(--mat-sys-body-small);
      color: var(--mat-sys-on-surface-variant);
    }
    .orden mat-icon {
      flex: none;
      font-size: 18px;
      width: 18px;
      height: 18px;
    }
    .estado-carga {
      min-height: 4px;
      margin-bottom: 8px;
    }
    .tabla {
      overflow-x: auto;
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: 12px;
    }
    .atenuada {
      opacity: 0.6;
    }
    table {
      width: 100%;
      background: transparent;
    }
    .titulo {
      display: block;
      font-weight: 500;
      color: var(--mat-sys-on-surface);
    }
    .secundario {
      display: block;
      font: var(--mat-sys-body-small);
      color: var(--mat-sys-on-surface-variant);
    }
    .icono-plazo {
      font-size: 16px;
      width: 16px;
      height: 16px;
      vertical-align: -3px;
    }
    .vacio {
      padding: 48px 16px;
      text-align: center;
    }
    .vacio h2 {
      margin: 0 0 8px;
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
    .solo-movil {
      display: none;
    }
    @media (max-width: 760px) {
      .oculto-movil {
        display: none;
      }
      .solo-movil {
        display: inline;
      }
      .apilado {
        display: block;
        margin-top: 4px;
      }
      .tabla td,
      .tabla th {
        padding-inline: 10px;
      }
    }
  `,
})
export class TicketsPage {
  private readonly api = inject(TicketsApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly esStaff = inject(AuthService).isStaff;

  protected readonly estados = ESTADOS;
  protected readonly prioridades = PRIORIDADES;
  protected readonly etiquetaEstado = ETIQUETA_ESTADO;
  protected readonly etiquetaPrioridad = ETIQUETA_PRIORIDAD;
  protected readonly tamanos = TAMANOS_DE_PAGINA;

  /** Los filtros viven en la URL: se pueden compartir, recargar y volver atrás sin perderlos. */
  private readonly params = toSignal(this.route.queryParamMap, { requireSync: true });
  protected readonly consulta = computed<TicketQuery>(() => leerConsulta(this.params()));
  protected readonly conFiltros = computed(() => hayFiltros(this.consulta()));
  protected readonly porUrgencia = computed(() => this.consulta().sort === 'urgency');
  protected readonly columnas = computed(() =>
    this.esStaff() ? ['code', 'title', 'status', 'priority', 'requester', 'assignee', 'due', 'created'] : ['code', 'title', 'status', 'priority', 'assignee', 'due', 'created'],
  );

  protected readonly buscar = new FormControl(this.consulta().q ?? '', { nonNullable: true });
  private readonly reintentos = signal(0);
  protected readonly pagina = signal<Page<TicketSummary> | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly cargando = signal(true);

  constructor() {
    // Carga de datos: cada cambio de filtros (o un reintento) cancela la petición anterior y lanza la nueva.
    combineLatest([toObservable(this.consulta), toObservable(this.reintentos)])
      .pipe(
        tap(() => {
          this.cargando.set(true);
          this.error.set(null);
        }),
        switchMap(([consulta]) =>
          this.api.list(consulta).pipe(
            map((page): Carga => ({ page })),
            catchError((e: unknown) => of<Carga>({ error: mensajeDeError(e, 'No se pudieron cargar los tickets.') })),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((resultado) => {
        this.cargando.set(false);
        if ('page' in resultado) this.pagina.set(resultado.page);
        else this.error.set(resultado.error);
      });

    // Buscar: espera a que termines de escribir y vuelve a la página 1.
    this.buscar.valueChanges.pipe(debounceTime(350), distinctUntilChanged(), takeUntilDestroyed()).subscribe((q) => this.cambiar({ q: q.trim() || undefined }, true));

    // Si la URL cambia desde fuera (botón «atrás»), el cuadro de búsqueda la sigue.
    effect(() => {
      const q = this.consulta().q ?? '';
      if (q !== this.buscar.value.trim()) this.buscar.setValue(q, { emitEvent: false });
    });
  }

  protected plazoDe(ticket: TicketSummary) {
    return textoDePlazo(ticket);
  }

  protected cambiar(cambios: Partial<TicketQuery>, reemplazar = false): void {
    // Cualquier cambio de filtro o de orden vuelve a la primera página.
    this.navegar({ ...this.consulta(), ...cambios, page: 1 }, reemplazar);
  }

  protected ordenar(orden: Sort): void {
    this.cambiar({ sort: orden.active as SortField, order: orden.direction === 'asc' ? 'asc' : 'desc' });
  }

  /** Vuelve al orden por defecto después de haber ordenado por otra columna. */
  protected ordenarPorUrgencia(): void {
    this.cambiar({ sort: 'urgency', order: 'desc' });
  }

  protected cambiarPagina(evento: PageEvent): void {
    this.navegar({ ...this.consulta(), page: evento.pageIndex + 1, pageSize: evento.pageSize });
  }

  protected limpiar(): void {
    this.buscar.setValue('', { emitEvent: false });
    this.navegar({ page: 1, pageSize: this.consulta().pageSize });
  }

  protected reintentar(): void {
    this.reintentos.update((n) => n + 1);
  }

  private navegar(query: TicketQuery, reemplazar = false): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: aParametrosDeUrl(query), replaceUrl: reemplazar });
  }
}
