import 'dotenv/config';

process.env.POSTGRES_DB = process.env.POSTGRES_TEST_DB ?? 'igaming_test';
process.env.NODE_ENV = 'test';
process.env.BCRYPT_ROUNDS = '4';
process.env.LOG_LEVEL = 'silent';

delete process.env.SNS_TOPIC_ARN;
