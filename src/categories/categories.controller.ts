// src/categories/categories.controller.ts

import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { CategoriesService } from './categories.service.js';
import { CreateCategoryDto } from './dto/create-category.dto.js';
import { UpdateCategoryDto } from './dto/update-category.dto.js';

@ApiTags('Categorías')
@ApiBearerAuth('bearer')
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  @Get()
  @ApiOperation({
    summary: '[AUTENTICADO] Listar categorías activas',
    description:
      'Disponible para cualquier usuario autenticado (ADMIN, AGENTE, EMPLEADO) para poblar formularios y filtros.',
  })
  @ApiResponse({
    status: 200,
    description: 'Catálogo de categorías activas ordenadas alfabéticamente.',
  })
  findAll() {
    return this.categoriesService.findAll();
  }

  @Get(':id')
  @ApiOperation({
    summary: '[AUTENTICADO] Obtener detalle de una categoría por ID',
  })
  @ApiParam({ name: 'id', description: 'UUID de la categoría' })
  @ApiResponse({ status: 200, description: 'Categoría encontrada.' })
  @ApiResponse({ status: 404, description: 'Categoría no encontrada.' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.categoriesService.findOne(id);
  }

  @Post()
  @Roles('ADMIN')
  @ApiOperation({
    summary: '[ADMIN] Crear una nueva categoría',
    description:
      'Permite a un administrador agregar categorías al catálogo de incidencias.',
  })
  @ApiResponse({ status: 201, description: 'Categoría creada correctamente.' })
  @ApiResponse({
    status: 403,
    description: 'Prohibido: solo un ADMIN puede gestionar categorías.',
  })
  @ApiResponse({
    status: 409,
    description: 'Ya existe una categoría con ese nombre o slug.',
  })
  create(@Body() input: CreateCategoryDto) {
    return this.categoriesService.create(input);
  }

  @Patch(':id')
  @Roles('ADMIN')
  @ApiOperation({
    summary: '[ADMIN] Actualizar una categoría',
  })
  @ApiParam({ name: 'id', description: 'UUID de la categoría' })
  @ApiResponse({
    status: 200,
    description: 'Categoría actualizada correctamente.',
  })
  @ApiResponse({
    status: 403,
    description: 'Prohibido: solo un ADMIN puede gestionar categorías.',
  })
  @ApiResponse({ status: 404, description: 'Categoría no encontrada.' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateCategoryDto,
  ) {
    return this.categoriesService.update(id, input);
  }

  @Delete(':id')
  @Roles('ADMIN')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '[ADMIN] Desactivar categoría (Soft Delete)',
    description:
      'Realiza una baja lógica (isActive=false, deletedAt=now) para preservar la integridad histórica de los tickets asociados.',
  })
  @ApiParam({ name: 'id', description: 'UUID de la categoría' })
  @ApiResponse({
    status: 200,
    description: 'Categoría desactivada correctamente.',
  })
  @ApiResponse({
    status: 403,
    description: 'Prohibido: solo un ADMIN puede gestionar categorías.',
  })
  @ApiResponse({ status: 404, description: 'Categoría no encontrada.' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.categoriesService.remove(id, user.id);
  }
}
