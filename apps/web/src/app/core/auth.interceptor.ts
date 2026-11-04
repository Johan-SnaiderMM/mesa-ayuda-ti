import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { AuthService } from './auth.service';
import { API_URL } from './config';

const RUTAS_PUBLICAS = [`${API_URL}/auth/login`, `${API_URL}/auth/register`];

/**
 * Agrega el token a las peticiones a la API. Si la API responde 401 (token vencido o cuenta desactivada),
 * cierra la sesión y manda al inicio de sesión recordando a dónde iba.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const esApi = req.url.startsWith(API_URL);
  const token = auth.token();
  const peticion = esApi && token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;

  return next(peticion).pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse && error.status === 401 && esApi && !RUTAS_PUBLICAS.includes(req.url) && auth.isLoggedIn()) {
        auth.logout(router.url);
      }
      return throwError(() => error);
    }),
  );
};
