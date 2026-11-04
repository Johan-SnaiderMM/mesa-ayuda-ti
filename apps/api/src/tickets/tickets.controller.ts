import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../common/auth-user.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { CreateTicketDto } from './dto/create-ticket.dto.js';
import { ListTicketsQuery } from './dto/list-tickets.query.js';
import { UpdateTicketDto } from './dto/update-ticket.dto.js';
import { TicketsService } from './tickets.service.js';

@ApiTags('Tickets')
@ApiBearerAuth()
@Controller('tickets')
export class TicketsController {
  constructor(private readonly tickets: TicketsService) {}

  @Post()
  @ApiOperation({ summary: 'Crea un ticket; el plazo (SLA) se calcula según la prioridad' })
  create(@CurrentUser() usuario: AuthUser, @Body() dto: CreateTicketDto) {
    return this.tickets.create(usuario, dto);
  }

  @Get()
  @ApiOperation({ summary: 'Lista los tickets que el usuario puede ver, con filtros, búsqueda y paginación' })
  list(@CurrentUser() usuario: AuthUser, @Query() query: ListTicketsQuery) {
    return this.tickets.list(usuario, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle del ticket con comentarios e historial de estados' })
  get(@CurrentUser() usuario: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.tickets.get(usuario, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edita un ticket (el solicitante solo título y descripción, y solo mientras esté abierto)' })
  update(@CurrentUser() usuario: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTicketDto) {
    return this.tickets.update(usuario, id, dto);
  }
}
