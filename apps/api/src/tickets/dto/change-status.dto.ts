import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { TicketStatus } from '../../generated/prisma/enums.js';

export class ChangeStatusDto {
  @ApiProperty({ enum: TicketStatus, description: 'Estado al que se quiere pasar' })
  @IsEnum(TicketStatus, { message: 'El estado no es válido' })
  status!: TicketStatus;

  @ApiPropertyOptional({ description: 'Motivo o solución. Obligatoria al poner en espera, resolver o reabrir.', maxLength: 1000 })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(1000, { message: 'La nota no puede pasar de 1000 caracteres' })
  note?: string;
}
