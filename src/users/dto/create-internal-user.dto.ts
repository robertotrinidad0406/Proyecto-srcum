// src/users/dto/create-internal-user.dto.ts
// archivo para validar el alta de cuentas internas (ADMIN o AGENTE)

import { Transform } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';

export class CreateInternalUserDto {
  @ApiProperty({ example: 'Valeria Gómez', description: 'Nombre completo del colaborador.' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'El nombre debe ser un texto.' })
  @IsNotEmpty({ message: 'El nombre es obligatorio.' })
  name!: string;

  @ApiProperty({ example: 'agente.valeria@helpdesk.local', description: 'Correo institucional.' })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail({}, { message: 'El correo electrónico debe tener un formato válido.' })
  @IsNotEmpty({ message: 'El correo electrónico es obligatorio.' })
  ecorreo!: string;

  @ApiProperty({ example: 'Password123!', minLength: 8, description: 'Contraseña inicial.' })
  @IsString({ message: 'La contraseña debe ser un texto.' })
  @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres.' })
  password!: string;

  @ApiProperty({
    enum: ['ADMIN', 'AGENTE'],
    example: 'AGENTE',
    description: 'Rol interno asignado por el administrador.',
  })
  @IsIn(['ADMIN', 'AGENTE'], {
    message: 'El rol interno solo puede ser ADMIN o AGENTE.',
  })
  role!: 'ADMIN' | 'AGENTE';

  @ApiPropertyOptional({ example: '+51 999 300 001', description: 'Teléfono de contacto.' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsOptional()
  @IsString({ message: 'El teléfono debe ser un texto.' })
  @IsNotEmpty({ message: 'El teléfono no puede estar vacío.' })
  phone?: string;
}
