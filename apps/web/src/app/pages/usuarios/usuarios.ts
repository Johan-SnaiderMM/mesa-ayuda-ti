import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelect, MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { catchError, combineLatest, debounceTime, distinctUntilChanged, map, of, switchMap, tap } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { ETIQUETA_ROL } from '../../core/labels';
import type { Page, Role, UserAccount, UserChanges, UserQuery } from '../../core/models';
import { mensajeDeError } from '../../core/tickets-api.service';
import { UsersApi } from '../../core/users-api.service';
import { ClaveDialog, type ClaveDialogData, NuevaCuentaDialog, ROLES } from './usuario-dialogs';

type Carga = { pagina: Page<UserAccount> } | { error: string };

@Component({
  selector: 'app-usuarios',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    DatePipe,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatMenuModule,
    MatPaginatorModule,
    MatProgressBarModule,
    MatSelectModule,
    MatTooltipModule,
  ],
  template: `
    <section class="pagina">
      <header class="cabecera">
        <h1>Usuarios</h1>
        <button mat-flat-button type="button" (click)="nuevaCuenta()"><mat-icon aria-hidden="true">person_add</mat-icon> Nueva cuenta</button>
      </header>

      <form class="filtros" role="search" aria-label="Filtrar cuentas" (submit)="$event.preventDefault()">
        <mat-form-field appearance="outline" class="busqueda" subscriptSizing="dynamic">
          <mat-label>Buscar</mat-label>
          <mat-icon matPrefix aria-hidden="true">search</mat-icon>
          <input matInput type="search" [formControl]="buscar" placeholder="Nombre o correo" />
        </mat-form-field>

        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Rol</mat-label>
          <mat-select [value]="consulta().role ?? ''" (selectionChange)="filtrar({ role: $event.value || undefined })">
            <mat-option value="">Todos</mat-option>
            @for (rol of roles; track rol) {
              <mat-option [value]="rol">{{ etiquetaRol[rol] }}</mat-option>
            }
          </mat-select>
        </mat-form-field>

        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>Estado</mat-label>
          <mat-select [value]="estadoDelFiltro()" (selectionChange)="filtrar({ active: $event.value === '' ? undefined : $event.value === 'true' })">
            <mat-option value="">Todas</mat-option>
            <mat-option value="true">Activas</mat-option>
            <mat-option value="false">Desactivadas</mat-option>
          </mat-select>
        </mat-form-field>
      </form>

      <div class="estado-carga" aria-live="polite">
        @if (cargando() || trabajando()) {
          <mat-progress-bar mode="indeterminate" aria-label="Cargando" />
        }
      </div>

      @if (errorAccion(); as mensaje) {
        <div class="aviso-error" role="alert">
          <mat-icon aria-hidden="true">error</mat-icon>
          <span>{{ mensaje }}</span>
          <button mat-button type="button" (click)="errorAccion.set(null)">Cerrar</button>
        </div>
      }
      @if (error(); as mensaje) {
        <div class="aviso-error" role="alert">
          <mat-icon aria-hidden="true">error</mat-icon>
          <span>{{ mensaje }}</span>
          <button mat-button type="button" (click)="recargar()">Reintentar</button>
        </div>
      }

      @if (pagina(); as p) {
        @if (p.data.length === 0 && !cargando()) {
          <div class="vacio">
            <h2>Sin resultados</h2>
            <p>Ninguna cuenta coincide con esos filtros.</p>
          </div>
        } @else {
          <div class="tabla" [class.atenuada]="cargando()">
            <table aria-label="Lista de cuentas">
              <thead>
                <tr>
                  <th scope="col">Cuenta</th>
                  <th scope="col">Rol</th>
                  <th scope="col">Estado</th>
                  <th scope="col" class="oculto-movil">Tickets</th>
                  <th scope="col" class="oculto-movil">Creada</th>
                  <th scope="col"><span class="solo-lectores">Acciones</span></th>
                </tr>
              </thead>
              <tbody>
                @for (u of p.data; track u.id) {
                  <tr [class.desactivada]="!u.active">
                    <th scope="row">
                      <span class="nombre">{{ u.name }} @if (esYo(u)) {<span class="insignia">tú</span>} @if (u.locked) {<span class="insignia" matTooltip="Cuenta de la demostración: no se puede modificar">demo</span>}</span>
                      <span class="correo">{{ u.email }}</span>
                    </th>
                    <td>
                      <mat-form-field appearance="outline" subscriptSizing="dynamic" class="selector">
                        <mat-select
                          [attr.aria-label]="'Rol de ' + u.name"
                          [value]="u.role"
                          [disabled]="u.locked || esYo(u) || trabajando()"
                          [matTooltip]="esYo(u) ? 'No puedes cambiar tu propio rol' : ''"
                          (selectionChange)="cambiarRol(u, $event.value, $event.source)"
                        >
                          @for (rol of roles; track rol) {
                            <mat-option [value]="rol">{{ etiquetaRol[rol] }}</mat-option>
                          }
                        </mat-select>
                      </mat-form-field>
                    </td>
                    <td>
                      <span class="estado" [class.activa]="u.active"><mat-icon aria-hidden="true">{{ u.active ? 'check_circle' : 'block' }}</mat-icon> {{ u.active ? 'Activa' : 'Desactivada' }}</span>
                    </td>
                    <td class="oculto-movil">
                      {{ u.requestedTickets }} pedidos
                      @if (u.assignedActive > 0) {
                        <span class="secundario">{{ u.assignedActive }} {{ u.assignedActive === 1 ? 'activo asignado' : 'activos asignados' }}</span>
                      }
                    </td>
                    <td class="oculto-movil">{{ u.createdAt | date: 'dd/MM/yyyy' }}</td>
                    <td class="acciones">
                      <button mat-icon-button type="button" [matMenuTriggerFor]="menu" [attr.aria-label]="'Más acciones para ' + u.name" [disabled]="u.locked || trabajando()">
                        <mat-icon aria-hidden="true">more_vert</mat-icon>
                      </button>
                      <mat-menu #menu="matMenu">
                        <button mat-menu-item type="button" (click)="cambiarClave(u)"><mat-icon aria-hidden="true">key</mat-icon><span>Restablecer contraseña</span></button>
                        @if (u.active) {
                          <button mat-menu-item type="button" [disabled]="esYo(u)" (click)="desactivar(u)"><mat-icon aria-hidden="true">block</mat-icon><span>Desactivar cuenta</span></button>
                        } @else {
                          <button mat-menu-item type="button" (click)="reactivar(u)"><mat-icon aria-hidden="true">check_circle</mat-icon><span>Reactivar cuenta</span></button>
                        }
                      </mat-menu>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>

          <mat-paginator
            [length]="p.meta.total"
            [pageIndex]="consulta().page! - 1"
            [pageSize]="consulta().pageSize!"
            [pageSizeOptions]="[10, 25, 50]"
            showFirstLastButtons
            aria-label="Páginas de cuentas"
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
      border-collapse: collapse;
      font: var(--mat-sys-body-medium);
    }
    th,
    td {
      padding: 8px 16px;
      border-bottom: 1px solid var(--mat-sys-outline-variant);
      text-align: left;
      vertical-align: middle;
    }
    tbody tr:last-child > * {
      border-bottom: 0;
    }
    thead th {
      font: var(--mat-sys-label-large);
      color: var(--mat-sys-on-surface-variant);
    }
    tbody th {
      font-weight: 400;
    }
    .desactivada .nombre,
    .desactivada .correo {
      opacity: 0.6;
    }
    .nombre {
      display: block;
      font-weight: 500;
    }
    .correo,
    .secundario {
      display: block;
      font: var(--mat-sys-body-small);
      color: var(--mat-sys-on-surface-variant);
    }
    .insignia {
      margin-left: 4px;
      padding: 1px 8px;
      border-radius: 999px;
      font: var(--mat-sys-label-small);
      background: var(--mat-sys-secondary-container);
      color: var(--mat-sys-on-secondary-container);
    }
    .selector {
      width: 200px;
    }
    .estado {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      color: var(--mat-sys-on-surface-variant);
    }
    .estado mat-icon {
      font-size: 18px;
      width: 18px;
      height: 18px;
    }
    .estado.activa {
      color: var(--mat-sys-on-surface);
    }
    .acciones {
      width: 56px;
      text-align: right;
    }
    .vacio {
      padding: 48px 16px;
      text-align: center;
    }
    .solo-lectores {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
    @media (max-width: 760px) {
      .oculto-movil {
        display: none;
      }
      th,
      td {
        padding-inline: 10px;
      }
      .selector {
        width: 170px;
      }
    }
  `,
})
export class UsuariosPage {
  private readonly api = inject(UsersApi);
  private readonly auth = inject(AuthService);
  private readonly dialogo = inject(MatDialog);
  private readonly avisos = inject(MatSnackBar);

  protected readonly roles = ROLES;
  protected readonly etiquetaRol = ETIQUETA_ROL;

  protected readonly consulta = signal<UserQuery>({ page: 1, pageSize: 10 });
  protected readonly estadoDelFiltro = computed(() => (this.consulta().active === undefined ? '' : String(this.consulta().active)));
  protected readonly buscar = new FormControl('', { nonNullable: true });
  private readonly recargas = signal(0);

  protected readonly pagina = signal<Page<UserAccount> | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly cargando = signal(true);
  protected readonly trabajando = signal(false);
  protected readonly errorAccion = signal<string | null>(null);

  constructor() {
    // Cada cambio de filtros (o una recarga tras una acción) cancela la petición anterior y pide la nueva, sin vaciar la tabla mientras tanto.
    combineLatest([toObservable(this.consulta), toObservable(this.recargas)])
      .pipe(
        tap(() => {
          this.cargando.set(true);
          this.error.set(null);
        }),
        switchMap(([consulta]) =>
          this.api.list(consulta).pipe(
            map((pagina): Carga => ({ pagina })),
            catchError((e: unknown) => of<Carga>({ error: mensajeDeError(e, 'No se pudieron cargar las cuentas.') })),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((resultado) => {
        this.cargando.set(false);
        if ('pagina' in resultado) this.pagina.set(resultado.pagina);
        else this.error.set(resultado.error);
      });

    this.buscar.valueChanges.pipe(debounceTime(350), distinctUntilChanged(), takeUntilDestroyed()).subscribe((q) => this.filtrar({ q: q.trim() || undefined }));
  }

  protected esYo(cuenta: UserAccount): boolean {
    return cuenta.id === this.auth.user()?.id;
  }

  protected filtrar(cambios: Partial<UserQuery>): void {
    this.consulta.update((actual) => ({ ...actual, ...cambios, page: 1 })); // cualquier filtro vuelve a la primera página
  }

  protected cambiarPagina(evento: PageEvent): void {
    this.consulta.update((actual) => ({ ...actual, page: evento.pageIndex + 1, pageSize: evento.pageSize }));
  }

  protected recargar(): void {
    this.recargas.update((n) => n + 1);
  }

  protected nuevaCuenta(): void {
    this.dialogo
      .open<NuevaCuentaDialog, void, UserAccount>(NuevaCuentaDialog)
      .afterClosed()
      .subscribe((cuenta) => {
        if (!cuenta) return;
        this.avisos.open(`Cuenta creada para ${cuenta.name}`, 'Cerrar', { duration: 4000 });
        this.recargar();
      });
  }

  protected cambiarClave(cuenta: UserAccount): void {
    const datos: ClaveDialogData = { id: cuenta.id, nombre: cuenta.name };
    this.dialogo
      .open<ClaveDialog, ClaveDialogData, boolean>(ClaveDialog, { data: datos })
      .afterClosed()
      .subscribe((cambiada) => {
        if (cambiada) this.avisos.open(`Contraseña de ${cuenta.name} actualizada`, 'Cerrar', { duration: 4000 });
      });
  }

  protected cambiarRol(cuenta: UserAccount, rol: Role, selector: MatSelect): void {
    if (rol === cuenta.role) return;
    this.aplicar(cuenta, { role: rol }, `Ahora ${cuenta.name} es ${ETIQUETA_ROL[rol].toLowerCase()}`, { alFallar: () => (selector.value = cuenta.role) });
  }

  protected desactivar(cuenta: UserAccount): void {
    this.aplicar(cuenta, { active: false }, `Cuenta de ${cuenta.name} desactivada`, { deshacer: () => this.reactivar(cuenta) });
  }

  protected reactivar(cuenta: UserAccount): void {
    this.aplicar(cuenta, { active: true }, `Cuenta de ${cuenta.name} reactivada`);
  }

  /** Aplica un cambio de la cuenta; si la API lo rechaza (propia cuenta, tickets activos, cuenta de la demo…) muestra el motivo. */
  private aplicar(cuenta: UserAccount, cambios: UserChanges, mensaje: string, opciones: { deshacer?: () => void; alFallar?: () => void } = {}): void {
    this.errorAccion.set(null);
    this.trabajando.set(true);
    this.api.update(cuenta.id, cambios).subscribe({
      next: () => {
        this.trabajando.set(false);
        const aviso = this.avisos.open(mensaje, opciones.deshacer ? 'Deshacer' : 'Cerrar', { duration: 6000 });
        if (opciones.deshacer) aviso.onAction().subscribe(opciones.deshacer);
        this.recargar();
      },
      error: (e: unknown) => {
        this.trabajando.set(false);
        this.errorAccion.set(mensajeDeError(e));
        opciones.alFallar?.();
        this.recargar();
      },
    });
  }
}
