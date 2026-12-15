import { plainToInstance } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Min,
  MinLength,
  ValidateIf,
  validateSync,
} from 'class-validator';

export class EnvironmentVariables {
  @IsInt()
  PORT: number = 3000;

  @IsInt()
  @Min(0)
  TRUST_PROXY_HOPS: number = 0;

  @IsInt()
  LEADERBOARD_PORT: number = 3001;

  @IsString()
  @IsOptional()
  DATABASE_URL?: string;

  @IsString()
  @IsOptional()
  DB_SSL?: string;

  @IsString()
  @IsOptional()
  DB_SSL_REJECT_UNAUTHORIZED?: string;

  @ValidateIf((env: EnvironmentVariables) => !env.DATABASE_URL)
  @IsString()
  @IsNotEmpty()
  DB_HOST: string;

  @ValidateIf((env: EnvironmentVariables) => !env.DATABASE_URL)
  @IsInt()
  DB_PORT: number;

  @ValidateIf((env: EnvironmentVariables) => !env.DATABASE_URL)
  @IsString()
  @IsNotEmpty()
  POSTGRES_DB: string;

  @ValidateIf((env: EnvironmentVariables) => !env.DATABASE_URL)
  @IsString()
  @IsNotEmpty()
  POSTGRES_USER: string;

  @ValidateIf((env: EnvironmentVariables) => !env.DATABASE_URL)
  @IsString()
  @IsNotEmpty()
  POSTGRES_PASSWORD: string;

  @IsString()
  @MinLength(32)
  JWT_SECRET: string;

  @IsString()
  @IsNotEmpty()
  JWT_EXPIRES_IN: string = '1h';

  @IsInt()
  BCRYPT_ROUNDS: number = 10;

  @IsInt()
  REFRESH_TOKEN_DAYS: number = 30;

  @IsInt()
  OUTBOX_POLL_MS: number = 2000;

  @IsInt()
  OUTBOX_BATCH_SIZE: number = 20;

  @IsString()
  @IsNotEmpty()
  LOG_LEVEL: string = 'info';

  @IsInt()
  THROTTLE_TTL: number = 60_000;

  @IsInt()
  THROTTLE_LIMIT: number = 100;

  @IsString()
  @IsNotEmpty()
  AWS_REGION: string;

  // Vazio ou ausente usa o endpoint padrao da AWS; local aponta pro LocalStack.
  @IsString()
  @IsOptional()
  AWS_ENDPOINT?: string;

  @IsString()
  @IsNotEmpty()
  AWS_ACCESS_KEY_ID: string;

  @IsString()
  @IsNotEmpty()
  AWS_SECRET_ACCESS_KEY: string;

  @IsString()
  @IsOptional()
  SNS_TOPIC_ARN?: string;

  @IsString()
  @IsOptional()
  SQS_QUEUE_URL?: string;
}

export function validateEnv(raw: Record<string, unknown>) {
  const parsed = plainToInstance(EnvironmentVariables, raw, {
    enableImplicitConversion: true,
    exposeDefaultValues: true,
  });

  const errors = validateSync(parsed, { skipMissingProperties: false });

  if (errors.length > 0) {
    const details = errors
      .map(
        (e) =>
          `${e.property}: ${Object.values(e.constraints ?? {}).join(', ')}`,
      )
      .join('\n  ');
    throw new Error(`Invalid environment configuration:\n  ${details}`);
  }

  return parsed;
}
