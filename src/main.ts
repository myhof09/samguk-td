import Phaser from 'phaser';
import { ChatPanel } from './game/chat';
import { Client } from './game/client';
import { mountLobby } from './game/lobby';
import { CANVAS_H, CANVAS_W, GameScene } from './game/scene';
import { mountSandbox } from './game/sandbox';
import { mountUi } from './game/ui';

const params = new URLSearchParams(location.search);
const seedParam = params.get('seed');
const randomSeed = () => (Math.random() * 0xffffffff) >>> 0;
const client = new Client(seedParam !== null ? Number(seedParam) : randomSeed());

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: CANVAS_W,
  height: CANVAS_H,
  backgroundColor: '#14191c',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.NO_CENTER },
  scene: new GameScene(client),
});

// lobby first: create/join a room (lockstep) or practice solo; ?sandbox=1 = local skill sandbox (offline)
if (params.has('sandbox')) {
  // no lobby, no room server: nothing here talks to the network
  document.getElementById('lobby')?.remove();
  mountUi(client, () => client.reset(randomSeed()), () => location.reload(), new ChatPanel(client));
  client.start();
  mountSandbox(client);
  (window as unknown as { __game: Phaser.Game }).__game = game; // sandbox only: frame stepping for captures / timing
} else {
  const lobby = mountLobby(client, () => {
    client.reset(seedParam !== null ? Number(seedParam) : randomSeed());
    client.start();
  });
  mountUi(client, () => client.reset(randomSeed()), () => lobby.leave(), lobby.chat);
}

// debug handle for testing in the console
(window as unknown as { td: Client }).td = client;
