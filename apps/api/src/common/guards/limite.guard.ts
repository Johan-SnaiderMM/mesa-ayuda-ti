import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { LIMITE_KEY, type ReglaDeLimite } from '../limite/limite.decorator.js';
import { LimitadorDeVentana } from '../limite/ventana.js';

/** Límite general: 120 peticiones por minuto, por IP y por ruta. */
const GENERAL: ReglaDeLimite = { maximo: 120, ventanaMs: 60_000 };

/** Guard global: frena el exceso de peticiones por IP (429 con «Retry-After»); las rutas con @Limite(...) tienen su propia regla. */
@Injectable()
export class LimiteGuard implements CanActivate {
  private readonly limitador = new LimitadorDeVentana();
  /** En las pruebas automáticas no se limita nada (una prueba hace cientos de peticiones desde la misma IP). */
  omitir = process.env['NODE_ENV'] === 'test';

  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    if (this.omitir) return true;
    const regla = this.reflector.getAllAndOverride<ReglaDeLimite | undefined>(LIMITE_KEY, [context.getHandler(), context.getClass()]) ?? GENERAL;
    const http = context.switchToHttp();
    const peticion = http.getRequest<{ ip?: string }>();
    const clave = `${peticion.ip ?? 'desconocida'}|${context.getClass().name}.${context.getHandler().name}`;

    const resultado = this.limitador.consumir(clave, regla.maximo, regla.ventanaMs);
    if (resultado.permitido) return true;
    http.getResponse<{ setHeader(nombre: string, valor: string): void }>().setHeader('Retry-After', String(resultado.reintentarEnSegundos));
    throw new HttpException('Demasiadas peticiones: espera un momento e inténtalo de nuevo', HttpStatus.TOO_MANY_REQUESTS);
  }
}
