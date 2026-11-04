import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormBuilder, type FormGroupDirective, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { accionDeEstado, ETIQUETA_ESTADO, ETIQUETA_ROL } from '../../core/labels';
import type { Assignable, TicketDetail, TicketStatus } from '../../core/models';
import { textoDePlazo } from '../../core/plazo';
import { mensajeDeError, TicketsApi } from '../../core/tickets-api.service';
import { EstadoBadge, PrioridadBadge } from '../../shared/badges';
import { NotaDialog, type NotaDialogData } from './nota-dialog';

type Carga = 'cargando' | 'listo' | 'noExiste' | 'error';

@Component({
  selector: 'app-ticket-detalle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe,
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
    MatSelectModule,
    EstadoBadge,
    PrioridadBadge,
  ],
  template: `
    <section class="pagina">
      <a routerLink="/tickets" class="volver">← Volver a los tickets</a>

      @switch (carga()) {
        @case ('cargando') {
          <mat-progress-bar mode="indeterminate" aria-label="Cargando el ticket" />
        }
        @case ('noExiste') {
          <div class="vacio">
            <h1>No encontramos ese ticket</h1>
            <p>No existe o no tienes permiso para verlo.</p>
            <a mat-flat-button routerLink="/tickets">Ir a la lista</a>
          </div>
        }
        @case ('error') {
          <div class="vacio" role="alert">
            <h1>No se pudo cargar el ticket</h1>
            <button mat-flat-button type="button" (click)="cargar()">Reintentar</button>
          </div>
        }
        @case ('listo') {
          @if (ticket(); as t) {
            <header class="cabecera">
              <p class="codigo">{{ t.code }}</p>
              <h1>{{ t.title }}</h1>
              <div class="insignias">
                <app-estado [valor]="t.status" />
                <app-prioridad [valor]="t.priority" />
                @if (t.overdue) {
                  <span class="vencido"><mat-icon class="icono" aria-hidden="true">schedule</mat-icon> Vencido</span>
                }
              </div>

              @if (t.permissions.transitions.length > 0) {
                <div class="acciones" role="group" aria-label="Acciones del ticket">
                  @for (siguiente of t.permissions.transitions; track siguiente) {
                    @let accion = accion_(t, siguiente);
                    <button mat-flat-button type="button" [disabled]="trabajando()" (click)="cambiarEstado(t, siguiente)">
                      <mat-icon aria-hidden="true">{{ accion.icono }}</mat-icon>
                      {{ accion.etiqueta }}
                    </button>
                  }
                </div>
              }
            </header>

            @if (errorAccion(); as mensaje) {
              <p class="error" role="alert">{{ mensaje }}</p>
            }
            @if (trabajando()) {
              <mat-progress-bar mode="indeterminate" aria-label="Guardando" />
            }

            <div class="rejilla">
              <article class="principal">
                <h2>Descripción</h2>
                <p class="descripcion">{{ t.description }}</p>

                <h2>Conversación</h2>
                @if (t.comments.length === 0) {
                  <p class="tenue">Todavía no hay comentarios.</p>
                } @else {
                  <ol class="comentarios">
                    @for (c of t.comments; track c.id) {
                      <li [class.interno]="c.internal">
                        <header>
                          <strong>{{ c.author.name }}</strong>
                          <span class="tenue">{{ rol[c.author.role] }} · {{ c.createdAt | date: 'dd/MM/yyyy HH:mm' }}</span>
                          @if (c.internal) {
                            <span class="etiqueta-interno">Interno</span>
                          }
                        </header>
                        <p>{{ c.body }}</p>
                      </li>
                    }
                  </ol>
                }

                @if (t.permissions.canComment) {
                  <form class="nuevo-comentario" [formGroup]="formularioComentario" #envio="ngForm" (ngSubmit)="comentar(t, envio)" novalidate>
                    <mat-form-field appearance="outline" subscriptSizing="dynamic">
                      <mat-label>Escribe un comentario</mat-label>
                      <textarea matInput formControlName="body" rows="3" maxlength="4000"></textarea>
                    </mat-form-field>
                    <div class="fila-comentario">
                      @if (t.permissions.canCommentInternal) {
                        <mat-checkbox formControlName="internal">Interno (solo lo ve el equipo)</mat-checkbox>
                      }
                      <span class="espacio"></span>
                      <button mat-flat-button type="submit" [disabled]="trabajando() || formularioComentario.invalid">Enviar</button>
                    </div>
                  </form>
                } @else {
                  <p class="tenue">Este ticket está cerrado y ya no admite comentarios.</p>
                }
              </article>

              <aside class="lateral" aria-label="Datos del ticket">
                <h2>Detalles</h2>
                <dl>
                  <dt>Solicitante</dt>
                  <dd>{{ t.requester.name }}</dd>
                  <dt>Asignado a</dt>
                  <dd>
                    @if (t.permissions.canAssign && opcionesAsignar().length > 0) {
                      <mat-form-field appearance="outline" subscriptSizing="dynamic" class="selector">
                        <mat-select aria-label="Asignado a" placeholder="Sin asignar" [value]="t.assignee?.id ?? null" [disabled]="trabajando()" (selectionChange)="asignar(t, $event.value)">
                          <mat-option [value]="null" [disabled]="t.status !== 'OPEN'">Sin asignar</mat-option>
                          @for (persona of opcionesAsignar(); track persona.id) {
                            <mat-option [value]="persona.id">{{ persona.name }}</mat-option>
                          }
                        </mat-select>
                      </mat-form-field>
                    } @else {
                      {{ t.assignee?.name ?? 'Sin asignar' }}
                    }
                  </dd>
                  <dt>Categoría</dt>
                  <dd>{{ t.category.name }}</dd>
                  <dt>Creado</dt>
                  <dd>{{ t.createdAt | date: 'dd/MM/yyyy HH:mm' }}</dd>
                  <dt>Plazo</dt>
                  <dd [class.vencido]="plazo().vencido">{{ plazo().texto }} <span class="tenue">({{ t.dueAt | date: 'dd/MM/yyyy HH:mm' }})</span></dd>
                </dl>

                <h2>Historial</h2>
                <ol class="linea-de-tiempo">
                  @for (evento of t.history; track evento.id) {
                    <li>
                      <mat-icon class="punto" aria-hidden="true">{{ evento.type === 'ASSIGNMENT' ? 'person' : 'swap_horiz' }}</mat-icon>
                      <div>
                        @if (evento.type === 'ASSIGNMENT') {
                          <strong>{{ evento.note }}</strong>
                        } @else {
                          <strong>{{ evento.fromStatus ? estados[evento.fromStatus] + ' → ' : '' }}{{ evento.toStatus ? estados[evento.toStatus] : '' }}</strong>
                          @if (evento.note) {
                            <span class="nota">{{ evento.note }}</span>
                          }
                        }
                        <span class="tenue">{{ evento.changedBy.name }} · {{ evento.createdAt | date: 'dd/MM/yyyy HH:mm' }}</span>
                      </div>
                    </li>
                  }
                </ol>
              </aside>
            </div>
          }
        }
      }
    </section>
  `,
  styles: `
    .volver {
      display: inline-block;
      margin-bottom: 8px;
    }
    .codigo {
      margin: 0;
      font: var(--mat-sys-label-large);
      color: var(--mat-sys-on-surface-variant);
    }
    h1 {
      margin: 0 0 8px;
      font: var(--mat-sys-headline-medium);
    }
    h2 {
      margin: 24px 0 8px;
      font: var(--mat-sys-title-medium);
    }
    .insignias {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }
    .acciones {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin: 16px 0 4px;
    }
    .error {
      margin: 12px 0 0;
      padding: 10px 14px;
      border-radius: 12px;
      background: var(--mat-sys-error-container);
      color: var(--mat-sys-on-error-container);
    }
    .icono {
      font-size: 16px;
      width: 16px;
      height: 16px;
      vertical-align: -3px;
    }
    .rejilla {
      display: grid;
      grid-template-columns: minmax(0, 2fr) minmax(260px, 1fr);
      gap: 24px;
      align-items: start;
    }
    .descripcion {
      white-space: pre-wrap;
      margin: 0;
    }
    .tenue {
      color: var(--mat-sys-on-surface-variant);
      font: var(--mat-sys-body-small);
    }
    .comentarios,
    .linea-de-tiempo {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    .comentarios li {
      padding: 12px 16px;
      margin-bottom: 8px;
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: 12px;
    }
    .comentarios li.interno {
      background: var(--mat-sys-surface-container-high);
      border-left: 4px solid var(--mat-sys-tertiary);
    }
    .comentarios header {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 12px;
      align-items: baseline;
    }
    .comentarios p {
      margin: 4px 0 0;
      white-space: pre-wrap;
    }
    .etiqueta-interno {
      font: var(--mat-sys-label-small);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .nuevo-comentario {
      display: flex;
      flex-direction: column;
      gap: 8px;
      margin-top: 16px;
    }
    .fila-comentario {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .espacio {
      flex: 1;
    }
    .lateral {
      padding: 4px 16px 16px;
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: 12px;
    }
    dl {
      margin: 0;
      display: grid;
      grid-template-columns: auto 1fr;
      gap: 8px 12px;
      align-items: center;
    }
    dt {
      color: var(--mat-sys-on-surface-variant);
    }
    dd {
      margin: 0;
    }
    .selector {
      width: 100%;
    }
    .linea-de-tiempo li {
      display: flex;
      gap: 12px;
      padding-bottom: 12px;
    }
    .linea-de-tiempo li > div {
      display: flex;
      flex-direction: column;
    }
    .punto {
      flex: none;
      font-size: 18px;
      width: 18px;
      height: 18px;
      margin-top: 2px;
      color: var(--mat-sys-primary);
    }
    .nota {
      white-space: pre-wrap;
    }
    .vacio {
      padding: 48px 16px;
      text-align: center;
    }
    @media (max-width: 860px) {
      .rejilla {
        grid-template-columns: 1fr;
      }
    }
  `,
})
export class TicketDetallePage {
  private readonly api = inject(TicketsApi);
  private readonly auth = inject(AuthService);
  private readonly dialogo = inject(MatDialog);
  private readonly avisos = inject(MatSnackBar);
  private readonly fb = inject(FormBuilder).nonNullable;

  /** Viene de la ruta /tickets/:id (withComponentInputBinding). */
  readonly id = input.required<string>();

  protected readonly estados = ETIQUETA_ESTADO;
  protected readonly rol = ETIQUETA_ROL;
  protected readonly ticket = signal<TicketDetail | null>(null);
  protected readonly carga = signal<Carga>('cargando');
  protected readonly trabajando = signal(false);
  protected readonly errorAccion = signal<string | null>(null);
  private readonly personas = signal<Assignable[]>([]);

  protected readonly formularioComentario = this.fb.group({
    body: ['', [Validators.required, Validators.pattern(/\S/)]],
    internal: [false],
  });

  /**
   * A quién se puede asignar: el administrador elige entre todos; el agente solo puede asignárselo a sí mismo.
   * (La API aplica la misma regla: esto solo evita ofrecer opciones que darían error.)
   */
  protected readonly opcionesAsignar = computed(() => {
    const yo = this.auth.user();
    if (!yo) return [];
    return yo.role === 'ADMIN' ? this.personas() : this.personas().filter((p) => p.id === yo.id);
  });

  constructor() {
    effect(() => {
      this.id(); // si cambia el id de la ruta, se vuelve a cargar
      this.cargar();
    });
  }

  protected plazo() {
    const t = this.ticket();
    return t ? textoDePlazo(t) : { texto: '—', vencido: false };
  }

  protected accion_(t: TicketDetail, hasta: TicketStatus) {
    return accionDeEstado(t.status, hasta, t.requester.id === this.auth.user()?.id);
  }

  protected cargar(): void {
    this.carga.set('cargando');
    this.api.get(this.id()).subscribe({
      next: (t) => {
        this.ticket.set(t);
        this.carga.set('listo');
        if (t.permissions.canAssign && this.personas().length === 0) this.cargarPersonas();
      },
      error: (e: { status?: number }) => this.carga.set(e.status === 404 || e.status === 400 ? 'noExiste' : 'error'),
    });
  }

  /** Vuelve a leer el ticket sin tapar la pantalla con el indicador de carga (para no perder el aviso de error). */
  private refrescar(): void {
    this.api.get(this.id()).subscribe({
      next: (t) => this.ticket.set(t),
      error: (e: { status?: number }) => {
        if (e.status === 404) this.carga.set('noExiste'); // ya no puede verlo (p. ej. se lo asignaron a otra persona)
      },
    });
  }

  private cargarPersonas(): void {
    this.api
      .assignable()
      .pipe(catchError(() => of<Assignable[]>([])))
      .subscribe((lista) => this.personas.set(lista));
  }

  protected cambiarEstado(t: TicketDetail, hasta: TicketStatus): void {
    const accion = this.accion_(t, hasta);
    const enviar = (note: string) => this.ejecutar(this.api.changeStatus(t.id, { status: hasta, note: note || undefined }), accion.confirmacion);

    // Si hay nota (obligatoria u opcional) se pide en un cuadro; el cierre y el retomar van directos.
    if (accion.notaObligatoria || (t.status === 'OPEN' && hasta === 'IN_PROGRESS')) {
      const datos: NotaDialogData = { titulo: accion.titulo, pista: accion.pista, obligatoria: accion.notaObligatoria, confirmar: accion.etiqueta };
      this.dialogo
        .open<NotaDialog, NotaDialogData, string>(NotaDialog, { data: datos, autoFocus: 'textarea' })
        .afterClosed()
        .subscribe((nota) => {
          if (nota !== undefined) enviar(nota);
        });
    } else {
      enviar('');
    }
  }

  protected asignar(t: TicketDetail, personaId: string | null): void {
    this.ejecutar(this.api.assign(t.id, personaId), personaId ? 'Ticket asignado' : 'Se quitó la asignación');
  }

  protected comentar(t: TicketDetail, envio: FormGroupDirective): void {
    if (this.formularioComentario.invalid) return;
    const { body, internal } = this.formularioComentario.getRawValue();
    this.trabajando.set(true);
    this.errorAccion.set(null);
    this.api.comment(t.id, { body: body.trim(), internal: t.permissions.canCommentInternal && internal }).subscribe({
      next: (comentario) => {
        this.ticket.update((actual) => (actual ? { ...actual, comments: [...actual.comments, comentario] } : actual));
        envio.resetForm({ body: '', internal: false }); // también quita el estado «enviado», si no el campo vacío quedaría en rojo
        this.trabajando.set(false);
      },
      error: (e: unknown) => this.fallo(e),
    });
  }

  /** Ejecuta una acción que devuelve el ticket actualizado; muestra el motivo si la API la rechaza. */
  private ejecutar(peticion: ReturnType<TicketsApi['changeStatus']>, mensaje: string): void {
    this.trabajando.set(true);
    this.errorAccion.set(null);
    peticion.subscribe({
      next: (actualizado) => {
        this.ticket.set(actualizado);
        this.trabajando.set(false);
        this.avisos.open(mensaje, 'Cerrar', { duration: 4000 });
      },
      error: (e: unknown) => {
        this.fallo(e);
        this.refrescar(); // el ticket pudo haber cambiado: se vuelve a leer para no mostrar acciones viejas
      },
    });
  }

  private fallo(e: unknown): void {
    this.trabajando.set(false);
    this.errorAccion.set(mensajeDeError(e));
  }
}
