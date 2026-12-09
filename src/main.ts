import './storage-shim'; // (first: the global edition in a third-party iframe, e.g. itch.io, may have no storage)
import { t } from './i18n';
import Phaser from 'phaser';
import { isEasyPref } from './game/difficulty';
import { ChatPanel } from './game/chat';
import { Client } from './game/client';
import { mountLobby } from './game/lobby';
import { CANVAS_H, CANVAS_W, GameScene } from './game/scene';
import { mountSandbox } from './game/sandbox';
import { mountStage } from './game/stage';
import { mountUi } from './game/ui';
import { mountTouchGuards } from './game/touch';
import { backPressed, initOnestore, onExit, onLifecycle, onRinger } from './platform/onestore';
import { audio } from './game/audio';
import { mountBackKey } from './game/backkey';
import { savePrefs } from './game/prefs';
import { installHomeScreenTags, iosHomeHint } from './game/fullscreen';
import { APP_PLAY, GLOBAL, ONESTORE } from './edition';
import { bootOut } from './game/boot';

const params = new URLSearchParams(location.search);
document.title = t('삼국지 랜덤 타워디펜스');
mountTouchGuards(); // phones: the browser never scrolls / zooms the game under a finger
installHomeScreenTags(t('삼국지 TD')); // the home-screen icon opens full screen, landscape (public-web / -one / -global)
if (!ONESTORE) iosHomeHint(); // (iPhone Safari: no page full screen; once, add it to the home screen)
// global: the installable app (PWA / Microsoft Store package): a small service worker, the core shell only (public-global/sw.js)
if (GLOBAL && 'serviceWorker' in navigator) addEventListener('load', () => void navigator.serviceWorker.register('/sw.js').catch(() => undefined));
initOnestore(); // the ONE store app: its SDK (lifecycle, back key, safe area, player id); nothing on the web edition
// ?map4: the 4-player co-op map prototype (its own page; the game below is not started)
if (params.has('map4')) void import('./map4/main4').then((m) => m.startMap4());
else startGame();
// the loading screen (index.html #boot): the title takes it away when its art is in; any other first screen (a test
// game, the map preview, a room link) right after the start
setTimeout(() => document.getElementById('title') || bootOut(), 1200);

function startGame() {
  // developer controls (seat switch, bots, new game, seed, test speed): ?dev=1 (the sandbox implies it)
  const dev = params.has('dev') || params.has('sandbox');
  const seedParam = params.get('seed');
  const randomSeed = () => (Math.random() * 0xffffffff) >>> 0;
  const client = new Client(seedParam !== null ? Number(seedParam) : randomSeed());

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    width: CANVAS_W,
    height: CANVAS_H,
    backgroundColor: '#14191c',
    // the whole stage (canvas + HUD) is scaled by src/game/stage.ts; crisp pixels: nearest textures + whole pixels
    scale: { mode: Phaser.Scale.NONE },
    input: { keyboard: false }, // hotkeys are DOM listeners (src/game/ui.ts); Phaser never captures keys
    roundPixels: true,
    audio: { noAudio: true }, // sound: src/game/audio.ts (own Web Audio context)
    scene: new GameScene(client),
  });

  // lobby first: create/join a room (lockstep) or practice solo; ?sandbox=1 = local skill sandbox (offline);
  // ?coop4 = the 4-player co-op map, practice: I play zone 1, bots the other three (offline)
  // ?vs: 2인 경쟁 practice (a smart bot plays the other side; offline)
  // ?solo: 1인 (my field only; offline); ?aug: 증강 개인 (a 1인 game with augments; offline); ?hex: 축성 (offline)
  if (params.has('coop4') || params.has('vs') || params.has('solo') || params.has('aug') || params.has('hex')) {
    document.getElementById('lobby')?.remove();
    mountUi(client, () => client.reset(randomSeed()), () => (location.href = location.pathname), new ChatPanel(client), dev);
    if (import.meta.env.DEV && (params.has('solo') || params.has('coop4')) && params.has('duel')) {
      // 일기토 test (dev server only; ?coop4&duel: the 4인 arena): once the game scene is up (its map, its input)
      const go = () => (game.scene.getScene('game')?.sys.isActive() ? client.duelTest(params) : setTimeout(go, 300));
      setTimeout(go, 500);
    }
    if (import.meta.env.DEV && params.has('solo') && (params.has('myth') || params.has('mythic') || params.has('ancients'))) {
      // 신화 test (dev server only: the module is never in a production build; src/game/devtest.ts), the same way
      void import('./game/devtest').then(({ mythTest }) => {
        const go = () => (game.scene.getScene('game')?.sys.isActive() ? mythTest(client, params) : setTimeout(go, 300));
        setTimeout(go, 500);
      });
    }
    client.start();
    (window as unknown as { __game: Phaser.Game }).__game = game;
  } else if (params.has('sandbox')) {
    // no lobby, no room server: nothing here talks to the network
    document.getElementById('lobby')?.remove();
    mountUi(client, () => client.reset(randomSeed()), () => location.reload(), new ChatPanel(client), dev);
    client.start();
    mountSandbox(client);
    if (import.meta.env.DEV && params.has('duel')) {
      // 일기토 test on the 2인 map (?sandbox=1&duel)
      const go = () => (game.scene.getScene('game')?.sys.isActive() ? client.duelTest(params) : setTimeout(go, 300));
      setTimeout(go, 500);
    }
    (window as unknown as { __game: Phaser.Game }).__game = game; // sandbox only: frame stepping for captures / timing
  } else {
    const lobby = mountLobby(client, (mode, seed) => {
      client.mode = mode; // 혼자 연습: the 2-player map (a room's 4인용 game may have left mode 4); onestore 경쟁 alone: vs the bot
      client.easy = isEasyPref(); // 난이도: this player's choice
      client.holdUntil = 0;
      client.reset(seed ?? (seedParam !== null ? Number(seedParam) : randomSeed())); // (1인: the server token's seed)
      client.start();
    });
    mountUi(client, () => client.reset(randomSeed()), () => lobby.leave(), lobby.chat, dev);
  }
  mountStage(game);
  mountBackKey(); // (after mountUi: the dialogs and windows close before the in-game menu / card)
  // the Play app's back key (android/ MainActivity): the same handlers - what is open closes; false: it asks to leave
  if (APP_PLAY) (window as unknown as { __samgukBack?: () => boolean }).__samgukBack = backPressed;
  // the ONE store app in the background (or showing its own screen): every sound stops; a solo game pauses, a room's
  // game cannot (the others play on) - it runs on and catches up when the app comes back, like a short disconnect
  let held = false;
  let wasPaused = false;
  onLifecycle((e) => {
    if (e === 'pause' && !held) {
      held = true;
      audio.hold(true);
      if (!client.net) ((wasPaused = client.paused), (client.paused = true));
    } else if (e === 'resume' && held) {
      held = false;
      audio.hold(false);
      if (!client.net) client.paused = wasPaused;
    }
  });
  onRinger((silent) => audio.setRingerSilent(silent)); // the device's silent mode: no BGM
  onExit(savePrefs); // (synchronous: settings; the rest is saved as it changes - nick, rating, records on the server)

  // debug handle for testing in the console
  (window as unknown as { td: Client }).td = client;
}
