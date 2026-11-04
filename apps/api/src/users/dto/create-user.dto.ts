import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsEnum, IsString, MaxLength, MinLength } from 'class-validator';
import { correoNormalizado, recortar } from '../../common/transformaciones.js';
import { Role } from '../../generated/prisma/enums.js';

/** Alta de una cuenta hecha por un administrador: aquí sí se elige el rol (el registro público siempre crea solicitantes). */
export class CreateUserDto {
  @ApiProperty({ example: 'carlos@empresa.com' })
  @Transform(correoNormalizado)
  @IsEmail({}, { message: 'El correo no es válido' })
  email!: string;

  @ApiProperty({ example: 'Carlos Pérez' })
  @Transform(recortar)
  @IsString()
  @MinLength(2, { message: 'El nombre debe tener al menos 2 caracteres' })
  @MaxLength(80)
  name!: string;

  @ApiProperty({ enum: Role })
  @IsEnum(Role, { message: 'El rol no es válido' })
  role!: Role;

  @ApiProperty({ example: 'Clave-temporal-1', minLength: 8, description: 'Contraseña inicial; la persona la recibe de quien crea la cuenta' })
  @IsString()
  @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres' })
  @MaxLength(100)
  password!: string;
}
