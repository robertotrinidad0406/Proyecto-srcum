// src/prisma/seed.ts

import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { db } from './db.js';

try {
  process.loadEnvFile();
} catch {
  // review: Ignora si las variables ya vienen cargadas desde el entorno o Docker
}

interface SeedTicketSpec {
  title: string;
  description: string;
  status: 'ABIERTO' | 'EN_PROCESO' | 'RESUELTO' | 'CERRADO';
  priority: 'BAJA' | 'MEDIA' | 'ALTA' | 'URGENTE';
  channel: 'WEB' | 'WHATSAPP' | 'FACEBOOK' | 'TELEFONO' | 'SMS' | 'CORREO';
  contactInfo: string | null;
  creatorKey: 'ana' | 'luis' | 'carla' | 'diego';
  assigneeKey: 'sofia' | 'mateo' | null;
  categorySlug: string;
  hoursAgoCreated: number;
  firstResponseOffsetMin?: number;
  resolvedOffsetMin?: number;
  closedOffsetMin?: number;
  rating?: number;
  ratingComment?: string;
  comments: Array<{
    authorKey: 'admin' | 'sofia' | 'mateo' | 'ana' | 'luis' | 'carla' | 'diego';
    content: string;
    isInternal: boolean;
  }>;
}

async function main() {
  console.log('Iniciando seed completo de Help Desk (26 tickets variados)...');

  // review: 1. Reinicia tablas transaccionales y devuelve la secuencia ticket_number a 1

  // const pgClient = new Client({ 
  //  connectionString: process.env['DATABASE_URL'] });

  const databaseUrl = process.env['DATABASE_URL']!;
  const isSupabase = databaseUrl.includes('supabase.com');
  const pgClient = new Client({
    connectionString: databaseUrl,
    ...(isSupabase ? { ssl: { rejectUnauthorized: false } } : {}),
  });

  await pgClient.connect();
  await pgClient.query(
    'TRUNCATE TABLE "notifications", "ticket_histories", "comments", "tickets" RESTART IDENTITY CASCADE;',
  );
  await pgClient.end();

  const passwordHash = await bcrypt.hash('Password123!', 10);

  // review: 2. Usuarios base de demostración (ADMIN, AGENTE, EMPLEADO + 1 Soft Deleted)
  const usersSpec = [
    {
      key: 'admin',
      name: 'Roberto Admin',
      ecorreo: 'admin@helpdesk.local',
      phone: '+51 999 100 001',
      role: 'ADMIN' as const,
      isActive: true,
      deletedAt: null,
    },
    {
      key: 'sofia',
      name: 'Sofía Vargas',
      ecorreo: 'agente.sofia@helpdesk.local',
      phone: '+51 999 200 001',
      role: 'AGENTE' as const,
      isActive: true,
      deletedAt: null,
    },
    {
      key: 'mateo',
      name: 'Mateo Rojas',
      ecorreo: 'agente.mateo@helpdesk.local',
      phone: '+51 999 200 002',
      role: 'AGENTE' as const,
      isActive: true,
      deletedAt: null,
    },
    {
      key: 'ana',
      name: 'Ana Torres',
      ecorreo: 'empleado.ana@helpdesk.local',
      phone: '+51 987 654 321',
      role: 'EMPLEADO' as const,
      isActive: true,
      deletedAt: null,
    },
    {
      key: 'luis',
      name: 'Luis Mendoza',
      ecorreo: 'empleado.luis@helpdesk.local',
      phone: '+51 987 654 322',
      role: 'EMPLEADO' as const,
      isActive: true,
      deletedAt: null,
    },
    {
      key: 'carla',
      name: 'Carla Paredes',
      ecorreo: 'empleado.carla@helpdesk.local',
      phone: '+51 987 654 323',
      role: 'EMPLEADO' as const,
      isActive: true,
      deletedAt: null,
    },
    {
      key: 'diego',
      name: 'Diego Quispe',
      ecorreo: 'empleado.diego@helpdesk.local',
      phone: '+51 987 654 324',
      role: 'EMPLEADO' as const,
      isActive: true,
      deletedAt: null,
    },
    {
      key: 'baja',
      name: 'Ex Colaborador (Baja)',
      ecorreo: 'baja@helpdesk.local',
      phone: null,
      role: 'EMPLEADO' as const,
      isActive: false,
      deletedAt: new Date(),
    },
  ];

  const userMap = new Map<string, { id: string; name: string; ecorreo: string }>();

  for (const u of usersSpec) {
    let existing = await db.orm.public.User.select('id', 'name', 'ecorreo')
      .where({ ecorreo: u.ecorreo })
      .first();

    if (!existing) {
      existing = await db.orm.public.User.select('id', 'name', 'ecorreo').create({
        name: u.name,
        ecorreo: u.ecorreo,
        password: passwordHash,
        phone: u.phone,
        role: u.role,
        isActive: u.isActive,
        deletedAt: u.deletedAt,
      });
    }
    userMap.set(u.key, existing);
  }

  // review: 3. Catálogo de 7 categorías (6 con tickets + 1 con 0 tickets para validar métricas US-17)
  const categoriesSpec = [
    {
      name: 'Soporte Técnico',
      slug: 'soporte-tecnico',
      description: 'Incidencias de sistema operativo, lentitud, periféricos y estaciones de trabajo.',
      color: '#3B82F6',
    },
    {
      name: 'Redes y Conectividad',
      slug: 'redes-y-conectividad',
      description: 'Fallas de Wi-Fi, cableado estructurado, VPN corporativa y DNS.',
      color: '#06B6D4',
    },
    {
      name: 'Accesos y Cuentas',
      slug: 'accesos-y-cuentas',
      description: 'Restablecimiento de contraseñas, permisos en carpetas compartidas y MFA.',
      color: '#8B5CF6',
    },
    {
      name: 'Software y Licencias',
      slug: 'software-y-licencias',
      description: 'Instalación de Office, ERP, CRM, antivirus y renovación de licencias.',
      color: '#10B981',
    },
    {
      name: 'Hardware y Equipos',
      slug: 'hardware-y-equipos',
      description: 'Reemplazo de baterías, cargadores, monitores, teclados e impresoras.',
      color: '#F59E0B',
    },
    {
      name: 'Seguridad Informática',
      slug: 'seguridad-informatica',
      description: 'Reporte de correos phishing, bloqueos preventivos y auditoría de dispositivos.',
      color: '#EF4444',
    },
    {
      name: 'Telefonía IP',
      slug: 'telefonia-ip',
      description: 'Anexos VoIP y centrales telefónicas (categoría sin tickets para validar conteo 0).',
      color: '#64748B',
    },
  ];

  const categoryMap = new Map<string, string>();

  for (const c of categoriesSpec) {
    let existing = await db.orm.public.Category.select('id')
      .where({ slug: c.slug })
      .first();

    if (!existing) {
      existing = await db.orm.public.Category.select('id').create({
        name: c.name,
        slug: c.slug,
        description: c.description,
        color: c.color,
        isActive: true,
      });
    }
    categoryMap.set(c.slug, existing.id);
  }




  // review: 4. 26 casos variados en diferentes estados, prioridades, canales y niveles de avance
  const ticketsSpec: SeedTicketSpec[] = [
    // --- 6 TICKETS ABIERTOS ---
    {
      title: 'Sin acceso a VPN corporativa desde domicilio',
      description: 'Al intentar conectar FortiClient arroja error de certificado caducado.',
      status: 'ABIERTO',
      priority: 'URGENTE',
      channel: 'WHATSAPP',
      contactInfo: '+51 987 654 321',
      creatorKey: 'ana',
      assigneeKey: null,
      categorySlug: 'redes-y-conectividad',
      hoursAgoCreated: 1,
      comments: [],
    },
    {
      title: 'Solicitud de licencia Visio para área de procesos',
      description: 'Requiero licencia activa para diagramar flujos del tercer trimestre.',
      status: 'ABIERTO',
      priority: 'BAJA',
      channel: 'WEB',
      contactInfo: null,
      creatorKey: 'luis',
      assigneeKey: null,
      categorySlug: 'software-y-licencias',
      hoursAgoCreated: 2,
      comments: [],
    },
    {
      title: 'Correo sospechoso simulando factura de proveedor',
      description: 'Llegó un adjunto .zip desde un dominio externo pidiendo credenciales.',
      status: 'ABIERTO',
      priority: 'URGENTE',
      channel: 'CORREO',
      contactInfo: 'empleado.carla@helpdesk.local',
      creatorKey: 'carla',
      assigneeKey: null,
      categorySlug: 'seguridad-informatica',
      hoursAgoCreated: 3,
      comments: [
        {
          authorKey: 'carla',
          content: 'No abrí el archivo adjunto, lo dejé en cuarentena.',
          isInternal: false,
        },
      ],
    },
    {
      title: 'Monitor secundario parpadea al conectar por HDMI',
      description: 'El segundo monitor pierde señal cada 5 minutos en el puesto B-14.',
      status: 'ABIERTO',
      priority: 'MEDIA',
      channel: 'TELEFONO',
      contactInfo: 'Anexo 412',
      creatorKey: 'diego',
      assigneeKey: null,
      categorySlug: 'hardware-y-equipos',
      hoursAgoCreated: 4,
      comments: [],
    },
    {
      title: 'Desbloqueo de cuenta en portal de boletas',
      description: 'Ingresé 3 veces mal mi clave y el sistema bloqueó mi usuario.',
      status: 'ABIERTO',
      priority: 'ALTA',
      channel: 'SMS',
      contactInfo: '+51 987 654 321',
      creatorKey: 'ana',
      assigneeKey: null,
      categorySlug: 'accesos-y-cuentas',
      hoursAgoCreated: 5,
      comments: [],
    },
    {
      title: 'Consulta sobre configuración de firma institucional',
      description: 'Necesito actualizar el banner institucional en Outlook.',
      status: 'ABIERTO',
      priority: 'BAJA',
      channel: 'FACEBOOK',
      contactInfo: 'https://fb.com',
      creatorKey: 'luis',
      assigneeKey: null,
      categorySlug: 'soporte-tecnico',
      hoursAgoCreated: 6,
      comments: [],
    },

    // --- 7 TICKETS EN PROCESO ---
    {
      title: 'Lentitud extrema al abrir hojas de cálculo pesadas en Excel',
      description: 'El consumo de RAM sube al 98% con macros contables.',
      status: 'EN_PROCESO',
      priority: 'ALTA',
      channel: 'WEB',
      contactInfo: null,
      creatorKey: 'ana',
      assigneeKey: 'sofia',
      categorySlug: 'soporte-tecnico',
      hoursAgoCreated: 10,
      firstResponseOffsetMin: 18,
      comments: [
        {
          authorKey: 'sofia',
          content: 'Hola Ana, ya estamos revisando los complementos activos de tu Excel.',
          isInternal: false,
        },
        {
          authorKey: 'sofia',
          content: 'Se detectó complemento COM antiguo consumiendo 3.2 GB de memoria.',
          isInternal: true,
        },
      ],
    },
    {
      title: 'Intermitencia de Wi-Fi en sala de directorio piso 3',
      description: 'Durante videollamadas por Teams se corta el audio.',
      status: 'EN_PROCESO',
      priority: 'URGENTE',
      channel: 'WHATSAPP',
      contactInfo: '+51 987 654 323',
      creatorKey: 'carla',
      assigneeKey: 'mateo',
      categorySlug: 'redes-y-conectividad',
      hoursAgoCreated: 12,
      firstResponseOffsetMin: 10,
      comments: [
        {
          authorKey: 'mateo',
          content: 'Estamos midiendo interferencia en el Access Point AP-03.',
          isInternal: false,
        },
      ],
    },
    {
      title: 'Acceso a carpeta compartida de Auditoría 2026',
      description: 'Requiero permisos de lectura y escritura para cierre mensual.',
      status: 'EN_PROCESO',
      priority: 'MEDIA',
      channel: 'CORREO',
      contactInfo: 'empleado.luis@helpdesk.local',
      creatorKey: 'luis',
      assigneeKey: 'sofia',
      categorySlug: 'accesos-y-cuentas',
      hoursAgoCreated: 14,
      firstResponseOffsetMin: 25,
      comments: [
        {
          authorKey: 'sofia',
          content: 'Validando aprobación con jefatura de área para aplicar el grupo AD.',
          isInternal: false,
        },
      ],
    },
    {
      title: 'Error de sincronización en cliente ERP de facturación',
      description: 'Al emitir guía de remisión muestra timeout de conexión.',
      status: 'EN_PROCESO',
      priority: 'URGENTE',
      channel: 'TELEFONO',
      contactInfo: 'Anexo 308',
      creatorKey: 'diego',
      assigneeKey: 'mateo',
      categorySlug: 'software-y-licencias',
      hoursAgoCreated: 16,
      firstResponseOffsetMin: 12,
      comments: [
        {
          authorKey: 'mateo',
          content: 'Reiniciamos la cola de mensajería; realizando pruebas de emisión.',
          isInternal: false,
        },
        {
          authorKey: 'mateo',
          content: 'Revisar pool de conexiones en servidor secundario.',
          isInternal: true,
        },
      ],
    },
    {
      title: 'Batería de laptop corporativa no carga más del 15%',
      description: 'El equipo se apaga si se desconecta de la corriente.',
      status: 'EN_PROCESO',
      priority: 'ALTA',
      channel: 'WEB',
      contactInfo: null,
      creatorKey: 'ana',
      assigneeKey: 'mateo',
      categorySlug: 'hardware-y-equipos',
      hoursAgoCreated: 20,
      firstResponseOffsetMin: 30,
      comments: [
        {
          authorKey: 'mateo',
          content: 'Solicitamos repuesto a almacén TI para cambio hoy por la tarde.',
          isInternal: false,
        },
      ],
    },
    {
      title: 'Actualización de agente antivirus en 4 estaciones de ventas',
      description: 'Muestra alerta de base de firmas desactualizada.',
      status: 'EN_PROCESO',
      priority: 'MEDIA',
      channel: 'WEB',
      contactInfo: null,
      creatorKey: 'carla',
      assigneeKey: 'sofia',
      categorySlug: 'seguridad-informatica',
      hoursAgoCreated: 22,
      firstResponseOffsetMin: 40,
      comments: [],
    },
    {
      title: 'Impresora multifuncional atasca papel en bandeja 2',
      description: 'Se limpiaron rodillos pero persiste alerta en pantalla.',
      status: 'EN_PROCESO',
      priority: 'MEDIA',
      channel: 'WHATSAPP',
      contactInfo: '+51 987 654 322',
      creatorKey: 'luis',
      assigneeKey: 'mateo',
      categorySlug: 'hardware-y-equipos',
      hoursAgoCreated: 25,
      firstResponseOffsetMin: 22,
      comments: [],
    },



        // --- 6 TICKETS RESUELTOS ---
    {
      title: 'Configuración de doble factor (MFA) en teléfono nuevo',
      description: 'Cambié de celular y necesito vincular Microsoft Authenticator.',
      status: 'RESUELTO',
      priority: 'ALTA',
      channel: 'WHATSAPP',
      contactInfo: '+51 987 654 321',
      creatorKey: 'ana',
      assigneeKey: 'sofia',
      categorySlug: 'accesos-y-cuentas',
      hoursAgoCreated: 30,
      firstResponseOffsetMin: 15,
      resolvedOffsetMin: 45,
      comments: [
        {
          authorKey: 'sofia',
          content: 'Se restableció el registro MFA. Por favor confirma si ya ingresaste.',
          isInternal: false,
        },
      ],
    },
    {
      title: 'Instalación de PostgreSQL y DBeaver para analítica',
      description: 'Necesito entorno local para consultas de reportes.',
      status: 'RESUELTO',
      priority: 'MEDIA',
      channel: 'WEB',
      contactInfo: null,
      creatorKey: 'luis',
      assigneeKey: 'mateo',
      categorySlug: 'software-y-licencias',
      hoursAgoCreated: 34,
      firstResponseOffsetMin: 20,
      resolvedOffsetMin: 90,
      comments: [
        {
          authorKey: 'mateo',
          content: 'Herramientas instaladas y probadas en tu estación.',
          isInternal: false,
        },
      ],
    },
    {
      title: 'Punto de red sin enlace en módulo de atención al cliente',
      description: 'El cable patch cord estaba dañado en el conector RJ45.',
      status: 'RESUELTO',
      priority: 'ALTA',
      channel: 'TELEFONO',
      contactInfo: 'Anexo 215',
      creatorKey: 'carla',
      assigneeKey: 'mateo',
      categorySlug: 'redes-y-conectividad',
      hoursAgoCreated: 38,
      firstResponseOffsetMin: 14,
      resolvedOffsetMin: 50,
      comments: [
        {
          authorKey: 'mateo',
          content: 'Se reemplazó el patch cord categoría 6. Enlace a 1 Gbps operativo.',
          isInternal: false,
        },
      ],
    },
    {
      title: 'Error al exportar reportes PDF desde sistema de RRHH',
      description: 'El navegador bloqueaba las ventanas emergentes del portal.',
      status: 'RESUELTO',
      priority: 'BAJA',
      channel: 'CORREO',
      contactInfo: 'empleado.diego@helpdesk.local',
      creatorKey: 'diego',
      assigneeKey: 'sofia',
      categorySlug: 'soporte-tecnico',
      hoursAgoCreated: 42,
      firstResponseOffsetMin: 35,
      resolvedOffsetMin: 60,
      comments: [
        {
          authorKey: 'sofia',
          content: 'Se agregó el dominio interno a la lista blanca de pop-ups.',
          isInternal: false,
        },
      ],
    },
    {
      title: 'Reemplazo de teclado inalámbrico con teclas trabadas',
      description: 'La barra espaciadora no responde correctamente.',
      status: 'RESUELTO',
      priority: 'MEDIA',
      channel: 'WEB',
      contactInfo: null,
      creatorKey: 'ana',
      assigneeKey: 'mateo',
      categorySlug: 'hardware-y-equipos',
      hoursAgoCreated: 46,
      firstResponseOffsetMin: 28,
      resolvedOffsetMin: 75,
      comments: [],
    },
    {
      title: 'Revisión de permisos de USB en laptop de auditoría externa',
      description: 'Habilitación temporal aprobada por Gerencia de Seguridad.',
      status: 'RESUELTO',
      priority: 'ALTA',
      channel: 'WEB',
      contactInfo: null,
      creatorKey: 'luis',
      assigneeKey: 'sofia',
      categorySlug: 'seguridad-informatica',
      hoursAgoCreated: 50,
      firstResponseOffsetMin: 19,
      resolvedOffsetMin: 55,
      comments: [],
    },

    // --- 7 TICKETS CERRADOS ---
    {
      title: 'Restablecimiento de contraseña de correo corporativo',
      description: 'Olvidé mi contraseña tras regresar de vacaciones.',
      status: 'CERRADO',
      priority: 'ALTA',
      channel: 'WHATSAPP',
      contactInfo: '+51 987 654 321',
      creatorKey: 'ana',
      assigneeKey: 'sofia',
      categorySlug: 'accesos-y-cuentas',
      hoursAgoCreated: 72,
      firstResponseOffsetMin: 8,
      resolvedOffsetMin: 20,
      closedOffsetMin: 40,
      rating: 5,
      ratingComment: 'Atención súper rápida por Sofía, en 20 minutos ya estaba trabajando.',
      comments: [
        {
          authorKey: 'sofia',
          content: 'Clave temporal enviada por canal seguro.',
          isInternal: false,
        },
        {
          authorKey: 'ana',
          content: 'Confirmado, ya pude ingresar y cambiar mi clave.',
          isInternal: false,
        },
      ],
    },
    {
      title: 'Configuración de impresora de red en piso 2',
      description: 'Agregar cola de impresión departamental en Windows 11.',
      status: 'CERRADO',
      priority: 'BAJA',
      channel: 'WEB',
      contactInfo: null,
      creatorKey: 'luis',
      assigneeKey: 'mateo',
      categorySlug: 'soporte-tecnico',
      hoursAgoCreated: 80,
      firstResponseOffsetMin: 25,
      resolvedOffsetMin: 65,
      closedOffsetMin: 120,
      rating: 5,
      ratingComment: 'Todo quedó funcionando a la primera.',
      comments: [],
    },
    {
      title: 'Corte de internet en sala de capacitación',
      description: 'Switch secundario quedó sin energía tras mantenimiento eléctrico.',
      status: 'CERRADO',
      priority: 'URGENTE',
      channel: 'TELEFONO',
      contactInfo: 'Anexo 105',
      creatorKey: 'carla',
      assigneeKey: 'mateo',
      categorySlug: 'redes-y-conectividad',
      hoursAgoCreated: 96,
      firstResponseOffsetMin: 6,
      resolvedOffsetMin: 35,
      closedOffsetMin: 60,
      rating: 5,
      ratingComment: 'Excelente tiempo de respuesta ante una urgencia.',
      comments: [],
    },
    {
      title: 'Activación de suite Adobe Acrobat Pro',
      description: 'Necesario para firmar digitalmente contratos de proveedores.',
      status: 'CERRADO',
      priority: 'MEDIA',
      channel: 'CORREO',
      contactInfo: 'empleado.diego@helpdesk.local',
      creatorKey: 'diego',
      assigneeKey: 'sofia',
      categorySlug: 'software-y-licencias',
      hoursAgoCreated: 110,
      firstResponseOffsetMin: 30,
      resolvedOffsetMin: 85,
      closedOffsetMin: 150,
      rating: 4,
      ratingComment: 'Buena atención, solo demoró un poco la validación de licencia.',
      comments: [],
    },
    {
      title: 'Entrega de mouse ergonómico y base refrigerante',
      description: 'Solicitud aprobada por Seguridad y Salud en el Trabajo.',
      status: 'CERRADO',
      priority: 'BAJA',
      channel: 'WEB',
      contactInfo: null,
      creatorKey: 'ana',
      assigneeKey: 'mateo',
      categorySlug: 'hardware-y-equipos',
      hoursAgoCreated: 120,
      firstResponseOffsetMin: 45,
      resolvedOffsetMin: 140,
      closedOffsetMin: 200,
      rating: 5,
      ratingComment: 'Muy amable el equipo de soporte.',
      comments: [],
    },
    {
      title: 'Bloqueo preventivo de enlace sospechoso en redes sociales',
      description: 'Se reportó campaña de suplantación de marca.',
      status: 'CERRADO',
      priority: 'ALTA',
      channel: 'FACEBOOK',
      contactInfo: 'fb.com',
      creatorKey: 'carla',
      assigneeKey: 'sofia',
      categorySlug: 'seguridad-informatica',
      hoursAgoCreated: 130,
      firstResponseOffsetMin: 12,
      resolvedOffsetMin: 48,
      closedOffsetMin: 90,
      rating: 5,
      ratingComment: 'Gracias por bloquear el dominio rápidamente.',
      comments: [],
    },
    {
      title: 'Optimización de arranque de laptop de contabilidad',
      description: 'Se deshabilitaron servicios innecesarios al inicio de Windows.',
      status: 'CERRADO',
      priority: 'MEDIA',
      channel: 'SMS',
      contactInfo: '+51 987 654 324',
      creatorKey: 'diego',
      assigneeKey: 'sofia',
      categorySlug: 'soporte-tecnico',
      hoursAgoCreated: 140,
      firstResponseOffsetMin: 20,
      resolvedOffsetMin: 70,
      closedOffsetMin: 110,
      rating: 4,
      ratingComment: 'Ahora enciende mucho más rápido.',
      comments: [],
    },
  ];

  const nowMs = Date.now();
  const adminUser = userMap.get('admin')!;

  for (const spec of ticketsSpec) {
    const creator = userMap.get(spec.creatorKey)!;
    const assignee = spec.assigneeKey ? userMap.get(spec.assigneeKey)! : null;
    const categoryId = categoryMap.get(spec.categorySlug)!;

    const createdAt = new Date(nowMs - spec.hoursAgoCreated * 3_600_000);
    const firstResponseAt = spec.firstResponseOffsetMin
      ? new Date(createdAt.getTime() + spec.firstResponseOffsetMin * 60_000)
      : null;
    const resolvedAt = spec.resolvedOffsetMin
      ? new Date(createdAt.getTime() + spec.resolvedOffsetMin * 60_000)
      : null;
    const closedAt = spec.closedOffsetMin
      ? new Date(createdAt.getTime() + spec.closedOffsetMin * 60_000)
      : null;

    // review: Inserta usando la secuencia atómica ticketNumber y actualiza su código TCK-XXXX
    const inserted = await db.orm.public.Ticket.select('id', 'ticketNumber').create({
      code: 'TMP-' + randomUUID().slice(0, 8),
      title: spec.title,
      description: spec.description,
      status: spec.status,
      priority: spec.priority,
      channel: spec.channel,
      contactInfo: spec.contactInfo,
      creatorId: creator.id,
      assigneeId: assignee?.id ?? null,
      categoryId,
      firstResponseAt,
      resolvedAt,
      closedAt,
      rating: spec.rating ?? null,
      ratingComment: spec.ratingComment ?? null,
      ratedAt: spec.rating ? closedAt ?? resolvedAt : null,
      createdAt,
    });

    const finalCode = 'TCK-' + String(inserted.ticketNumber).padStart(4, '0');

    await db.orm.public.Ticket.where({ id: inserted.id }).update({
      code: finalCode,
    });

    // review: Trazabilidad inicial en TicketHistory
    await db.orm.public.TicketHistory.create({
      ticketId: inserted.id,
      actorId: creator.id,
      action: 'TICKET_CREATED',
      newValue: 'ABIERTO',
      metadata: { channel: spec.channel, ticketNumber: inserted.ticketNumber } as never,
      createdAt,
    });

    if (assignee) {
      await db.orm.public.TicketHistory.create({
        ticketId: inserted.id,
        actorId: adminUser.id,
        action: 'TICKET_ASSIGNED',
        field: 'assigneeId',
        oldValue: null,
        newValue: assignee.id,
        metadata: { agentName: assignee.name } as never,
        createdAt: firstResponseAt ?? createdAt,
      });
    }

    if (spec.status !== 'ABIERTO') {
      await db.orm.public.TicketHistory.create({
        ticketId: inserted.id,
        actorId: assignee?.id ?? adminUser.id,
        action: 'STATUS_CHANGED',
        field: 'status',
        oldValue: 'ABIERTO',
        newValue: spec.status,
        createdAt: resolvedAt ?? firstResponseAt ?? createdAt,
      });
    }

    for (const c of spec.comments) {
      const author = userMap.get(c.authorKey)!;
      await db.orm.public.Comment.create({
        content: c.content,
        isInternal: c.isInternal,
        ticketId: inserted.id,
        authorId: author.id,
      });
    }

    if (spec.status === 'RESUELTO') {
      await db.orm.public.Notification.create({
        userId: creator.id,
        ticketId: inserted.id,
        type: 'STATUS_CHANGED',
        title: 'Ticket ' + finalCode + ' marcado como RESUELTO',
        message: 'Tu solicitud "' + spec.title + '" fue resuelta. Confirma el cierre y califica la atención.',
        isRead: false,
      });
    }
  }

  console.log('Seed finalizado: 8 usuarios, 7 categorías y 26 tickets (TCK-0001 a TCK-0026) creados con éxito.');
}

main()
  .catch((err) => {
    console.error('Error ejecutando seed:', err);
    process.exit(1);
  })
  .finally(() => {
    process.exit(0);
  });
