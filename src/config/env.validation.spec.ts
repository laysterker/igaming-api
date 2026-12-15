import 'reflect-metadata';
import { validateEnv } from './env.validation';

const BASE = {
  JWT_SECRET: 'x'.repeat(32),
  AWS_REGION: 'us-east-1',
  AWS_ACCESS_KEY_ID: 'nao-usado',
  AWS_SECRET_ACCESS_KEY: 'nao-usado',
};

const DB_FIELDS = {
  DB_HOST: 'localhost',
  DB_PORT: '5432',
  POSTGRES_DB: 'igaming',
  POSTGRES_USER: 'user',
  POSTGRES_PASSWORD: 'senha',
};

describe('validateEnv', () => {
  it('aceita so DATABASE_URL, sem o trio DB_*/POSTGRES_* (deploy no Fly)', () => {
    const env = validateEnv({
      ...BASE,
      DATABASE_URL: 'postgres://u:p@host/db?sslmode=require',
    });

    expect(env.DATABASE_URL).toContain('postgres://');
  });

  it('exige DB_*/POSTGRES_* quando nao ha DATABASE_URL', () => {
    expect(() => validateEnv(BASE)).toThrow(/DB_HOST/);
    expect(() => validateEnv({ ...BASE, ...DB_FIELDS })).not.toThrow();
  });

  it('aceita AWS_ENDPOINT ausente ou vazio', () => {
    expect(() => validateEnv({ ...BASE, ...DB_FIELDS })).not.toThrow();
    expect(() =>
      validateEnv({ ...BASE, ...DB_FIELDS, AWS_ENDPOINT: '' }),
    ).not.toThrow();
  });

  it('TRUST_PROXY_HOPS tem padrao 0 e le numero do ambiente', () => {
    expect(validateEnv({ ...BASE, ...DB_FIELDS }).TRUST_PROXY_HOPS).toBe(0);
    expect(
      validateEnv({ ...BASE, ...DB_FIELDS, TRUST_PROXY_HOPS: '1' })
        .TRUST_PROXY_HOPS,
    ).toBe(1);
    expect(() =>
      validateEnv({ ...BASE, ...DB_FIELDS, TRUST_PROXY_HOPS: '-1' }),
    ).toThrow(/TRUST_PROXY_HOPS/);
  });
});
