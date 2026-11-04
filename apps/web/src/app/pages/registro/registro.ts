import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { mensajeDeError } from '../../core/tickets-api.service';

@Component({
  selector: 'app-registro',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, MatCardModule, MatFormFieldModule, MatInputModule, MatButtonModule, MatProgressBarModule],
  template: `
    <div class="centro">
      <mat-card class="tarjeta" appearance="outlined">
        <mat-card-header>
          <mat-card-title>Crear cuenta</mat-card-title>
          <mat-card-subtitle>Las cuentas nuevas son de solicitante</mat-card-subtitle>
        </mat-card-header>
        <mat-card-content>
          @if (cargando()) {
            <mat-progress-bar mode="indeterminate" aria-label="Creando la cuenta" />
          }
          <form [formGroup]="formulario" (ngSubmit)="crear()" novalidate>
            <mat-form-field appearance="outline">
              <mat-label>Nombre</mat-label>
              <input matInput formControlName="name" autocomplete="name" required />
              @if (formulario.controls.name.hasError('required') || formulario.controls.name.hasError('minlength')) {
                <mat-error>Escribe tu nombre (mínimo 2 caracteres)</mat-error>
              }
            </mat-form-field>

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
              <input matInput type="password" formControlName="password" autocomplete="new-password" required />
              <mat-hint>Mínimo 8 caracteres</mat-hint>
              @if (formulario.controls.password.hasError('required') || formulario.controls.password.hasError('minlength')) {
                <mat-error>La contraseña debe tener al menos 8 caracteres</mat-error>
              }
            </mat-form-field>

            @if (error(); as mensaje) {
              <p class="error" role="alert">{{ mensaje }}</p>
            }

            <button mat-flat-button type="submit" [disabled]="cargando()">Crear cuenta</button>
          </form>
          <p class="alterno">¿Ya tienes cuenta? <a routerLink="/login">Inicia sesión</a></p>
        </mat-card-content>
      </mat-card>
    </div>
  `,
  styles: `
    .centro {
      display: flex;
      justify-content: center;
      padding: 32px 16px;
    }
    .tarjeta {
      width: 100%;
      max-width: 420px;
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
  `,
})
export class RegistroPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder).nonNullable;

  protected readonly cargando = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly formulario = this.fb.group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(80)]],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(100)]],
  });

  protected crear(): void {
    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }
    const { name, email, password } = this.formulario.getRawValue();
    this.cargando.set(true);
    this.error.set(null);
    this.auth.register(name.trim(), email.trim(), password).subscribe({
      next: () => void this.router.navigateByUrl('/tickets'),
      error: (e: unknown) => {
        this.cargando.set(false);
        this.error.set(mensajeDeError(e, 'No se pudo crear la cuenta.'));
      },
    });
  }
}
