// src/categories/dto/create-category.dto.ts
// validación de color hexadecimal (#RRGGBB) en CreateCategoryDto 
// (lo cual también se hereda automáticamente en UpdateCategoryDto 
// si usa PartialType(CreateCategoryDto)) y el 
// ParseUUIDPipe en los endpoints :id de CategoriesController

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

export class CreateCategoryDto {
  @ApiProperty({ example: 'Hardware' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  @ApiPropertyOptional({
    example: 'Problemas relacionados con equipos y componentes.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({ example: '#3B82F6' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  @Matches(/^#[0-9A-Fa-f]{6}$/, {
    message: 'El color debe ser un código hexadecimal válido (ej. #3B82F6).',
  })
  color?: string;
}
