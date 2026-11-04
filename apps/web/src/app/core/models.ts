export type Role = 'REQUESTER' | 'AGENT' | 'ADMIN';
export type TicketStatus = 'OPEN' | 'IN_PROGRESS' | 'ON_HOLD' | 'RESOLVED' | 'CLOSED';
export type Priority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
}

export interface Session {
  accessToken: string;
  user: AuthUser;
}

export interface Category {
  id: number;
  name: string;
}

export interface PersonRef {
  id: string;
  name: string;
}

export interface TicketSummary {
  id: string;
  number: number;
  code: string;
  title: string;
  status: TicketStatus;
  priority: Priority;
  /** Fecha límite para resolver (ISO). */
  dueAt: string;
  overdue: boolean;
  createdAt: string;
  updatedAt: string;
  category: Category;
  requester: PersonRef;
  assignee: PersonRef | null;
}

export interface TicketComment {
  id: string;
  body: string;
  internal: boolean;
  createdAt: string;
  author: PersonRef & { role: Role };
}

export type EventType = 'STATUS_CHANGE' | 'ASSIGNMENT';

/** Un renglón de la línea de tiempo: un cambio de estado o una asignación. */
export interface TicketEvent {
  id: string;
  type: EventType;
  fromStatus: TicketStatus | null;
  toStatus: TicketStatus | null;
  note: string | null;
  createdAt: string;
  changedBy: PersonRef;
}

/** Lo que el usuario actual puede hacer con este ticket (lo decide la API). */
export interface TicketPermissions {
  transitions: TicketStatus[];
  canAssign: boolean;
  canEdit: boolean;
  canComment: boolean;
  canCommentInternal: boolean;
}

export interface Assignable {
  id: string;
  name: string;
  role: Role;
}

export interface NewComment {
  body: string;
  internal: boolean;
}

export interface StatusChangeRequest {
  status: TicketStatus;
  note?: string;
}

export interface TicketDetail extends TicketSummary {
  description: string;
  resolvedAt: string | null;
  closedAt: string | null;
  comments: TicketComment[];
  history: TicketEvent[];
  permissions: TicketPermissions;
}

export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface Page<T> {
  data: T[];
  meta: PageMeta;
}

export type SortField = 'createdAt' | 'dueAt' | 'number' | 'priority';

/** Filtros de la lista de tickets (los mismos nombres que usa la API). */
export interface TicketQuery {
  page?: number;
  pageSize?: number;
  status?: TicketStatus;
  priority?: Priority;
  categoryId?: number;
  q?: string;
  assignedToMe?: boolean;
  overdue?: boolean;
  sort?: SortField;
  order?: 'asc' | 'desc';
}

export interface NewTicket {
  title: string;
  description: string;
  categoryId: number;
  priority: Priority;
}
