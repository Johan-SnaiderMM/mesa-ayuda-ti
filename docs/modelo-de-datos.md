# Modelo de datos

Definido en `apps/api/prisma/schema.prisma`. Nombres en inglés; las tablas van en `snake_case`.

| Tabla | Qué guarda | Notas |
|---|---|---|
| `users` | Personas que usan el sistema | `role`: REQUESTER, AGENT o ADMIN. La contraseña se guarda con argon2 (`password_hash`). |
| `categories` | Tipos de problema (Hardware, Software, Red…) | `sla_hours_override` permite un SLA propio por categoría. |
| `tickets` | Solicitudes de soporte | `number` es correlativo (se muestra como `TKT-0001`); `status`, `priority`, `due_at` (límite del SLA), `resolved_at`, `closed_at`. |
| `comments` | Conversación del ticket | `internal = true` solo lo ven agentes y administradores. |
| `ticket_status_changes` | Historial de estados | Alimenta la línea de tiempo: de qué estado a cuál, quién y cuándo. |

Índices: tickets por `status`, `assignee_id`, `requester_id` y `due_at`; comentarios e historial por `(ticket_id, created_at)`.

## Estados y SLA (reglas que se prueban en el sprint 2)

- Transiciones válidas: `OPEN → IN_PROGRESS`; `IN_PROGRESS → ON_HOLD | RESOLVED`; `ON_HOLD → IN_PROGRESS`; `RESOLVED → CLOSED | IN_PROGRESS` (reapertura). Cualquier otra es un error 409.
- SLA para resolver, por prioridad: CRITICAL 4 h, HIGH 8 h, MEDIUM 24 h, LOW 72 h (configurable).
