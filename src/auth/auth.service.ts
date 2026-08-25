import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { EntityManager } from '@mikro-orm/postgresql';
import { compare, hash } from 'bcryptjs';
import { DuplicateResourceError } from '../common/domain/domain-error';
import { Player } from '../players/player.entity';
import { Wallet } from '../wallet/wallet.entity';
import { PlayerResponse, toPlayerResponse } from '../players/player.response';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { JwtPayload } from './jwt-payload';
import { RefreshTokenService } from './refresh-token.service';

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

const TIMING_SAFE_DUMMY_HASH =
  '$2b$10$CwTycUXWue0Thq9StjUM0uJ8.dS0Tz7Z0YQmYQ8pKQe3nFqUcxCPi';

@Injectable()
export class AuthService {
  constructor(
    private readonly em: EntityManager,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
    private readonly refreshTokens: RefreshTokenService,
  ) {}

  async register(dto: RegisterDto): Promise<PlayerResponse> {
    const email = dto.email.toLowerCase();
    const rounds = this.config.get<number>('BCRYPT_ROUNDS', 10);

    const player = await this.em.transactional(async (em) => {
      const existing = await em.findOne(Player, { email });

      if (existing) {
        throw new DuplicateResourceError('Player', 'email');
      }

      const created = new Player();
      created.email = email;
      created.name = dto.name;
      created.passwordHash = await hash(dto.password, rounds);

      const wallet = new Wallet();
      wallet.player = created;

      em.persist([created, wallet]);

      return created;
    });

    return toPlayerResponse(player);
  }

  async login(dto: LoginDto): Promise<AuthTokens> {
    const player = await this.em.findOne(Player, {
      email: dto.email.toLowerCase(),
    });

    const passwordMatches = await compare(
      dto.password,
      player?.passwordHash ?? TIMING_SAFE_DUMMY_HASH,
    );

    if (!player || !passwordMatches || !player.active) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const refreshToken = this.refreshTokens.issue(player);

    await this.em.flush();

    return { accessToken: await this.signToken(player), refreshToken };
  }

  async refresh(rawRefreshToken: string): Promise<AuthTokens> {
    const { player, refreshToken } =
      await this.refreshTokens.rotate(rawRefreshToken);

    return { accessToken: await this.signToken(player), refreshToken };
  }

  async logout(rawRefreshToken: string): Promise<void> {
    await this.refreshTokens.revoke(rawRefreshToken);
  }

  private async signToken(player: Player): Promise<string> {
    const payload: JwtPayload = {
      sub: player.id,
      email: player.email,
      role: player.role,
    };
    return this.jwtService.signAsync(payload);
  }
}
