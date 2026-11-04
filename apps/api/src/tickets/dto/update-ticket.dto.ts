import { PartialType } from '@nestjs/swagger';
import { CreateTicketDto } from './create-ticket.dto.js';

/** Todos los campos son opcionales; solo se cambia lo que se envía. */
export class UpdateTicketDto extends PartialType(CreateTicketDto) {}
