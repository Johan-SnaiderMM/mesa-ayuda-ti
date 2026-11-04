import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { CLAVE_DEMO, CUENTAS_DEMO } from '../../core/config';
import { mensajeDeError } from '../../core/tickets-api.service';

@Component({
  selector: 'app-login',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, MatCardModule, MatFormFieldModule, MatInputModule, MatButtonModule, MatIconModule, MatProgressBarModule],
  template: `
    <div class="centro">
      <mat-card class="tarjeta" appearance="outlined">
        <div class="encabezado">
          <mat-icon class="logo" aria-hidden="true">support_agent</mat-icon>
          <div>
            <h1>Mesa de ayuda TI</h1>
            <p>Inicia sesión para ver tus solicitudes</p>
          </div>
        </div>

        <mat-card-content>
          @if (cargando()) {
            <mat-progress-bar mode="indeterminate" aria-label="Iniciando sesión" />
          }
          <form [formGroup]="formulario" (ngSubmit)="entrar()" novalidate>
            <mat-form-field appearance="outline">
              <mat-label>Correo</mat-label>
              <input matInput type="email" formControlName="email" autocomplete="username" required />
              @if (formulario.controls.email.hasError('required')) {
                <mat-error>Escribe tu correo</mat-error>
              } @else if (formulario.controls.email.hasError('email')) {
                <mat-error>El correo no es válido</mat-error>
              }
            </mat-form-field>

            <mat-form-field appearance="outline">
              <mat-label>Contraseña</mat-label>
              <input matInput [type]="verClave() ? 'text' : 'password'" formControlName="password" autocomplete="current-password" required />
              <button mat-icon-button matSuffix type="button" (click)="verClave.set(!verClave())" [attr.aria-label]="verClave() ? 'Ocultar la contraseña' : 'Mostrar la contraseña'" [attr.aria-pressed]="verClave()">
                <mat-icon aria-hidden="true">{{ verClave() ? 'visibility_off' : 'visibility' }}</mat-icon>
              </button>
              @if (formulario.controls.password.hasError('required')) {
                <mat-error>Escribe tu contraseña</mat-error>
              }
            </mat-form-field>

            @if (error(); as mensaje) {
              <p class="error" role="alert">{{ mensaje }}</p>
            }

            <button mat-flat-button type="submit" [disabled]="cargando()">Entrar</button>
          </form>

          <p class="alterno">¿No tienes cuenta? <a routerLink="/registro">Créala aquí</a></p>
        </mat-card-content>
      </mat-card>

      <mat-card class="tarjeta demo" appearance="outlined">
        <mat-card-header>
          <mat-card-title>Probar con una cuenta de demostración</mat-card-title>
          <mat-card-subtitle>Datos 100 % ficticios</mat-card-subtitle>
        </mat-card-header>
        <mat-card-content>
          <div class="cuentas">
            @for (cuenta of cuentasDemo; track cuenta.correo) {
              <button mat-stroked-button type="button" [disabled]="cargando()" (click)="entrarComo(cuenta.correo)">
                <span class="cuenta-nombre">Entrar como {{ cuenta.etiqueta.toLowerCase() }}</span>
                <span class="cuenta-detalle">{{ cuenta.descripcion }}</span>
              </button>
            }
          </div>
        </mat-card-content>
      </mat-card>
      <p class="aviso">La API gratuita puede tardar hasta un minuto en despertar la primera vez.</p>
    </div>
  `,
  styles: `
    .centro {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 16px;
      padding: 32px 16px;
    }
    .tarjeta {
      width: 100%;
      max-width: 420px;
    }
    .encabezado {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 16px 16px 0;
    }
    .encabezado h1 {
      margin: 0;
      font: var(--mat-sys-title-large);
    }
    .encabezado p {
      margin: 0;
      font: var(--mat-sys-body-medium);
      color: var(--mat-sys-on-surface-variant);
    }
    .logo {
      flex: none;
      font-size: 40px;
      width: 40px;
      height: 40px;
      color: var(--mat-sys-primary);
    }
    form {
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding-top: 16px;
    }
    .error {
      margin: 0 0 8px;
      color: var(--mat-sys-error);
    }
    .alterno {
      margin: 16px 0 0;
      text-align: center;
    }
    .cuentas {
      display: grid;
      gap: 8px;
      padding-top: 12px;
    }
    .cuentas button {
      height: auto;
      padding: 10px 16px;
      justify-content: flex-start;
    }
    .cuentas ::ng-deep .mdc-button__label {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      text-align: left;
    }
    .cuenta-detalle {
      font: var(--mat-sys-body-small);
      color: var(--mat-sys-on-surface-variant);
    }
    .aviso {
      max-width: 420px;
      margin: 0;
      text-align: center;
      font: var(--mat-sys-body-small);
      color: var(--mat-sys-on-surface-variant);
    }
  `,
})
export class LoginPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder).nonNullable;

  /** Ruta a la que volver después de entrar (viene en ?volverA=…). */
  readonly volverA = input<string>();

  protected readonly cuentasDemo = CUENTAS_DEMO;
  protected readonly cargando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly verClave = signal(false);

  protected readonly formulario = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
  });

  protected entrar(): void {
    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }
    const { email, password } = this.formulario.getRawValue();
    this.iniciar(email.trim(), password);
  }

  protected entrarComo(correo: string): void {
    this.iniciar(correo, CLAVE_DEMO);
  }

  private iniciar(email: string, password: string): void {
    this.cargando.set(true);
    this.error.set(null);
    this.auth.login(email, password).subscribe({
      next: () => void this.router.navigateByUrl(this.destino()),
      error: (e: unknown) => {
        this.cargando.set(false);
        this.error.set(mensajeDeError(e, 'No se pudo iniciar sesión.'));
      },
    });
  }

  /** Solo se acepta volver a rutas internas de la app (empiezan con una sola «/»), nunca a otro sitio. */
  private destino(): string {
    const ruta = this.volverA();
    return ruta && ruta.startsWith('/') && !ruta.startsWith('//') ? ruta : '/tickets';
  }
}
