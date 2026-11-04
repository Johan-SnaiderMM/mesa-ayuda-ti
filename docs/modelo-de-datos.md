# Modelo de datos

Definido en `apps/api/prisma/schema.prisma`. Nombres en inglés; las tablas van en `snake_case`.

| Tabla | Qué guarda | Notas |
|---|---|---|
| `users` | Personas que usan el sistema | `role`: REQUESTER, AGENT o ADMIN. La contraseña se guarda con argon2 (`password_hash`). |
| `categories` | Tipos de problema (Hardware, Software, Red…) | `sla_hours_override` permite un SLA propio por categoría. |
| `tickets` | Solicitudes de soporte | `number` es correlativo (se muestra como `TKT-0001`); `status`, `priority`, `due_at` (límite del SLA), `resolved_at`, `closed_at`. |
| `comments` | Conversación del ticket | `internal = true` solo lo ven agentes y administradores. |
| `ticket_events` | Historial del ticket | Una fila por cada cambio de estado (`STATUS_CHANGE`, con `from_status`, `to_status` y la nota) o asignación (`ASSIGNMENT`, con el texto en `note`), y quién lo hizo. Alimenta la línea de tiempo. |

Índices: tickets por `status`, `assignee_id`, `requester_id` y `due_at`; comentarios y eventos por `(ticket_id, created_at)`.

La tabla de eventos se llamaba `ticket_status_changes` en el sprint 1. En el sprint 2 pasó a registrar también las asignaciones, así que se renombró con una migración escrita a mano (`20261105100000_historial_de_eventos`) que conserva los datos existentes; `prisma migrate diff` confirma que el esquema y la base quedan sincronizados.

## Estados (probados en `domain/estados.spec.ts` y en `test/flujo.e2e-spec.ts`)

Transiciones válidas; cualquier otra responde **409**:

| Desde | Hacia |
|---|---|
| `OPEN` | `IN_PROGRESS` |
| `IN_PROGRESS` | `ON_HOLD`, `RESOLVED` |
| `ON_HOLD` | `IN_PROGRESS` |
| `RESOLVED` | `CLOSED`, `IN_PROGRESS` (reapertura) |
| `CLOSED` | — (final) |

Reglas de cada cambio:

- **Nota obligatoria** (400 si falta) al poner en espera, al resolver y al reabrir. Es opcional al empezar a atender, retomar y cerrar.
- **Responsable obligatorio** para cualquier estado distinto de `OPEN`. Si se empieza a atender sin responsable, el ticket queda asignado a quien lo hace.
- Al resolver y al cerrar se guardan `resolved_at` y `closed_at`. Al reabrir, `due_at` se vuelve a calcular desde ese momento.
- **Concurrencia:** el cambio se aplica con `UPDATE … WHERE status = <estado que se leyó>`. Si otra persona lo cambió antes, no se modifica nada y la API responde 409 («cambió de estado mientras lo editabas»).

Quién puede hacer cada cambio (403 si no):

| Cambio | Solicitante dueño | Agente | Administrador |
|---|---|---|---|
| Empezar a atender, poner en espera, retomar, resolver | no | solo si es suyo o nadie lo tiene | sí |
| Cerrar un ticket resuelto | sí | solo si es suyo | sí |
| Reabrir un ticket resuelto | sí | solo si es suyo | sí |

## Asignación

- El agente solo puede asignarse el ticket a sí mismo; el administrador, a cualquier agente o administrador **activo**.
- No se puede dejar sin responsable un ticket que ya está en curso (solo se quita si sigue `OPEN`) ni reasignar uno `CLOSED`.
- `GET /api/users/assignable` devuelve las personas elegibles (solo lo piden agentes y administradores).

## Comentarios

- El solicitante comenta en sus tickets, pero no puede marcarlos como internos.
- Agentes y administradores pueden marcar un comentario como interno; el solicitante no lo ve en ninguna respuesta de la API.
- Un ticket `CLOSED` ya no admite comentarios (409).

## SLA

Horas para resolver, por prioridad: CRITICAL 4 h, HIGH 8 h, MEDIUM 24 h, LOW 72 h. Si la categoría define `sla_hours_override`, ese valor manda. El detalle del ticket incluye `permissions` (qué transiciones, asignación y comentarios están permitidos para quien lo consulta), así que la web no repite las reglas: solo muestra lo que la API ya decidió.
