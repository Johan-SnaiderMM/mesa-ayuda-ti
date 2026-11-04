-- El historial deja de ser solo de estados: ahora también registra las asignaciones.
-- Se renombra la tabla (sin perder datos) en vez de borrarla y crearla de nuevo.

CREATE TYPE "EventType" AS ENUM ('STATUS_CHANGE', 'ASSIGNMENT');

ALTER TABLE "ticket_status_changes" RENAME TO "ticket_events";

ALTER TABLE "ticket_events" ADD COLUMN "type" "EventType" NOT NULL DEFAULT 'STATUS_CHANGE';

-- En una asignación no cambia el estado.
ALTER TABLE "ticket_events" ALTER COLUMN "to_status" DROP NOT NULL;

-- Nombres que Prisma espera tras el renombrado.
ALTER TABLE "ticket_events" RENAME CONSTRAINT "ticket_status_changes_pkey" TO "ticket_events_pkey";
ALTER TABLE "ticket_events" RENAME CONSTRAINT "ticket_status_changes_ticket_id_fkey" TO "ticket_events_ticket_id_fkey";
ALTER TABLE "ticket_events" RENAME CONSTRAINT "ticket_status_changes_changed_by_id_fkey" TO "ticket_events_changed_by_id_fkey";
ALTER INDEX "ticket_status_changes_ticket_id_created_at_idx" RENAME TO "ticket_events_ticket_id_created_at_idx";
