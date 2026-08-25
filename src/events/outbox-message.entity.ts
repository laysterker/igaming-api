import { randomUUID } from 'node:crypto';

export class OutboxMessage {
  id: string = randomUUID();
  eventId!: string;
  type!: string;
  payload!: Record<string, unknown>;
  createdAt: Date = new Date();
  publishedAt?: Date;
  attempts: number = 0;
  lastError?: string;

  markPublished(): void {
    this.publishedAt = new Date();
    this.lastError = undefined;
  }

  markFailed(reason: string): void {
    this.attempts += 1;
    this.lastError = reason.slice(0, 500);
  }
}
