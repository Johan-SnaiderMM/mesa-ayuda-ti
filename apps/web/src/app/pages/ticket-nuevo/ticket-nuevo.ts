import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';
import { ETIQUETA_PRIORIDAD, PRIORIDADES, SLA_HORAS } from '../../core/labels';
import type { Category, Priority } from '../../core/models';
import { mensajeDeError, TicketsApi } from '../../core/tickets-api.service';

@Component({
  selector: 'app-ticket-nuevo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, MatFormFieldModule, MatInputModule, MatSelectModule, MatButtonModule, MatProgressBarModule],
  template: `
    <section class="pagina estrecha">
      <a routerLink="/tickets" class="volver">← Volver a los tickets</a>
      <h1>Nuevo ticket</h1>
      <p class="intro">Cuéntanos qué pasa. Mientras más claro, más rápido lo resolvemos.</p>

      @if (errorCategorias()) {
        <div class="aviso-error" role="alert">No se pudieron cargar las categorías. Recarga la página para intentarlo de nuevo.</div>
      }
      @if (enviando()) {
        <mat-progress-bar mode="indeterminate" aria-label="Creando el ticket" />
      }

      <form [formGroup]="formulario" (ngSubmit)="crear()" novalidate>
        <mat-form-field appearance="outline">
          <mat-label>Título</mat-label>
          <input matInput formControlName="title" maxlength="120" required placeholder="Ej.: No puedo imprimir desde el segundo piso" />
          <mat-hint align="end">{{ formulario.controls.title.value.length }}/120</mat-hint>
          @if (formulario.controls.title.hasError('required') || formulario.controls.title.hasError('minlength')) {
            <mat-error>El título debe tener al menos 5 caracteres</mat-error>
          }
        </mat-form-field>

        <mat-form-field appearance="outline">
          <mat-label>Descripción</mat-label>
          <textarea matInput formControlName="description" rows="6" maxlength="4000" required placeholder="¿Qué ocurre? ¿Desde cuándo? ¿Qué intentaste?"></textarea>
          <mat-hint align="end">{{ formulario.controls.description.value.length }}/4000</mat-hint>
          @if (formulario.controls.description.hasError('required') || formulario.controls.description.hasError('minlength')) {
            <mat-error>Describe el problema con al menos 10 caracteres</mat-error>
          }
        </mat-form-field>

        <div class="fila">
          <mat-form-field appearance="outline">
            <mat-label>Categoría</mat-label>
            <mat-select formControlName="categoryId" required>
              @for (categoria of categorias(); track categoria.id) {
                <mat-option [value]="categoria.id">{{ categoria.name }}</mat-option>
              }
            </mat-select>
            @if (formulario.controls.categoryId.hasError('required')) {
              <mat-error>Elige una categoría</mat-error>
            }
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Prioridad</mat-label>
            <mat-select formControlName="priority" required>
              @for (prioridad of prioridades; track prioridad) {
                <mat-option [value]="prioridad">{{ etiquetas[prioridad] }}</mat-option>
              }
            </mat-select>
            <mat-hint>Se espera resolverlo en {{ horasDeSla() }} h</mat-hint>
          </mat-form-field>
        </div>

        @if (error(); as mensaje) {
          <p class="error" role="alert">{{ mensaje }}</p>
        }

        <div class="acciones">
          <a mat-button routerLink="/tickets">Cancelar</a>
          <button mat-flat-button type="submit" [disabled]="enviando()">Crear ticket</button>
        </div>
      </form>
    </section>
  `,
  styles: `
    .estrecha {
      max-width: 720px;
    }
    .volver {
      display: inline-block;
      margin-bottom: 8px;
    }
    h1 {
      margin: 0;
      font: var(--mat-sys-headline-medium);
    }
    .intro {
      margin: 4px 0 16px;
      color: var(--mat-sys-on-surface-variant);
    }
    form {
      display: flex;
      flex-direction: column;
      gap: 8px;
      margin-top: 16px;
    }
    .fila {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 16px;
    }
    .acciones {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
    }
    .error {
      margin: 0;
      color: var(--mat-sys-error);
    }
    .aviso-error {
      padding: 12px 16px;
      border-radius: 12px;
      background: var(--mat-sys-error-container);
      color: var(--mat-sys-on-error-container);
    }
    @media (max-width: 600px) {
      .fila {
        grid-template-columns: 1fr;
        gap: 0;
      }
    }
  `,
})
export class TicketNuevoPage {
  private readonly api = inject(TicketsApi);
  private readonly router = inject(Router);
  private readonly avisos = inject(MatSnackBar);
  private readonly fb = inject(FormBuilder).nonNullable;

  protected readonly prioridades = PRIORIDADES;
  protected readonly etiquetas = ETIQUETA_PRIORIDAD;
  protected readonly errorCategorias = signal(false);
  protected readonly categorias = toSignal(
    this.api.categories().pipe(
      catchError(() => {
        this.errorCategorias.set(true);
        return of<Category[]>([]);
      }),
    ),
    { initialValue: [] as Category[] },
  );

  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly formulario = this.fb.group({
    title: ['', [Validators.required, Validators.minLength(5), Validators.maxLength(120)]],
    description: ['', [Validators.required, Validators.minLength(10), Validators.maxLength(4000)]],
    categoryId: [null as number | null, [Validators.required]],
    priority: ['MEDIUM' as Priority, [Validators.required]],
  });

  private readonly prioridadElegida = toSignal(this.formulario.controls.priority.valueChanges, { initialValue: this.formulario.controls.priority.value });
  protected readonly horasDeSla = computed(() => SLA_HORAS[this.prioridadElegida()]);

  protected crear(): void {
    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }
    const { title, description, categoryId, priority } = this.formulario.getRawValue();
    this.enviando.set(true);
    this.error.set(null);
    this.api.create({ title: title.trim(), description: description.trim(), categoryId: categoryId!, priority }).subscribe({
      next: (ticket) => {
        this.avisos.open(`Ticket ${ticket.code} creado`, 'Cerrar', { duration: 5000 });
        void this.router.navigate(['/tickets', ticket.id]);
      },
      error: (e: unknown) => {
        this.enviando.set(false);
        this.error.set(mensajeDeError(e, 'No se pudo crear el ticket.'));
      },
    });
  }
}
