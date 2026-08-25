import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.decorator';
import type { AuthenticatedUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { PlayerRole } from '../auth/player-role';
import { CreateRoundDto } from './dto/create-round.dto';
import { PlaceBetDto } from './dto/place-bet.dto';
import { SettleRoundDto } from './dto/settle-round.dto';
import { RoundsService } from './rounds.service';
import { toBetResponse, toRoundResponse } from './game.response';

@Controller('rounds')
@UseGuards(JwtAuthGuard, RolesGuard)
export class RoundsController {
  constructor(private readonly roundsService: RoundsService) {}

  @Post()
  @Roles(PlayerRole.OPERATOR)
  async create(@Body() dto: CreateRoundDto) {
    const round = await this.roundsService.createRound(dto.payoutMultiplierBps);
    return toRoundResponse(round);
  }

  @Get(':id')
  async findById(@Param('id', ParseUUIDPipe) id: string) {
    return toRoundResponse(await this.roundsService.findById(id));
  }

  @Get(':id/bets')
  async listBets(@Param('id', ParseUUIDPipe) id: string) {
    const bets = await this.roundsService.listBets(id);
    return bets.map(toBetResponse);
  }

  @Post(':id/bets')
  async placeBet(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: PlaceBetDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    const bet = await this.roundsService.placeBet(
      id,
      user.playerId,
      dto.amount,
      dto.selection,
      idempotencyKey || undefined,
    );

    return toBetResponse(bet);
  }

  @Post(':id/close')
  @Roles(PlayerRole.OPERATOR)
  @HttpCode(HttpStatus.OK)
  async close(@Param('id', ParseUUIDPipe) id: string) {
    return toRoundResponse(await this.roundsService.closeRound(id));
  }

  @Post(':id/settle')
  @Roles(PlayerRole.OPERATOR)
  @HttpCode(HttpStatus.OK)
  async settle(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SettleRoundDto,
  ) {
    const { round, event } = await this.roundsService.settleRound(
      id,
      dto.winningSelection,
    );

    return { round: toRoundResponse(round), results: event.results };
  }
}
