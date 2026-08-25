import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  DomainError,
  DomainNotFoundError,
  DomainValidationError,
  DuplicateResourceError,
  InsufficientFundsError,
  InvalidStateTransitionError,
} from '../domain/domain-error';

const STATUS_BY_ERROR_NAME: Record<string, HttpStatus> = {
  [InsufficientFundsError.name]: HttpStatus.CONFLICT,
  [InvalidStateTransitionError.name]: HttpStatus.CONFLICT,
  [DuplicateResourceError.name]: HttpStatus.CONFLICT,
  [DomainNotFoundError.name]: HttpStatus.NOT_FOUND,
  [DomainValidationError.name]: HttpStatus.BAD_REQUEST,
};

@Catch(DomainError)
export class DomainExceptionFilter implements ExceptionFilter<DomainError> {
  private readonly logger = new Logger(DomainExceptionFilter.name);

  catch(exception: DomainError, host: ArgumentsHost) {
    const status =
      STATUS_BY_ERROR_NAME[exception.name] ?? HttpStatus.BAD_REQUEST;

    if (host.getType() !== 'http') {
      this.logger.warn(`${exception.name}: ${exception.message}`);
      throw exception;
    }

    host.switchToHttp().getResponse<Response>().status(status).json({
      statusCode: status,
      error: exception.name,
      message: exception.message,
    });
  }
}
