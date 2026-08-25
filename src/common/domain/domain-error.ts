export abstract class DomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
    Error.captureStackTrace?.(this, new.target);
  }
}

export class InsufficientFundsError extends DomainError {
  constructor(
    readonly required: number,
    readonly available: number,
  ) {
    super(`Insufficient funds: required ${required}, available ${available}`);
  }
}

export class InvalidStateTransitionError extends DomainError {
  constructor(
    readonly entity: string,
    readonly from: string,
    readonly to: string,
  ) {
    super(`Cannot transition ${entity} from ${from} to ${to}`);
  }
}

export class DomainNotFoundError extends DomainError {
  constructor(
    readonly entity: string,
    readonly identifier: string,
  ) {
    super(`${entity} not found: ${identifier}`);
  }
}

export class DuplicateResourceError extends DomainError {
  constructor(
    readonly entity: string,
    readonly field: string,
  ) {
    super(`${entity} with this ${field} already exists`);
  }
}

export class DomainValidationError extends DomainError {}
