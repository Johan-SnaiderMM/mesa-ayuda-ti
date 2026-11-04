/** Variables de entorno que la API necesita. Si falta alguna, la API no arranca y dice cuál. */
export interface Env {
  DATABASE_URL: string;
  JWT_SECRET: string;
  JWT_EXPIRES_IN: string;
  PORT: number;
  CORS_ORIGIN: string;
}

export function validateEnv(config: Record<string, unknown>): Env {
  const errores: string[] = [];
  const texto = (nombre: string, opciones: { min?: number; porDefecto?: string } = {}): string => {
    const crudo = config[nombre];
    const valor = (typeof crudo === 'string' ? crudo : typeof crudo === 'number' ? String(crudo) : (opciones.porDefecto ?? '')).trim();
    if (!valor) errores.push(`${nombre} es obligatoria`);
    else if (opciones.min && valor.length < opciones.min) errores.push(`${nombre} debe tener al menos ${opciones.min} caracteres`);
    return valor;
  };

  const env: Env = {
    DATABASE_URL: texto('DATABASE_URL'),
    JWT_SECRET: texto('JWT_SECRET', { min: 32 }),
    JWT_EXPIRES_IN: texto('JWT_EXPIRES_IN', { porDefecto: '8h' }),
    PORT: Number(config['PORT'] ?? 3000),
    CORS_ORIGIN: texto('CORS_ORIGIN', { porDefecto: 'http://localhost:4200' }),
  };
  if (!Number.isInteger(env.PORT) || env.PORT <= 0) errores.push('PORT debe ser un número entero positivo');
  if (errores.length > 0) throw new Error(`Configuración inválida:\n- ${errores.join('\n- ')}`);
  return env;
}
