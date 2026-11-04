/**
 * Base de las rutas de la API. En desarrollo `ng serve` redirige /api a http://localhost:3000 (proxy.conf.json);
 * en producción el hosting reescribe /api hacia el servidor de la API, así no hay CORS que configurar.
 */
export const API_URL = '/api';

/** Cuentas ficticias de la demo (las crea el seed de la API). Solo sirven para entrar con un clic. */
export const CUENTAS_DEMO = [
  { etiqueta: 'Solicitante', correo: 'solicitante1@demo.mesa-ayuda.test', descripcion: 'Crea y sigue sus tickets' },
  { etiqueta: 'Agente', correo: 'agente1@demo.mesa-ayuda.test', descripcion: 'Atiende tickets' },
  { etiqueta: 'Administrador', correo: 'admin@demo.mesa-ayuda.test', descripcion: 'Ve todo' },
] as const;

export const CLAVE_DEMO = 'Demo-2026!';
