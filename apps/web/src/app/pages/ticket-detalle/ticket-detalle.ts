import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import { ETIQUETA_ESTADO, ETIQUETA_ROL } from '../../core/labels';
import type { TicketDetail } from '../../core/models';
import { textoDePlazo } from '../../core/plazo';
import { TicketsApi } from '../../core/tickets-api.service';
import { EstadoBadge, PrioridadBadge } from '../../shared/badges';

type Carga = 'cargando' | 'listo' | 'noExiste' | 'error';

@Component({
  selector: 'app-ticket-detalle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, RouterLink, MatButtonModule, MatIconModule, MatProgressBarModule, EstadoBadge, PrioridadBadge],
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
            </header>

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
              </article>

              <aside class="lateral" aria-label="Datos del ticket">
                <h2>Detalles</h2>
                <dl>
                  <dt>Solicitante</dt>
                  <dd>{{ t.requester.name }}</dd>
                  <dt>Asignado a</dt>
                  <dd>{{ t.assignee?.name ?? 'Sin asignar' }}</dd>
                  <dt>Categoría</dt>
                  <dd>{{ t.category.name }}</dd>
                  <dt>Creado</dt>
                  <dd>{{ t.createdAt | date: 'dd/MM/yyyy HH:mm' }}</dd>
                  <dt>Plazo</dt>
                  <dd [class.vencido]="plazo().vencido">{{ plazo().texto }} <span class="tenue">({{ t.dueAt | date: 'dd/MM/yyyy HH:mm' }})</span></dd>
                </dl>

                <h2>Historial</h2>
                <ol class="linea-de-tiempo">
                  @for (cambio of t.statusChanges; track cambio.id) {
                    <li>
                      <span class="punto" aria-hidden="true"></span>
                      <div>
                        <strong>{{ cambio.fromStatus ? estados[cambio.fromStatus] + ' → ' : '' }}{{ estados[cambio.toStatus] }}</strong>
                        <span class="tenue">{{ cambio.changedBy.name }} · {{ cambio.createdAt | date: 'dd/MM/yyyy HH:mm' }}</span>
                        @if (cambio.note) {
                          <span>{{ cambio.note }}</span>
                        }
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
    .icono {
      font-size: 16px;
      width: 16px;
      height: 16px;
      vertical-align: -3px;
    }
    .rejilla {
      display: grid;
      grid-template-columns: minmax(0, 2fr) minmax(240px, 1fr);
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
    .lateral {
      padding: 4px 16px 16px;
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: 12px;
    }
    dl {
      margin: 0;
      display: grid;
      grid-template-columns: auto 1fr;
      gap: 6px 12px;
    }
    dt {
      color: var(--mat-sys-on-surface-variant);
    }
    dd {
      margin: 0;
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
      width: 10px;
      height: 10px;
      margin-top: 6px;
      border-radius: 50%;
      background: var(--mat-sys-primary);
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

  /** Viene de la ruta /tickets/:id (withComponentInputBinding). */
  readonly id = input.required<string>();

  protected readonly estados = ETIQUETA_ESTADO;
  protected readonly rol = ETIQUETA_ROL;
  protected readonly ticket = signal<TicketDetail | null>(null);
  protected readonly carga = signal<Carga>('cargando');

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

  protected cargar(): void {
    this.carga.set('cargando');
    this.api.get(this.id()).subscribe({
      next: (t) => {
        this.ticket.set(t);
        this.carga.set('listo');
      },
      error: (e: { status?: number }) => this.carga.set(e.status === 404 || e.status === 400 ? 'noExiste' : 'error'),
    });
  }
}
