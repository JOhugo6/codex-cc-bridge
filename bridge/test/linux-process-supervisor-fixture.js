'use strict';
const fs = require('node:fs');
const { spawn } = require('node:child_process');

const [mode, pidFile, owner] = process.argv.slice(2);

if (mode === 'intermediate') {
  const descendants = [
    ['-e', 'setInterval(() => {}, 1000)'],
    ['-e', 'process.exit(0)'],
    ['-e', 'setTimeout(() => {}, 15)'],
  ].map(args => spawn(process.execPath, args, { detached: true, stdio: 'ignore' }));
  fs.writeFileSync(`${pidFile}.tmp`, JSON.stringify([Number(owner), process.pid, ...descendants.map(child => child.pid)]));
  fs.renameSync(`${pidFile}.tmp`, pidFile);
  for (const child of descendants) child.unref();
} else {
  const intermediate = spawn(process.execPath, [__filename, 'intermediate', pidFile, String(process.pid)],
    { detached: true, stdio: 'ignore' });
  intermediate.on('exit', code => { process.exitCode = code; });
  process.stdout.write('synthetic output\n');
  process.stderr.write('synthetic diagnostic\n');
  if (mode === 'hold') setInterval(() => {}, 1000);
}
