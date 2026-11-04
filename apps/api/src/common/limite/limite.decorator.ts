import { SetMetadata } from '@nestjs/common';

export const LIMITE_KEY = 'limite';

export interface ReglaDeLimite {
  maximo: number;
  ventanaMs: number;
}

/** Límite propio para una ruta (más estricto que el general): `@Limite(10, 3_600_000)` = 10 por hora y por IP. */
export const Limite = (maximo: number, ventanaMs: number) => SetMetadata<string, ReglaDeLimite>(LIMITE_KEY, { maximo, ventanaMs });
