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
import {
  BetResponse,
  RoundResponse,
  SettleRoundResponse,
  toBetResponse,
  toRoundResponse,
} from './game.response';
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiHeader,
  ApiOkResponse,
  ApiTags,
  ApiBearerAuth,
} from '@nestjs/swagger';

@ApiTags('rounds')
@ApiBearerAuth('bearer')
@Controller('rounds')
@UseGuards(JwtAuthGuard, RolesGuard)
export class RoundsController {
  constructor(private readonly roundsService: RoundsService) {}

  @Post()
  @Roles(PlayerRole.OPERATOR)
  @ApiCreatedResponse({ type: RoundResponse })
  @ApiForbiddenResponse({ description: 'Exige papel OPERATOR' })
  async create(@Body() dto: CreateRoundDto) {
    const round = await this.roundsService.createRound(dto.payoutMultiplierBps);
    return toRoundResponse(round);
  }

  @Get(':id')
  @ApiOkResponse({ type: RoundResponse })
  async findById(@Param('id', ParseUUIDPipe) id: string) {
    return toRoundResponse(await this.roundsService.findById(id));
  }

  @Get(':id/bets')
  @ApiOkResponse({ type: [BetResponse] })
  async listBets(@Param('id', ParseUUIDPipe) id: string) {
    const bets = await this.roundsService.listBets(id);
    return bets.map(toBetResponse);
  }

  @Post(':id/bets')
  @ApiCreatedResponse({ type: BetResponse })
  @ApiConflictResponse({
    description: 'Saldo insuficiente ou rodada nao aberta',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    description: 'Repetir a mesma chave nao aposta de novo',
  })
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
  @ApiOkResponse({ type: RoundResponse })
  @ApiForbiddenResponse({ description: 'Exige papel OPERATOR' })
  @ApiConflictResponse({ description: 'Rodada nao esta aberta' })
  @HttpCode(HttpStatus.OK)
  async close(@Param('id', ParseUUIDPipe) id: string) {
    return toRoundResponse(await this.roundsService.closeRound(id));
  }

  @Post(':id/settle')
  @Roles(PlayerRole.OPERATOR)
  @ApiOkResponse({ type: SettleRoundResponse })
  @ApiForbiddenResponse({ description: 'Exige papel OPERATOR' })
  @ApiConflictResponse({ description: 'Rodada nao esta fechada' })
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
