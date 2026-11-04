import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { API_URL } from './config';
import type { NewUser, Page, UserAccount, UserChanges, UserQuery } from './models';

/** Convierte el filtro en parámetros de URL, omitiendo lo que no está definido o está vacío (`active: false` sí se manda). */
export function aParametrosDeUsuarios(query: UserQuery): HttpParams {
  let params = new HttpParams();
  for (const [clave, valor] of Object.entries(query)) {
    if (valor === undefined || valor === null || valor === '') continue;
    params = params.set(clave, String(valor));
  }
  return params;
}

@Injectable({ providedIn: 'root' })
export class UsersApi {
  private readonly http = inject(HttpClient);

  list(query: UserQuery): Observable<Page<UserAccount>> {
    return this.http.get<Page<UserAccount>>(`${API_URL}/users`, { params: aParametrosDeUsuarios(query) });
  }

  create(usuario: NewUser): Observable<UserAccount> {
    return this.http.post<UserAccount>(`${API_URL}/users`, usuario);
  }

  update(id: string, cambios: UserChanges): Observable<UserAccount> {
    return this.http.patch<UserAccount>(`${API_URL}/users/${id}`, cambios);
  }
}
