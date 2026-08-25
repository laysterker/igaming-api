import { DomainValidationError } from '../common/domain/domain-error';
import { LedgerEntry } from './ledger-entry.entity';

export interface LedgerCursor {
  createdAt: Date;
  id: string;
}

const SEPARATOR = '|';

export function encodeLedgerCursor(entry: LedgerEntry): string {
  const raw = `${entry.createdAt.toISOString()}${SEPARATOR}${entry.id}`;

  return Buffer.from(raw, 'utf8').toString('base64url');
}

export function decodeLedgerCursor(cursor: string): LedgerCursor {
  const raw = Buffer.from(cursor, 'base64url').toString('utf8');
  const [isoDate, id] = raw.split(SEPARATOR);
  const createdAt = new Date(isoDate ?? '');

  if (!id || Number.isNaN(createdAt.getTime())) {
    throw new DomainValidationError('Invalid ledger cursor');
  }

  return { createdAt, id };
}
