// Starts the app and its local test database together. Run: npm run dev:local
import { spawn } from 'node:child_process';
import { connect } from 'node:net';

const inUse = (port, host) =>
  new Promise((resolve) => {
    const socket = connect(port, host);
    socket.once('connect', () => resolve(true)).once('error', () => resolve(false));
    socket.once('connect', () => socket.end());
  });
const busy = await Promise.all(
  [5173, 54321].flatMap((port) => [inUse(port, '127.0.0.1'), inUse(port, '::1')]),
);
if (busy[0] || busy[1]) {
  console.log('\nThe app is already running. Open http://localhost:5173 in your browser.');
  console.log('To start it again, first close the window it runs in, or press Ctrl+C there.\n');
} else if (busy[2] || busy[3]) {
  console.log('\nThe test database is still running in another window. Close that window first.\n');
  process.exitCode = 1;
} else {
  const run = spawn('npx concurrently -k -n backend,app npm:dev:backend npm:dev:web-local', {
    stdio: 'inherit',
    shell: true,
  });
  run.on('exit', (code) => (process.exitCode = code ?? 0));
  process.on('SIGINT', () => undefined); // the two programs stop themselves, then this one ends
}
