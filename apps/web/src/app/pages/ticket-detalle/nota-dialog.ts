import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';

export interface NotaDialogData {
  titulo: string;
  pista: string;
  obligatoria: boolean;
  confirmar: string;
}

/** Cuadro que pide el motivo o la solución al cambiar el estado. Devuelve el texto (o '' si era opcional y no se escribió). */
@Component({
  selector: 'app-nota-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatButtonModule],
  template: `
    <h2 mat-dialog-title>{{ datos.titulo }}</h2>
    <form [formGroup]="formulario" (ngSubmit)="aceptar()" novalidate>
      <mat-dialog-content>
        <mat-form-field appearance="outline" class="ancho">
          <mat-label>{{ datos.obligatoria ? 'Nota (obligatoria)' : 'Nota (opcional)' }}</mat-label>
          <textarea matInput formControlName="nota" rows="4" maxlength="1000" cdkFocusInitial></textarea>
          <mat-hint>{{ datos.pista }}</mat-hint>
          @if (formulario.controls.nota.hasError('required')) {
            <mat-error>Escribe una nota para continuar</mat-error>
          }
        </mat-form-field>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancelar</button>
        <button mat-flat-button type="submit">{{ datos.confirmar }}</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .ancho {
      width: 100%;
      min-width: min(420px, 80vw);
    }
  `,
})
export class NotaDialog {
  protected readonly datos = inject<NotaDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<NotaDialog, string>>(MatDialogRef);
  protected readonly formulario = inject(FormBuilder).nonNullable.group({
    nota: ['', this.datos.obligatoria ? [Validators.required, Validators.pattern(/\S/)] : []],
  });

  protected aceptar(): void {
    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }
    this.ref.close(this.formulario.controls.nota.value.trim());
  }
}
