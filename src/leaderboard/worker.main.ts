import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { WorkerModule } from './worker.module';

async function bootstrap() {
  const app = await NestFactory.create(WorkerModule);

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.enableShutdownHooks();

  const port = Number(process.env.LEADERBOARD_PORT ?? 3001);
  await app.listen(port, '0.0.0.0');

  new Logger('LeaderboardWorker').log(`Listening on port ${port}`);
}

void bootstrap();
