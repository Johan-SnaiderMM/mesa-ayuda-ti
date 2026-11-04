import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateCommentDto {
  @ApiProperty({ example: 'Ya revisé el cable y el equipo enciende.', minLength: 1, maxLength: 4000 })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1, { message: 'Escribe el comentario' })
  @MaxLength(4000, { message: 'El comentario no puede pasar de 4000 caracteres' })
  body!: string;

  @ApiPropertyOptional({ default: false, description: 'Solo lo ven agentes y administradores' })
  @IsOptional()
  @IsBoolean()
  internal?: boolean;
}
