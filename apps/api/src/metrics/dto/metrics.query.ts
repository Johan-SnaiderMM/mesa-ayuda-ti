import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsOptional } from 'class-validator';

export const PERIODOS_EN_DIAS = [7, 14, 30, 90] as const;

export class MetricsQuery {
  @ApiPropertyOptional({ enum: PERIODOS_EN_DIAS, default: 30, description: 'Cuántos días atrás mirar, contando hoy' })
  @IsOptional()
  @Type(() => Number)
  @IsIn(PERIODOS_EN_DIAS, { message: 'El periodo debe ser de 7, 14, 30 o 90 días' })
  days: number = 30;
}
