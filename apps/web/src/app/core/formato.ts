const NBSP = ' ';
const decimal = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 });

/** 0,811 → «81 %». Sin datos, un guion. */
export function formatoPorcentaje(proporcion: number | null): string {
  return proporcion === null ? '—' : `${Math.round(proporcion * 100)}${NBSP}%`;
}

/** Horas legibles: menos de 1 → minutos («45 min»), hasta 48 → horas («28,4 h»), más → días («3,2 d»). */
export function formatoHoras(horas: number | null): string {
  if (horas === null) return '—';
  if (horas < 1) return `${Math.round(horas * 60)}${NBSP}min`;
  if (horas < 48) return `${decimal.format(horas)}${NBSP}h`;
  return `${decimal.format(horas / 24)}${NBSP}d`;
}

/**
 * Tope «redondo» del eje vertical para un máximo de conteos: el eje tiene tres marcas (0, mitad y tope) y la mitad
 * es siempre un entero limpio (4, 5, 10, 15, 20, 50, 100…), así el lector no tiene que adivinar valores intermedios.
 */
export function techoLimpio(maximo: number): number {
  const mitad = Math.max(2, Math.ceil(maximo / 2));
  if (mitad <= 10) return mitad * 2;
  if (mitad <= 50) return Math.ceil(mitad / 5) * 5 * 2;
  const potencia = 10 ** (String(mitad).length - 1);
  return Math.ceil(mitad / potencia) * potencia * 2;
}

/** AAAA-MM-DD → «mié, 4 nov». Se toma al mediodía UTC para que ninguna zona horaria lo corra de día. */
export function diaCorto(fecha: string): string {
  const texto = new Date(`${fecha}T12:00:00Z`).toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  return texto.replaceAll('.', '').replace(' de ', ' '); // el navegador escribe «mié, 4 de nov»: se acorta
}

/** AAAA-MM-DD → «04/11». */
export function diaMes(fecha: string): string {
  const [, mes, dia] = fecha.split('-');
  return `${dia}/${mes}`;
}
