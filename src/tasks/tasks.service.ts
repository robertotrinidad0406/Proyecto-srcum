// src/tasks/tasks.service.ts

import { NotificationsService } from '../notifications/notifications.service.js';
import {
  BadRequestException,   ForbiddenException,   Injectable,   Logger,
  NotFoundException,   StreamableFile,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../common/decorators/current-user.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AssignTaskDto } from './dto/assign-task.dto.js';
import type { CreateCommentDto } from './dto/create-comment.dto.js';
import type { CreateTaskDto } from './dto/create-task.dto.js';
import type { FilterTasksDto, TicketStatusDto } from './dto/filter-tasks.dto.js';
import type { RateTaskDto } from './dto/rate-task.dto.js';
import type { UpdateTaskStatusDto } from './dto/update-task-status.dto.js';

// review: Máquina de estados estricta (CERRADO es estado final y no puede reabrirse)
const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  ABIERTO: ['EN_PROCESO'],   
  EN_PROCESO: ['RESUELTO'],
  RESUELTO: ['CERRADO', 'EN_PROCESO'],  
  CERRADO: [],
};

export function canRoleChangeStatus(
  role: 'ADMIN' | 'AGENTE' | 'EMPLEADO',
  currentStatus: string,
  nextStatus: string,
): boolean {
  if (role === 'ADMIN') {
    return (ALLOWED_TRANSITIONS[currentStatus] ?? []).includes(nextStatus);
  }

  if (role === 'EMPLEADO') {
    return (
      currentStatus === 'RESUELTO' &&
      (nextStatus === 'CERRADO' || nextStatus === 'EN_PROCESO')
    );
  }

  if (role === 'AGENTE') {
    return (
      (currentStatus === 'ABIERTO' && nextStatus === 'EN_PROCESO') ||
      (currentStatus === 'EN_PROCESO' && nextStatus === 'RESUELTO') ||
      (currentStatus === 'RESUELTO' && nextStatus === 'EN_PROCESO')
    );
  }

  return false;
}

@Injectable()
export class TasksService {
  private readonly logger = new Logger(TasksService.name);

  constructor(
  private readonly prisma: PrismaService,
  private readonly notificationsService: NotificationsService,
) {}

  // review: Helper de tipado para resolver colecciones SELECT de Prisma ORM 8 RC como arreglos estándar
  private async toArray<T>(query: unknown): Promise<T[]> {
    return (await (query as Promise<T[]>));
  }


  // review: Genera código correlativo humano único tomando el máximo actual (evita colisiones tickets_code_key)
  private async generateNextCode(): Promise<string> {
    const latest = await this.prisma.orm.public.Ticket.select('code')
      .orderBy((f) => f.code.desc())
      .first();

    let nextNumber = 1;
    if (latest?.code) {
      const match = latest.code.match(/(\d+)$/);
      if (match) {
        nextNumber = Number(match[1]) + 1;
      }
    }

    return `TCK-${String(nextNumber).padStart(4, '0')}`;
  }



  // review: Registra cada evento crítico en ticket_histories para trazabilidad y reporte CSV
  private async logHistory(params: {
    ticketId: string;     actorId: string;
    action: string;     field?: string;
    oldValue?: string | null;
    newValue?: string | null;
    metadata?: Record<string, unknown>;
  }) {
    await this.prisma.orm.public.TicketHistory.create({
      ticketId: params.ticketId,
      actorId: params.actorId,
      action: params.action,
      field: params.field ?? null,
      oldValue: params.oldValue ?? null,
      newValue: params.newValue ?? null,
      metadata: (params.metadata as never) ?? null,
    });
  }

  // review: US-19 · Persiste notificación en BD dentro de try/catch desacoplado para no abortar la operación principal
  // review: US-19 y US-20 · Delega la notificación al canal desacoplado (BD + SMTP)
  private async notifyUserSafe(params: {
    userId: string;
    ticketId: string;
    type: 'TICKET_CREATED' | 'TICKET_ASSIGNED' | 'STATUS_CHANGED' | 'NEW_COMMENT';
    title: string;
    message: string;
    }) {
      await this.notificationsService.dispatch(params);
    }

  // review: Escapa celdas CSV que contengan punto y coma, comillas o saltos de línea
  private escapeCsvCell(value: string | number | null | undefined): string {
    const str = String(value ?? '');
    if (str.includes(';') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  // review: Convierte las filas CSV a Buffer Latin-1 (ISO-8859-1 / ANSI) con CRLF para Microsoft Excel en español
  private toLatin1CsvBuffer(rows: string[]): Buffer {
    return Buffer.from(rows.join('\r\n'), 'latin1');
  }

  // review: US-10 · Reportar una nueva incidencia (creatorId tomado exclusivamente del JWT)
  async create(dto: CreateTaskDto, user: AuthenticatedUser) {
    const category = await this.prisma.orm.public.Category.select(
      'id',
      'name',
      'isActive',
      'deletedAt',
    )
      .where({ id: dto.categoryId })
      .first();

    if (!category || category.deletedAt !== null || !category.isActive) {
      throw new BadRequestException('La categoría seleccionada no existe o está inactiva.');
    }

    const code = await this.generateNextCode();

    const created = await this.prisma.orm.public.Ticket.select(
      'id',             
      'code',
      'title',          
      'description',
      'status',         
      'priority',
      'channel',        
      'contactInfo',
      'creatorId',      
      'assigneeId',
      'categoryId',     
      'createdAt',
      'updatedAt',
    ).create({
      code,
      title: dto.title.trim(),
      description: dto.description.trim(),
      status: 'ABIERTO',
      priority: dto.priority ?? 'MEDIA',
      channel: dto.channel ?? 'WEB',
      contactInfo: dto.contactInfo ?? null,
      creatorId: user.id,
      assigneeId: null,
      categoryId: dto.categoryId,
    });

    await this.logHistory({
      ticketId: created.id,
      actorId: user.id,
      action: 'TICKET_CREATED',
      newValue: 'ABIERTO',
      metadata: { actorRole: user.role, channel: created.channel },
    });

    return {
      message: 'Incidencia reportada correctamente.',
      ticket: created,
    };
  }

 
  // review: US-11 y US-12 · Consulta detalle verificando propiedad (Ownership) para EMPLEADO
  // review: US-11 y US-12 · EMPLEADO solo ve sus tickets; ADMIN y AGENTE ven todos con filtros y paginación
  async findAll(filters: FilterTasksDto, user: AuthenticatedUser) {
    let query = this.prisma.orm.public.Ticket.select(
      'id',
      'code',
      'title',
      'status',
      'priority',
      'channel',
      'contactInfo',
      'creatorId',
      'assigneeId',
      'categoryId',
      'firstResponseAt',
      'resolvedAt',
      'closedAt',
      'rating',
      'createdAt',
      'updatedAt',
    ).where((f) => f.deletedAt.isNull());

    if (user.role === 'EMPLEADO') {
      query = query.where((f) => f.creatorId.eq(user.id));
    } else if (filters.assigneeId) {
      query = query.where((f) => f.assigneeId.eq(filters.assigneeId!));
    }

    if (filters.status) {
      query = query.where((f) => f.status.eq(filters.status!));
    }
    if (filters.priority) {
      query = query.where((f) => f.priority.eq(filters.priority!));
    }
    if (filters.categoryId) {
      query = query.where((f) => f.categoryId.eq(filters.categoryId!));
    }

    const rawResult = await query.orderBy((f) => f.createdAt.desc());
    
    const allFiltered = await this.toArray<Record<string, unknown>>(
      query.orderBy((f) => f.createdAt.desc()),
    );

    const page = filters.page ?? 1;
    const limit = filters.limit ?? 10;
    const total = allFiltered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const offset = (page - 1) * limit;
    const data = allFiltered.slice(offset, offset + limit);

    return {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages,
      },
    };
  }


  // review: US-11 y US-12 · Consulta detalle verificando propiedad (Ownership) para EMPLEADO
  async findOne(id: string, user: AuthenticatedUser) {
    const ticket = await this.prisma.orm.public.Ticket.select(
      'id',
      'code',
      'title',
      'description',
      'status',
      'priority',
      'channel',
      'contactInfo',
      'creatorId',
      'assigneeId',
      'categoryId',
      'firstResponseAt',
      'resolvedAt',
      'closedAt',
      'rating',
      'ratingComment',
      'ratedAt',
      'createdAt',
      'updatedAt',
    )
      .where((f) => f.id.eq(id))
      .where((f) => f.deletedAt.isNull())
      .first();

    if (!ticket) {
      throw new NotFoundException('El ticket solicitado no existe.');
    }

    if (user.role === 'EMPLEADO' && ticket.creatorId !== user.id) {
      throw new ForbiddenException('No tienes permiso para ver un ticket de otro usuario.');
    }

    const comments = await this.getComments(id, user, true);

    return {
      ...ticket,
      comments,
    };
  }


  // review: US-14 · Asignar ticket exclusivamente a un usuario activo con rol AGENTE
  async assign(id: string, dto: AssignTaskDto, actor: AuthenticatedUser) {
    const ticket = await this.findOne(id, actor);

    if (ticket.status === 'CERRADO') {
      throw new BadRequestException('No se puede reasignar un ticket que ya está CERRADO.');
    }

    const agent = await this.prisma.orm.public.User.select(
      'id',
      'name',
      'role',
      'isActive',
      'deletedAt',
    )
      .where({ id: dto.assigneeId })
      .first();

    if (!agent || agent.deletedAt !== null || !agent.isActive) {
      throw new NotFoundException('El agente seleccionado no existe o está inactivo.');
    }

    if (agent.role !== 'AGENTE') {
      throw new BadRequestException('Solo se puede asignar tickets a usuarios con rol AGENTE.');
    }

    const now = new Date();
    const shouldMoveToInProgress = ticket.status === 'ABIERTO';

    const updated = await this.prisma.orm.public.Ticket.select(
      'id',
      'code',
      'status',
      'assigneeId',
      'firstResponseAt',
      'updatedAt',
    )
      .where({ id })
      .update({
        assigneeId: agent.id,
        ...(shouldMoveToInProgress ? { status: 'EN_PROCESO' } : {}),
        ...(ticket.firstResponseAt === null ? { firstResponseAt: now } : {}),
      });

    await this.logHistory({
      ticketId: id,
      actorId: actor.id,
      action: 'TICKET_ASSIGNED',
      field: 'assigneeId',
      oldValue: ticket.assigneeId,
      newValue: agent.id,
      metadata: { actorRole: actor.role, agentName: agent.name },
    });

    await this.notifyUserSafe({
      userId: agent.id,
      ticketId: id,
      type: 'TICKET_ASSIGNED',
      title: `Ticket asignado (${ticket.code})`,
      message: `Se te ha asignado el ticket "${ticket.title}".`,
    });

    return {
      message: `Ticket asignado a ${agent.name} correctamente.`,
      ticket: updated,
    };
  }

  // review: US-13 y US-19 · Cambiar estado validando máquina de estados, permisos y notificando al creador
  async updateStatus(id: string, dto: UpdateTaskStatusDto, actor: AuthenticatedUser) {
    const ticket = await this.findOne(id, actor);
    const nextStatus = dto.status;

    if (ticket.status === nextStatus) {
      throw new BadRequestException(`El ticket ya se encuentra en estado ${nextStatus}.`);
    }

    const validNext = ALLOWED_TRANSITIONS[ticket.status] ?? [];
    if (!validNext.includes(nextStatus)) {
      throw new BadRequestException(
        `Transición de estado inválida: no se puede pasar de ${ticket.status} a ${nextStatus}.`,
      );
    }

    if (!canRoleChangeStatus(actor.role, ticket.status, nextStatus)) {
      throw new ForbiddenException(
        'Tu rol no tiene permiso para realizar esta transición de estado.',
      );
    }

    const now = new Date();
    const updated = await this.prisma.orm.public.Ticket.select(
      'id',
      'code',
      'status',
      'firstResponseAt',
      'resolvedAt',
      'closedAt',
      'updatedAt',
    )
      .where({ id })
      .update({
        status: nextStatus,
        ...(nextStatus === 'EN_PROCESO' && ticket.firstResponseAt === null
          ? { firstResponseAt: now }
          : {}),
        ...(nextStatus === 'RESUELTO' ? { resolvedAt: now } : {}),
        ...(nextStatus === 'CERRADO' ? { closedAt: now } : {}),
      });

    await this.logHistory({
      ticketId: id,
      actorId: actor.id,
      action: 'STATUS_CHANGED',
      field: 'status',
      oldValue: ticket.status,
      newValue: nextStatus,
      metadata: { actorRole: actor.role },
    });

    // review: US-19 · Aviso al creador del ticket cuando cambia su estado
    if (ticket.creatorId !== actor.id) {
      await this.notifyUserSafe({
        userId: ticket.creatorId,
        ticketId: id,
        type: 'STATUS_CHANGED',
        title: `Actualización en tu ticket ${ticket.code}`,
        message: `Tu ticket "${ticket.title}" cambió de ${ticket.status} a ${nextStatus}.`,
      });
    }

    return {
      message: `Estado actualizado a ${nextStatus}.`,
      ticket: updated,
    };
  }

  // review: US-15 · Agregar comentario cronológico (bloqueado si está CERRADO)
  async addComment(id: string, dto: CreateCommentDto, actor: AuthenticatedUser) {
    const ticket = await this.findOne(id, actor);

    if (ticket.status === 'CERRADO') {
      throw new BadRequestException('No se pueden agregar comentarios a un ticket CERRADO.');
    }

    const isInternal = actor.role === 'EMPLEADO' ? false : Boolean(dto.isInternal);

    const comment = await this.prisma.orm.public.Comment.select(
      'id',
      'content',
      'isInternal',
      'ticketId',
      'authorId',
      'createdAt',
    ).create({
      content: dto.content.trim(),
      isInternal,
      ticketId: id,
      authorId: actor.id,
    });

    if (!isInternal) {
      const recipientIds = new Set(
        [ticket.creatorId, ticket.assigneeId].filter(
          (recipientId): recipientId is string =>
            typeof recipientId === 'string' && recipientId.length > 0,
        ),
      );
      recipientIds.delete(actor.id);

      for (const recipientId of recipientIds) {
        await this.notifyUserSafe({
          userId: recipientId,
          ticketId: id,
          type: 'NEW_COMMENT',
          title: `Nuevo comentario en ${ticket.code}`,
          message: `Hay una nueva respuesta en el ticket "${ticket.title}".`,
        });
      }
    }

    return {
      message: 'Comentario registrado correctamente.',
      comment,
    };
  }

  // review: US-16 · Ver historial cronológico de comentarios del ticket
  async getComments(id: string, user: AuthenticatedUser, skipOwnershipCheck = false) {
    if (!skipOwnershipCheck) {
      await this.findOne(id, user);
    }

    let query = this.prisma.orm.public.Comment.select(
      'id',
      'content',
      'isInternal',
      'authorId',
      'createdAt',
    )
      .where((f) => f.ticketId.eq(id))
      .where((f) => f.deletedAt.isNull());

    if (user.role === 'EMPLEADO') {
      query = query.where((f) => f.isInternal.eq(false));
    }

    const comments = await this.toArray<{
      id: string;
      content: string;
      isInternal: boolean;
      authorId: string;
      createdAt: Date;
    }>(query.orderBy((f) => f.createdAt.asc()));

    const authors = new Map<string, { id: string; name: string; role: string }>();
    for (const comment of comments) {
      if (authors.has(comment.authorId)) {
        continue;
      }

      const author = await this.prisma.orm.public.User.select(
        'id',
        'name',
        'role',
      )
        .where({ id: comment.authorId })
        .first();

      if (author) {
        authors.set(comment.authorId, {
          id: author.id,
          name: author.name,
          role: author.role,
        });
      }
    }

    return comments.map((comment) => ({
      ...comment,
      author: authors.get(comment.authorId) ?? null,
    }));
  }

  // review: Valor agregado · Calificación CSAT (1-5) por el creador una vez RESUELTO o CERRADO
  async rateTicket(id: string, dto: RateTaskDto, user: AuthenticatedUser) {
    const ticket = await this.findOne(id, user);

    if (ticket.creatorId !== user.id) {
      throw new ForbiddenException('Solo el solicitante que creó el ticket puede calificarlo.');
    }

    if (!['RESUELTO', 'CERRADO'].includes(ticket.status)) {
      throw new BadRequestException(
        'Solo puedes calificar un ticket que esté RESUELTO o CERRADO.',
      );
    }

    if (ticket.ratedAt !== null) {
      throw new BadRequestException('Este ticket ya fue calificado previamente.');
    }

    const updated = await this.prisma.orm.public.Ticket.select(
      'id',
      'code',
      'rating',
      'ratingComment',
      'ratedAt',
    )
      .where({ id })
      .update({
        rating: dto.rating,
        ratingComment: dto.ratingComment ?? null,
        ratedAt: new Date(),
      });

    return {
      message: '¡Gracias por calificar la atención recibida!',
      ticket: updated,
    };
  }

  // review: Valor agregado · Plantillas de respuesta rápida listas para copiar y pegar por agentes
  async getQuickReplies(id: string, user: AuthenticatedUser) {
    const ticket = await this.findOne(id, user);
    const creator = await this.prisma.orm.public.User.select('name')
      .where({ id: ticket.creatorId })
      .first();

    const creatorName = creator?.name ?? 'Colaborador';

    return {
      ticketCode: ticket.code,
      channel: ticket.channel,
      contactInfo: ticket.contactInfo,
      templates: [
        {
          key: 'FIRST_CONTACT',
          title: 'Saludo e inicio de revisión',
          copyText: `Hola ${creatorName}, te saluda Soporte TI. Ya estamos atendiendo tu solicitud ${ticket.code} sobre "${ticket.title}".`,
        },
        {
          key: 'REQUEST_INFO',
          title: 'Solicitud de evidencia adicional',
          copyText: `Hola ${creatorName}, respecto a tu ticket ${ticket.code}, por favor compártenos una captura del error para agilizar la solución.`,
        },
        {
          key: 'RESOLVED_CONFIRM',
          title: 'Confirmación de solución y cierre',
          copyText: `Hola ${creatorName}, tu ticket ${ticket.code} ha sido marcado como RESUELTO. Por favor valida el funcionamiento y confirma para cerrar el caso y calificar la atención.`,
        },
      ],
    };
  }

  // review: US-17 · Métricas agregadas del Help Desk (incluye categorías con 0 tickets)   
  async getMetrics() {
    const categories = await this.toArray<{
    id: string;
    name: string;
    slug: string;
    color: string | null;
    }>(
    this.prisma.orm.public.Category.select('id', 'name', 'slug', 'color')
      .where((f) => f.deletedAt.isNull())
      .orderBy((f) => f.name.asc()),
    );

    const tickets = await this.toArray<{
      id: string;
      status: string;
      priority: string;
      channel: string;
      categoryId: string;
      rating: number | null;
      createdAt: Date;
      resolvedAt: Date | null;
    }>(
      this.prisma.orm.public.Ticket.select(
      'id',
      'status',
      'priority',
      'channel',
      'categoryId',
      'rating',
      'createdAt',
      'resolvedAt',
    ).where((f) => f.deletedAt.isNull()),
  );


    const byStatus: Record<TicketStatusDto, number> = {
      ABIERTO: 0,
      EN_PROCESO: 0,
      RESUELTO: 0,
      CERRADO: 0,
    };

    const byPriority: Record<string, number> = {
      BAJA: 0,
      MEDIA: 0,
      ALTA: 0,
      URGENTE: 0,
    };

    const byCategoryMap = new Map<string, number>();
    let totalTickets = 0;
    let totalResolutionMs = 0;
    let resolvedCount = 0;
    let ratingSum = 0;
    let ratingCount = 0;

    for (const t of tickets) {
      totalTickets++;
      byStatus[t.status as TicketStatusDto] =
        (byStatus[t.status as TicketStatusDto] ?? 0) + 1;
      byPriority[t.priority] = (byPriority[t.priority] ?? 0) + 1;
      byCategoryMap.set(t.categoryId, (byCategoryMap.get(t.categoryId) ?? 0) + 1);

      if (t.resolvedAt) {
        totalResolutionMs +=
          new Date(t.resolvedAt).getTime() - new Date(t.createdAt).getTime();
        resolvedCount++;
      }
      if (typeof t.rating === 'number') {
        ratingSum += t.rating;
        ratingCount++;
      }
    }

    const byCategory: Array<{
      categoryId: string;
      name: string;
      slug: string;
      color: string | null;
      count: number;
    }> = [];

    for (const cat of categories) {
      byCategory.push({
        categoryId: cat.id,
        name: cat.name,
        slug: cat.slug,
        color: cat.color,
        count: byCategoryMap.get(cat.id) ?? 0,
      });
    }

    const avgResolutionHours =
      resolvedCount > 0
        ? Number((totalResolutionMs / resolvedCount / 3_600_000).toFixed(2))
        : 0;

    const averageRating =
      ratingCount > 0 ? Number((ratingSum / ratingCount).toFixed(2)) : 0;

    return {
      totalTickets,
      byStatus,
      byPriority,
      byCategory,
      avgResolutionHours,
      averageRating,
      ratedTicketsCount: ratingCount,
    };
  }

  // review: Valor agregado · Exportación CSV diaria de productividad del personal en Latin-1 para Excel
  async exportProductivityCsv(): Promise<StreamableFile> {
   const agents = await this.toArray<{
     id: string;
     name: string;
     ecorreo: string;
     role: string;
    }>(
      this.prisma.orm.public.User.select('id', 'name', 'ecorreo', 'role')
      .where((f) => f.deletedAt.isNull())
      .where((f) => f.role.eq('AGENTE')),
    );

   const tickets = await this.toArray<{
     id: string;
     assigneeId: string | null;
     status: string;
     rating: number | null;
     createdAt: Date;
     firstResponseAt: Date | null;
     resolvedAt: Date | null;
   }>(
     this.prisma.orm.public.Ticket.select(
       'id',
       'assigneeId',
       'status',
       'rating',
       'createdAt',
       'firstResponseAt',
       'resolvedAt',
    ).where((f) => f.deletedAt.isNull()),
  );

     const histories = await this.toArray<{
       id: string;
       actorId: string;
     }>(
      this.prisma.orm.public.TicketHistory.select('id', 'actorId').where((f) =>
        f.id.isNotNull(),
      ),
    );


    const headers = [
      'Agente',
      'Correo',
      'Rol',
      'Tickets Asignados',
      'En Proceso',
      'Resueltos',
      'Cerrados',
      'Acciones Trazabilidad',
      'Prom. 1ra Respuesta (min)',
      'Calificación Promedio (CSAT)',
    ];

    const rows: string[] = [headers.join(';')];

    for (const agent of agents) {
      let assignedCount = 0;
      let inProgress = 0;
      let resolved = 0;
      let closed = 0;
      let firstResponseTotalMin = 0;
      let firstResponseCount = 0;
      let ratingSum = 0;
      let ratingCount = 0;

      for (const t of tickets) {
        if (t.assigneeId !== agent.id) continue;
        assignedCount++;
        if (t.status === 'EN_PROCESO') inProgress++;
        if (t.status === 'RESUELTO') resolved++;
        if (t.status === 'CERRADO') closed++;

        if (t.firstResponseAt !== null) {
          firstResponseTotalMin +=
            (new Date(t.firstResponseAt).getTime() -
              new Date(t.createdAt).getTime()) /
            60_000;
          firstResponseCount++;
        }
        if (typeof t.rating === 'number') {
          ratingSum += t.rating;
          ratingCount++;
        }
      }

      let actionsCount = 0;
      for (const h of histories) {
        if (h.actorId === agent.id) actionsCount++;
      }

      const avgFirstRespMin =
        firstResponseCount > 0
          ? (firstResponseTotalMin / firstResponseCount).toFixed(1)
          : '0.0';

      const avgCsat =
        ratingCount > 0 ? (ratingSum / ratingCount).toFixed(2) : '0.00';

      rows.push(
        [
          this.escapeCsvCell(agent.name),
          this.escapeCsvCell(agent.ecorreo),
          agent.role,
          assignedCount,
          inProgress,
          resolved,
          closed,
          actionsCount,
          avgFirstRespMin,
          avgCsat,
        ].join(';'),
      );
    }

    const generatedAt = new Date().toLocaleString('es-PE', {
      timeZone: 'America/Lima',
    });
    rows.push('');
    rows.push(
      `Generado el:;${this.escapeCsvCell(`${generatedAt} (America/Lima)`)}`,
    );
    const buffer = this.toLatin1CsvBuffer(rows);
    return new StreamableFile(buffer);
  }
}
