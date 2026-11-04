export interface ResultadoDeLimite {
  permitido: boolean;
  /** Segundos que faltan para que se renueve la ventana (solo si no se permitió). */
  reintentarEnSegundos: number;
}

/**
 * Límite de peticiones por ventana fija: se permiten `maximo` por clave cada `ventanaMs`; al vencer la ventana, el contador vuelve a cero.
 * Vive en la memoria de cada instancia de la API (sin base de datos ni Redis): frena abusos obvios, no es un límite exacto entre instancias.
 */
export class LimitadorDeVentana {
  private readonly cubetas = new Map<string, { vence: number; cuenta: number }>();
  private ultimaLimpieza = 0;

  consumir(clave: string, maximo: number, ventanaMs: number, ahora: number = Date.now()): ResultadoDeLimite {
    this.limpiar(ahora);
    let cubeta = this.cubetas.get(clave);
    if (!cubeta || cubeta.vence <= ahora) {
      cubeta = { vence: ahora + ventanaMs, cuenta: 0 };
      this.cubetas.set(clave, cubeta);
    }
    cubeta.cuenta += 1;
    if (cubeta.cuenta <= maximo) return { permitido: true, reintentarEnSegundos: 0 };
    return { permitido: false, reintentarEnSegundos: Math.max(1, Math.ceil((cubeta.vence - ahora) / 1000)) };
  }

  /** Cuántas claves se están vigilando (para comprobar que no crece sin límite). */
  get tamano(): number {
    return this.cubetas.size;
  }

  /** Como mucho una vez por minuto, borra las ventanas vencidas para que la memoria no crezca con cada IP nueva. */
  private limpiar(ahora: number): void {
    if (ahora - this.ultimaLimpieza < 60_000) return;
    this.ultimaLimpieza = ahora;
    for (const [clave, cubeta] of this.cubetas) if (cubeta.vence <= ahora) this.cubetas.delete(clave);
  }
}
