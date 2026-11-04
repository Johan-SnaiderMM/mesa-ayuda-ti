import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, FormControl, ReactiveFormsModule, type ValidatorFn, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { ETIQUETA_ROL } from '../../core/labels';
import type { Role, UserAccount } from '../../core/models';
import { mensajeDeError } from '../../core/tickets-api.service';
import { UsersApi } from '../../core/users-api.service';

export const ROLES: readonly Role[] = ['REQUESTER', 'AGENT', 'ADMIN'];

/** Un correo pegado suele traer un espacio al final: se valida sin él (y se manda ya recortado). */
const correoSinEspacios: ValidatorFn = (control) => Validators.email(new FormControl(String(control.value ?? '').trim()));

/** Alta de una cuenta: aquí el administrador sí elige el rol. Si la API la rechaza (por ejemplo, correo repetido), el motivo se muestra en el mismo cuadro. */
@Component({
  selector: 'app-nueva-cuenta-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatButtonModule],
  template: `
    <h2 mat-dialog-title>Nueva cuenta</h2>
    <form [formGroup]="formulario" (ngSubmit)="crear()" novalidate>
      <mat-dialog-content class="campos">
        <mat-form-field appearance="outline">
          <mat-label>Nombre</mat-label>
          <input matInput formControlName="name" autocomplete="off" maxlength="80" cdkFocusInitial />
          @if (formulario.controls.name.touched && formulario.controls.name.invalid) {
            <mat-error>Escribe el nombre (mínimo 2 letras)</mat-error>
          }
        </mat-form-field>

        <mat-form-field appearance="outline">
          <mat-label>Correo</mat-label>
          <input matInput type="email" formControlName="email" autocomplete="off" />
          @if (formulario.controls.email.touched && formulario.controls.email.invalid) {
            <mat-error>Escribe un correo válido</mat-error>
          }
        </mat-form-field>

        <mat-form-field appearance="outline">
          <mat-label>Rol</mat-label>
          <mat-select formControlName="role">
            @for (rol of roles; track rol) {
              <mat-option [value]="rol">{{ etiquetaRol[rol] }}</mat-option>
            }
          </mat-select>
        </mat-form-field>

        <mat-form-field appearance="outline">
          <mat-label>Contraseña inicial</mat-label>
          <input matInput type="password" formControlName="password" autocomplete="new-password" maxlength="100" />
          <mat-hint>Mínimo 8 caracteres. Se la entregas tú a la persona.</mat-hint>
          @if (formulario.controls.password.touched && formulario.controls.password.invalid) {
            <mat-error>Mínimo 8 caracteres</mat-error>
          }
        </mat-form-field>

        @if (error(); as mensaje) {
          <p class="error" role="alert">{{ mensaje }}</p>
        }
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancelar</button>
        <button mat-flat-button type="submit" [disabled]="enviando()">Crear cuenta</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .campos {
      display: grid;
      gap: 8px;
      min-width: min(420px, 80vw);
      padding-top: 8px !important;
    }
    .error {
      margin: 0;
      padding: 8px 12px;
      border-radius: 8px;
      background: var(--mat-sys-error-container);
      color: var(--mat-sys-on-error-container);
    }
  `,
})
export class NuevaCuentaDialog {
  private readonly api = inject(UsersApi);
  private readonly ref = inject<MatDialogRef<NuevaCuentaDialog, UserAccount>>(MatDialogRef);
  protected readonly roles = ROLES;
  protected readonly etiquetaRol = ETIQUETA_ROL;
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly formulario = inject(FormBuilder).nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(80), Validators.pattern(/\S{2}/)]],
    email: ['', [Validators.required, correoSinEspacios]],
    role: ['REQUESTER' as Role, Validators.required],
    password: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(100)]],
  });

  protected crear(): void {
    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }
    this.enviando.set(true);
    this.error.set(null);
    const { name, email, role, password } = this.formulario.getRawValue();
    this.api.create({ name: name.trim(), email: email.trim(), role, password }).subscribe({
      next: (cuenta) => this.ref.close(cuenta),
      error: (e: unknown) => {
        this.enviando.set(false);
        this.error.set(mensajeDeError(e, 'No se pudo crear la cuenta.'));
      },
    });
  }
}

export interface ClaveDialogData {
  id: string;
  nombre: string;
}

/** Restablece la contraseña de otra persona (no hay correo de recuperación: el administrador la define y se la entrega). */
@Component({
  selector: 'app-clave-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatButtonModule],
  template: `
    <h2 mat-dialog-title>Nueva contraseña para {{ datos.nombre }}</h2>
    <form [formGroup]="formulario" (ngSubmit)="guardar()" novalidate>
      <mat-dialog-content class="campos">
        <mat-form-field appearance="outline">
          <mat-label>Contraseña nueva</mat-label>
          <input matInput type="password" formControlName="password" autocomplete="new-password" maxlength="100" cdkFocusInitial />
          <mat-hint>Mínimo 8 caracteres. La anterior deja de servir.</mat-hint>
          @if (formulario.controls.password.touched && formulario.controls.password.invalid) {
            <mat-error>Mínimo 8 caracteres</mat-error>
          }
        </mat-form-field>
        @if (error(); as mensaje) {
          <p class="error" role="alert">{{ mensaje }}</p>
        }
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancelar</button>
        <button mat-flat-button type="submit" [disabled]="enviando()">Cambiar contraseña</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .campos {
      display: grid;
      gap: 8px;
      min-width: min(420px, 80vw);
      padding-top: 8px !important;
    }
    .error {
      margin: 0;
      padding: 8px 12px;
      border-radius: 8px;
      background: var(--mat-sys-error-container);
      color: var(--mat-sys-on-error-container);
    }
  `,
})
export class ClaveDialog {
  protected readonly datos = inject<ClaveDialogData>(MAT_DIALOG_DATA);
  private readonly api = inject(UsersApi);
  private readonly ref = inject<MatDialogRef<ClaveDialog, boolean>>(MatDialogRef);
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly formulario = inject(FormBuilder).nonNullable.group({ password: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(100)]] });

  protected guardar(): void {
    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }
    this.enviando.set(true);
    this.error.set(null);
    this.api.update(this.datos.id, { password: this.formulario.controls.password.value }).subscribe({
      next: () => this.ref.close(true),
      error: (e: unknown) => {
        this.enviando.set(false);
        this.error.set(mensajeDeError(e, 'No se pudo cambiar la contraseña.'));
      },
    });
  }
}
