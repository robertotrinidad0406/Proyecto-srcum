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
* **Base de Datos & ORM:** PostgreSQL 15+ · Prisma ORM 8 (`@prisma/orm-postgres`)
* **Seguridad & Validación:** JWT (`@nestjs/jwt`) · `bcryptjs` · `class-validator` · `Joi`
* **Observabilidad & Docs:** Swagger OpenAPI (`/api/docs`) con bóveda multi-sesión JWT y filtro dinámico por rol
* **Calidad Global:** `ValidationPipe`, `AllExceptionsFilter` (respuestas de error uniformes) y `SanitizeResponseInterceptor` (exclusión automática de `password` y `tokenVersion`)

---

## Modelo de Datos y Diagrama Entidad-Relación (DER)

El diseño implementa **6 tablas normalizadas** y **5 enums** de negocio con soporte para **UUID v4**, códigos humanos (`TCK-0001`), **Soft Delete** (`deletedAt`, `deletedById`, `isActive`), **Hard Delete** controlado por integridad referencial, tiempos de **SLA**, calificación **CSAT (1–5)** y bitácora forense (`ticket_histories`).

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

El script `src/prisma/seed.ts` pobla usuarios activos para los 3 roles, un usuario dado de baja con Soft Delete, categorías activas/archivadas y tickets en todos los estados (`TCK-0001` a `TCK-0004`).

* **Contraseña común:** `Password123!`
* **Campo de inicio de sesión:** `ecorreo`

| Rol | Correo (`ecorreo`) | Nombre | Estado |
| :--- | :--- | :--- | :--- |
| **`ADMIN`** | `admin@helpdesk.local` | Roberto Trinidad | Activo |
| **`AGENTE`** | `agente.sofia@helpdesk.local` | Sofía Vargas | Activo |
| **`AGENTE`** | `agente.carlos@helpdesk.local` | Carlos Mendoza | Activo |
| **`EMPLEADO`** | `empleado.ana@helpdesk.local` | Ana Torres | Activo |
| **`EMPLEADO`** | `empleado.luis@helpdesk.local` | Luis Paredes | Activo |
| `EMPLEADO` | `baja@helpdesk.local` | Ex Colaborador | Soft Deleted (`isActive: false`) |

---

## Registro de cuenta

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

Para iniciar sesión, envía `POST /api/auth/login` con `ecorreo` y `password`; la respuesta incluye un JWT de acceso. El listado se consulta con `GET /api/users` y acepta el filtro opcional `role`, por ejemplo `GET /api/users?role=AGENTE`. Solo los roles `ADMIN` y `AGENTE` pueden acceder al listado.

El registro público siempre asigna `EMPLEADO` y rechaza el campo `role`. La creación de cuentas con roles internos (`ADMIN` o `AGENTE`) es responsabilidad exclusiva de un `ADMIN`; un empleado no puede asignarse esos roles.

---

## Reglas de Negocio, Roles y Ciclo de Vida

### Matriz de Permisos por Rol (`Role`)

| Recurso / Acción | `EMPLEADO` | `AGENTE` | `ADMIN` |
| :--- | :---: | :---: | :---: |
| **Usuarios y Roles** (`GET /users`, gestión de perfiles) | Solo su perfil; no puede listar ni asignarse roles internos | Puede listar usuarios y consultar su perfil | Puede listar y gestionar usuarios; único rol autorizado para crear cuentas internas |
| **Catálogo de Categorías** (`GET /categories`) | Lectura (activas) | Lectura (activas) | CRUD completo + Soft/Hard Delete |
| **Crear Ticket** (`POST /tasks`) | Sí (`creatorId` = JWT) | Sí | Sí |
| **Listar / Ver Tickets** (`GET /tasks`, `GET /tasks/:id`) | Solo tickets propios | Todos los tickets | Todos los tickets |
| **Asignar Agente** (`PATCH /tasks/:id/assign`) | No | Autoasignarse / reasignar | Asignar a cualquier `AGENTE` |
| **Cambiar Estado** (`PATCH /tasks/:id/status`) | Confirmar `CERRADO` | `EN_PROCESO` -> `RESUELTO` | Todas las transiciones válidas |
| **Comentarios** (`POST/GET /tasks/:id/comments`) | Solo en tickets propios (públicos) | Todos + notas internas (`isInternal`) | Todos + notas internas |
| **Calificación CSAT** (`PATCH /tasks/:id/rate`) | Solo en tickets propios (`RESUELTO`/`CERRADO`) | No | No |
| **Métricas y Exportación CSV** (`GET /tasks/metrics`) | No | Consulta de métricas | Métricas + Exportación CSV diaria |

### Reglas concretas de estado, conversación y notificaciones

- **AGENTE:** solo puede pasar `ABIERTO -> EN_PROCESO`, `EN_PROCESO -> RESUELTO` y `RESUELTO -> EN_PROCESO`.
- **EMPLEADO:** desde `RESUELTO` puede confirmar `CERRADO` o solicitar revisión en `EN_PROCESO`.
- **ADMIN:** puede ejecutar todas las transiciones válidas de la máquina de estados.
- **CERRADO:** no permite reabrirse ni cambiar a otro estado.
- Los comentarios devueltos por `GET /tasks/:id/comments` están ordenados por fecha y incluyen un objeto público `author` con `id`, `name` y `role`; nunca exponen `password` ni `tokenVersion`.
- Las notas internas no se muestran a empleados y no generan avisos para usuarios externos.
- Un comentario público notifica al creador y al agente asignado, excluyendo al autor del comentario y evitando duplicados.

### Máquina de Estados del Ticket (`TicketStatus`)

```text
ABIERTO ──► EN_PROCESO ──► RESUELTO ──► CERRADO (Estado final, no reabrible)
                ▲             │
                └─────────────┘ (Reapertura controlada si persiste la incidencia)
```

---

## Flujo de Trabajo Git & Scrum

1. Crear rama desde `main` por historia de usuario: `feat/nombre-modulo` o `fix/descripcion`.
2. Mantener commits atómicos siguiendo Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`).
3. Abrir **Pull Request** hacia `main` verificando compilación limpia (`pnpm run build` / `0 errors`) y revisión por al menos un compañero del equipo.
