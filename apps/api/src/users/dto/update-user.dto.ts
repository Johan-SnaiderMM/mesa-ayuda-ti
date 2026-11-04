import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { recortar } from '../../common/transformaciones.js';
import { Role } from '../../generated/prisma/enums.js';

/** Todos los campos son opcionales: se cambia solo lo que se manda. El correo no se puede cambiar. */
export class UpdateUserDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MinLength(2, { message: 'El nombre debe tener al menos 2 caracteres' })
  @MaxLength(80)
  name?: string;

  @ApiPropertyOptional({ enum: Role })
  @IsOptional()
  @IsEnum(Role, { message: 'El rol no es válido' })
  role?: Role;

  @ApiPropertyOptional({ description: 'false desactiva la cuenta: deja de poder entrar al instante' })
  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @ApiPropertyOptional({ minLength: 8, description: 'Contraseña nueva (restablecer la de otra persona)' })
  @IsOptional()
  @IsString()
  @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres' })
  @MaxLength(100)
  password?: string;
}
