import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../common/auth-user.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { ListUsersQuery } from './dto/list-users.query.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { UsersService } from './users.service.js';

@ApiTags('Usuarios')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Roles('AGENT', 'ADMIN')
  @Get('assignable')
  @ApiOperation({ summary: 'Personas a las que se puede asignar un ticket (agentes y administradores activos)' })
  assignable() {
    return this.users.assignable();
  }

  @Roles('ADMIN')
  @Get()
  @ApiOperation({ summary: 'Lista las cuentas con filtros por texto, rol y estado, y con cuántos tickets tiene cada una (solo administradores)' })
  list(@Query() query: ListUsersQuery) {
    return this.users.list(query);
  }

  @Roles('ADMIN')
  @Post()
  @ApiOperation({ summary: 'Crea una cuenta eligiendo su rol (solo administradores)' })
  create(@Body() dto: CreateUserDto) {
    return this.users.create(dto);
  }

  @Roles('ADMIN')
  @Patch(':id')
  @ApiOperation({ summary: 'Cambia nombre, rol, estado o contraseña de una cuenta; 403 si es la propia o una de la demo, 409 si tiene tickets activos' })
  update(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateUserDto) {
    return this.users.update(actor, id, dto);
  }
}
