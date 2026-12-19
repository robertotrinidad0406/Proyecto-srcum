// test/helpdesk-flow.e2e-spec.ts

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { createHmac } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter.js';
import { SanitizeResponseInterceptor } from '../src/common/interceptors/sanitize-response.interceptor.js';
import { createSpanishValidationException } from '../src/common/validation.js';
import { db } from '../src/prisma/db.js';

try {
  process.loadEnvFile();
} catch {}

// review: Helper para firmar JWT HS256 de prueba con el JWT_SECRET del entorno
function signTestJwt(user: {
  id: string;
  ecorreo: string;
  role: string;
  tokenVersion: number;
}) {
  const secret = process.env['JWT_SECRET']!;
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString(
    'base64url',
  );
  const payload = Buffer.from(
    JSON.stringify({
      sub: user.id,
      ecorreo: user.ecorreo,
      role: user.role,
      tokenVersion: user.tokenVersion,
      exp: Math.floor(Date.now() / 1000) + 3600,
    }),
  ).toString('base64url');
  const signature = createHmac('sha256', secret)
    .update(`${header}.${payload}`)
    .digest('base64url');
  return `${header}.${payload}.${signature}`;
}

describe('Help Desk API — Flujo Completo E2E (US-10 a US-21)', () => {
  let app: INestApplication;
  let adminToken: string;
  let agenteSofiaId: string;
  let agenteSofiaToken: string;
  let empleadoAnaToken: string;
  let empleadoLuisToken: string;
  let activeCategoryId: string;
  let createdTicketId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
        exceptionFactory: createSpanishValidationException,
      }),
    );
    app.useGlobalFilters(new AllExceptionsFilter());
    app.useGlobalInterceptors(new SanitizeResponseInterceptor());
    await app.init();

    // review: Obtiene usuarios del seed y una categoría activa para ejecutar pruebas reales
    const admin = await db.orm.public.User.select('id', 'ecorreo', 'role', 'tokenVersion')
      .where({ ecorreo: 'admin@helpdesk.local' })
      .first();
    const sofia = await db.orm.public.User.select('id', 'ecorreo', 'role', 'tokenVersion')
      .where({ ecorreo: 'agente.sofia@helpdesk.local' })
      .first();
    const ana = await db.orm.public.User.select('id', 'ecorreo', 'role', 'tokenVersion')
      .where({ ecorreo: 'empleado.ana@helpdesk.local' })
      .first();
    const luis = await db.orm.public.User.select('id', 'ecorreo', 'role', 'tokenVersion')
      .where({ ecorreo: 'empleado.luis@helpdesk.local' })
      .first();
    const cat = await db.orm.public.Category.select('id')
      .where((f) => f.deletedAt.isNull())
      .where((f) => f.isActive.eq(true))
      .first();

    agenteSofiaId = sofia!.id;
    activeCategoryId = cat!.id;
    adminToken = signTestJwt(admin!);
    agenteSofiaToken = signTestJwt(sofia!);
    empleadoAnaToken = signTestJwt(ana!);
    empleadoLuisToken = signTestJwt(luis!);
  });

  afterAll(async () => {
    await app.close();
  });

  it('1. Bloquea acceso sin JWT con 401 y formato de error uniforme (US-21)', async () => {
    const res = await request(app.getHttpServer()).get('/api/tasks').expect(401);
    expect(res.body).toHaveProperty('statusCode', 401);
    expect(res.body).toHaveProperty('message');
    expect(res.body).toHaveProperty('timestamp');
  });

  it('2. EMPLEADO (Ana) reporta una incidencia por WhatsApp (US-10)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/tasks')
      .set('Authorization', `Bearer ${empleadoAnaToken}`)
      .send({
        title: 'Prueba E2E: Error en impresora de piso 2',
        description: 'No imprime documentos PDF desde red local.',
        categoryId: activeCategoryId,
        priority: 'ALTA',
        channel: 'WHATSAPP',
        contactInfo: '+51 987 654 111',
      })
      .expect(201);

    expect(res.body.ticket.status).toBe('ABIERTO');
    expect(res.body.ticket.code).toMatch(/^TCK-\d{4}$/);
    createdTicketId = res.body.ticket.id;
  });

  it('3. Impide IDOR: otro EMPLEADO (Luis) recibe 403 al intentar ver el ticket de Ana (US-11)', async () => {
    await request(app.getHttpServer())
      .get(`/api/tasks/${createdTicketId}`)
      .set('Authorization', `Bearer ${empleadoLuisToken}`)
      .expect(403);
  });

  it('4. ADMIN asigna el ticket a AGENTE Sofía y pasa a EN_PROCESO (US-14)', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/tasks/${createdTicketId}/assign`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ assigneeId: agenteSofiaId })
      .expect(200);

    expect(res.body.ticket.status).toBe('EN_PROCESO');
    expect(res.body.ticket.assigneeId).toBe(agenteSofiaId);
  });

  it('5. AGENTE comenta y marca el ticket como RESUELTO notificando a Ana (US-13, US-15, US-19, US-20)', async () => {
    await request(app.getHttpServer())
      .post(`/api/tasks/${createdTicketId}/comments`)
      .set('Authorization', `Bearer ${agenteSofiaToken}`)
      .send({ content: 'Driver reinstalado correctamente, por favor valida.' })
      .expect(201);

    const statusRes = await request(app.getHttpServer())
      .patch(`/api/tasks/${createdTicketId}/status`)
      .set('Authorization', `Bearer ${agenteSofiaToken}`)
      .send({ status: 'RESUELTO' })
      .expect(200);

    expect(statusRes.body.ticket.status).toBe('RESUELTO');
  });

  it('6. EMPLEADO (Ana) confirma CERRADO, califica CSAT (5 estrellas) y no se puede comentar tras cierre', async () => {
    await request(app.getHttpServer())
      .patch(`/api/tasks/${createdTicketId}/status`)
      .set('Authorization', `Bearer ${empleadoAnaToken}`)
      .send({ status: 'CERRADO' })
      .expect(200);

    const rateRes = await request(app.getHttpServer())
      .patch(`/api/tasks/${createdTicketId}/rate`)
      .set('Authorization', `Bearer ${empleadoAnaToken}`)
      .send({ rating: 5, ratingComment: 'Excelente soporte.' })
      .expect(200);

    expect(rateRes.body.ticket.rating).toBe(5);

    // review: No permite comentarios sobre ticket CERRADO
    await request(app.getHttpServer())
      .post(`/api/tasks/${createdTicketId}/comments`)
      .set('Authorization', `Bearer ${empleadoAnaToken}`)
      .send({ content: 'Intentando comentar después del cierre' })
      .expect(400);
  });

  it(
    '7. Consulta paginación, métricas agregadas y exportación CSV Latin-1 (US-17)',
    async () => {
      const listRes = await request(app.getHttpServer())
        .get('/api/tasks?page=1&limit=5')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(listRes.body).toHaveProperty('data');
      expect(listRes.body.meta).toMatchObject({ page: 1, limit: 5 });

      const metricsRes = await request(app.getHttpServer())
        .get('/api/tasks/metrics')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(metricsRes.body).toHaveProperty('byStatus');
      expect(metricsRes.body).toHaveProperty('byCategory');

      const csvRes = await request(app.getHttpServer())
        .get('/api/tasks/metrics/productivity/export')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(csvRes.headers['content-type']).toContain('text/csv');
    },
    15000,
  );
});
