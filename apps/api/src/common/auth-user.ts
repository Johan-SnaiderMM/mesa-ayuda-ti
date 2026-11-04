import type { Role } from '../generated/prisma/client.js';

/** Usuario autenticado que viaja en cada petición (lo pone el guard de JWT). */
export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
}
