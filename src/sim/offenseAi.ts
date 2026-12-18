import { playById } from "../data/plays";
import { dist } from "./math";
import {
  byId,
  FIELD_WIDTH,
  OWN_GOAL,
  type FormationId,
  type Game,
  type PlayId,
  type Player,
  type RunSide,
} from "./types";

const DEFENDER_IDS = ["mlb", "wlb", "slb", "ss", "fs", "lcb", "rcb", "le", "re", "dt1", "dt2"];

export const CONTROL_DEFENDERS = ["mlb", "wlb", "slb", "ss", "fs", "lcb", "rcb", "le", "re", "dt1", "dt2"] as const;

/** Nearest defensive player under the cursor, or null if none are close enough. */
export function pickDefenderAt(game: Game, x: number, y: number, maxDist = 2.8): string | null {
  if (game.controlSide !== "def") return null;
  let best: { id: string; distance: number } | null = null;
  for (const player of game.players) {
    if (player.team !== "def") continue;
    const distance = dist(player.x, player.y, x, y);
    if (distance > maxDist) continue;
    if (!best || distance < best.distance) best = { id: player.id, distance };
  }
  return best?.id ?? null;
}

type Weighted<T> = { value: T; weight: number };

function pickWeighted<T>(items: Weighted<T>[]): T {
  const total = items.reduce((sum, item) => sum + Math.max(0, item.weight), 0);
  let roll = Math.random() * Math.max(total, 0.0001);
  for (const item of items) {
    roll -= Math.max(0, item.weight);
    if (roll <= 0) return item.value;
  }
  return items[items.length - 1]!.value;
}

function yardsToGain(game: Game): number {
  return Math.max(0, (game.pending?.lineToGain ?? game.lineToGain) - (game.pending?.los ?? game.los));
}

function fieldPos(game: Game): number {
  return (game.pending?.los ?? game.los) - OWN_GOAL;
}

export function chooseOffenseCall(game: Game): { playId: PlayId; formationId: FormationId; runSide: RunSide } {
  const toGain = yardsToGain(game);
  const down = game.pending?.down ?? game.down;
  const fromOwn = fieldPos(game);
  const toGoal = 100 - fromOwn;
  const last = game.lastAiPlayId;

  const weights: Weighted<PlayId>[] = [];
  const bump = (id: PlayId, weight: number): void => {
    if (id === last) weight *= 0.45;
    weights.push({ value: id, weight });
  };

  if (down === 4) {
    if (toGoal <= 32 && toGain <= 8) bump("field-goal", 8);
    else if (toGain <= 2 && toGoal <= 45) {
      bump("dive", 4);
      bump("off-tackle", 2);
      bump("field-goal", toGoal <= 38 ? 3 : 0.5);
    } else bump("punt", 10);
  } else if (toGain <= 2) {
    bump("dive", 5);
    bump("off-tackle", 3);
    bump("slant", 2);
    bump("curl", 1);
  } else if (toGain >= 10 || down === 3) {
    bump("curl", 3);
    bump("out", 3);
    bump("slant", 2.5);
    bump("post", toGain >= 12 ? 2.5 : 1.2);
    bump("post-corner", 1.5);
    bump("fly", toGain >= 15 ? 2 : 0.8);
    bump("off-tackle", down === 3 ? 0.6 : 1.5);
    bump("dive", 0.8);
  } else {
    bump("dive", 3);
    bump("off-tackle", 3);
    bump("sweep", 1.5);
    bump("slant", 2);
    bump("out", 1.5);
    bump("curl", 1.5);
    bump("post", 1);
  }

  if (fromOwn < 12) {
    for (const item of weights) {
      if (item.value === "fly" || item.value === "post" || item.value === "post-corner" || item.value === "sweep") {
        item.weight *= 0.25;
      }
      if (item.value === "dive" || item.value === "slant") item.weight *= 1.4;
    }
  }
  if (toGoal <= 15) {
    for (const item of weights) {
      if (item.value === "fly" || item.value === "punt") item.weight = 0;
      if (item.value === "dive" || item.value === "slant" || item.value === "curl") item.weight *= 1.35;
    }
  }

  const playId = pickWeighted(weights.filter((item) => item.weight > 0.05));
  const play = playById(playId);
  let formationId: FormationId = "pro";
  if (play.kind === "pass") {
    formationId = pickWeighted([
      { value: "pro", weight: 3 },
      { value: "twins-right", weight: 2 },
      { value: "twins-left", weight: 2 },
      { value: "shotgun", weight: down >= 3 || toGain >= 8 ? 3.5 : 1.2 },
    ]);
  } else if (play.kind === "run" && Math.random() < 0.18) {
    formationId = Math.random() < 0.5 ? "twins-left" : "twins-right";
  }

  const runSide: RunSide = Math.random() < 0.5 ? "left" : "right";
  return { playId, formationId, runSide };
}

export function applyOffenseCall(game: Game): void {
  const call = chooseOffenseCall(game);
  game.playId = call.playId;
  game.formationId = call.formationId;
  game.runSide = call.runSide;
  game.lastAiPlayId = call.playId;
  game.aiLookAt = 0.55 + Math.random() * 0.35;
}

function nearestThreat(game: Game, x: number, y: number): number {
  let best = 40;
  for (const player of game.players) {
    if (player.team !== "def") continue;
    const gap = dist(player.x, player.y, x, y);
    if (gap < best) best = gap;
  }
  return best;
}

export function aiRunTarget(player: Player, game: Game): { x: number; y: number; speed: number } {
  const samples = [-5, -3, -1.2, 0, 1.2, 3, 5];
  const ahead = 5.5;
  let bestScore = Number.NEGATIVE_INFINITY;
  let bestY = player.y;
  for (const offset of samples) {
    const tx = player.x + ahead;
    const ty = Math.max(1.5, Math.min(FIELD_WIDTH - 1.5, player.y + offset));
    const space = nearestThreat(game, tx, ty);
    const sideline = Math.min(ty, FIELD_WIDTH - ty);
    const score = space * 1.7 + ahead * 0.35 + Math.min(sideline, 6) * 0.15 - Math.abs(offset) * 0.08;
    if (score > bestScore) {
      bestScore = score;
      bestY = ty;
    }
  }
  const crowded = nearestThreat(game, player.x + 2, player.y) < 1.8;
  return {
    x: player.x + ahead,
    y: bestY,
    speed: player.speed * (crowded ? 0.92 : 1),
  };
}

type PassOption = { id: string; x: number; y: number; score: number };

function passOptions(game: Game): PassOption[] {
  const lead = 0.4;
  const options: PassOption[] = [];
  for (const player of game.players) {
    if (player.team !== "off") continue;
    if (player.job.kind !== "route" && player.job.kind !== "stem" && player.job.kind !== "release") continue;
    if (player.id === "qb") continue;
    const x = player.x + player.vx * lead;
    const y = player.y + player.vy * lead;
    if (x < game.snapX - 1.5) continue;
    let nearest = 40;
    for (const id of DEFENDER_IDS) {
      const defender = byId(game, id);
      if (!defender) continue;
      const gap = dist(defender.x, defender.y, x, y);
      if (gap < nearest) nearest = gap;
    }
    const yards = x - game.snapX;
    const needed = game.lineToGain - game.snapX;
    const chainBonus = yards >= needed - 0.5 ? 2.2 : 0;
    const deepPenalty = yards > 28 ? (yards - 28) * 0.08 : 0;
    const score = nearest * 1.55 + yards * 0.12 + chainBonus - deepPenalty;
    options.push({ id: player.id, x, y, score });
  }
  options.sort((a, b) => b.score - a.score);
  return options;
}

export function aiPassDecision(game: Game): { x: number; y: number } | null {
  if (game.controlSide !== "def") return null;
  if (game.phase !== "live" || game.playKind !== "pass" || game.carrierId !== "qb" || game.thrown || game.qbCrossedLos) {
    return null;
  }
  if (game.playTime < game.aiLookAt) return null;

  const quarterback = byId(game, "qb");
  if (!quarterback || quarterback.x > game.snapX) return null;

  const options = passOptions(game);
  const best = options[0];
  if (!best) {
    game.aiLookAt = game.playTime + 0.18;
    return null;
  }

  const pressure = 1 - game.pressureScale;
  const openEnough = best.score > 4.2 - pressure * 1.4;
  const late = game.playTime > 2.4;
  const forced = game.playTime > 3.2 || (pressure > 0.4 && game.playTime > 1.35);
  if (!openEnough && !late && !forced) {
    game.aiLookAt = game.playTime + 0.16 + Math.random() * 0.12;
    return null;
  }

  const noise = (0.7 + pressure * 1.8) * (Math.random() < 0.5 ? -1 : 1);
  const lateral = (Math.random() - 0.5) * (1.2 + pressure * 2.2);
  return {
    x: best.x + Math.abs(noise) * 0.15,
    y: Math.max(0.5, Math.min(FIELD_WIDTH - 0.5, best.y + lateral + noise * 0.35)),
  };
}

export function aiKickReady(game: Game): boolean {
  if (game.controlSide !== "def") return false;
  if (game.kickStage !== "ready") return false;
  if (game.playTime < 0.55) return false;
  return Math.abs(game.kickMeter - 0.5) < 0.08 || game.playTime > 2.4;
}

export function cycleControlDefender(game: Game, delta: number): void {
  const list = CONTROL_DEFENDERS;
  const index = list.indexOf(game.controlId as (typeof CONTROL_DEFENDERS)[number]);
  const at = index < 0 ? 0 : (index + delta + list.length) % list.length;
  game.controlId = list[at]!;
}

export function defaultControlId(side: "off" | "def"): string {
  return side === "def" ? "mlb" : "qb";
}

export function aiCallLabel(game: Game): string {
  const play = playById(game.playId);
  if (play.kind === "run") return `Offense: ${play.name} ${game.runSide}`;
  return `Offense: ${play.name}`;
}
