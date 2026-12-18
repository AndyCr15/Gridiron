import { dist } from "./math";
import { aiRunTarget } from "./offenseAi";
import {
  byId,
  FIELD_WIDTH,
  OPP_GOAL,
  OWN_GOAL,
  type Game,
  type Input,
  type Player,
} from "./types";

const BLOCK_RANGE = 1.5;
const SHED_TIME = 1.7;
const CATCH_RANGE = 2.75;
const CONTACT_RANGE = 1.42;
const POCKET_COLLAPSE = 3.1;

export type Arrival =
  | { type: "caught"; receiverId: string }
  | { type: "incomplete" }
  | { type: "interception"; interceptorId: string };

function skillPlayer(player: Player): boolean {
  return player.role === "wr" || player.role === "te" || player.role === "rb" || player.role === "fb";
}

function steer(player: Player, tx: number, ty: number, desiredSpeed: number, dt: number): void {
  const dx = tx - player.x;
  const dy = ty - player.y;
  const distance = Math.hypot(dx, dy);
  const cap = Math.max(0, player.speed * player.speedScale);
  const speed = Math.min(Math.max(0, desiredSpeed), cap);
  const wantX = distance > 0.04 ? (dx / distance) * speed : 0;
  const wantY = distance > 0.04 ? (dy / distance) * speed : 0;
  const dvx = wantX - player.vx;
  const dvy = wantY - player.vy;
  const mag = Math.hypot(dvx, dvy);
  const maxDelta = player.accel * dt;
  const scale = mag > maxDelta && mag > 0 ? maxDelta / mag : 1;
  player.vx += dvx * scale;
  player.vy += dvy * scale;
  const velocity = Math.hypot(player.vx, player.vy);
  if (velocity > cap && velocity > 0) {
    player.vx = (player.vx / velocity) * cap;
    player.vy = (player.vy / velocity) * cap;
  }
}

function arrive(player: Player, tx: number, ty: number, dt: number): void {
  const distance = dist(player.x, player.y, tx, ty);
  const desired = distance < 1.6 ? player.speed * (distance / 1.6) : player.speed;
  steer(player, tx, ty, desired, dt);
}

function brake(player: Player, dt: number): void {
  steer(player, player.x, player.y, 0, dt);
}

function userSteer(player: Player, input: Input, dt: number): void {
  if (player.job.kind === "dropback" && input.plantQb) {
    player.vx = 0;
    player.vy = 0;
    return;
  }
  if (!input.hasAim) {
    if (player.job.kind === "dropback") {
      arrive(player, player.alignX - 4.5, player.alignY, dt);
      return;
    }
    steer(player, player.x + 10, player.y, player.speed, dt);
    return;
  }
  const dx = input.mouseX - player.x;
  const dy = input.mouseY - player.y;
  const distance = Math.hypot(dx, dy);
  const desired = distance < 2.1 ? player.speed * (distance / 2.1) : player.speed;
  steer(player, input.mouseX, input.mouseY, desired, dt);
}

function protectee(game: Game): Player | undefined {
  if (game.playKind === "punt") return byId(game, "rb") ?? byId(game, "qb");
  if (game.playKind === "field-goal") return byId(game, "qb");
  return byId(game, game.carrierId) ?? byId(game, "qb");
}

function hasPosition(blocker: Player, rusher: Player, protect: Player): boolean {
  const blockerDist = dist(blocker.x, blocker.y, protect.x, protect.y);
  const rusherDist = dist(rusher.x, rusher.y, protect.x, protect.y);
  return blockerDist < rusherDist + 0.2;
}

function seal(rusher: Player, blocker: Player, protect: Player): void {
  const dx = protect.x - rusher.x;
  const dy = protect.y - rusher.y;
  const length = Math.hypot(dx, dy) || 1;
  const nx = dx / length;
  const ny = dy / length;
  const into = rusher.vx * nx + rusher.vy * ny;
  if (into > 0) {
    rusher.vx -= into * nx;
    rusher.vy -= into * ny;
  }
  const gap = dist(blocker.x, blocker.y, rusher.x, rusher.y);
  if (gap > 0.001 && gap < 1.15) {
    const push = (1.15 - gap) * 0.35;
    rusher.x += ((rusher.x - blocker.x) / gap) * push;
    rusher.y += ((rusher.y - blocker.y) / gap) * push;
  }
}

function crowd(rusher: Player, blocker: Player): void {
  const dx = rusher.x - blocker.x;
  const dy = rusher.y - blocker.y;
  const gap = Math.hypot(dx, dy);
  if (gap <= 0.001 || gap >= 1.35) return;
  const push = (1.35 - gap) * 0.75;
  const nx = dx / gap;
  const ny = dy / gap;
  rusher.x += nx * push;
  rusher.y += ny * push;
  const closing = rusher.vx * nx + rusher.vy * ny;
  if (closing < 0) {
    rusher.vx -= closing * nx;
    rusher.vy -= closing * ny;
  }
}

function blockPoint(rusher: Player, protect: Player): { x: number; y: number } {
  const dx = protect.x - rusher.x;
  const dy = protect.y - rusher.y;
  const length = Math.hypot(dx, dy) || 1;
  return { x: rusher.x + (dx / length) * 1.15, y: rusher.y + (dy / length) * 1.15 };
}

function applyBlocks(game: Game): void {
  const protect = protectee(game);
  if (!protect) return;
  for (const blocker of game.players) {
    if (blocker.team !== "off" || blocker.job.kind !== "block") continue;
    const rusher = byId(game, blocker.job.target);
    if (!rusher) continue;
    if (dist(blocker.x, blocker.y, rusher.x, rusher.y) > BLOCK_RANGE) continue;
    rusher.touching = true;
    const stalk = blocker.role === "wr" || blocker.role === "te";
    if (stalk) crowd(rusher, blocker);
    if (rusher.engaged < SHED_TIME && (stalk || hasPosition(blocker, rusher, protect))) {
      if (!stalk) seal(rusher, blocker, protect);
      rusher.speedScale = Math.min(rusher.speedScale, stalk ? 0.3 : 0.45);
      blocker.speedScale = Math.min(blocker.speedScale, stalk ? 0.5 : 0.62);
    } else if (rusher.engaged >= SHED_TIME) {
      rusher.speedScale = Math.min(rusher.speedScale, 0.88);
    }
  }
}

function runnerActive(game: Game): boolean {
  if (!game.carrierId) return false;
  if (game.carrierId !== "qb") return true;
  const quarterback = byId(game, "qb");
  return !!quarterback && quarterback.x > game.snapX + 0.8;
}

function meshSpot(game: Game): { x: number; y: number } | null {
  const quarterback = byId(game, "qb");
  const back = byId(game, "rb");
  if (!quarterback || !back) return null;
  const dx = back.alignX - quarterback.alignX;
  const dy = back.alignY - quarterback.alignY;
  const length = Math.hypot(dx, dy) || 1;
  let shade = 0;
  if (back.job.kind === "route" && back.job.points[0]) {
    shade = Math.max(-2.2, Math.min(2.2, back.job.points[0].dy * 0.22));
  }
  return {
    x: quarterback.alignX + (dx / length) * 1.8,
    y: quarterback.alignY + (dy / length) * 1.8 + shade,
  };
}

function defenseMode(player: Player, game: Game): "job" | "break" | "pursue" {
  const kicking = game.playKind === "punt" || game.playKind === "field-goal";
  if (kicking) {
    if (game.kickStage === "flight" && player.job.kind !== "return") return "break";
    return "job";
  }
  if (game.caughtBy) return "pursue";
  if (game.phase === "inAir") {
    if (game.playTime < game.throwTime + player.reaction) return "job";
    return "break";
  }
  if (runnerActive(game)) {
    if (game.playTime < game.carryTime + player.reaction) return "job";
    if (player.touching && player.engaged < SHED_TIME) return "job";
    return "pursue";
  }
  if (game.playKind === "pass" && player.role === "lb" && game.playTime > POCKET_COLLAPSE) return "pursue";
  return "job";
}

function followRoute(player: Player, dt: number): void {
  const job = player.job;
  if (job.kind !== "route" && job.kind !== "release") return;
  const point = job.points[player.routeIndex];
  if (!point) {
    if (job.kind === "release") {
      player.job = { kind: "block", target: job.target };
      brake(player, dt);
      return;
    }
    player.job = stemFrom(job.points);
    stemSteer(player, dt);
    return;
  }
  const tx = player.alignX + point.dx;
  const ty = player.alignY + point.dy;
  steer(player, tx, ty, player.speed, dt);
  if (dist(player.x, player.y, tx, ty) < 0.85) player.routeIndex += 1;
}

function stemFrom(points: { dx: number; dy: number }[]): { kind: "stem"; dx: number; dy: number } {
  const last = points[points.length - 1] ?? { dx: 1, dy: 0 };
  const prev = points[points.length - 2] ?? { dx: 0, dy: 0 };
  let dx = last.dx - prev.dx;
  let dy = last.dy - prev.dy;
  const length = Math.hypot(dx, dy) || 1;
  dx = dx / length * 0.65 + 0.35;
  dy /= length;
  const blended = Math.hypot(dx, dy) || 1;
  return { kind: "stem", dx: dx / blended, dy: dy / blended };
}

function stemSteer(player: Player, dt: number): void {
  if (player.job.kind !== "stem") return;
  let dx = player.job.dx;
  let dy = player.job.dy;
  if (player.y < 4) dy = Math.max(dy, 0.4);
  else if (player.y > FIELD_WIDTH - 4) dy = Math.min(dy, -0.4);
  const inside = Math.sign(FIELD_WIDTH / 2 - player.y) || 0;
  dy = dy * 0.82 + inside * 0.15;
  const length = Math.hypot(dx, dy) || 1;
  steer(player, player.x + (dx / length) * 16, player.y + (dy / length) * 16, player.speed, dt);
}

function ineligiblePassBlocker(player: Player): boolean {
  return player.role === "ol" || player.role === "fb";
}

function blockSteer(player: Player, game: Game, dt: number): void {
  if (player.job.kind !== "block") return;
  const rusher = byId(game, player.job.target);
  const protect = protectee(game);
  if (!rusher || !protect) {
    brake(player, dt);
    return;
  }
  if (player.role === "wr" || player.role === "te") {
    const inside = Math.sign(protect.y - rusher.y) || 1;
    arrive(player, rusher.x - 0.4, rusher.y + inside * 0.9, dt);
    return;
  }

  // On a pass, OL/FB may not cross the LOS until the ball is thrown. If their
  // assigned man drops into coverage instead of rushing, hold the pocket.
  const passProCap = game.playKind === "pass" && !game.thrown && ineligiblePassBlocker(player);
  if (passProCap) {
    const losCap = game.snapX - 0.2;
    const rushing = rusher.job.kind === "rush" || rusher.x <= game.snapX + 2.2;
    if (!rushing) {
      const slide = player.alignY + (rusher.y - player.alignY) * 0.35;
      arrive(player, Math.min(player.alignX + 0.35, losCap), slide, dt);
      return;
    }
    const point = blockPoint(rusher, protect);
    arrive(player, Math.min(point.x, losCap), point.y, dt);
    return;
  }

  const point = blockPoint(rusher, protect);
  arrive(player, point.x, point.y, dt);
}

function rushSteer(player: Player, game: Game, dt: number): void {
  const kicking = game.playKind === "punt" || game.playKind === "field-goal";
  if (kicking && game.playTime < 1.35) {
    steer(player, player.alignX + 0.35, player.alignY, player.speed * 0.45, dt);
    return;
  }
  const targetId = game.playKind === "punt" ? "rb" : "qb";
  const target = byId(game, targetId) ?? byId(game, "qb");
  if (!target) {
    brake(player, dt);
    return;
  }
  const side = Math.sign(player.alignY - game.ballY) || 1;
  const swing = player.engaged > SHED_TIME ? side * 2.6 : side * 0.35;
  steer(player, target.x - 0.3, target.y + swing, player.speed, dt);
}

function manSteer(player: Player, game: Game, dt: number): void {
  if (player.job.kind !== "man") return;
  const target = byId(game, player.job.target);
  if (!target) {
    brake(player, dt);
    return;
  }
  if (game.playTime < 0.05) {
    player.readX = target.x;
    player.readY = target.y;
    player.readVx = target.vx;
    player.readVy = target.vy;
  }
  const targetSpeed = Math.hypot(target.vx, target.vy);
  const believed = Math.hypot(player.readVx, player.readVy);
  let agreement = 1;
  if (targetSpeed > 1.6 && believed > 1.6) {
    agreement = (player.readVx * target.vx + player.readVy * target.vy) / (believed * targetSpeed);
  }
  const trackTau = Math.max(0.14, player.reaction * 0.7);
  const cutTau = game.coverageLate ? 1.65 : Math.max(0.42, (player.reaction + 0.16) * 1.5);
  const cutting = agreement < 0.55;
  const posBlend = 1 - Math.exp(-dt / trackTau);
  const velBlend = 1 - Math.exp(-dt / cutTau);
  player.readX += (target.x - player.readX) * posBlend;
  player.readY += (target.y - player.readY) * posBlend;
  player.readVx += (target.vx - player.readVx) * velBlend;
  player.readVy += (target.vy - player.readVy) * velBlend;

  const seenY = player.readY + player.readVy * trackTau;
  const cushion = game.coverage === "press" ? 0.6 : game.coverage === "soft" ? 3.7 : 1.7;
  const aimX = target.x + cushion;
  const aimY = seenY;
  const gain = game.coverageLate && cutting ? 0.85 : cutting ? 1 : 3.6;
  let wantX = target.vx + (aimX - player.x) * gain;
  let wantY = player.readVy + (aimY - player.y) * gain;
  const cap = player.speed * (game.coverageLate && cutting ? 0.62 : cutting ? 0.7 : 1);
  const want = Math.hypot(wantX, wantY);
  if (want > cap && want > 0) {
    wantX = (wantX / want) * cap;
    wantY = (wantY / want) * cap;
  }
  steer(player, player.x + wantX, player.y + wantY, cap, dt);
}

function zoneSteer(player: Player, game: Game, dt: number): void {
  if (player.job.kind !== "zone") return;
  arrive(player, game.los + player.job.dx, game.ballY + player.job.dy, dt);
}

function pursue(player: Player, game: Game, dt: number): void {
  const carrier = byId(game, game.carrierId);
  if (!carrier) {
    brake(player, dt);
    return;
  }
  const dx = carrier.x - player.x;
  const dy = carrier.y - player.y;
  const gap = Math.hypot(dx, dy) || 0.001;
  const carrierSpeed = Math.hypot(carrier.vx, carrier.vy);
  const ahead = carrierSpeed > 0.5 ? ((player.x - carrier.x) * carrier.vx + (player.y - carrier.y) * carrier.vy) / carrierSpeed : 0;
  if (gap < 2.2) {
    const correction = Math.min(gap * 5.5, player.speed);
    let wantX = carrier.vx + (dx / gap) * correction;
    let wantY = carrier.vy + (dy / gap) * correction;
    const cap = player.speed * player.speedScale * 1.12;
    const want = Math.hypot(wantX, wantY);
    if (want > cap && want > 0) {
      wantX = (wantX / want) * cap;
      wantY = (wantY / want) * cap;
    }
    const dvx = wantX - player.vx;
    const dvy = wantY - player.vy;
    const mag = Math.hypot(dvx, dvy);
    const maxDelta = player.accel * dt;
    const scale = mag > maxDelta && mag > 0 ? maxDelta / mag : 1;
    player.vx += dvx * scale;
    player.vy += dvy * scale;
    return;
  }
  const lead = ahead > 0.4 ? 0 : Math.min(0.35, gap / Math.max(player.speed, 1));
  const desired = ahead > 0.8 && gap < 4 ? Math.min(player.speed, Math.max(1.4, gap * 1.5)) : player.speed;
  steer(player, carrier.x + carrier.vx * lead, carrier.y + carrier.vy * lead, desired, dt);
}

function breakToBall(player: Player, game: Game, dt: number): void {
  steer(player, game.ball.targetX, game.ball.targetY, player.speed, dt);
}

function returnSteer(player: Player, game: Game, dt: number): void {
  if (game.kickStage === "flight") {
    arrive(player, game.ball.targetX - 1.5, game.ball.targetY, dt);
    return;
  }
  const deep = Math.min(game.los + 40, OPP_GOAL - 6);
  arrive(player, Math.max(game.los + 12, deep), game.ballY, dt);
}

function kickAct(player: Player, game: Game, dt: number): boolean {
  const kicking = game.playKind === "punt" || game.playKind === "field-goal";
  if (!kicking) return false;
  if (game.kickStage === "return") {
    if (player.id === game.carrierId) {
      if (game.controlSide === "def" && player.id === game.controlId) return false;
      const home = FIELD_WIDTH / 2;
      steer(player, OWN_GOAL - 3, player.y + (home - player.y) * 0.18, player.speed, dt);
      return true;
    }
    if (player.team === "off") {
      pursue(player, game, dt);
      return true;
    }
    brake(player, dt);
    return true;
  }
  if (game.kickStage === "flight") {
    if (player.job.kind === "return") {
      returnSteer(player, game, dt);
      return true;
    }
    if (player.team === "off" && player.role !== "ol") {
      steer(player, game.ball.targetX, game.ball.targetY, player.speed, dt);
      return true;
    }
    if (player.team === "off") {
      brake(player, dt);
      return true;
    }
  }
  if (player.job.kind === "return") {
    returnSteer(player, game, dt);
    return true;
  }
  return false;
}

function act(player: Player, game: Game, input: Input, dt: number): void {
  if (kickAct(player, game, dt)) return;

  if (game.controlSide === "def" && player.id === game.controlId) {
    userSteer(player, input, dt);
    return;
  }

  if (player.id === game.carrierId && (player.job.kind === "carry" || player.job.kind === "dropback")) {
    if (game.controlSide === "off") {
      userSteer(player, input, dt);
      return;
    }
    if (player.job.kind === "dropback") {
      arrive(player, player.alignX - 4.5, player.alignY, dt);
      return;
    }
    if (player.job.kind === "carry") {
      if (player.id === "qb") {
        steer(player, player.x + 8, player.y, player.speed * 0.9, dt);
        return;
      }
      const target = aiRunTarget(player, game);
      steer(player, target.x, target.y, target.speed, dt);
      return;
    }
  }

  if (game.playKind === "run" && game.carrierId === "qb" && (player.id === "qb" || player.id === "rb") && player.job.kind !== "carry") {
    const spot = meshSpot(game);
    if (spot) {
      if (player.id === "qb") steer(player, spot.x, spot.y, player.speed, dt);
      else arrive(player, spot.x, spot.y, dt);
      return;
    }
  }

  if (game.phase === "inAir" && game.playKind === "pass" && player.team === "off") {
    if (skillPlayer(player)) breakToBall(player, game, dt);
    else brake(player, dt);
    return;
  }

  if (player.team === "def") {
    const mode = defenseMode(player, game);
    if (mode === "pursue") {
      pursue(player, game, dt);
      return;
    }
    if (mode === "break") {
      breakToBall(player, game, dt);
      return;
    }
  }

  switch (player.job.kind) {
    case "route":
    case "release":
      followRoute(player, dt);
      break;
    case "stem":
      stemSteer(player, dt);
      break;
    case "block":
      blockSteer(player, game, dt);
      break;
    case "rush":
      rushSteer(player, game, dt);
      break;
    case "man":
      manSteer(player, game, dt);
      break;
    case "zone":
      zoneSteer(player, game, dt);
      break;
    case "return":
      returnSteer(player, game, dt);
      break;
    default:
      brake(player, dt);
      break;
  }
}

function separate(game: Game): void {
  const players = game.players;
  for (let i = 0; i < players.length; i += 1) {
    for (let j = i + 1; j < players.length; j += 1) {
      const a = players[i];
      const b = players[j];
      if (!a || !b || a.team !== b.team) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const gap = Math.hypot(dx, dy);
      const minimum = 1.02;
      if (gap <= 0.001 || gap >= minimum) continue;
      const push = (minimum - gap) * 0.28;
      const nx = dx / gap;
      const ny = dy / gap;
      if (a.id !== game.carrierId) {
        a.x -= nx * push;
        a.y -= ny * push;
      }
      if (b.id !== game.carrierId) {
        b.x += nx * push;
        b.y += ny * push;
      }
    }
  }
}

export function simulatePlayers(game: Game, input: Input, dt: number): void {
  for (const player of game.players) {
    player.touching = false;
    player.speedScale = 1;
  }
  applyBlocks(game);
  for (const player of game.players) {
    if (player.team !== "def") continue;
    if (player.touching) player.engaged += dt;
    else player.engaged = 0;
  }
  const carrier = byId(game, game.carrierId);
  if (carrier) carrier.speedScale = Math.min(carrier.speedScale, game.pressureScale);

  for (const player of game.players) {
    act(player, game, input, dt);
    player.x += player.vx * dt;
    player.y += player.vy * dt;
  }
  separate(game);
  for (const player of game.players) {
    player.x = Math.max(-3, Math.min(OPP_GOAL + 12, player.x));
    if (player.id !== game.carrierId) player.y = Math.max(-4, Math.min(FIELD_WIDTH + 4, player.y));
    // Hard rule: ineligible blockers stay behind the LOS until the pass is away.
    if (game.playKind === "pass" && !game.thrown && ineligiblePassBlocker(player)) {
      const losCap = game.snapX - 0.15;
      if (player.x > losCap) {
        player.x = losCap;
        if (player.vx > 0) player.vx = 0;
      }
    }
  }
}

export function tryHandoff(game: Game): void {
  if (game.playKind !== "run" || game.carrierId !== "qb" || game.thrown) return;
  const quarterback = byId(game, "qb");
  const back = byId(game, "rb");
  if (!quarterback || !back) return;
  const close = dist(quarterback.x, quarterback.y, back.x, back.y) < 1.75 && game.playTime > 0.12;
  if (close) {
    game.carrierId = "rb";
    quarterback.job = { kind: "hold" };
    back.job = { kind: "carry" };
    game.carryTime = game.playTime;
    game.contact = 0;
    game.pressureScale = 1;
    return;
  }
  if (game.playTime > 2.2) {
    quarterback.job = { kind: "carry" };
    game.carryTime = game.playTime;
  }
}

function nearest(players: Player[], x: number, y: number, max: number, allow: (player: Player) => boolean): { player: Player; distance: number } | null {
  let best: { player: Player; distance: number } | null = null;
  for (const player of players) {
    if (!allow(player)) continue;
    const distance = dist(player.x, player.y, x, y);
    if (distance > max) continue;
    if (!best || distance < best.distance) best = { player, distance };
  }
  return best;
}

export function resolveArrival(game: Game): Arrival {
  const ball = game.ball;
  const inBounds = ball.targetY >= 0 && ball.targetY <= FIELD_WIDTH && ball.targetX >= 0 && ball.targetX <= OPP_GOAL + 10;
  if (!inBounds) return { type: "incomplete" };
  const offense = nearest(game.players, ball.targetX, ball.targetY, CATCH_RANGE, (player) => player.team === "off" && skillPlayer(player));
  const defense = nearest(game.players, ball.targetX, ball.targetY, CATCH_RANGE, (player) => player.team === "def");
  if (defense && (!offense || defense.distance < offense.distance - 0.05)) {
    defense.player.x = ball.targetX;
    defense.player.y = ball.targetY;
    return { type: "interception", interceptorId: defense.player.id };
  }
  if (offense) {
    offense.player.x = ball.targetX;
    offense.player.y = Math.max(0, Math.min(FIELD_WIDTH, ball.targetY));
    return { type: "caught", receiverId: offense.player.id };
  }
  return { type: "incomplete" };
}

export function updatePressure(game: Game, dt: number): { tacklerId: string } | null {
  const carrier = byId(game, game.carrierId);
  if (!carrier) {
    game.pressureScale = 1;
    return null;
  }
  let pressure = 0;
  let best = 0;
  let tacklerId: string | null = null;
  for (const player of game.players) {
    if (player.team === carrier.team) continue;
    const gap = dist(player.x, player.y, carrier.x, carrier.y);
    if (gap >= CONTACT_RANGE) continue;
    const amount = (CONTACT_RANGE - gap) / CONTACT_RANGE;
    pressure += amount;
    if (amount > best) {
      best = amount;
      tacklerId = player.id;
    }
  }
  game.pressureScale = Math.max(0.12, Math.min(1, 1 - pressure * 0.62));
  const cap = carrier.speed * game.pressureScale;
  const velocity = Math.hypot(carrier.vx, carrier.vy);
  if (velocity > cap && velocity > 0) {
    carrier.vx = (carrier.vx / velocity) * cap;
    carrier.vy = (carrier.vy / velocity) * cap;
  }
  if (pressure > 0.42 && tacklerId) {
    game.contact += dt;
    game.tacklerId = tacklerId;
  } else {
    game.contact = 0;
  }
  const needed = pressure > 1.3 ? 0.18 : pressure > 0.85 ? 0.4 : 0.75;
  if (pressure > 0.42 && game.contact >= needed && tacklerId) return { tacklerId };
  return null;
}
