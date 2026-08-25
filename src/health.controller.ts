import { Controller, Get } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';

@Controller('health')
export class HealthController {
  constructor(private readonly em: EntityManager) {}

  @Get()
  async check() {
    let database = false;

    try {
      await this.em.getConnection().execute('select 1');
      database = true;
    } catch {
      database = false;
    }

    return {
      status: database ? 'ok' : 'degraded',
      database,
      uptime: Math.round(process.uptime()),
    };
  }
}
