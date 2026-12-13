import { readConfig } from './config.js';
import { createCoach } from './ai.js';
import { createApp } from './app.js';

const config = readConfig();
const coach = createCoach(config);
const app = createApp({ ...config, coach });
const server = app.listen(config.port, () => {
  console.log(`Convo Coach: http://localhost:${config.port}`);
  console.log(coach.demo ? 'Demo mode: context-sensitive examples (no API key configured).' : 'OpenAI mode: API key configured.');
});
server.on('error', (error) => {
  console.error(error.code === 'EADDRINUSE' ? `Port ${config.port} is busy. Change PORT in backend/.env.` : 'Could not start the server.');
  process.exitCode = 1;
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  });
}
