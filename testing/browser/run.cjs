/*
 * Runs the browser tests: "npm test" in the testing folder. If the environment is not running, it is started first and stopped at the end.
 * Pages are checked in parallel; scenarios that change data run one after another, because some of them affect the whole store.
 */
const { spawn } = require('child_process');
const path = require('path');
const { URLS } = require('../environment/config.cjs');

const PARALLEL = ['store-pages', 'admin-pages', 'admin-english', 'admin-roles', 'admin-inventory'];
const SERIAL = ['store-flows', 'admin-flows', 'business-flows', 'admin-gate'];
const file = (name) => path.join(__dirname, `${name}.test.cjs`);
const running = () =>
  fetch(`${URLS.api}/health`).then(
    (r) => r.ok,
    () => false,
  );
const node = (args) => new Promise((done) => spawn(process.execPath, args, { stdio: 'inherit' }).on('exit', (code) => done(code ?? 1)));

(async () => {
  let environment;
  if (!(await running())) {
    environment = spawn(process.execPath, [path.join(__dirname, '../environment/start.cjs')], { stdio: ['ignore', 'pipe', 'inherit', 'ipc'] });
    await new Promise((ready, failed) => {
      environment.stdout.on('data', (d) => String(d).includes('READY') && ready());
      environment.on('exit', () => failed(new Error('The environment did not start')));
    });
  }
  const only = process.argv.slice(2);
  const pick = (names) => names.filter((n) => !only.length || only.includes(n)).map(file);
  let code = 0;
  for (const [files, concurrency] of [
    [pick(PARALLEL), 4],
    [pick(SERIAL), 1],
  ])
    if (files.length) code = (await node(['--test', `--test-concurrency=${concurrency}`, ...files])) || code;
  if (environment) {
    environment.removeAllListeners('exit');
    environment.send('stop');
    await new Promise((done) => environment.on('exit', done));
  }
  process.exit(code);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
