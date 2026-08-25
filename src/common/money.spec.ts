import { BPS_PER_UNIT, isPositiveInteger, payoutFor } from './money';

describe('payoutFor', () => {
  it('devolve o proprio valor num multiplicador de 1.00x', () => {
    expect(payoutFor(1000, BPS_PER_UNIT)).toBe(1000);
  });

  it('dobra o valor num multiplicador de 2.00x', () => {
    expect(payoutFor(3000, 20_000)).toBe(6000);
  });

  it('trunca para baixo em vez de gerar fracao de ficha', () => {
    expect(payoutFor(3, 15_000)).toBe(4);
    expect(payoutFor(1, 15_000)).toBe(1);
  });

  it('nunca devolve numero quebrado', () => {
    for (const amount of [1, 7, 13, 99, 12_345]) {
      for (const bps of [10_001, 12_500, 33_333]) {
        expect(Number.isInteger(payoutFor(amount, bps))).toBe(true);
      }
    }
  });
});

describe('isPositiveInteger', () => {
  it('aceita inteiro positivo', () => {
    expect(isPositiveInteger(1)).toBe(true);
  });

  it('rejeita zero, negativo e fracionario', () => {
    expect(isPositiveInteger(0)).toBe(false);
    expect(isPositiveInteger(-5)).toBe(false);
    expect(isPositiveInteger(1.5)).toBe(false);
  });
});
