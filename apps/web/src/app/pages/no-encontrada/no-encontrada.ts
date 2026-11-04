import { ChangeDetectionStrategy, Component } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-no-encontrada',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MatButtonModule],
  template: `
    <section class="pagina vacio">
      <h1>No encontramos esa página</h1>
      <p>Puede que el enlace esté mal escrito o que ya no exista.</p>
      <a mat-flat-button routerLink="/tickets">Ir a mis tickets</a>
    </section>
  `,
  styles: `
    .vacio {
      text-align: center;
      padding-top: 64px;
    }
  `,
})
export class NoEncontradaPage {}
