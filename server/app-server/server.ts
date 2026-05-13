import 'dotenv/config';
import { createServer } from 'http';

import { createApp } from './app.js';
import { env } from './config/env.js';
import { initSocket } from './services/socket.js';
import { startEventSubscriber } from './services/event-subscriber.js';
import { logger } from './utils/logger.js';

const app = createApp();
const server = createServer(app);
const io = initSocket(server);

startEventSubscriber(io).catch((err) => logger.error('Event subscriber error:', err));

server.listen(env.port, () => {
  logger.info(`[app-server] listening on :${env.port}`);
  logger.info(`[app-server] Swagger docs: http://localhost:${env.port}/api-docs`);
});
