import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { map, Observable, tap } from 'rxjs';
import { API_URL } from './config';
import type { AuthUser, Session } from './models';

const CLAVE_SESION = 'mesa-ayuda.sesion';

function leerSesionGuardada(): Session | null {
  try {
    const crudo = localStorage.getItem(CLAVE_SESION);
    if (!crudo) return null;
    const sesion = JSON.parse(crudo) as Partial<Session>;
    return sesion.accessToken && sesion.user ? (sesion as Session) : null;
  } catch {
    return null; // almacenamiento bloqueado o dato dañado: se empieza sin sesión
  }
}

/** Sesión del usuario: el token y los datos viven en signals y se recuerdan en localStorage. */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly sesion = signal<Session | null>(leerSesionGuardada());

  readonly user = computed(() => this.sesion()?.user ?? null);
  readonly token = computed(() => this.sesion()?.accessToken ?? null);
  readonly isLoggedIn = computed(() => this.sesion() !== null);
  /** Agentes y administradores atienden tickets; los solicitantes solo los crean y siguen. */
  readonly isStaff = computed(() => this.user()?.role === 'AGENT' || this.user()?.role === 'ADMIN');
  /** Solo los administradores ven las métricas y gestionan las cuentas. */
  readonly isAdmin = computed(() => this.user()?.role === 'ADMIN');

  login(email: string, password: string): Observable<AuthUser> {
    return this.http.post<Session>(`${API_URL}/auth/login`, { email, password }).pipe(tap((s) => this.guardar(s)), map((s) => s.user));
  }

  register(name: string, email: string, password: string): Observable<AuthUser> {
    return this.http.post<Session>(`${API_URL}/auth/register`, { name, email, password }).pipe(tap((s) => this.guardar(s)), map((s) => s.user));
  }

  logout(volverA?: string): void {
    this.sesion.set(null);
    try {
      localStorage.removeItem(CLAVE_SESION);
    } catch {
      // sin almacenamiento: no hay nada que borrar
    }
    void this.router.navigate(['/login'], volverA ? { queryParams: { volverA } } : undefined);
  }

  private guardar(sesion: Session): void {
    this.sesion.set(sesion);
    try {
      localStorage.setItem(CLAVE_SESION, JSON.stringify(sesion));
    } catch {
      // sin almacenamiento: la sesión dura mientras no se recargue la página
    }
  }
}
