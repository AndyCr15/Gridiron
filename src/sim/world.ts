import { applyCpuDefenseCall, defenseSpots, describeDefenseCall } from "../data/defense";
import { DEFENSE, OFFENSE, PLAYER_SPEED_SCALE, cloneJob, defenseJobs, formationSpot, jobsFor, passYardsPerSecond, playById, type PlayDef } from "../data/plays";
import { resolveArrival, simulatePlayers, tryHandoff, updatePressure } from "./behaviors";
import { clamp, lerp } from "./math";
import { aiCallLabel, aiKickReady, aiPassDecision, applyOffenseCall, defaultControlId } from "./offenseAi";
import { callCoverage, settle } from "./rules";
import {
  byId,
  CROSSBAR_HEIGHT,
  emptyLine,
  FIELD_WIDTH,
  GOAL_POST_HALF,
  HASH_FAR,
  HASH_NEAR,
  OPP_GOAL,
  OWN_25,
  OWN_GOAL,
  PLAYING_LENGTH,
  type Ball,
  type ControlSide,
  type CoverageCall,
  type DefBlitz,
  type DefFront,
  type DefScheme,
  type FormationId,
  type Game,
  type Input,
  type PlayId,
  type Player,
  type Possession,
  type RunSide,
} from "./types";

const DEFENSE_CALL_SECONDS = 25;
const DEFENSE_SNAP_DELAY = 4.5;

function jobsOnDefense(game: Game) {
  return defenseJobs(game.playId, game.formationId, game.defFront, game.defScheme, game.defBlitz);
}

function callLabel(game: Game): string {
  return describeDefenseCall(game.defFront, game.defScheme, game.coverage, game.defBlitz);
}

function syncControlToPossession(game: Game): void {
  game.controlSide = game.possession === "user" ? "off" : "def";
  game.controlId =
    game.controlSide === "def" ? game.savedDefenderId || defaultControlId("def") : defaultControlId("off");
}

function takePossession(game: Game, possession: Possession): void {
  const flipped = game.possession !== possession;
  game.possession = possession;
  syncControlToPossession(game);
  if (possession === "cpu") {
    applyOffenseCall(game);
  } else if (flipped) {
    game.playId = "dive";
    game.formationId = "pro";
    game.runSide = "right";
  }
}

function freshBall(x: number, y: number): Ball {
  return { x, y, z: 0, startX: x, startY: y, targetX: x, targetY: y, t: 0, flight: 0, apex: 0 };
}

function makePlayer(slot: (typeof OFFENSE)[number]): Player {
  return {
    id: slot.id,
    name: slot.name,
    team: slot.team,
    role: slot.role,
    speed: slot.speed * PLAYER_SPEED_SCALE,
    accel: slot.accel,
    reaction: slot.reaction,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    alignX: 0,
    alignY: 0,
    job: { kind: "hold" },
    routeIndex: 0,
    engaged: 0,
    touching: false,
    speedScale: 1,
    readX: 0,
    readY: 0,
    readVx: 0,
    readVy: 0,
  };
}

// Man defenders shade to their target's side before the snap. If the target lines up
// on the opposite side of the field from the defender's default spot, the defender
// mirrors across the ball's centerline (e.g. SS shifts left to match a left-side TE).
function shadeManDefenders(game: Game): void {
  if (game.playId === "punt" || game.playId === "field-goal") return;
  if (game.defScheme !== "man") return;
  const jobs = jobsOnDefense(game);
  for (const player of game.players) {
    if (player.team !== "def") continue;
    const job = jobs[player.id];
    if (!job || job.kind !== "man") continue;
    const target = byId(game, job.target);
    if (!target) continue;
    const defenderOffset = player.y - game.ballY;
    const targetOffset = target.alignY - game.ballY;
    if (targetOffset === 0 || Math.sign(defenderOffset) === Math.sign(targetOffset)) continue;
    player.y = game.ballY - defenderOffset;
    player.alignY = player.y;
  }
}

function align(game: Game): void {
  const spotY = game.ballY;
  const slots = [...OFFENSE, ...DEFENSE];
  for (const player of game.players) {
    const slot = slots.find((item) => item.id === player.id);
    if (!slot) continue;
    const offSpot = formationSpot(game.playId, game.formationId, player.id);
    const defSpot = player.team === "def" ? defenseSpots(game.defFront, game.defBlitz)[player.id] : null;
    player.x = game.los + (defSpot?.x ?? offSpot?.x ?? slot.x);
    player.y = spotY + (defSpot?.y ?? offSpot?.y ?? slot.y);
    if (game.playId === "punt" && player.id === "fs") {
      player.x = Math.max(game.los + 18, Math.min(game.los + 42, OPP_GOAL - 6));
      player.y = spotY;
    }
    player.vx = 0;
    player.vy = 0;
    player.alignX = player.x;
    player.alignY = player.y;
    player.job = { kind: "hold" };
    player.routeIndex = 0;
    player.engaged = 0;
    player.touching = false;
    player.speedScale = 1;
    player.readX = 0;
    player.readY = 0;
    player.readVx = 0;
    player.readVy = 0;
  }
  shadeManDefenders(game);
  const slotBack = game.players.find((player) => player.id === "fb");
  const slotBase = OFFENSE.find((slot) => slot.id === "fb");
  if (slotBack && slotBase) {
    const split = game.formationId === "shotgun" && game.playId !== "punt" && game.playId !== "field-goal";
    slotBack.role = split ? "wr" : "fb";
    slotBack.speed = (split ? 9.3 : slotBase.speed) * PLAYER_SPEED_SCALE;
  }
  if (game.playId !== "punt" && game.playId !== "field-goal") {
    const coverage: [string, string][] = [["lcb", "x"], ["rcb", "z"]];
    if (game.formationId === "shotgun") coverage.push(["ss", "fb"]);
    for (const [cornerId, receiverId] of coverage) {
      const corner = game.players.find((player) => player.id === cornerId);
      const receiver = game.players.find((player) => player.id === receiverId);
      if (!corner || !receiver) continue;
      corner.x = receiver.x + 4.7;
      corner.y = receiver.y;
      corner.alignX = corner.x;
      corner.alignY = corner.y;
    }
  }
  game.ball = freshBall(game.los, spotY);
  game.carrierId = null;
  game.qbCrossedLos = false;
  game.kickStage = "none";
  game.kickMeter = 0;
  game.kickDir = 1;
  game.kickYards = 0;
  game.kickDistance = 0;
  game.paintLos = game.los;
  game.paintGain = game.lineToGain;
  game.pressureScale = 1;
  game.contact = 0;
}

function beginDrive(game: Game): void {
  game.los = OWN_25;
  game.down = 1;
  game.lineToGain = OWN_25 + 10;
  game.ballY = FIELD_WIDTH / 2;
  game.pending = null;
  game.phase = "preSnap";
  game.thrown = false;
  game.caughtBy = null;
  game.settled = false;
  align(game);
  callCoverage(game);
}

export function createGame(): Game {
  const game: Game = {
    players: [...OFFENSE, ...DEFENSE].map(makePlayer),
    ball: freshBall(OWN_25, FIELD_WIDTH / 2),
    stats: {},
    phase: "preSnap",
    playId: "dive",
    playKind: "run",
    runSide: "right",
    formationId: "pro",
    controlSide: "off",
    possession: "user",
    controlId: "qb",
    savedDefenderId: "mlb",
    defFront: "regular",
    defScheme: "man",
    defBlitz: "none",
    callClock: 0,
    defReady: true,
    aiLookAt: 0.7,
    lastAiPlayId: null,
    autoSnapIn: 0,
    kickStage: "none",
    kickMeter: 0,
    kickDir: 1,
    kickYards: 0,
    kickDistance: 0,
    los: OWN_25,
    down: 1,
    lineToGain: OWN_25 + 10,
    ballY: FIELD_WIDTH / 2,
    paintLos: OWN_25,
    paintGain: OWN_25 + 10,
    snapX: OWN_25,
    scoreUser: 0,
    scoreCpu: 0,
    carrierId: null,
    thrown: false,
    qbCrossedLos: false,
    caughtBy: null,
    playTime: 0,
    throwTime: 0,
    carryTime: Number.POSITIVE_INFINITY,
    contact: 0,
    tacklerId: null,
    pressureScale: 1,
    deadLeft: 0,
    settled: false,
    pending: null,
    resultText: "Select a play, then snap the ball.",
    resultTone: "neutral",
    coverage: "normal",
    coverageLate: false,
  };
  for (const player of game.players) game.stats[player.id] = emptyLine();
  applyCpuDefenseCall(game);
  align(game);
  game.resultText = `CPU defense: ${callLabel(game)}. Select a play, then snap.`;
  return game;
}

export function newGame(game: Game): void {
  game.scoreUser = 0;
  game.scoreCpu = 0;
  for (const player of game.players) game.stats[player.id] = emptyLine();
  game.aiLookAt = 0.7;
  game.lastAiPlayId = null;
  game.resultTone = "neutral";
  beginDrive(game);
  takePossession(game, game.possession);
  enterPreSnap(game, true);
}

export function setControlSide(game: Game, side: ControlSide): void {
  if (game.phase === "live" || game.phase === "inAir") return;
  const possession: Possession = side === "off" ? "user" : "cpu";
  if (game.possession === possession && game.controlSide === side) return;
  takePossession(game, possession);
  if (game.phase === "preSnap" || game.phase === "dead") enterPreSnap(game, true);
}

export function setCoverage(game: Game, coverage: CoverageCall): void {
  if (game.phase === "live" || game.phase === "inAir") return;
  if (game.possession === "cpu" && game.defReady) return;
  game.coverage = coverage;
  bumpSnapWindow(game);
}

export function setDefFront(game: Game, front: DefFront): void {
  if (game.phase === "live" || game.phase === "inAir") return;
  if (game.possession !== "cpu" || game.defReady) return;
  game.defFront = front;
  if (game.phase === "preSnap") align(game);
  game.resultText = `Defense: ${callLabel(game)}.`;
}

export function setDefScheme(game: Game, scheme: DefScheme): void {
  if (game.phase === "live" || game.phase === "inAir") return;
  if (game.possession !== "cpu" || game.defReady) return;
  game.defScheme = scheme;
  if (game.phase === "preSnap") align(game);
  game.resultText = `Defense: ${callLabel(game)}.`;
}

export function setDefBlitz(game: Game, blitz: DefBlitz): void {
  if (game.phase === "live" || game.phase === "inAir") return;
  if (game.possession !== "cpu" || game.defReady) return;
  game.defBlitz = blitz;
  if (game.phase === "preSnap") align(game);
  game.resultText = `Defense: ${callLabel(game)}.`;
}

export function readyDefense(game: Game): void {
  if (game.phase !== "preSnap" || game.possession !== "cpu" || game.defReady) return;
  game.defReady = true;
  game.callClock = 0;
  armAutoSnap(game);
  game.resultText = `Defense set — ${callLabel(game)}. Offense snapping soon.`;
  game.resultTone = "neutral";
}

export function setControlId(game: Game, id: string): void {
  if (game.controlSide !== "def") return;
  const player = byId(game, id);
  if (!player || player.team !== "def") return;
  game.controlId = id;
  game.savedDefenderId = id;
  bumpSnapWindow(game);
  if (game.phase === "preSnap" || game.phase === "dead") {
    game.resultText = `${aiCallLabel(game)}. Controlling ${id.toUpperCase()}.`;
  }
}

export function setRunSide(game: Game, side: RunSide): void {
  if (game.controlSide === "def") return;
  if (game.phase === "live" || game.phase === "inAir") return;
  game.runSide = side;
}

export function setFormation(game: Game, id: FormationId): void {
  if (game.controlSide === "def") return;
  if (game.phase === "live" || game.phase === "inAir") return;
  game.formationId = id;
  if (game.phase === "preSnap") align(game);
}

export function choosePlay(game: Game, id: PlayId): void {
  if (game.controlSide === "def") return;
  if (game.phase === "live" || game.phase === "inAir") return;
  game.playId = id;
  if (game.phase === "preSnap") align(game);
}

function snap(game: Game): void {
  if (game.pending) {
    game.los = game.pending.los;
    game.down = game.pending.down;
    game.lineToGain = game.pending.lineToGain;
    game.ballY = game.pending.ballY;
    takePossession(game, game.pending.possession);
    game.pending = null;
    align(game);
  }
  const play = playById(game.playId);
  game.playKind = play.kind;
  const offenseJobs = jobsFor(play, game.runSide, game.formationId);
  for (const player of game.players) {
    const job = player.team === "off" ? offenseJobs[player.id] : jobsOnDefense(game)[player.id];
    player.job = cloneJob(job ?? { kind: "hold" });
    player.routeIndex = 0;
    player.engaged = 0;
    player.vx = 0;
    player.vy = 0;
  }
  const quarterback = byId(game, "qb");
  game.carrierId = "qb";
  game.thrown = false;
  game.caughtBy = null;
  game.settled = false;
  game.phase = "live";
  game.playTime = 0;
  game.throwTime = 0;
  game.carryTime = Number.POSITIVE_INFINITY;
  game.contact = 0;
  game.tacklerId = null;
  game.pressureScale = 1;
  game.snapX = game.los;
  game.paintLos = game.los;
  game.paintGain = game.lineToGain;
  if (play.kind === "punt" || play.kind === "field-goal") {
    beginSnap(game, play);
    return;
  }
  if (quarterback) {
    game.ball.x = quarterback.x;
    game.ball.y = quarterback.y;
    game.ball.z = 0;
  }
  if (game.controlSide === "def") {
    game.aiLookAt = 0.55 + Math.random() * 0.4;
    game.resultText =
      play.kind === "run"
        ? `${play.name} ${game.runSide} — steer ${game.controlId.toUpperCase()}.`
        : play.kind === "pass"
          ? `${play.name} — cover and chase. Offense will throw.`
          : `${play.name} — special teams.`;
  } else {
    game.resultText = play.kind === "run" ? `${play.name} ${game.runSide} — follow the mouse.` : `${play.name} — click the field to throw.`;
  }
  game.resultTone = "neutral";
}

function launch(game: Game, x0: number, y0: number, x1: number, y1: number, flight: number, apex: number): void {
  game.ball.startX = x0;
  game.ball.startY = y0;
  game.ball.x = x0;
  game.ball.y = y0;
  game.ball.targetX = x1;
  game.ball.targetY = y1;
  game.ball.t = 0;
  game.ball.flight = Math.max(0.2, flight);
  game.ball.apex = apex;
  game.ball.z = 0;
}

function beginSnap(game: Game, play: PlayDef): void {
  const catcher = byId(game, play.kind === "punt" ? "rb" : "qb");
  game.carrierId = null;
  game.thrown = false;
  game.phase = "inAir";
  game.kickStage = "snap";
  game.kickMeter = 0;
  game.kickDir = 1;
  const toX = catcher?.x ?? game.los - 8;
  const toY = catcher?.y ?? game.ballY;
  launch(game, game.los, game.ballY, toX, toY, 0.46, 0.65);
  game.resultText = `${play.name} — click when the bar is centered.`;
  game.resultTone = "neutral";
}

function catchSnap(game: Game): void {
  const id = game.playKind === "punt" ? "rb" : "qb";
  const catcher = byId(game, id);
  game.phase = "live";
  game.kickStage = "ready";
  game.kickMeter = 0;
  game.kickDir = 1;
  game.carrierId = id;
  if (catcher) {
    game.ball.x = catcher.x;
    game.ball.y = catcher.y;
  }
  game.ball.z = 0;
  game.ball.apex = 0;
}

function aimDownfield(kicker: Player, input: Input): { x: number; y: number } {
  let dx = input.hasAim ? input.mouseX - kicker.x : 40;
  let dy = input.hasAim ? input.mouseY - kicker.y : 0;
  if (dx < 6) {
    dx = 40;
    dy = Math.max(-14, Math.min(14, dy));
  }
  const length = Math.hypot(dx, dy) || 1;
  return { x: dx / length, y: dy / length };
}

function bootPunt(game: Game, kicker: Player, input: Input, accuracy: number, shank: number): void {
  const aim = aimDownfield(kicker, input);
  const distance = 30 + accuracy * 24;
  const targetX = kicker.x + aim.x * distance;
  const targetY = kicker.y + aim.y * distance * 0.55 + shank * 6;
  launch(game, kicker.x, kicker.y, targetX, targetY, 1.15 + distance / 16, 7 + accuracy * 5);
  game.kickYards = Math.max(0, Math.round(Math.min(targetX, OPP_GOAL) - game.snapX));
  game.resultText = "Punt — in the air.";
}

function bootFieldGoal(game: Game, holder: Player, input: Input, accuracy: number, shank: number): void {
  const needed = Math.max(8, PLAYING_LENGTH - holder.x);
  let aimY = FIELD_WIDTH / 2;
  if (input.hasAim && input.mouseX - holder.x > 2) {
    aimY = holder.y + ((input.mouseY - holder.y) * needed) / (input.mouseX - holder.x);
  }
  aimY += shank * 3.6;
  const maxRange = 36 + accuracy * 26;
  const targetX = holder.x + maxRange;
  const targetY = holder.y + ((aimY - holder.y) * maxRange) / needed;
  launch(game, holder.x, holder.y, targetX, targetY, Math.max(1.05, Math.min(needed, maxRange) / 22), 5.2 + accuracy * 5.4);
  game.kickDistance = Math.max(1, Math.round(needed));
  game.kickYards = 0;
  game.resultText = "Field goal — in the air.";
}

function tryKick(game: Game, input: Input): void {
  if (game.kickStage !== "ready") return;
  const kicker = byId(game, game.playKind === "punt" ? "rb" : "qb");
  if (!kicker) return;
  const accuracy = 1 - Math.abs(game.kickMeter - 0.5) * 2;
  const shank = (game.kickMeter - 0.5) * 2;
  game.thrown = true;
  game.phase = "inAir";
  game.kickStage = "flight";
  game.throwTime = game.playTime;
  game.carrierId = null;
  if (game.playKind === "punt") bootPunt(game, kicker, input, accuracy, shank);
  else bootFieldGoal(game, kicker, input, accuracy, shank);
}

function yOnPath(ball: Ball, x: number): number {
  const span = ball.targetX - ball.startX;
  if (Math.abs(span) < 0.001) return ball.targetY;
  return lerp(ball.startY, ball.targetY, (x - ball.startX) / span);
}

function sidelineX(ball: Ball): number | null {
  const edge = ball.targetY < 0 ? 0 : ball.targetY > FIELD_WIDTH ? FIELD_WIDTH : null;
  if (edge === null) return null;
  const dy = ball.targetY - ball.startY;
  if (Math.abs(dy) < 0.001) return null;
  const along = (edge - ball.startY) / dy;
  if (along < 0 || along > 1) return null;
  return ball.startX + (ball.targetX - ball.startX) * along;
}

function crossGoal(game: Game): void {
  if (game.playKind !== "field-goal" || game.kickStage !== "flight") return;
  const span = game.ball.targetX - game.ball.startX;
  if (span < 1) return;
  const crossing = (PLAYING_LENGTH - game.ball.startX) / span;
  if (crossing > 1) return;
  const traveled = game.ball.flight <= 0 ? 1 : game.ball.t / game.ball.flight;
  if (traveled < crossing) return;
  const y = lerp(game.ball.startY, game.ball.targetY, crossing);
  const z = Math.sin(Math.PI * crossing) * game.ball.apex;
  game.ball.x = lerp(game.ball.startX, game.ball.targetX, crossing);
  game.ball.y = y;
  game.ball.z = z;
  const mid = FIELD_WIDTH / 2;
  const between = y >= mid - GOAL_POST_HALF && y <= mid + GOAL_POST_HALF;
  const outcome = between && z >= CROSSBAR_HEIGHT ? "good" : between ? "low" : "wide";
  settle(game, { type: "kick", outcome, spotX: OPP_GOAL });
}

function fieldKick(game: Game, grounded: "short" | "downed"): void {
  const x = clamp(game.ball.targetX, 0, PLAYING_LENGTH);
  const y = clamp(game.ball.targetY, 0, FIELD_WIDTH);
  game.ball.x = x;
  game.ball.y = y;
  game.ball.z = 0;
  game.kickYards = Math.max(0, Math.round(Math.min(x, OPP_GOAL) - game.snapX));
  if (x >= OPP_GOAL) {
    settle(game, { type: "kick", outcome: game.playKind === "punt" ? "touchback" : "short", spotX: OPP_GOAL });
    return;
  }
  const returner = byId(game, "fs");
  const returnDist = returner ? Math.hypot(returner.x - x, returner.y - y) : 99;
  let coverDist = 99;
  for (const player of game.players) {
    if (player.team !== "off" || player.role === "ol") continue;
    coverDist = Math.min(coverDist, Math.hypot(player.x - x, player.y - y));
  }
  if (!returner || returnDist > 8 || returnDist > coverDist + 0.8) {
    settle(game, { type: "kick", outcome: grounded, spotX: x });
    return;
  }
  returner.x = x;
  returner.y = y;
  returner.job = { kind: "carry" };
  game.carrierId = returner.id;
  if (game.controlSide === "def") game.controlId = returner.id;
  game.kickStage = "return";
  game.phase = "live";
  game.carryTime = game.playTime;
  game.contact = 0;
  game.pressureScale = 1;
  game.resultText =
    game.controlSide === "def"
      ? "Return — steer with the mouse."
      : game.playKind === "field-goal"
        ? "Field goal — short. Return."
        : "Punt — return.";
}

function finishKick(game: Game): void {
  const through =
    game.ball.targetX >= OPP_GOAL && yOnPath(game.ball, OPP_GOAL) >= 0 && yOnPath(game.ball, OPP_GOAL) <= FIELD_WIDTH;
  if (game.playKind === "punt" && through) {
    game.kickYards = Math.max(0, Math.round(OPP_GOAL - game.snapX));
    game.ball.z = 0;
    settle(game, { type: "kick", outcome: "touchback", spotX: OPP_GOAL });
    return;
  }
  const edge = sidelineX(game.ball);
  if (edge !== null) {
    const spot = clamp(edge, OWN_GOAL, OPP_GOAL);
    game.kickYards = Math.max(0, Math.round(spot - game.snapX));
    game.ball.x = spot;
    game.ball.y = game.ball.targetY < 0 ? 0 : FIELD_WIDTH;
    game.ball.z = 0;
    settle(game, { type: "kick", outcome: "out", spotX: spot });
    return;
  }
  fieldKick(game, game.playKind === "field-goal" ? "short" : "downed");
}

function armAutoSnap(game: Game): void {
  game.autoSnapIn = game.possession === "cpu" && game.defReady ? DEFENSE_SNAP_DELAY : 0;
}

/** Keep a little runway after the player changes defender during the snap window. */
function bumpSnapWindow(game: Game): void {
  if (game.phase !== "preSnap" || game.possession !== "cpu" || !game.defReady) return;
  if (game.autoSnapIn <= 0) return;
  game.autoSnapIn = Math.max(game.autoSnapIn, 2.5);
}

function enterPreSnap(game: Game, flipped: boolean): void {
  game.phase = "preSnap";
  game.kickStage = "none";
  game.thrown = false;
  game.caughtBy = null;
  game.settled = false;
  game.carrierId = null;
  game.autoSnapIn = 0;
  if (game.possession === "cpu") {
    game.callClock = DEFENSE_CALL_SECONDS;
    game.defReady = false;
  } else {
    game.callClock = 0;
    game.defReady = true;
    applyCpuDefenseCall(game);
  }
  align(game);
  if (game.possession === "cpu") {
    game.resultText = `Call defense (${Math.ceil(game.callClock)}s). ${callLabel(game)}.`;
  } else if (flipped) {
    game.resultText = `Your ball. CPU defense: ${callLabel(game)}.`;
  } else {
    game.resultText = `CPU defense: ${callLabel(game)}. Select a play, then snap.`;
  }
  game.resultTone = "neutral";
}

function beginKickoff(game: Game): void {
  align(game);
  const returner = byId(game, "fs");
  const landX = game.los;
  const landY = clamp(game.ballY + (Math.random() - 0.5) * 10, HASH_NEAR, HASH_FAR);
  const fromX = OWN_GOAL + 65;
  const fromY = FIELD_WIDTH / 2;
  if (returner) {
    returner.x = landX - 2;
    returner.y = landY;
    returner.alignX = returner.x;
    returner.alignY = returner.y;
    returner.job = { kind: "return" };
  }
  launch(game, fromX, fromY, landX, landY, 1.35, 9);
  game.phase = "inAir";
  game.kickStage = "kickoff";
  game.carrierId = null;
  game.thrown = false;
  game.caughtBy = null;
  game.settled = false;
  game.playTime = 0;
  game.paintLos = game.los;
  game.paintGain = game.lineToGain;
  game.resultText = `Kickoff — ${game.possession === "user" ? "your" : "CPU"} ball.`;
  game.resultTone = "neutral";
  game.autoSnapIn = 0;
}

function finishKickoff(game: Game): void {
  game.ball.x = game.ball.targetX;
  game.ball.y = game.ball.targetY;
  game.ball.z = 0;
  game.ballY = clamp(game.ball.y, HASH_NEAR, HASH_FAR);
  game.los = OWN_25;
  game.down = 1;
  game.lineToGain = OWN_25 + 10;
  enterPreSnap(game, true);
  if (game.possession === "user") {
    game.resultText = `Kickoff received. CPU defense: ${callLabel(game)}.`;
  }
}

function nextPlay(game: Game): void {
  const pending = game.pending;
  let flipped = false;
  let kickoff = false;
  if (pending) {
    game.los = pending.los;
    game.down = pending.down;
    game.lineToGain = pending.lineToGain;
    game.ballY = pending.ballY;
    flipped = pending.possession !== game.possession;
    kickoff = pending.setup === "kickoff";
    takePossession(game, pending.possession);
    game.pending = null;
  }
  if (game.possession === "cpu" && !pending) applyOffenseCall(game);
  if (kickoff) {
    beginKickoff(game);
    return;
  }
  enterPreSnap(game, flipped);
}

function stickBall(game: Game): void {
  if (game.phase === "inAir" || !game.carrierId) return;
  const carrier = byId(game, game.carrierId);
  if (!carrier) return;
  game.ball.x = carrier.x;
  game.ball.y = carrier.y;
  game.ball.z = 0;
}

function throwTo(game: Game, targetX: number, targetY: number): void {
  if (game.phase !== "live" || game.playKind !== "pass" || game.carrierId !== "qb" || game.thrown || game.qbCrossedLos) return;
  const quarterback = byId(game, "qb");
  if (!quarterback || quarterback.x > game.snapX) return;
  const dx = targetX - quarterback.x;
  const dy = targetY - quarterback.y;
  const distance = Math.hypot(dx, dy);
  if (distance < 3) return;
  game.thrown = true;
  game.phase = "inAir";
  game.throwTime = game.playTime;
  game.carrierId = null;
  quarterback.job = { kind: "hold" };
  game.ball.startX = quarterback.x;
  game.ball.startY = quarterback.y;
  game.ball.x = quarterback.x;
  game.ball.y = quarterback.y;
  game.ball.targetX = targetX;
  game.ball.targetY = targetY;
  game.ball.t = 0;
  game.ball.flight = Math.max(0.2, distance / passYardsPerSecond());
  game.ball.apex = 0;
  game.ball.z = 0;
}

function tryThrow(game: Game, input: Input): void {
  if (game.controlSide === "def") return;
  if (!input.mouseOnField) return;
  throwTo(game, input.mouseX, input.mouseY);
}

function advanceBall(game: Game, dt: number): void {
  game.ball.t += dt;
  const u = Math.min(1, game.ball.t / game.ball.flight);
  game.ball.x = lerp(game.ball.startX, game.ball.targetX, u);
  game.ball.y = lerp(game.ball.startY, game.ball.targetY, u);
  const flight = Math.hypot(game.ball.targetX - game.ball.startX, game.ball.targetY - game.ball.startY);
  const apex = game.ball.apex > 0 ? game.ball.apex : 1.25 + flight * 0.035;
  game.ball.z = Math.sin(u * Math.PI) * apex;
}

function giveCatch(game: Game, receiverId: string): void {
  const receiver = byId(game, receiverId);
  if (!receiver) return;
  receiver.job = { kind: "carry" };
  game.carrierId = receiverId;
  game.caughtBy = receiverId;
  game.phase = "live";
  game.carryTime = game.playTime;
  game.contact = 0;
  game.pressureScale = 1;
  game.ball.x = receiver.x;
  game.ball.y = receiver.y;
  game.ball.z = 0;
}

function noteScramble(game: Game): void {
  if (game.carrierId !== "qb") return;
  const quarterback = byId(game, "qb");
  if (!quarterback) return;
  if (quarterback.x > game.snapX) game.qbCrossedLos = true;
  if (game.carryTime !== Number.POSITIVE_INFINITY || quarterback.x <= game.snapX + 0.8) return;
  game.carryTime = game.playTime;
  quarterback.job = { kind: "carry" };
}

function whistleKick(game: Game, dt: number, carrier: Player): boolean {
  if (game.kickStage === "return") {
    if (carrier.x <= OWN_GOAL) {
      settle(game, { type: "kick", outcome: "return-td", spotX: OWN_GOAL });
      return true;
    }
    const out = carrier.y < 0 || carrier.y > FIELD_WIDTH;
    const hit = updatePressure(game, dt);
    if ((hit || out || carrier.x >= PLAYING_LENGTH) && carrier.x >= OPP_GOAL) {
      settle(game, { type: "kick", outcome: "return-safety", tacklerId: hit?.tacklerId, spotX: OPP_GOAL });
      return true;
    }
    if (out || hit || game.playTime > 13) {
      const spot = clamp(carrier.x, OWN_GOAL + 0.5, OPP_GOAL - 0.5);
      settle(game, { type: "kick", outcome: "returned", tacklerId: hit?.tacklerId ?? game.tacklerId ?? undefined, spotX: spot });
      return true;
    }
    return true;
  }
  if (game.kickStage !== "ready") return false;
  const out = carrier.y < 0 || carrier.y > FIELD_WIDTH;
  const buried = carrier.x <= 0 || (out && carrier.x < OWN_GOAL);
  const hit = updatePressure(game, dt);
  if (buried || (hit && carrier.x < OWN_GOAL)) {
    settle(game, { type: "kick", outcome: "safety", tacklerId: hit?.tacklerId ?? game.tacklerId ?? undefined, spotX: carrier.x });
    return true;
  }
  if (hit || out || game.playTime > 13) {
    settle(game, { type: "kick", outcome: "blocked", tacklerId: hit?.tacklerId ?? game.tacklerId ?? undefined, spotX: carrier.x });
    return true;
  }
  return true;
}

function whistle(game: Game, dt: number): void {
  const carrier = byId(game, game.carrierId);
  if (!carrier) return;
  if (whistleKick(game, dt, carrier)) return;
  if (carrier.x >= OPP_GOAL) {
    settle(game, { type: "touchdown" });
    return;
  }
  if (carrier.x <= 0) {
    settle(game, { type: "safety", tacklerId: game.tacklerId ?? undefined });
    return;
  }
  const out = carrier.y < 0 || carrier.y > FIELD_WIDTH;
  if (out && carrier.x < OWN_GOAL) {
    settle(game, { type: "safety", tacklerId: game.tacklerId ?? undefined });
    return;
  }
  if (out) {
    settle(game, { type: "out" });
    return;
  }
  const hit = updatePressure(game, dt);
  if (hit && carrier.x < OWN_GOAL) {
    settle(game, { type: "safety", tacklerId: hit.tacklerId });
    return;
  }
  if (hit) {
    settle(game, { type: "down", tacklerId: hit.tacklerId });
    return;
  }
  if (game.playTime > 13) {
    if (carrier.x < OWN_GOAL) settle(game, { type: "safety", tacklerId: game.tacklerId ?? undefined });
    else settle(game, { type: "down", tacklerId: game.tacklerId ?? undefined });
  }
}

export function step(game: Game, input: Input, dt: number): void {
  const wantSnap = input.snapQueued;
  const wantThrow = input.throwQueued;
  input.snapQueued = false;
  input.throwQueued = false;

  if (wantSnap && game.phase === "dead") game.deadLeft = 0;
  if (wantSnap && game.phase === "preSnap") {
    if (game.possession === "cpu" && !game.defReady) readyDefense(game);
    else {
      game.autoSnapIn = 0;
      snap(game);
    }
  }

  if (game.phase === "preSnap") {
    if (game.possession === "cpu" && !game.defReady) {
      game.callClock -= dt;
      if (game.callClock <= 0) readyDefense(game);
      return;
    }
    if (game.autoSnapIn > 0) {
      game.autoSnapIn -= dt;
      if (game.autoSnapIn <= 0) {
        game.autoSnapIn = 0;
        snap(game);
      }
    }
    return;
  }
  if (game.phase === "dead") {
    game.deadLeft -= dt;
    if (game.deadLeft <= 0) nextPlay(game);
    return;
  }

  game.playTime += dt;
  if (game.controlSide === "def") {
    const passTarget = aiPassDecision(game);
    if (passTarget) throwTo(game, passTarget.x, passTarget.y);
    if (aiKickReady(game)) tryKick(game, { ...input, hasAim: false });
  }
  if (wantThrow && game.kickStage === "ready" && game.controlSide === "off") tryKick(game, input);
  else if (wantThrow) tryThrow(game, input);
  if (game.kickStage === "ready") {
    game.kickMeter += dt * game.kickDir * 1.35;
    if (game.kickMeter >= 1) {
      game.kickMeter = 1;
      game.kickDir = -1;
    } else if (game.kickMeter <= 0) {
      game.kickMeter = 0;
      game.kickDir = 1;
    }
  }
  if (game.phase === "live") tryHandoff(game);

  if (game.kickStage !== "kickoff") simulatePlayers(game, input, dt);

  if (game.phase === "inAir") {
    advanceBall(game, dt);
    if (game.kickStage === "snap" && game.ball.t >= game.ball.flight) catchSnap(game);
    else if (game.kickStage === "kickoff") {
      if (game.ball.t >= game.ball.flight) finishKickoff(game);
    } else if (game.kickStage === "flight") {
      crossGoal(game);
      if (game.phase === "inAir" && game.ball.t >= game.ball.flight) finishKick(game);
    } else if (game.playKind === "pass" && game.ball.t >= game.ball.flight) {
      const arrival = resolveArrival(game);
      if (arrival.type === "caught") {
        const scored = game.ball.targetX >= OPP_GOAL && game.ball.targetY >= 0 && game.ball.targetY <= FIELD_WIDTH;
        giveCatch(game, arrival.receiverId);
        if (scored) {
          const receiver = byId(game, arrival.receiverId);
          if (receiver) receiver.x = OPP_GOAL;
          settle(game, { type: "touchdown" });
        }
      } else if (arrival.type === "interception") {
        game.carrierId = arrival.interceptorId;
        stickBall(game);
        settle(game, { type: "interception", interceptorId: arrival.interceptorId });
      } else {
        game.carrierId = null;
        game.ball.x = game.ball.targetX;
        game.ball.y = game.ball.targetY;
        game.ball.z = 0;
        settle(game, { type: "incomplete" });
      }
    }
  }

  if (game.phase === "live") {
    noteScramble(game);
    stickBall(game);
    whistle(game, dt);
  }
}

export function focusX(game: Game): number {
  if (game.kickStage === "snap" || game.kickStage === "ready") return game.los;
  if (game.phase === "inAir" || game.kickStage === "flight" || game.kickStage === "kickoff") return game.ball.x;
  if (game.carrierId && (game.phase === "live" || game.phase === "dead")) {
    return byId(game, game.carrierId)?.x ?? game.ball.x;
  }
  if (game.phase === "dead") return game.ball.x;
  return game.los + 8;
}
