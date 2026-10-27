// Daily Durable Object duration budget (pure; used by the Lobby DO, tested in Node). The Workers Free plan allows
// 13,000 GB-s a day (reset 00:00 UTC). Rooms no longer keep a clock running, so a game costs the time the room
// spends handling messages plus the rare "kept awake" stretches; the room estimates its own GB-s at each game end
// and the Lobby adds it to today's total (one write per game end, nothing polls). From BUDGET.guard of the free
// amount, room 2 stops accepting new games (running games finish); room 1 always stays open.

export const BUDGET = {
  freeGbs: 13_000, // per UTC day (Workers Free)
  guard: 0.8, // room 2 closes for new games at this share of the free amount
  gbPerSecond: 0.128, // a Durable Object is billed for 128 MB
  secondsPerMessage: 0.01, // estimated billed time per handled message (measured live: see docs/network.md)
  baseGbs: 300, // headroom for what the rooms do not count: the Lobby, alarms, connects (generous)
};

export const budgetKey = (now: number) => `gbs:${new Date(now).toISOString().slice(0, 10)}`;

/** A room's estimate for one game: messages handled during it + the seconds it was kept awake. */
export function gameGbs(messages: number, awakeMs: number): number {
  return BUDGET.gbPerSecond * (messages * BUDGET.secondsPerMessage + awakeMs / 1000);
}

/** Room 2 takes new games while today's estimate (+ the headroom) stays under the guard. */
export function secondRoomOpen(todayGbs: number): boolean {
  return todayGbs + BUDGET.baseGbs < BUDGET.freeGbs * BUDGET.guard;
}
