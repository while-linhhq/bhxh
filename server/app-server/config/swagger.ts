import path from 'path';
import { fileURLToPath } from 'url';

import swaggerJsdoc from 'swagger-jsdoc';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const routesDir = path.join(__dirname, '..', 'routes');

/** OpenAPI base + scan `@openapi` JSDoc in route files (no separate openapi/ folder). */
export function createSwaggerSpec() {
  return swaggerJsdoc({
    definition: {
      openapi: '3.0.0',
      info: {
        title: 'BHXH Camera App Server API',
        version: '1.0.0',
        description:
          'Use **Authorize** with `Bearer <access_token>` from login. '
          + 'Paths are under `/api` (see servers).',
      },
      servers: [{ url: '/api' }],
      components: {
        securitySchemes: {
          bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
        },
        schemas: {
          ErrorEnvelope: {
            type: 'object',
            properties: {
              success: { type: 'boolean', example: false },
              error: {
                type: 'object',
                properties: {
                  code: { type: 'string' },
                  message: { type: 'string' },
                },
              },
            },
          },
          SuccessEnvelope: {
            type: 'object',
            properties: {
              success: { type: 'boolean', example: true },
              data: {},
            },
          },
        },
      },
    },
    apis: [
      path.join(routesDir, '*.ts'),
      path.join(routesDir, '*.js'),
    ],
  });
}
