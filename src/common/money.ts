export const BPS_PER_UNIT = 10_000;

export function payoutFor(amount: number, multiplierBps: number): number {
  return Math.floor((amount * multiplierBps) / BPS_PER_UNIT);
}

export function isPositiveInteger(value: number): boolean {
  return Number.isInteger(value) && value > 0;
}

export function formatChips(amount: number): string {
  return new Intl.NumberFormat('pt-BR').format(amount);
}
