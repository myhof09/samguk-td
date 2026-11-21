import type Phaser from 'phaser';

/** Touch/pen use native Pointer Events and capture; mouse keeps Phaser's existing controls. */
export function mountPointerInput(scene: Phaser.Scene, handlers: {
  down(p: Phaser.Input.Pointer): void;
  move(p: Phaser.Input.Pointer): void;
  up(p: Phaser.Input.Pointer): void;
  cancel(): void;
}) {
  if (!window.PointerEvent) return;
  const canvas = scene.game.canvas;
  const manager = scene.input.manager;
  const enabled = manager.touch?.enabled;
  if (manager.touch) manager.touch.enabled = false;
  const held = new Map<number, Phaser.Input.Pointer>();
  const update = (p: Phaser.Input.Pointer, e: PointerEvent, kind: 'down' | 'move' | 'up') => {
    (p as unknown as Record<'down' | 'move' | 'up', (event: MouseEvent) => void>)[kind](e);
    p.wasTouch = true;
    p.updateWorldPoint(scene.cameras.main);
    manager.activePointer = p;
  };
  const down = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') return;
    const p = manager.pointers.find(p => p.id > 0 && !p.isDown && ![...held.values()].includes(p));
    if (!p) return;
    e.preventDefault();
    held.set(e.pointerId, p);
    canvas.setPointerCapture(e.pointerId);
    update(p, e, 'down');
    handlers.down(p);
  };
  const move = (e: PointerEvent) => {
    const p = held.get(e.pointerId);
    if (!p) return;
    e.preventDefault();
    update(p, e, 'move');
    handlers.move(p);
  };
  const end = (e: PointerEvent) => {
    const p = held.get(e.pointerId);
    if (!p) return;
    e.preventDefault();
    update(p, e, 'up');
    held.delete(e.pointerId);
    if (e.type === 'pointercancel' || e.type === 'lostpointercapture') handlers.cancel();
    else handlers.up(p);
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
  };
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('lostpointercapture', end);
  scene.events.once('shutdown', () => {
    canvas.removeEventListener('pointerdown', down);
    canvas.removeEventListener('pointermove', move);
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) canvas.removeEventListener(name, end);
    for (const p of held.values()) p.isDown = false;
    held.clear();
    if (manager.touch && enabled !== undefined) manager.touch.enabled = enabled;
    handlers.cancel();
  });
}
