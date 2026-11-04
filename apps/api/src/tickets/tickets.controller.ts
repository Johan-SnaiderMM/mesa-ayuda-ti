import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../common/auth-user.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { AssignDto } from './dto/assign.dto.js';
import { ChangeStatusDto } from './dto/change-status.dto.js';
import { CreateCommentDto } from './dto/create-comment.dto.js';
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
  @ApiOperation({ summary: 'Detalle con comentarios, historial y las acciones que el usuario puede hacer (permissions)' })
  get(@CurrentUser() usuario: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.tickets.get(usuario, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edita un ticket (el solicitante solo título y descripción, y solo mientras esté abierto)' })
  update(@CurrentUser() usuario: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTicketDto) {
    return this.tickets.update(usuario, id, dto);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Cambia el estado respetando la máquina de estados (409 si la transición no existe, 403 si no tienes permiso)' })
  changeStatus(@CurrentUser() usuario: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ChangeStatusDto) {
    return this.tickets.changeStatus(usuario, id, dto);
  }

  @Roles('AGENT', 'ADMIN')
  @Patch(':id/assignee')
  @ApiOperation({ summary: 'Asigna el ticket a un agente, o quita la asignación con null (solo personal de atención)' })
  assign(@CurrentUser() usuario: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AssignDto) {
    return this.tickets.assign(usuario, id, dto);
  }

  @Post(':id/comments')
  @HttpCode(201)
  @ApiOperation({ summary: 'Agrega un comentario; los internos solo los puede escribir y ver el personal' })
  comment(@CurrentUser() usuario: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateCommentDto) {
    return this.tickets.comment(usuario, id, dto);
  }
}
