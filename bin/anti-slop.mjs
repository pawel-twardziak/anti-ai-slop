#!/usr/bin/env node
import { homedir } from 'node:os';
import { main } from '../lib/cli.mjs';
import { createConfirm } from '../lib/confirm.mjs';

process.exitCode = await main(process.argv.slice(2), {
  cwd: process.cwd(),
  env: process.env,
  stdout: (s) => process.stdout.write(s + '\n'),
  stderr: (s) => process.stderr.write(s + '\n'),
  homedir: homedir(),
  isTTY: Boolean(process.stdin.isTTY),
  confirm: createConfirm(process.stdin, process.stderr),
});
