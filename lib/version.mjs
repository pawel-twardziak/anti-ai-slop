import { readFileSync } from 'node:fs';

/** The anti-slop version, read from package.json so a release bump needs no code change. */
export const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
