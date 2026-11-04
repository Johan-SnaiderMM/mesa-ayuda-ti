import type { Prisma } from '../../generated/prisma/client.js';
import type { AuthUser } from '../../common/auth-user.js';

/**
 * Qué tickets puede ver cada rol (se usa como filtro `where` de Prisma):
 * - solicitante: solo los que él creó;
 * - agente: los asignados a él y los que todavía nadie atiende;
 * - administrador: todos.
 */
export function filtroDeVisibilidad(usuario: Pick<AuthUser, 'id' | 'role'>): Prisma.TicketWhereInput {
  switch (usuario.role) {
    case 'ADMIN':
      return {};
    case 'AGENT':
      return { OR: [{ assigneeId: usuario.id }, { assigneeId: null }] };
    case 'REQUESTER':
      return { requesterId: usuario.id };
  }
}

/** Los comentarios internos solo los ven agentes y administradores. */
export function puedeVerInternos(usuario: Pick<AuthUser, 'role'>): boolean {
  return usuario.role === 'AGENT' || usuario.role === 'ADMIN';
}
