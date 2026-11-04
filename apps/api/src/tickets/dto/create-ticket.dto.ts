import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { Priority } from '../../generated/prisma/enums.js';

const recortar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateTicketDto {
  @ApiProperty({ example: 'No puedo imprimir desde el segundo piso', minLength: 5, maxLength: 120 })
  @Transform(recortar)
  @IsString()
  @MinLength(5, { message: 'El título debe tener al menos 5 caracteres' })
  @MaxLength(120, { message: 'El título no puede pasar de 120 caracteres' })
  title!: string;

  @ApiProperty({ example: 'La impresora se queda con una luz roja y no saca el papel.', minLength: 10, maxLength: 4000 })
  @Transform(recortar)
  @IsString()
  @MinLength(10, { message: 'Describe el problema con al menos 10 caracteres' })
  @MaxLength(4000, { message: 'La descripción no puede pasar de 4000 caracteres' })
  description!: string;

  @ApiProperty({ example: 5, description: 'Id de la categoría (ver GET /categories)' })
  @IsInt({ message: 'La categoría no es válida' })
  categoryId!: number;

  @ApiPropertyOptional({ enum: Priority, default: Priority.MEDIUM })
  @IsOptional()
  @IsEnum(Priority, { message: 'La prioridad no es válida' })
  priority?: Priority;
}
