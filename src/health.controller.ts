import {
  Controller,
  Get,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { EntityManager } from '@mikro-orm/postgresql';
import {
  ApiOkResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';

@ApiTags('health')
@Controller('health')
@SkipThrottle()
export class HealthController {
  private readonly logger = new Logger(HealthController.name);

  constructor(private readonly em: EntityManager) {}

  @Get()
  async check() {
    const database = await this.pingDatabase();

    return {
      status: database ? 'ok' : 'degraded',
      database,
      uptime: Math.round(process.uptime()),
    };
  }

  @Get('live')
  @ApiOkResponse({ description: 'Processo de pe' })
  live() {
    return {
      status: 'live',
      uptime: Math.round(process.uptime()),
    };
  }

  @Get('ready')
  @ApiOkResponse({ description: 'Banco respondendo' })
  @ApiServiceUnavailableResponse({ description: 'Banco fora do ar' })
  async ready() {
    const database = await this.pingDatabase();

    if (!database) {
      throw new ServiceUnavailableException({
        status: 'not-ready',
        database: false,
      });
    }

    return {
      status: 'ready',
      database: true,
    };
  }

  private async pingDatabase(): Promise<boolean> {
    try {
      await this.em.getConnection().execute('select 1');
      return true;
    } catch (error) {
      this.logger.warn(`Readiness check failed: ${describeError(error)}`);

      return false;
    }
  }
}

function describeError(error: unknown): string {
  if (error instanceof AggregateError && error.errors.length > 0) {
    return describeError(error.errors[0]);
  }

  if (error instanceof Error) {
    return error.message || error.name;
  }

  return String(error);
}
