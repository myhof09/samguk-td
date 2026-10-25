import Phaser from 'phaser';
import { Client } from './game/client';
import { CANVAS_H, CANVAS_W, GameScene } from './game/scene';
import { mountUi } from './game/ui';

const params = new URLSearchParams(location.search);
const seedParam = params.get('seed');
const randomSeed = () => (Math.random() * 0xffffffff) >>> 0;
const client = new Client(seedParam !== null ? Number(seedParam) : randomSeed());

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: CANVAS_W,
  height: CANVAS_H,
  backgroundColor: '#14191c',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.NO_CENTER },
  scene: new GameScene(client),
});

mountUi(client, () => client.reset(randomSeed()));
client.start();

// debug handle for testing in the console
(window as unknown as { td: Client }).td = client;
