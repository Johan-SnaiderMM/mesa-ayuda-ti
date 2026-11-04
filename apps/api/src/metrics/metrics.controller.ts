import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../common/decorators/roles.decorator.js';
import { MetricsQuery } from './dto/metrics.query.js';
import { MetricsService } from './metrics.service.js';

@ApiTags('Métricas')
@ApiBearerAuth()
@Controller('metrics')
export class MetricsController {
  constructor(private readonly metrics: MetricsService) {}

  @Roles('ADMIN')
  @Get()
  @ApiOperation({ summary: 'Panel de métricas: cumplimiento del SLA, tiempos de resolución y carga por agente (solo administradores)' })
  get(@Query() query: MetricsQuery) {
    return this.metrics.get(query.days);
  }
}
