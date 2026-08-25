import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import type { DefaultEventsMap } from 'socket.io';
import { JwtPayload } from '../auth/jwt-payload';
import { RoundSettledEvent } from '../events/event-types';

interface GameSocketData {
  playerId?: string;
}

type GameSocket = Socket<
  DefaultEventsMap,
  DefaultEventsMap,
  DefaultEventsMap,
  GameSocketData
>;

function roomFor(roundId: string): string {
  return `round:${roundId}`;
}

@WebSocketGateway({ namespace: '/game', cors: { origin: '*' } })
export class GameGateway implements OnGatewayConnection {
  private readonly logger = new Logger(GameGateway.name);

  @WebSocketServer()
  server: Server;

  constructor(private readonly jwtService: JwtService) {}

  async handleConnection(client: GameSocket): Promise<void> {
    const raw =
      (client.handshake.auth?.token as string | undefined) ??
      client.handshake.headers.authorization?.replace(/^Bearer\s+/i, '');

    if (!raw) {
      client.disconnect(true);
      return;
    }

    try {
      const payload = await this.jwtService.verifyAsync<JwtPayload>(raw);
      client.data.playerId = payload.sub;
    } catch {
      this.logger.warn('Rejected socket with invalid token');
      client.disconnect(true);
    }
  }

  @SubscribeMessage('round.join')
  joinRound(
    @ConnectedSocket() client: GameSocket,
    @MessageBody() body: { roundId: string },
  ) {
    void client.join(roomFor(body.roundId));
    return { joined: body.roundId };
  }

  @SubscribeMessage('round.leave')
  leaveRound(
    @ConnectedSocket() client: GameSocket,
    @MessageBody() body: { roundId: string },
  ) {
    void client.leave(roomFor(body.roundId));
    return { left: body.roundId };
  }

  emitRoundOpened(payload: {
    roundId: string;
    payoutMultiplierBps: number;
  }): void {
    this.server?.emit('round.opened', payload);
  }

  emitBetPlaced(payload: {
    roundId: string;
    betId: string;
    playerId: string;
    amount: number;
    selection: string;
  }): void {
    this.server?.to(roomFor(payload.roundId)).emit('bet.placed', payload);
  }

  emitRoundClosed(payload: { roundId: string }): void {
    this.server?.to(roomFor(payload.roundId)).emit('round.closed', payload);
  }

  emitRoundSettled(event: RoundSettledEvent): void {
    this.server?.to(roomFor(event.roundId)).emit('round.settled', event);
  }
}
