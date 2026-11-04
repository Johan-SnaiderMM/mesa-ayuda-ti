import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatToolbarModule } from '@angular/material/toolbar';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from './core/auth.service';
import { ETIQUETA_ROL } from './core/labels';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, MatToolbarModule, MatButtonModule, MatIconModule, MatMenuModule],
  template: `
    <a class="saltar" href="#contenido">Saltar al contenido</a>
    @if (auth.user(); as usuario) {
      <mat-toolbar class="barra">
        <a routerLink="/tickets" class="marca" aria-label="Mesa de ayuda, ir a la lista de tickets">
          <mat-icon aria-hidden="true">support_agent</mat-icon>
          <span>Mesa de ayuda</span>
        </a>
        <nav class="enlaces" aria-label="Principal">
          <a mat-button routerLink="/tickets" routerLinkActive="activo" [routerLinkActiveOptions]="{ exact: true }">Tickets</a>
          <a mat-button routerLink="/tickets/nuevo" routerLinkActive="activo">Nuevo ticket</a>
          @if (auth.isAdmin()) {
            <a mat-button routerLink="/metricas" routerLinkActive="activo">Métricas</a>
            <a mat-button routerLink="/usuarios" routerLinkActive="activo">Usuarios</a>
          }
        </nav>
        <span class="espacio"></span>
        <button mat-button [matMenuTriggerFor]="menu" class="usuario" aria-label="Menú de la cuenta">
          <mat-icon aria-hidden="true">account_circle</mat-icon>
          <span class="nombre">{{ usuario.name }}</span>
        </button>
        <mat-menu #menu="matMenu">
          <div class="datos-usuario" tabindex="-1">
            <strong>{{ usuario.name }}</strong>
            <span>{{ rol[usuario.role] }}</span>
            <span class="correo">{{ usuario.email }}</span>
          </div>
          <button mat-menu-item (click)="auth.logout()">
            <mat-icon aria-hidden="true">logout</mat-icon>
            <span>Cerrar sesión</span>
          </button>
        </mat-menu>
      </mat-toolbar>
    }
    <main id="contenido" tabindex="-1">
      <router-outlet />
    </main>
  `,
  styles: `
    .saltar {
      position: absolute;
      left: -999px;
      top: 8px;
      z-index: 10;
      padding: 8px 12px;
      background: var(--mat-sys-primary);
      color: var(--mat-sys-on-primary);
      border-radius: 8px;
    }
    .saltar:focus {
      left: 8px;
    }
    .barra {
      position: sticky;
      top: 0;
      z-index: 5;
      gap: 8px;
      background: var(--mat-sys-surface-container);
      color: var(--mat-sys-on-surface);
    }
    .marca {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      margin-right: 16px;
      font: var(--mat-sys-title-medium);
      color: inherit;
      text-decoration: none;
    }
    .enlaces {
      display: flex;
      flex: 0 1 auto;
      gap: 4px;
      min-width: 0;
      /* En pantallas angostas los enlaces no caben todos: se desplazan dentro de la barra en vez de ensanchar la página. */
      overflow-x: auto;
      scrollbar-width: none;
    }
    .enlaces a {
      flex-shrink: 0;
    }
    .activo {
      background: var(--mat-sys-secondary-container);
    }
    .espacio {
      flex: 1;
    }
    .datos-usuario {
      display: flex;
      flex-direction: column;
      padding: 8px 16px 12px;
      font: var(--mat-sys-body-medium);
    }
    .correo {
      color: var(--mat-sys-on-surface-variant);
    }
    main {
      outline: none;
    }
    @media (max-width: 640px) {
      .nombre {
        display: none;
      }
      .marca span {
        display: none;
      }
      .marca {
        margin-right: 0;
      }
    }
  `,
})
export class App {
  protected readonly auth = inject(AuthService);
  protected readonly rol = ETIQUETA_ROL;
}
