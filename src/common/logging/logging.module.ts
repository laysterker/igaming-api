import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

export const REQUEST_ID_HEADER = 'x-request-id';

const SILENT_PATHS = ['/health', '/dashboard', '/docs', '/favicon.ico'];

@Module({
  imports: [
    LoggerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const pretty = config.get<string>('NODE_ENV') !== 'production';

        return {
          pinoHttp: {
            level: config.get<string>('LOG_LEVEL', 'info'),

            genReqId: (req: IncomingMessage, res: ServerResponse) => {
              const incoming = req.headers[REQUEST_ID_HEADER];
              const id =
                (Array.isArray(incoming) ? incoming[0] : incoming) ??
                randomUUID();

              res.setHeader(REQUEST_ID_HEADER, id);

              return id;
            },

            autoLogging: {
              ignore: (req: IncomingMessage) =>
                SILENT_PATHS.some((path) => (req.url ?? '').startsWith(path)),
            },

            redact: {
              paths: [
                'req.headers.authorization',
                'req.headers.cookie',
                'req.body.password',
                'res.headers["set-cookie"]',
              ],
              remove: true,
            },

            transport: pretty
              ? {
                  target: 'pino-pretty',
                  options: {
                    singleLine: true,
                    translateTime: 'SYS:HH:MM:ss.l',
                    ignore: 'pid,hostname',
                  },
                }
              : undefined,
          },
        };
      },
    }),
  ],
  exports: [LoggerModule],
})
export class LoggingModule {}
