import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'node:path';
import { Logger as PinoLogger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { DomainExceptionFilter } from './common/filters/domain-exception.filter';

function setupSwagger(app: NestExpressApplication): void {
  const config = new DocumentBuilder()
    .setTitle('iGaming API')
    .setDescription(
      'API de jogo multiplayer com carteira de fichas virtuais. ' +
        'Valores monetarios sao inteiros na menor unidade. ' +
        'O ledger e append-only: correcao e lancamento novo, nunca UPDATE.',
    )
    .setVersion('0.0.1')
    .addBearerAuth(
      { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      'bearer',
    )
    .addTag('auth', 'Registro e login')
    .addTag('players', 'Jogadores')
    .addTag('wallet', 'Carteira e extrato')
    .addTag('rounds', 'Rodadas e apostas')
    .addTag('analytics', 'Relatorios do operador')
    .addTag('health', 'Liveness e readiness')
    .build();

  const document = SwaggerModule.createDocument(app, config);

  SwaggerModule.setup('docs', app, document, {
    swaggerOptions: { persistAuthorization: true },
    customSiteTitle: 'iGaming API',
  });
}

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
  });

  app.useLogger(app.get(PinoLogger));

  // Atras do proxy do Fly o socket ve o IP do proxy, nao o do cliente.
  // Sem isto, o rate limit (que chaveia em req.ip) junta todo mundo num balde so.
  // O numero e de hops confiaveis: 1 no Fly, 0 local. Nunca use `true`, que
  // aceitaria qualquer X-Forwarded-For forjado pelo cliente.
  const trustProxyHops = Number(process.env.TRUST_PROXY_HOPS ?? 0);
  if (trustProxyHops > 0) {
    app.set('trust proxy', trustProxyHops);
  }

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.useGlobalFilters(new DomainExceptionFilter());
  app.useStaticAssets(join(__dirname, 'analytics', 'public'), {
    prefix: '/dashboard',
  });

  setupSwagger(app);

  app.enableShutdownHooks();

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port, '0.0.0.0');

  const logger = new Logger('Bootstrap');
  logger.log(`API listening on port ${port}`);
  logger.log(`Dashboard on http://localhost:${port}/dashboard/`);
  logger.log(`OpenAPI on http://localhost:${port}/docs`);
}

void bootstrap();
