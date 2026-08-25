import { InvalidStateTransitionError } from '../common/domain/domain-error';
import { GameRound, RoundStatus } from './game-round.entity';

function novaRodada(): GameRound {
  const round = new GameRound();
  round.payoutMultiplierBps = 20_000;
  return round;
}

describe('GameRound', () => {
  it('nasce OPEN e aceita apostas', () => {
    const round = novaRodada();

    expect(round.status).toBe(RoundStatus.OPEN);
    expect(() => round.assertAcceptingBets()).not.toThrow();
  });

  it('OPEN -> CLOSED marca closedAt', () => {
    const round = novaRodada();
    round.close();

    expect(round.status).toBe(RoundStatus.CLOSED);
    expect(round.closedAt).toBeInstanceOf(Date);
  });

  it('recusa aposta depois de fechada', () => {
    const round = novaRodada();
    round.close();

    expect(() => round.assertAcceptingBets()).toThrow(
      InvalidStateTransitionError,
    );
  });

  it('recusa fechar duas vezes', () => {
    const round = novaRodada();
    round.close();

    expect(() => round.close()).toThrow(InvalidStateTransitionError);
  });

  it('recusa liquidar rodada ainda aberta', () => {
    const round = novaRodada();

    expect(() => round.settle('vermelho')).toThrow(InvalidStateTransitionError);
  });

  it('CLOSED -> SETTLED grava o resultado', () => {
    const round = novaRodada();
    round.close();
    round.settle('vermelho');

    expect(round.status).toBe(RoundStatus.SETTLED);
    expect(round.winningSelection).toBe('vermelho');
    expect(round.settledAt).toBeInstanceOf(Date);
  });

  it('recusa liquidar duas vezes', () => {
    const round = novaRodada();
    round.close();
    round.settle('vermelho');

    expect(() => round.settle('azul')).toThrow(InvalidStateTransitionError);
  });
});
