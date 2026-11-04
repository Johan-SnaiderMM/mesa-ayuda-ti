import { ApiProperty } from '@nestjs/swagger';
import { IsUUID, ValidateIf } from 'class-validator';

export class AssignDto {
  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'Id del agente, o null para quitar la asignación' })
  @ValidateIf((o: AssignDto) => o.assigneeId !== null) // null es válido (quitar); un campo ausente no
  @IsUUID(undefined, { message: 'El agente no es válido' })
  assigneeId!: string | null;
}
