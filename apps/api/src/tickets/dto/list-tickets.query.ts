import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { aBooleano } from '../../common/transformaciones.js';
import { Priority, TicketStatus } from '../../generated/prisma/enums.js';

export const CAMPOS_DE_ORDEN = ['urgency', 'createdAt', 'dueAt', 'number', 'priority'] as const;
export type CampoDeOrden = (typeof CAMPOS_DE_ORDEN)[number];

export class ListTicketsQuery {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({ default: 10, minimum: 1, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  pageSize: number = 10;

  @ApiPropertyOptional({ enum: TicketStatus })
  @IsOptional()
  @IsEnum(TicketStatus)
  status?: TicketStatus;

  @ApiPropertyOptional({ enum: Priority })
  @IsOptional()
  @IsEnum(Priority)
  priority?: Priority;

  @ApiPropertyOptional({ description: 'Id de la categoría' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  categoryId?: number;

  @ApiPropertyOptional({ description: 'Texto a buscar en el título o la descripción, o un código como TKT-0007' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ description: 'Solo los asignados a mí (agentes y administradores)' })
  @IsOptional()
  @Transform(aBooleano)
  @IsBoolean()
  assignedToMe?: boolean;

  @ApiPropertyOptional({ description: 'Solo los vencidos (pasó su fecha límite y siguen sin resolverse)' })
  @IsOptional()
  @Transform(aBooleano)
  @IsBoolean()
  overdue?: boolean;

  @ApiPropertyOptional({
    enum: CAMPOS_DE_ORDEN,
    default: 'urgency',
    description:
      '«urgency» pone primero lo que más urgente es: pendientes antes que resueltos o cerrados, vencidos antes que a tiempo, luego mayor prioridad y plazo más cercano. Con «urgency», «desc» deja lo más urgente arriba.',
  })
  @IsOptional()
  @IsIn(CAMPOS_DE_ORDEN)
  sort: CampoDeOrden = 'urgency';

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'desc' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  order: 'asc' | 'desc' = 'desc';
}
