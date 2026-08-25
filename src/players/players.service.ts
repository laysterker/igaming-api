import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { Player } from './player.entity';
import { DomainNotFoundError } from '../common/domain/domain-error';

@Injectable()
export class PlayersService {
  constructor(private readonly em: EntityManager) {}

  async findAll(active?: boolean): Promise<Player[]> {
    return this.em.find(Player, active === undefined ? {} : { active }, {
      orderBy: { createdAt: 'DESC' },
    });
  }

  async findById(id: string): Promise<Player> {
    const player = await this.em.findOne(Player, { id });

    if (!player) {
      throw new DomainNotFoundError('Player', id);
    }

    return player;
  }

  async findByEmail(email: string): Promise<Player | null> {
    return this.em.findOne(Player, { email: email.toLowerCase() });
  }

  async deactivate(id: string): Promise<void> {
    const player = await this.findById(id);
    player.active = false;
    await this.em.flush();
  }
}
