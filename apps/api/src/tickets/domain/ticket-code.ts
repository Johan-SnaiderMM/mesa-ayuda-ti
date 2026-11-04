/** Código legible de un ticket: número 7 → «TKT-0007». Pasa de 4 dígitos sin problema (TKT-12345). */
export function formatearCodigo(numero: number): string {
  return `TKT-${String(numero).padStart(4, '0')}`;
}
