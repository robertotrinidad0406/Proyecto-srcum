// src/users/users.service.ts
// Incluye el filtro isActive.eq(true) en findAll (punto 3.4) y los
// métodos createInternalUser y updateRole (incrementando tokenVersion 
// al cambiar de rol para invalidar tokens viejos con el rol anterior)

import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateInternalUserDto } from './dto/create-internal-user.dto.js';
import type { UpdateUserRoleDto } from './dto/update-user-role.dto.js';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  // review: US-07 · Listado de usuarios activos filtrado opcionalmente por rol
  async findAll(
    role?: 'ADMIN' | 'AGENTE' | 'EMPLEADO',
    includeInactive = false,
  ) {
    let query = this.prisma.orm.public.User.select(
      'id',
      'name',
      'ecorreo',
      'phone',
      'role',
      'isActive',
      'createdAt',
      'updatedAt',
    ).where((f) => f.deletedAt.isNull());

    if (!includeInactive) {
      query = query.where((f) => f.isActive.eq(true));
    }

    if (role) {
      query = query.where((f) => f.role.eq(role));
    }

    return query.orderBy((f) => f.name.asc()).all();
  }


  // review: US-06 · Creación exclusiva por ADMIN de cuentas internas (ADMIN o AGENTE)
  async createInternalUser(dto: CreateInternalUserDto) {
    if (Buffer.byteLength(dto.password, 'utf8') > 72) {
      throw new BadRequestException('La contraseña no puede superar los 72 bytes.');
    }

    const ecorreo = dto.ecorreo.trim().toLowerCase();
    const existing = await this.prisma.orm.public.User.select('id')
      .where({ ecorreo })
      .first();

    if (existing) {
      throw new ConflictException('El correo electrónico ya está registrado.');
    }

    const password = await bcrypt.hash(
      dto.password,
      Number(process.env['BCRYPT_SALT_ROUNDS'] ?? 10),
    );

    const user = await this.prisma.orm.public.User.select(
      'id',
      'name',
      'ecorreo',
      'phone',
      'role',
      'isActive',
      'createdAt',
      'updatedAt',
    ).create({
      name: dto.name.trim(),
      ecorreo,
      password,
      role: dto.role,
      ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
    });

    return {
      message: `Cuenta interna con rol ${dto.role} creada correctamente.`,
      user,
    };
  }

  // review: US-06 · Cambio de rol de usuario e invalidación inmediata de sesiones previas (tokenVersion + 1)
  async updateRole(id: string, dto: UpdateUserRoleDto) {
    const user = await this.prisma.orm.public.User.select(
      'id',
      'name',
      'ecorreo',
      'role',
      'isActive',
      'tokenVersion',
      'deletedAt',
    )
      .where({ id })
      .first();

    if (!user || user.deletedAt !== null || !user.isActive) {
      throw new NotFoundException('El usuario seleccionado no existe o está inactivo.');
    }

    const updated = await this.prisma.orm.public.User.select(
      'id',
      'name',
      'ecorreo',
      'role',
      'isActive',
      'updatedAt',
    )
      .where({ id })
      .update({
        role: dto.role,
        tokenVersion: user.tokenVersion + 1,
      });

    return {
      message: `Rol actualizado a ${dto.role} correctamente.`,
      user: updated,
    };
  }
}
