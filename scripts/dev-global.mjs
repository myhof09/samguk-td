// Local global edition (the web edition + the language menu): the game on :5197 (EDITION=global). `?lang=ja` sets the default language (a saved choice wins):
// pick the language in 설정, or set localStorage 'samguk-lang' (en | ko | zh | ja). Build: EDITION=global npx vite build (-> dist-global).
import { spawn } from 'node:child_process';

const win = process.platform === 'win32';
spawn('npx', ['vite', '--port', '5197', '--strictPort'], { stdio: 'inherit', shell: win, env: { ...process.env, EDITION: 'global' } }).on('exit', (c) => process.exit(c ?? 0));
