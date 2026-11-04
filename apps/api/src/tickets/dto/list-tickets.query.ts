import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { Priority, TicketStatus } from '../../generated/prisma/enums.js';

const aBooleano = ({ value }: { value: unknown }) => (value === 'true' || value === true ? true : value === 'false' || value === false ? false : value);

export const CAMPOS_DE_ORDEN = ['createdAt', 'dueAt', 'number', 'priority'] as const;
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

  @ApiPropertyOptional({ enum: CAMPOS_DE_ORDEN, default: 'createdAt' })
  @IsOptional()
  @IsIn(CAMPOS_DE_ORDEN)
  sort: CampoDeOrden = 'createdAt';

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'desc' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  order: 'asc' | 'desc' = 'desc';
}
