import {
  Body,
  Controller,
  Get,
  Headers,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.decorator';
import type { AuthenticatedUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { DepositDto } from './dto/deposit.dto';
import { LedgerQueryDto } from './dto/ledger-query.dto';
import { WalletService } from './wallet.service';
import { toLedgerEntryResponse, toWalletResponse } from './wallet.response';

@Controller('wallet')
@UseGuards(JwtAuthGuard)
export class WalletController {
  constructor(private readonly walletService: WalletService) {}

  @Get('me')
  async getMyWallet(@CurrentUser() user: AuthenticatedUser) {
    const wallet = await this.walletService.getByPlayerId(user.playerId);
    return toWalletResponse(wallet);
  }

  @Get('me/ledger')
  async getMyLedger(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: LedgerQueryDto,
  ) {
    const [entries, total] = await this.walletService.listEntries(
      user.playerId,
      query.limit ?? 20,
      query.offset ?? 0,
    );

    return {
      total,
      limit: query.limit ?? 20,
      offset: query.offset ?? 0,
      items: entries.map(toLedgerEntryResponse),
    };
  }

  @Post('me/deposit')
  async deposit(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: DepositDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    const entry = await this.walletService.deposit(user.playerId, dto.amount, {
      idempotencyKey: idempotencyKey || undefined,
    });

    return toLedgerEntryResponse(entry);
  }
}
