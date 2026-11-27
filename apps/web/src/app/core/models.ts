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

export type SortField = 'urgency' | 'createdAt' | 'dueAt' | 'number' | 'priority';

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

// ---- Métricas (solo administradores) ----

export interface MetricsSummary {
  active: number;
  overdue: number;
  unassigned: number;
  created: number;
  resolved: number;
  /** Proporción (0 a 1) de los resueltos que llegó a tiempo; `null` si no hubo resueltos. */
  slaCompliance: number | null;
  avgResolutionHours: number | null;
  medianResolutionHours: number | null;
}

export interface PriorityMetrics {
  priority: Priority;
  slaHours: number;
  created: number;
  resolved: number;
  active: number;
  overdue: number;
  avgResolutionHours: number | null;
  slaCompliance: number | null;
}

export interface AgentMetrics {
  id: string;
  name: string;
  active: number;
  overdue: number;
  resolved: number;
  avgResolutionHours: number | null;
  slaCompliance: number | null;
}

export interface DailyPoint {
  /** AAAA-MM-DD en la zona horaria de la organización. */
  date: string;
  created: number;
  resolved: number;
}

export interface Metrics {
  period: { days: number; from: string; to: string; timeZone: string };
  summary: MetricsSummary;
  byPriority: PriorityMetrics[];
  byAgent: AgentMetrics[];
  byCategory: { id: number; name: string; created: number }[];
  daily: DailyPoint[];
  byStatus: { status: TicketStatus; count: number }[];
}

// ---- Administración de usuarios (solo administradores) ----

export interface UserAccount {
  id: string;
  email: string;
  name: string;
  role: Role;
  active: boolean;
  createdAt: string;
  requestedTickets: number;
  /** Tickets sin resolver que tiene asignados. */
  assignedActive: number;
  /** Cuenta de demostración en una demo pública: no se puede modificar. */
  locked: boolean;
}

export interface UserQuery {
  page?: number;
  pageSize?: number;
  q?: string;
  role?: Role;
  active?: boolean;
}

export interface NewUser {
  email: string;
  name: string;
  role: Role;
  password: string;
}

export interface UserChanges {
  name?: string;
  role?: Role;
  active?: boolean;
  password?: string;
}
