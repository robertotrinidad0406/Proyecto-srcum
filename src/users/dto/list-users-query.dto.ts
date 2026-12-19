// src/users/dto/list-users-query.dto.ts

import { Transform } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional } from 'class-validator';

export class ListUsersQueryDto {
  @ApiPropertyOptional({
    enum: ['ADMIN', 'AGENTE', 'EMPLEADO'],
    description: 'Filtrar listado por rol',
  })
  @IsOptional()
  @IsIn(['ADMIN', 'AGENTE', 'EMPLEADO'], {
    message: 'El rol debe ser ADMIN, AGENTE o EMPLEADO.',
  })
  role?: 'ADMIN' | 'AGENTE' | 'EMPLEADO';

  @ApiPropertyOptional({
    type: Boolean,
    default: false,
    description: 'Incluir usuarios desactivados (isActive = false)',
  })
  @Transform(({ value }) => value === 'true' || value === true)
  @IsOptional()
  @IsBoolean()
  includeInactive?: boolean;
}
