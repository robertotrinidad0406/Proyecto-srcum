# Help Desk Interno API — Backend

API REST escalable desarrollada con **NestJS 12**, **Prisma ORM 8** y **PostgreSQL** para la gestión integral de incidencias internas (tickets), soporte omnicanal, trazabilidad de auditoría, métricas de rendimiento y notificaciones.

---

## Equipo Scrum

| Rol en Equipo | Integrante | Responsabilidad Principal |
| :--- | :--- | :--- |
| **Scrum Master** | Roberto Trinidad | Gestión de tablero Trello, revisión de PRs y coordinación de sprint |
| **Desarrollador** | Jesús Cerdán | Arquitectura de BD (Prisma 8), Seed, Swagger UI, Interceptors y trazabilidad |
| **Desarrollador** | Iván | Desarrollo de módulos funcionales, endpoints y validaciones de negocio |

---

## Stack Tecnológico

* **Runtime & Framework:** Node.js 24 · NestJS 12 · TypeScript
* **Base de Datos & ORM:** PostgreSQL 15+ (compatible con Supabase Pooler) · Prisma ORM 8 (`@prisma/orm-postgres`)
* **Seguridad & Validación:** JWT (`@nestjs/jwt`) · `bcryptjs` · `class-validator`
* **Observabilidad & Docs:** Swagger OpenAPI (`/api/docs`) con bóveda multi-sesión JWT y filtro dinámico por rol
* **Calidad Global:** `ValidationPipe`, `AllExceptionsFilter` (respuestas de error uniformes) y `SanitizeResponseInterceptor` (exclusión automática de `password` y `tokenVersion`)

---

## Modelo de Datos y Diagrama Entidad-Relación (DER)

El diseño implementa **6 tablas normalizadas** y **5 enums** de negocio con soporte para **UUID v4**, secuencia atómica (`ticket_number`), códigos humanos (`TCK-0001`), **Soft Delete** (`deletedAt`, `deletedById`, `isActive`), **Hard Delete** controlado por integridad referencial, tiempos de **SLA**, calificación **CSAT (1–5)** y bitácora forense (`ticket_histories`).

> **Archivo fuente DBML:** `docs/database/helpdesk-schema.dbml`

```mermaid
erDiagram
    users ||--o{ tickets : "crea (creatorId)"
    users |o--o{ tickets : "atiende (assigneeId)"
    categories ||--o{ tickets : "clasifica (categoryId)"
    tickets ||--o{ comments : "contiene (ticketId)"
    users ||--o{ comments : "escribe (authorId)"
    tickets ||--o{ ticket_histories : "audita (ticketId)"
    users ||--o{ ticket_histories : "ejecuta (actorId)"
    users ||--o{ notifications : "recibe (userId)"
    tickets |o--o{ notifications : "origina (ticketId)"

    users {
        uuid id PK
        varchar name
        varchar ecorreo UK
        varchar phone
        varchar password
        Role role "ADMIN | AGENTE | EMPLEADO"
        boolean isActive
        int tokenVersion
        timestamp lastLoginAt
        timestamp deletedAt
        uuid deletedById
        timestamp createdAt
        timestamp updatedAt
    }

    categories {
        uuid id PK
        varchar name UK
        varchar slug UK
        varchar description
        varchar color
        boolean isActive
        timestamp deletedAt
        uuid deletedById
        timestamp createdAt
        timestamp updatedAt
    }

    tickets {
        uuid id PK
        int ticket_number UK "Autoincremental atomico"
        varchar code UK "TCK-0001"
        varchar title
        text description
        TicketStatus status "ABIERTO | EN_PROCESO | RESUELTO | CERRADO"
        TicketPriority priority "BAJA | MEDIA | ALTA | URGENTE"
        TicketChannel channel "WEB | WHATSAPP | FACEBOOK | TELEFONO | SMS | CORREO"
        varchar contactInfo
        uuid creatorId FK
        uuid assigneeId FK
        uuid categoryId FK
        timestamp firstResponseAt
        timestamp resolvedAt
        timestamp closedAt
        int rating "CSAT 1..5"
        text ratingComment
        timestamp ratedAt
        timestamp deletedAt
        uuid deletedById
        timestamp createdAt
        timestamp updatedAt
    }

    comments {
        uuid id PK
        text content
        boolean isInternal
        uuid ticketId FK
        uuid authorId FK
        timestamp deletedAt
        uuid deletedById
        timestamp createdAt
        timestamp updatedAt
    }

    ticket_histories {
        uuid id PK
        uuid ticketId FK
        uuid actorId FK
        varchar action
        varchar field
        varchar oldValue
        varchar newValue
        json metadata
        timestamp createdAt
    }

    notifications {
        uuid id PK
        uuid userId FK
        uuid ticketId FK
        NotificationType type
        varchar title
        text message
        boolean isRead
        timestamp createdAt
    }
```

---

## Instalación y Arranque Rápido

1. **Clonar el repositorio e instalar dependencias:**
   ```bash
   git clone https://github.com
   cd Proyecto-srcum
   pnpm install
   ```

2. **Configurar las variables de entorno:**
   Copia el archivo de ejemplo y ajusta tu `DATABASE_URL` de PostgreSQL (`>= 15`) y tu `JWT_SECRET`:
   ```bash
   cp .env.example .env
   ```
   > **Nota para Supabase:** Si conectas a una base de datos compartida en Supabase (Session Pooler puerto `5432`), agrega `?sslmode=no-verify` al final de `DATABASE_URL`. Si las tablas ya existen en la nube, omite `db init` y `seed.ts` en el paso 3.

3. **Emitir el contrato de Prisma 8, crear tablas y ejecutar el Seed:**
   ```bash
   pnpm prisma contract emit
   pnpm prisma db init
   pnpm tsx src/prisma/seed.ts
   ```

4. **Iniciar el servidor en modo desarrollo:**
   ```bash
   pnpm run start:dev
   ```
   * **API Base:** `http://localhost:3000/api`
   * **Swagger UI Interactivo:** `http://localhost:3000/api/docs`

---

## Credenciales de Prueba (Seed)

El script `src/prisma/seed.ts` limpia y reinicia las secuencias (`RESTART IDENTITY`), poblando **8 usuarios** (incluyendo 1 con Soft Delete), **7 categorías** (incluyendo `Telefonía IP` con `0` tickets) y **26 tickets** variados (`TCK-0001` a `TCK-0026`).

* **Contraseña común:** `Password123!`
* **Campo de inicio de sesión:** `ecorreo`

| Rol | Correo (`ecorreo`) | Nombre | Estado |
| :--- | :--- | :--- | :--- |
| **`ADMIN`** | `admin@helpdesk.local` | Roberto Admin | Activo |
| **`AGENTE`** | `agente.sofia@helpdesk.local` | Sofía Vargas | Activo |
| **`AGENTE`** | `agente.mateo@helpdesk.local` | Mateo Rojas | Activo |
| **`EMPLEADO`** | `empleado.ana@helpdesk.local` | Ana Torres | Activo |
| **`EMPLEADO`** | `empleado.luis@helpdesk.local` | Luis Mendoza | Activo |
| **`EMPLEADO`** | `empleado.carla@helpdesk.local` | Carla Paredes | Activo |
| **`EMPLEADO`** | `empleado.diego@helpdesk.local` | Diego Quispe | Activo |
| `EMPLEADO` | `baja@helpdesk.local` | Ex Colaborador (Baja) | Soft Deleted (`isActive: false`) |

---

## Registro y Administración de Cuentas

Para registrar un empleado, envía `POST /api/auth/register` con `name`, `ecorreo` y `password`; `phone` es opcional. La contraseña debe tener al menos 8 caracteres. Las cuentas nuevas reciben el rol `EMPLEADO` definido en el schema.

```json
{
  "name": "Ana Torres",
  "ecorreo": "ana@empresa.com",
  "password": "ClaveSegura123",
  "phone": "+51 987 654 321"
}
```

La respuesta confirma la creación y contiene los datos públicos de la cuenta; nunca incluye la contraseña. Si el correo ya está registrado o los datos no son válidos, la API responde con un error en español.

Para iniciar sesión, envía `POST /api/auth/login` con `ecorreo` y `password`; la respuesta incluye un JWT de acceso (`access_token`). El listado de usuarios activos se consulta con `GET /api/users` y acepta los filtros opcionales `role` (por ejemplo `GET /api/users?role=AGENTE`) e `includeInactive=true`. Solo los roles `ADMIN` y `AGENTE` pueden acceder al listado.

El registro público siempre asigna `EMPLEADO` y rechaza el campo `role`. La creación de cuentas con roles internos (`POST /api/users` con rol `ADMIN` o `AGENTE`) y la modificación de roles (`PATCH /api/users/:id/role`) son responsabilidad exclusiva de un `ADMIN`.

---

## Reglas de Negocio, Roles y Ciclo de Vida

### Matriz de Permisos por Rol (`Role`)

| Recurso / Acción | `EMPLEADO` | `AGENTE` | `ADMIN` |
| :--- | :---: | :---: | :---: |
| **Usuarios y Roles** (`GET/POST /users`, `PATCH /users/:id/role`) | Solo su perfil (`GET /auth/profile`) | Listar usuarios activos y consultar su perfil | Listar usuarios, crear cuentas internas (`ADMIN`/`AGENTE`) y cambiar roles |
| **Catálogo de Categorías** (`GET /categories`) | Lectura (activas) | Lectura (activas) | CRUD completo + Soft Delete |
| **Crear Ticket** (`POST /tasks`) | Sí (`creatorId` = JWT) | Sí | Sí |
| **Listar / Ver Tickets** (`GET /tasks`, `GET /tasks/:id`) | Solo tickets propios | Todos los tickets (paginación SQL) | Todos los tickets (paginación SQL) |
| **Asignar Agente** (`PATCH /tasks/:id/assign`) | No | Solo autoasignarse tickets sin asignar | Asignar o reasignar a cualquier `AGENTE` activo |
| **Cambiar Estado** (`PATCH /tasks/:id/status`) | Confirmar `CERRADO` o reabrir desde `RESUELTO` | Solo tickets asignados a él (`EN_PROCESO` -> `RESUELTO`) | Todas las transiciones válidas |
| **Comentarios** (`POST/GET /tasks/:id/comments`) | Solo en tickets propios (públicos) | Todos + notas internas (`isInternal`) | Todos + notas internas (`isInternal`) |
| **Calificación CSAT** (`PATCH /tasks/:id/rate`) | Solo en tickets propios (`RESUELTO`/`CERRADO`) | No | No |
| **Métricas y Exportación CSV** (`GET /tasks/metrics`) | No | Consulta de métricas y exportación CSV | Consulta de métricas y exportación CSV |

### Máquina de Estados del Ticket (`TicketStatus`)

```text
ABIERTO ──► EN_PROCESO ──► RESUELTO ──► CERRADO (Estado final, no reabrible)
                ▲             │
                └─────────────┘ (Reapertura controlada si persiste la incidencia)
```

### Flujograma del Negocio de Atención y Ciclo de Vida (`TicketStatus`)

```mermaid
flowchart TD
    A([Inicio: Incidencia reportada<br/>WEB / WhatsApp / Teléfono / Correo]) --> B[POST /api/tasks<br/>Estado: ABIERTO · assigneeId: null<br/>Código correlativo TCK-XXXX]
    B --> C[Bandeja de Soporte<br/>GET /api/tasks?status=ABIERTO]
    C --> D{¿Asignación de Agente?<br/>PATCH /api/tasks/:id/assign}
    D -->|Validar rol AGENTE activo| E[Estado: EN_PROCESO<br/>Notificación al Agente]
    E --> F[Gestión y Diagnóstico<br/>POST /api/tasks/:id/comments]
    F --> G{¿Tipo de comentario?}
    G -->|isInternal: true| H[Nota técnica interna<br/>Solo visible ADMIN / AGENTE]
    G -->|isInternal: false| I[Respuesta al Empleado<br/>Registra firstResponseAt SLA<br/>Notificación al Empleado]
    H --> F
    I --> J{¿Incidencia solucionada?<br/>PATCH /api/tasks/:id/status}
    J -->|No| F
    J -->|Sí: RESUELTO| K[Estado: RESUELTO<br/>Registra resolvedAt SLA<br/>Notificación al Empleado]
    K --> L{Validación del Empleado<br/>PATCH /api/tasks/:id/status}
    L -->|Falla persiste: Reabrir| E
    L -->|Confirma solución: CERRADO| M[Estado: CERRADO<br/>Registra closedAt · Inmutable]
    M --> N[Encuesta CSAT 1-5 estrellas<br/>PATCH /api/tasks/:id/rate]
    N --> O([Fin: Alimenta Métricas SQL<br/>y Reporte CSV de Productividad])
```

---

## Canal de Notificaciones Elegido (US-18)

Para los avisos automáticos de asignación, cambio de estado (**US-19**) y nuevos comentarios (**US-20**), el equipo eligió la combinación de **Bandeja Persistente en PostgreSQL + Correo Electrónico vía Nodemailer (SMTP)**:

* **Motivo de elección:** Permite entrega asíncrona por correo electrónico sin exigir que el empleado tenga una sesión WebSocket abierta en tiempo real, complementada con persistencia en la tabla `notifications` (`GET /api/notifications`, `GET /api/notifications/unread-count`, `PATCH /api/notifications/:id/read`).
* **Desacoplamiento y resiliencia:** `NotificationsService` reside en su propio módulo global (`src/notifications/`) inyectado por dependencias en `TasksService` y ejecuta el envío SMTP dentro de bloques `try/catch`; si las credenciales SMTP no están configuradas o el servidor de correo tarda, la operación principal del ticket nunca falla ni se revierte.

---

## Estructura de Respuesta de Métricas (`GET /api/tasks/metrics` - US-17)

La agrupación por estado, prioridad y categoría se resuelve directamente en PostgreSQL mediante consultas agregadas (`GROUP BY`). Las categorías sin tickets registrados aparecen con `count: 0` para preservar la consistencia visual en gráficos del frontend:

```json
{
  "totalTickets": 26,
  "byStatus": {
    "ABIERTO": 6,
    "EN_PROCESO": 7,
    "RESUELTO": 6,
    "CERRADO": 7
  },
  "byPriority": {
    "BAJA": 5,
    "MEDIA": 8,
    "ALTA": 8,
    "URGENTE": 5
  },
  "byCategory": [
    {
      "categoryId": "uuid",
      "name": "Telefonía IP",
      "slug": "telefonia-ip",
      "color": "#64748B",
      "count": 0
    }
  ],
  "avgResolutionHours": 1.1,
  "averageRating": 4.71,
  "ratedTicketsCount": 7
}
```

---

## Flujo de Trabajo Git & Scrum

1. Crear rama desde `main` por historia de usuario: `feat/nombre-modulo` o `fix/descripcion`.
2. Mantener commits atómicos siguiendo Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`).
3. Abrir **Pull Request** hacia `main` verificando compilación limpia (`pnpm run build` / `0 errors`) y revisión por al menos un compañero del equipo.
