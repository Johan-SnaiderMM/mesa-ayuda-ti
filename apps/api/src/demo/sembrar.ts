/**
 * Datos de demostración 100 % ficticios: cuentas, categorías y tickets con historial.
 * Es idempotente (vacía las tablas de la mesa de ayuda y las vuelve a llenar) y reproducible: el relleno histórico
 * sale de una semilla fija, así que las proporciones son siempre las mismas (las fechas se cuentan hacia atrás desde «ahora»).
 */
import { randomUUID } from 'node:crypto';
import argon2 from 'argon2';
import type { EventType, Prisma, Priority, PrismaClient, Role, TicketStatus } from '../generated/prisma/client.js';
import { diaLocal } from '../metrics/domain/metricas.js';
import { SLA_HORAS } from '../tickets/domain/sla.js';

export const CLAVE_DEMO = 'Demo-2026!';
const HORA = 3_600_000;
const ZONA = 'America/Bogota';
/** Cuántos tickets históricos se generan además de los 10 fijos. */
const TICKETS_GENERADOS = 56;
const DIAS_DE_HISTORIAL = 28;

interface Cuenta {
  id: string;
  name: string;
}

interface Plan {
  titulo: string;
  descripcion: string;
  prioridad: Priority;
  categoria: string;
  solicitante: Cuenta;
  asignado: Cuenta | null;
  estado: TicketStatus;
  creado: Date;
  /** Horas que tardó en resolverse (solo si el estado es RESOLVED o CLOSED). */
  tardoHoras?: number;
  /** Horas entre resolverlo y cerrarlo (solo si el estado es CLOSED). */
  cerradoTrasHoras?: number;
  /** Cuánto después de crearlo se empezó a atender, en horas. */
  inicioHoras?: number;
  notaEspera?: string;
  notaResolucion?: string;
}

/** Generador de números pseudoaleatorios con semilla (mulberry32): el mismo número de semilla da siempre la misma secuencia. */
function aleatorio(semilla: number): () => number {
  let s = semilla;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TITULOS: Readonly<Record<string, readonly string[]>> = {
  Hardware: ['El mouse no responde', 'La pantalla parpadea', 'Teclado con teclas pegadas', 'El portátil se calienta y se apaga', 'Cambio de batería del portátil', 'Falla el cargador del equipo', 'El computador hace un ruido fuerte'],
  Software: ['No abre el programa de facturación', 'La actualización de Windows falla', 'Instalar Office en un equipo nuevo', 'Error al abrir una hoja de cálculo', 'La licencia del antivirus venció', 'El navegador se cierra solo', 'Instalar el programa de diseño'],
  Red: ['El wifi está muy lento en la sala de juntas', 'No puedo conectarme a la VPN', 'Cable de red dañado en el puesto 12', 'No llega la red a la bodega', 'Se cae el internet cada hora'],
  'Cuentas y accesos': ['Restablecer la contraseña del correo', 'Acceso a la carpeta compartida', 'Cuenta bloqueada tras varios intentos', 'Crear usuario para un practicante nuevo', 'Quitar el acceso de una persona que se retiró'],
  Impresoras: ['La impresora no tiene tóner', 'Papel atascado en la impresora', 'No encuentro la impresora en la red', 'Las impresiones salen con manchas', 'Configurar el escáner de la oficina'],
};
const FRASES = ['Ocurre desde hace un par de días y afecta mi trabajo diario.', 'Intenté reiniciar y no se solucionó.', 'Es urgente porque tengo una entrega hoy.', 'Pasa de forma intermitente, sobre todo por la tarde.', 'Antes funcionaba bien y no cambié nada.'];
const NOTAS_ESPERA = ['Esperando un repuesto del proveedor', 'Esperando respuesta de la persona que lo reportó', 'Pendiente de aprobación de compras'];
const NOTAS_RESOLUCION = ['Se reinició el servicio y quedó funcionando', 'Se reemplazó la pieza dañada', 'Se restableció el acceso y se verificó con la persona', 'Se reinstaló el programa y se probó', 'Se ajustó la configuración y se confirmó que funciona'];
const COMENTARIOS_PUBLICOS = ['Recibido, lo reviso y te cuento.', 'Ya lo estoy revisando, te aviso en cuanto tenga novedades.', 'Gracias por el reporte, empiezo ahora mismo.'];
const COMENTARIOS_INTERNOS = ['Nota interna: revisar la garantía del equipo antes de repararlo.', 'Nota interna: es el mismo caso que atendimos la semana pasada.', 'Nota interna: coordinar con el proveedor si no se resuelve hoy.'];

/** Los 10 tickets fijos (los de siempre en la demo), con la misma historia de antes. */
function ticketsFijos(ahora: Date, c: { cuentas: Record<'ana' | 'carlos' | 'diana' | 'laura' | 'mateo' | 'sofia', Cuenta> }): Plan[] {
  const { carlos, diana, laura, mateo, sofia } = c.cuentas;
  const hace = (horas: number) => new Date(ahora.getTime() - horas * HORA);
  return [
    { titulo: 'El computador no enciende', descripcion: 'Se fue la luz y desde entonces el equipo no prende.', prioridad: 'HIGH', categoria: 'Hardware', solicitante: laura, asignado: null, estado: 'OPEN', creado: hace(2) },
    { titulo: 'Sin internet en la oficina 2', descripcion: 'Ningún equipo de la oficina 2 navega; el wifi aparece conectado.', prioridad: 'CRITICAL', categoria: 'Red', solicitante: mateo, asignado: carlos, estado: 'IN_PROGRESS', creado: hace(3) },
    { titulo: 'No puedo entrar a mi correo', descripcion: 'Dice que mi contraseña es incorrecta aunque no la he cambiado.', prioridad: 'MEDIUM', categoria: 'Cuentas y accesos', solicitante: sofia, asignado: diana, estado: 'IN_PROGRESS', creado: hace(10) },
    { titulo: 'La impresora del segundo piso no imprime', descripcion: 'Atasca el papel y muestra una luz roja.', prioridad: 'LOW', categoria: 'Impresoras', solicitante: laura, asignado: null, estado: 'OPEN', creado: hace(30) },
    { titulo: 'Instalar Office en el equipo nuevo', descripcion: 'Necesito Word y Excel en el computador que me entregaron ayer.', prioridad: 'LOW', categoria: 'Software', solicitante: mateo, asignado: carlos, estado: 'RESOLVED', creado: hace(60), tardoHoras: SLA_HORAS.LOW - 1 },
    { titulo: 'Pantalla con rayas verticales', descripcion: 'Aparecen rayas al mover ventanas; pasó después de un golpe.', prioridad: 'MEDIUM', categoria: 'Hardware', solicitante: sofia, asignado: diana, estado: 'ON_HOLD', creado: hace(45) },
    { titulo: 'Acceso a la carpeta compartida de contabilidad', descripcion: 'Mi jefe pidió acceso de lectura a la carpeta de contabilidad.', prioridad: 'MEDIUM', categoria: 'Cuentas y accesos', solicitante: laura, asignado: carlos, estado: 'CLOSED', creado: hace(120), tardoHoras: SLA_HORAS.MEDIUM - 1, cerradoTrasHoras: 1 },
    { titulo: 'El sistema se congela al abrir el programa de inventario', descripcion: 'Se queda en blanco unos 30 segundos y luego responde.', prioridad: 'HIGH', categoria: 'Software', solicitante: mateo, asignado: null, estado: 'OPEN', creado: hace(6) },
    { titulo: 'Cambiar el teclado que tiene teclas pegadas', descripcion: 'La barra espaciadora y la letra E fallan.', prioridad: 'LOW', categoria: 'Hardware', solicitante: sofia, asignado: diana, estado: 'RESOLVED', creado: hace(90), tardoHoras: SLA_HORAS.LOW - 1 },
    { titulo: 'VPN no conecta desde casa', descripcion: "Dice 'tiempo de espera agotado' al conectar.", prioridad: 'HIGH', categoria: 'Red', solicitante: laura, asignado: carlos, estado: 'IN_PROGRESS', creado: hace(5) },
  ];
}

/** Relleno histórico: unas 4 semanas de tickets con sus resultados (la mayoría a tiempo, algunos tarde, algunos todavía abiertos). */
function ticketsHistoricos(ahora: Date, c: { personal: Cuenta[]; solicitantes: Cuenta[] }): Plan[] {
  const azar = aleatorio(20261104);
  const elegir = <T>(lista: readonly T[]): T => lista[Math.floor(azar() * lista.length)]!;
  const conPesos = <T>(opciones: readonly (readonly [T, number])[]): T => {
    let punto = azar() * opciones.reduce((suma, [, peso]) => suma + peso, 0);
    for (const [valor, peso] of opciones) if ((punto -= peso) < 0) return valor;
    return opciones[opciones.length - 1]![0];
  };

  // Medianoche de hoy en Bogotá (UTC-5) como instante, para poner cada ticket en horario de oficina local.
  const [anio, mes, dia] = diaLocal(ahora, ZONA).split('-').map(Number) as [number, number, number];
  const medianocheHoy = Date.UTC(anio, mes - 1, dia, 5);
  const categorias = Object.keys(TITULOS);

  return Array.from({ length: TICKETS_GENERADOS }, (): Plan => {
    let creado = new Date(medianocheHoy - Math.floor(azar() * DIAS_DE_HISTORIAL) * 24 * HORA + (8 * 60 + Math.floor(azar() * 10 * 60)) * 60_000);
    // Casi no hay tickets en fin de semana: se pasan al viernes.
    const diaSemana = new Date(creado.getTime() - 5 * HORA).getUTCDay();
    if ((diaSemana === 6 || diaSemana === 0) && azar() < 0.85) creado = new Date(creado.getTime() - (diaSemana === 6 ? 1 : 2) * 24 * HORA);
    if (creado.getTime() > ahora.getTime() - HORA) creado = new Date(creado.getTime() - 24 * HORA); // nada creado «en el futuro»

    const categoria = elegir(categorias);
    const prioridad = conPesos<Priority>([['LOW', 30], ['MEDIUM', 40], ['HIGH', 22], ['CRITICAL', 8]]);
    const edad = (ahora.getTime() - creado.getTime()) / HORA;
    const base = { titulo: elegir(TITULOS[categoria]!), descripcion: elegir(FRASES), prioridad, categoria, solicitante: elegir(c.solicitantes), creado };
    const responsable = conPesos<Cuenta>([[c.personal[0]!, 45], [c.personal[1]!, 45], [c.personal[2]!, 10]]);

    // Cuanto más viejo es el ticket, más probable que ya esté resuelto.
    const probabilidadDeResuelto = edad > 7 * 24 ? 0.97 : edad > 48 ? 0.8 : edad > 12 ? 0.55 : 0.2;
    if (azar() < probabilidadDeResuelto) {
      const aTiempo = azar() < 0.78;
      const tardoHoras = SLA_HORAS[prioridad] * (aTiempo ? 0.12 + azar() * 0.8 : 1.1 + azar() * 1.4);
      if (tardoHoras < edad - 0.5) {
        const resuelto = ahora.getTime() - (creado.getTime() + tardoHoras * HORA);
        const cerradoTrasHoras = 3 + azar() * 30;
        const seCerro = resuelto / HORA > cerradoTrasHoras + 0.1 && azar() < (resuelto / HORA > 72 ? 0.85 : 0.25);
        return {
          ...base,
          asignado: responsable,
          estado: seCerro ? 'CLOSED' : 'RESOLVED',
          tardoHoras,
          cerradoTrasHoras: seCerro ? cerradoTrasHoras : undefined,
          inicioHoras: Math.min(0.3 + azar() * 1.7, tardoHoras * 0.5),
          notaResolucion: elegir(NOTAS_RESOLUCION),
        };
      }
    }

    const estado = conPesos<TicketStatus>(edad < 24 ? [['OPEN', 50], ['IN_PROGRESS', 40], ['ON_HOLD', 10]] : [['OPEN', 15], ['IN_PROGRESS', 50], ['ON_HOLD', 35]]);
    return {
      ...base,
      asignado: estado === 'OPEN' ? null : responsable,
      estado,
      inicioHoras: Math.min(0.3 + azar() * 1.7, edad * 0.5),
      notaEspera: estado === 'ON_HOLD' ? elegir(NOTAS_ESPERA) : undefined,
    };
  });
}

/** Convierte cada plan en las filas de la base: el ticket, su historial (abierto, asignación, en progreso…) y sus comentarios. */
function armarFilas(planes: Plan[], admin: Cuenta, categorias: Map<string, number>) {
  const azar = aleatorio(7);
  const elegir = <T>(lista: readonly T[]): T => lista[Math.floor(azar() * lista.length)]!;
  const tickets: Prisma.TicketCreateManyInput[] = [];
  const eventos: Prisma.TicketEventCreateManyInput[] = [];
  const comentarios: Prisma.CommentCreateManyInput[] = [];
  const evento = (ticketId: string, e: { type?: EventType; from?: TicketStatus; to?: TicketStatus; note?: string; por: Cuenta; cuando: Date }) =>
    eventos.push({ ticketId, type: e.type ?? 'STATUS_CHANGE', fromStatus: e.from ?? null, toStatus: e.to ?? null, note: e.note ?? null, changedById: e.por.id, createdAt: e.cuando });

  // De más antiguo a más reciente: así el número del ticket (TKT-0001…) sigue el orden cronológico.
  for (const p of [...planes].sort((a, b) => a.creado.getTime() - b.creado.getTime())) {
    const id = randomUUID();
    const creado = p.creado.getTime();
    const resuelto = p.tardoHoras === undefined ? null : new Date(creado + p.tardoHoras * HORA);
    const cerrado = resuelto && p.cerradoTrasHoras !== undefined ? new Date(resuelto.getTime() + p.cerradoTrasHoras * HORA) : null;
    tickets.push({
      id,
      title: p.titulo,
      description: p.descripcion,
      priority: p.prioridad,
      status: p.estado,
      categoryId: categorias.get(p.categoria)!,
      requesterId: p.solicitante.id,
      assigneeId: p.asignado?.id ?? null,
      dueAt: new Date(creado + SLA_HORAS[p.prioridad] * HORA),
      createdAt: p.creado,
      resolvedAt: resuelto,
      closedAt: cerrado,
    });

    evento(id, { to: 'OPEN', por: p.solicitante, cuando: p.creado });
    if (!p.asignado) continue;

    const inicio = new Date(creado + (p.inicioHoras ?? 1) * HORA);
    evento(id, { type: 'ASSIGNMENT', note: `Asignado a ${p.asignado.name}`, por: admin, cuando: new Date(Math.min(creado + 0.5 * HORA, inicio.getTime())) });
    evento(id, { from: 'OPEN', to: 'IN_PROGRESS', por: p.asignado, cuando: inicio });
    if (p.estado === 'ON_HOLD') evento(id, { from: 'IN_PROGRESS', to: 'ON_HOLD', note: p.notaEspera ?? 'Esperando respuesta', por: p.asignado, cuando: new Date(inicio.getTime() + 2 * HORA) });
    if (resuelto) evento(id, { from: 'IN_PROGRESS', to: 'RESOLVED', note: p.notaResolucion ?? 'Se aplicó la solución y se verificó', por: p.asignado, cuando: resuelto });
    if (cerrado) evento(id, { from: 'RESOLVED', to: 'CLOSED', por: p.solicitante, cuando: cerrado });

    comentarios.push({ ticketId: id, authorId: p.asignado.id, body: elegir(COMENTARIOS_PUBLICOS), createdAt: new Date(inicio.getTime() + 0.1 * HORA) });
    if (azar() < 0.4) comentarios.push({ ticketId: id, authorId: p.asignado.id, body: elegir(COMENTARIOS_INTERNOS), internal: true, createdAt: new Date(inicio.getTime() + 0.5 * HORA) });
  }
  return { tickets, eventos, comentarios };
}

export interface ResultadoSemilla {
  usuarios: number;
  categorias: number;
  tickets: number;
}

/** Vacía las tablas de la mesa de ayuda y carga las cuentas, categorías y tickets de demostración. */
export async function sembrarDemo(prisma: PrismaClient, ahora: Date = new Date()): Promise<ResultadoSemilla> {
  const passwordHash = await argon2.hash(CLAVE_DEMO);
  // TRUNCATE (y no deleteMany) para que el contador de tickets vuelva a TKT-0001.
  await prisma.$executeRawUnsafe('TRUNCATE TABLE comments, ticket_events, tickets, categories, users RESTART IDENTITY CASCADE');

  const crear = (email: string, name: string, role: Role) => prisma.user.create({ data: { email, name, role, passwordHash }, select: { id: true, name: true } });
  const ana = await crear('admin@demo.mesa-ayuda.test', 'Ana Administradora', 'ADMIN');
  const carlos = await crear('agente1@demo.mesa-ayuda.test', 'Carlos Agente', 'AGENT');
  const diana = await crear('agente2@demo.mesa-ayuda.test', 'Diana Agente', 'AGENT');
  const laura = await crear('solicitante1@demo.mesa-ayuda.test', 'Laura Solicitante', 'REQUESTER');
  const mateo = await crear('solicitante2@demo.mesa-ayuda.test', 'Mateo Solicitante', 'REQUESTER');
  const sofia = await crear('solicitante3@demo.mesa-ayuda.test', 'Sofía Solicitante', 'REQUESTER');

  const categorias = new Map<string, number>();
  for (const nombre of Object.keys(TITULOS)) categorias.set(nombre, (await prisma.category.create({ data: { name: nombre }, select: { id: true } })).id);

  const planes = [...ticketsFijos(ahora, { cuentas: { ana, carlos, diana, laura, mateo, sofia } }), ...ticketsHistoricos(ahora, { personal: [carlos, diana, ana], solicitantes: [laura, mateo, sofia] })];
  const filas = armarFilas(planes, ana, categorias);
  await prisma.ticket.createMany({ data: filas.tickets });
  await prisma.ticketEvent.createMany({ data: filas.eventos });
  await prisma.comment.createMany({ data: filas.comentarios });

  return { usuarios: 6, categorias: categorias.size, tickets: filas.tickets.length };
}
