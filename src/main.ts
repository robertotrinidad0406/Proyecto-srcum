// src/main.ts

import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule, ObserveInstrument } from './app.module.js';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter.js';
import { SanitizeResponseInterceptor } from './common/interceptors/sanitize-response.interceptor.js';
import { createSpanishValidationException } from './common/validation.js';
import { swaggerCustomJsStr } from './config/swagger-custom.js';
import {
  SWAGGER_API_DESCRIPTION,
  SWAGGER_API_TITLE,
  SWAGGER_API_VERSION,
} from './config/swagger-docs.js';

// review: Carga .env de forma nativa en Node.js (evitando import 'dotenv/config'); ignora si en producción las variables vienen del sistema
try {
  process.loadEnvFile();
} catch {}

async function bootstrap() {
  // review: Inicializa NestJS conservando la instrumentación de NestJS Observe del starter
  const app = await NestFactory.create(AppModule, {
    instrument: ObserveInstrument,
  });

  // review: Prefijo global de API (/api) y CORS listo para Swagger y futuro Frontend
  const apiPrefix = process.env.API_PREFIX ?? 'api';
  app.setGlobalPrefix(apiPrefix);

  const rawCors = process.env.CORS_ORIGIN;
  const corsOrigin =
    !rawCors || rawCors === '*'
      ? '*'
      : rawCors.split(',').map((origin) => origin.trim());

  app.enableCors({
    origin: corsOrigin,
    credentials: true,
  });

  // review: Validación estricta de DTOs, filtro uniforme de errores y sanitización de respuestas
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

  // review: Configuración de Swagger OpenAPI con Bearer JWT y script interactivo por roles
  const swaggerConfig = new DocumentBuilder()
    .setTitle(SWAGGER_API_TITLE)
    .setDescription(SWAGGER_API_DESCRIPTION)
    .setVersion(SWAGGER_API_VERSION)
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Ingresa el token JWT generado en /api/auth/login',
      },
      'bearer',
    )
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup(`${apiPrefix}/docs`, app, document, {
    customJsStr: swaggerCustomJsStr,
    swaggerOptions: {
      persistAuthorization: true,
      docExpansion: 'list',
      defaultModelsExpandDepth: 0,
      filter: true,
      displayRequestDuration: true,
    },

  });

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  console.log(`Servidor corriendo en: http://localhost:${port}/${apiPrefix}`);
  console.log(`Documentación Swagger UI: http://localhost:${port}/${apiPrefix}/docs`);
}

await bootstrap();
