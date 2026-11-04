import type { Role } from '../../generated/prisma/client.js';

/** Todas las cuentas de la demo (las crea el seed) usan este dominio. */
export const DOMINIO_DEMO = '@demo.mesa-ayuda.test';

export const esCuentaDeDemostracion = (email: string): boolean => email.toLowerCase().endsWith(DOMINIO_DEMO);

interface Objetivo {
  id: string;
  email: string;
  role: Role;
  active: boolean;
}

export interface Cambios {
  name?: string;
  role?: Role;
  active?: boolean;
  password?: string;
}

export type ResultadoCambio = { ok: true } | { ok: false; motivo: 'demo' | 'a-si-mismo' };

/**
 * Quién puede cambiar qué cuenta, sin tocar la base de datos:
 * - en una demo pública las cuentas de demostración no se modifican (si no, cualquiera que entre como administrador
 *   cambiaría la clave o desactivaría las cuentas con las que entran los demás);
 * - nadie puede quitarse el rol ni desactivar su propia cuenta: así nunca se queda el sistema sin administrador.
 */
export function validarCambioDeCuenta(actor: { id: string }, objetivo: Objetivo, cambios: Cambios, opciones: { modoDemo: boolean }): ResultadoCambio {
  if (opciones.modoDemo && esCuentaDeDemostracion(objetivo.email)) return { ok: false, motivo: 'demo' };
  const cambiaRol = cambios.role !== undefined && cambios.role !== objetivo.role;
  const desactiva = cambios.active === false && objetivo.active;
  if (actor.id === objetivo.id && (cambiaRol || desactiva)) return { ok: false, motivo: 'a-si-mismo' };
  return { ok: true };
}

/** ¿Este cambio le quita a la persona la posibilidad de atender tickets? (deja de ser agente o administrador, o se desactiva) */
export function dejaDeAtender(objetivo: Pick<Objetivo, 'role' | 'active'>, cambios: Pick<Cambios, 'role' | 'active'>): boolean {
  if (objetivo.role === 'REQUESTER') return false;
  return cambios.role === 'REQUESTER' || (cambios.active === false && objetivo.active);
}
