import 'dotenv/config';

process.env.POSTGRES_DB = process.env.POSTGRES_TEST_DB ?? 'igaming_test';
process.env.NODE_ENV = 'test';
process.env.BCRYPT_ROUNDS = '4';

// Sem topico configurado o EventPublisher so loga e sai. Evita que o e2e
// publique evento de verdade no SNS e contamine o leaderboard de dev.
delete process.env.SNS_TOPIC_ARN;
