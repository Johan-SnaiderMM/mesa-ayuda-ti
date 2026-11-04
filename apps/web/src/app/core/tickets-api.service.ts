import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { API_URL } from './config';
import type { Assignable, Category, NewComment, NewTicket, Page, StatusChangeRequest, TicketComment, TicketDetail, TicketQuery, TicketSummary } from './models';

/** Convierte el filtro en parámetros de URL, omitiendo lo que no está definido o está vacío. */
export function aParametros(query: TicketQuery): HttpParams {
  let params = new HttpParams();
  for (const [clave, valor] of Object.entries(query)) {
    if (valor === undefined || valor === null || valor === '' || valor === false) continue;
    params = params.set(clave, String(valor));
  }
  return params;
}

@Injectable({ providedIn: 'root' })
export class TicketsApi {
  private readonly http = inject(HttpClient);

  list(query: TicketQuery): Observable<Page<TicketSummary>> {
    return this.http.get<Page<TicketSummary>>(`${API_URL}/tickets`, { params: aParametros(query) });
  }

  get(id: string): Observable<TicketDetail> {
    return this.http.get<TicketDetail>(`${API_URL}/tickets/${id}`);
  }

  create(ticket: NewTicket): Observable<TicketSummary> {
    return this.http.post<TicketSummary>(`${API_URL}/tickets`, ticket);
  }

  changeStatus(id: string, cambio: StatusChangeRequest): Observable<TicketDetail> {
    return this.http.patch<TicketDetail>(`${API_URL}/tickets/${id}/status`, cambio);
  }

  /** `null` quita la asignación. */
  assign(id: string, assigneeId: string | null): Observable<TicketDetail> {
    return this.http.patch<TicketDetail>(`${API_URL}/tickets/${id}/assignee`, { assigneeId });
  }

  comment(id: string, comentario: NewComment): Observable<TicketComment> {
    return this.http.post<TicketComment>(`${API_URL}/tickets/${id}/comments`, comentario);
  }

  /** Personas a las que se puede asignar un ticket (solo lo puede pedir el personal). */
  assignable(): Observable<Assignable[]> {
    return this.http.get<Assignable[]>(`${API_URL}/users/assignable`);
  }

  categories(): Observable<Category[]> {
    return this.http.get<Category[]>(`${API_URL}/categories`);
  }
}

/** Mensaje legible a partir de un error HTTP de la API (que a veces trae una lista de mensajes). */
export function mensajeDeError(error: unknown, porDefecto = 'No se pudo completar la acción. Inténtalo de nuevo.'): string {
  const cuerpo = (error as { error?: { message?: string | string[] } } | null)?.error;
  const mensaje = cuerpo?.message;
  if (Array.isArray(mensaje)) return mensaje.join(' · ');
  if (typeof mensaje === 'string') return mensaje;
  if ((error as { status?: number } | null)?.status === 0) return 'No hay conexión con el servidor.';
  return porDefecto;
}
