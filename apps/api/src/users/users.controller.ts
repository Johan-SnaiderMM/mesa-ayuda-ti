import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../common/decorators/roles.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';

@ApiTags('Usuarios')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly prisma: PrismaService) {}

  @Roles('AGENT', 'ADMIN')
  @Get('assignable')
  @ApiOperation({ summary: 'Personas a las que se puede asignar un ticket (agentes y administradores activos)' })
  assignable() {
    return this.prisma.user.findMany({
      where: { active: true, role: { in: ['AGENT', 'ADMIN'] } },
      select: { id: true, name: true, role: true },
      orderBy: { name: 'asc' },
    });
  }
}
