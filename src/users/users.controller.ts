// src/users/users.controller.ts

import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Roles } from '../common/decorators/roles.decorator.js';
import { CreateInternalUserDto } from './dto/create-internal-user.dto.js';
import { ListUsersQueryDto } from './dto/list-users-query.dto.js';
import { UpdateUserRoleDto } from './dto/update-user-role.dto.js';
import { UsersService } from './users.service.js';

@ApiTags('Usuarios')
@ApiBearerAuth('bearer')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  // review: Listado de usuarios activos protegido por RolesGuard global (US-07)
  @Get()
  @Roles('ADMIN', 'AGENTE')
  @ApiOperation({
    summary: '[ADMIN, AGENTE] Listar usuarios activos',
    description:
      'Permite al personal interno listar usuarios activos y filtrarlos opcionalmente por rol.',
  })
  @ApiQuery({
    name: 'role',
    required: false,
    enum: ['ADMIN', 'AGENTE', 'EMPLEADO'],
    description: 'Filtrar listado por rol',
  })
    @ApiQuery({
    name: 'includeInactive',
    required: false,
    type: Boolean,
    description: 'Incluir usuarios desactivados (isActive = false)',
  })
  @ApiResponse({ status: 200, description: 'Listado de usuarios obtenido.' })
  @ApiResponse({ status: 401, description: 'No autenticado.' })
  @ApiResponse({ status: 403, description: 'Prohibido: solo ADMIN o AGENTE.' })
  findAll(@Query() query: ListUsersQueryDto) {    
    return this.usersService.findAll(query.role, query.includeInactive);
  }

  // review: US-06 · Alta de cuentas internas (ADMIN o AGENTE)
  @Post()
  @Roles('ADMIN')
  @ApiOperation({
    summary: '[ADMIN] Crear cuenta interna (ADMIN o AGENTE)',
    description:
      'Permite a un administrador registrar personal de soporte o administradores sin pasar por el auto-registro de empleados.',
  })
  @ApiResponse({ status: 201, description: 'Cuenta interna creada correctamente.' })
  @ApiResponse({ status: 403, description: 'Prohibido: solo un ADMIN puede crear cuentas internas.' })
  @ApiResponse({ status: 409, description: 'El correo electrónico ya está registrado.' })
  createInternalUser(@Body() dto: CreateInternalUserDto) {
    return this.usersService.createInternalUser(dto);
  }

  // review: US-06 · Cambio de rol de usuario existente
  @Patch(':id/role')
  @Roles('ADMIN')
  @ApiOperation({
    summary: '[ADMIN] Cambiar el rol de un usuario',
    description:
      'Permite promover o modificar el rol de un usuario (ADMIN, AGENTE, EMPLEADO) e invalida sesiones previas.',
  })
  @ApiParam({ name: 'id', description: 'UUID del usuario' })
  @ApiResponse({ status: 200, description: 'Rol actualizado correctamente.' })
  @ApiResponse({ status: 403, description: 'Prohibido: solo un ADMIN puede cambiar roles.' })
  @ApiResponse({ status: 404, description: 'Usuario no encontrado o inactivo.' })
  updateRole(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserRoleDto,
  ) {
    return this.usersService.updateRole(id, dto);
  }
}
