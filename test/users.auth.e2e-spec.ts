// test/users.auth.e2e-spec.ts
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AuthModule } from '../src/auth/auth.module.js';
import { JwtAuthGuard } from '../src/common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../src/common/guards/roles.guard.js';
import { createSpanishValidationException } from '../src/common/validation.js';
import { PrismaModule } from '../src/prisma/prisma.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { UsersModule } from '../src/users/users.module.js';

type TestUser = {
  id: string;
  name: string;
  ecorreo: string;
  phone: string | null;
  password: string;
  role: 'ADMIN' | 'AGENTE' | 'EMPLEADO';
  isActive: boolean;
  tokenVersion: number;
  deletedAt: Date | null;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

function getStringField(value: unknown, key: string): string | undefined {
  if (typeof value !== 'object' || value === null || !(key in value)) {
    return undefined;
  }

  const field = (value as Record<string, unknown>)[key];
  return typeof field === 'string' ? field : undefined;
}

function createPrismaMock(users: TestUser[]) {
  const userModel = {
    select: vi.fn((...fields: string[]) => {
      const filters: unknown[] = [];
      const query = {
        where(filter: unknown) {
          filters.push(filter);
          return query;
        },
        orderBy() {
          return query;
        },
        async first() {
          const id = filters
            .map((filter) => getStringField(filter, 'id'))
            .find((value) => value !== undefined);
          const ecorreo = filters
            .map((filter) => getStringField(filter, 'ecorreo'))
            .find((value) => value !== undefined);
          const user = users.find(
            (candidate) => candidate.id === id || candidate.ecorreo === ecorreo,
          );
          return user
            ? Object.fromEntries(
                fields.map((field) => [field, user[field as keyof TestUser]]),
              )
            : null;
        },
        
        async all() {
          let role: string | undefined;
          let onlyActive = false;

          for (const filter of filters) {
            if (typeof filter === 'function') {
              const proxy = {
                role: {
                  eq: (val: string) => {
                    role = val;
                  },
                },
                isActive: {
                  eq: (val: boolean) => {
                    onlyActive = val;
                  },
                },
                deletedAt: {
                  isNull: () => {},
                },
              };
              (filter as (f: unknown) => void)(proxy);
            } else {
              role = role ?? getStringField(filter, 'role');
            }
          }

          return users
            .filter(
              (user) =>
                user.deletedAt === null &&
                (!onlyActive || user.isActive) &&
                (!role || user.role === role),
            )
            .map((user) =>
              Object.fromEntries(
                fields.map((field) => [field, user[field as keyof TestUser]]),
              ),
            );
        },

        async *[Symbol.asyncIterator]() {
          const items = await query.all();
          for (const item of items) {
            yield item;
          }
        },
      };
      return query;
    }),

    where: vi.fn(() => ({
      update: vi.fn().mockResolvedValue({}),
    })),
  };

  return { orm: { public: { User: userModel } } };
}

describe('Users authorization (e2e)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let users: TestUser[];

  beforeEach(async () => {
    const password = await bcrypt.hash('ClaveSegura123', 10);
    const now = new Date('2026-01-01T00:00:00.000Z');
    users = [
      {
        id: 'admin-id',
        name: 'Roberto Trinidad',
        ecorreo: 'admin@helpdesk.local',
        phone: null,
        password,
        role: 'ADMIN',
        isActive: true,
        tokenVersion: 1,
        deletedAt: null,
        lastLoginAt: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'agent-id',
        name: 'Sofía Vargas',
        ecorreo: 'agente.sofia@helpdesk.local',
        phone: null,
        password,
        role: 'AGENTE',
        isActive: true,
        tokenVersion: 1,
        deletedAt: null,
        lastLoginAt: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'employee-id',
        name: 'Ana Torres',
        ecorreo: 'empleado.ana@helpdesk.local',
        phone: null,
        password,
        role: 'EMPLEADO',
        isActive: true,
        tokenVersion: 1,
        deletedAt: null,
        lastLoginAt: null,
        createdAt: now,
        updatedAt: now,
      },
    ];

    const moduleRef = await Test.createTestingModule({
      imports: [
        JwtModule.register({
          global: true,
          secret: 'integration-test-secret-of-at-least-32-bytes',
          signOptions: { expiresIn: '1h' },
        }),
        PrismaModule,
        AuthModule,
        UsersModule,
      ],
      providers: [
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
      ],
    })
      .overrideProvider(PrismaService)
      .useValue(createPrismaMock(users))
      .compile();

    app = moduleRef.createNestApplication();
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
    jwtService = moduleRef.get(JwtService);
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  async function login(ecorreo: string) {
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ ecorreo, password: 'ClaveSegura123' })
      .expect(200);
    return (response.body as { access_token: string }).access_token;
  }

  it('requires authentication, filters the public projection, and enforces roles', async () => {
    await request(app.getHttpServer()).get('/api/users').expect(401);

    const adminToken = await login('admin@helpdesk.local');
    const response = await request(app.getHttpServer())
      .get('/api/users?role=AGENTE')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(response.body).toHaveLength(1);
    expect(response.body[0]).toMatchObject({
      id: 'agent-id',
      role: 'AGENTE',
    });
    expect(response.body[0]).not.toHaveProperty('password');
    expect(response.body[0]).not.toHaveProperty('tokenVersion');

    const employeeToken = await login('empleado.ana@helpdesk.local');
    await request(app.getHttpServer())
      .get('/api/users')
      .set('Authorization', `Bearer ${employeeToken}`)
      .expect(403);
  });

  it('rejects role filters outside the schema enum', async () => {
    const agentToken = await login('agente.sofia@helpdesk.local');

    const response = await request(app.getHttpServer())
      .get('/api/users?role=SUPERADMIN')
      .set('Authorization', `Bearer ${agentToken}`)
      .expect(400);

    expect(response.body.message).toContain(
      'El rol debe ser ADMIN, AGENTE o EMPLEADO.',
    );
  });

  it('signs a valid JWT payload with sub, role and tokenVersion', async () => {
    const token = await jwtService.signAsync({
      sub: 'employee-id',
      ecorreo: 'empleado.ana@helpdesk.local',
      role: 'EMPLEADO',
      tokenVersion: 1,
    });

    expect(typeof token).toBe('string');
    expect(token.split('.')).toHaveLength(3);
  });
});
