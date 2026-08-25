import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import type { AuthenticatedUser } from '../auth/current-user.decorator';
import { FindPlayersQueryDto } from './dto/find-players-query.dto';
import { PlayersService } from './players.service';
import { toPlayerResponse } from './player.response';

@Controller('players')
@UseGuards(JwtAuthGuard)
export class PlayersController {
  constructor(private readonly playersService: PlayersService) {}

  @Get()
  async findAll(@Query() query: FindPlayersQueryDto) {
    const players = await this.playersService.findAll(query.active);
    return players.map(toPlayerResponse);
  }

  @Get('me')
  async findMe(@CurrentUser() user: AuthenticatedUser) {
    return toPlayerResponse(await this.playersService.findById(user.playerId));
  }

  @Get(':id')
  async findById(@Param('id', ParseUUIDPipe) id: string) {
    return toPlayerResponse(await this.playersService.findById(id));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deactivate(@Param('id', ParseUUIDPipe) id: string) {
    await this.playersService.deactivate(id);
  }
}
