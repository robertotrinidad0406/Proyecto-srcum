// src/users/dto/update-user-role.dto.ts
// archivo para validar la promoción o cambio de rol (PATCH /api/users/:id/role)

import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

export class UpdateUserRoleDto {
  @ApiProperty({
    enum: ['ADMIN', 'AGENTE', 'EMPLEADO'],
    example: 'AGENTE',
    description: 'Nuevo rol asignado al usuario.',
  })
  @IsIn(['ADMIN', 'AGENTE', 'EMPLEADO'], {
    message: 'El rol debe ser ADMIN, AGENTE o EMPLEADO.',
  })
  role!: 'ADMIN' | 'AGENTE' | 'EMPLEADO';
}
