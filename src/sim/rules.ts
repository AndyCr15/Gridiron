import { coverageForDistance } from "../data/defense";
import { playById } from "../data/plays";
import { clamp } from "./math";
import { credit, playerName } from "./stats";
import {
  byId,
  FIELD_WIDTH,
  HASH_FAR,
  HASH_NEAR,
  OPP_GOAL,
  OWN_25,
  OWN_GOAL,
  type Game,
  type PendingChain,
  type PlayResult,
  type Possession,
} from "./types";

export { coverageForDistance };

export type KickOutcome =
  | "good"
  | "wide"
  | "low"
  | "short"
  | "blocked"
  | "touchback"
  | "downed"
  | "out"
  | "returned"
  | "return-td"
  | "return-safety"
  | "safety";

export type EndReason =
  | { type: "down"; tacklerId?: string }
  | { type: "out" }
  | { type: "touchdown" }
  | { type: "safety"; tacklerId?: string }
  | { type: "incomplete" }
  | { type: "interception"; interceptorId: string }
  | { type: "kick"; outcome: KickOutcome; tacklerId?: string; spotX: number };

export function otherPossession(possession: Possession): Possession {
  return possession === "user" ? "cpu" : "user";
}

/** Mirror a yard line so the new offense still drives toward OPP_GOAL. */
export function mirrorYard(x: number): number {
  const fromOwn = clamp(x - OWN_GOAL, 0.5, 99.5);
  return OWN_GOAL + (100 - fromOwn);
}

function driveFor(possession: Possession): PendingChain {
  return { los: OWN_25, down: 1, lineToGain: OWN_25 + 10, ballY: FIELD_WIDTH / 2, setup: "drive", possession };
}

function kickoffFor(possession: Possession): PendingChain {
  return { los: OWN_25, down: 1, lineToGain: OWN_25 + 10, ballY: FIELD_WIDTH / 2, setup: "kickoff", possession };
}

function spotBetweenHashes(y: number): number {
  return clamp(y, HASH_NEAR, HASH_FAR);
}

function scoreLine(game: Game): string {
  return `You ${game.scoreUser}, CPU ${game.scoreCpu}`;
}

function ballLabel(possession: Possession): string {
  return possession === "user" ? "Your ball" : "CPU ball";
}

function addOffensePoints(game: Game, points: number): void {
  if (game.possession === "user") game.scoreUser += points;
  else game.scoreCpu += points;
}

function addDefensePoints(game: Game, points: number): void {
  if (game.possession === "user") game.scoreCpu += points;
  else game.scoreUser += points;
}

export function formatDown(down: number, lineToGain: number, los: number): string {
  const names = ["1st", "2nd", "3rd", "4th"];
  const label = names[down - 1] ?? `${down}th`;
  const goal = lineToGain >= OPP_GOAL - 0.01;
  const distance = goal ? "Goal" : String(Math.max(1, Math.round(lineToGain - los)));
  return `${label} & ${distance} at ${yardLine(los)}`;
}

export function yardLine(x: number): string {
  const fromOwn = Math.round(x - OWN_GOAL);
  if (fromOwn <= 0) return "the goal";
  if (fromOwn >= 100) return "the goal";
  if (fromOwn === 50) return "the 50";
  if (fromOwn < 50) return `own ${fromOwn}`;
  return `the ${100 - fromOwn}`;
}

export function chainLabel(game: Game): string {
  const down = game.pending
    ? formatDown(game.pending.down, game.pending.lineToGain, game.pending.los)
    : formatDown(game.down, game.lineToGain, game.los);
  const shell = game.coverage === "press" ? "Press" : game.coverage === "soft" ? "Soft" : "Normal";
  const who = game.possession === "user" ? "Your ball" : "CPU ball";
  if (game.possession === "cpu" && game.phase === "preSnap" && !game.defReady) {
    return `${who} · ${down} · Call ${Math.max(0, Math.ceil(game.callClock))}s`;
  }
  if (game.possession === "cpu" && game.phase === "preSnap" && game.defReady && game.autoSnapIn > 0) {
    return `${who} · ${down} · Snap ${Math.max(1, Math.ceil(game.autoSnapIn))}s · ${shell}`;
  }
  return `${who} · ${down} · ${shell}`;
}

export function callCoverage(game: Game): void {
  // Full CPU defensive packages are applied in enterPreSnap when the user has the ball.
  // Keep a light cushion update here for settle messaging between plays.
  if (game.possession === "user") {
    const los = game.pending?.los ?? game.los;
    const lineToGain = game.pending?.lineToGain ?? game.lineToGain;
    game.coverage = coverageForDistance(lineToGain - los);
  }
  game.coverageLate = Math.random() < 0.08;
}

function gainPhrase(name: string, yards: number, touchdown: boolean, noun: "run" | "catch"): string {
  if (touchdown) {
    return noun === "catch" ? `${name} ${yards}-yard touchdown catch` : `${name} ${yards}-yard touchdown`;
  }
  if (yards > 0) return `${name} for ${yards}`;
  if (yards < 0) return `${name} for a loss of ${-yards}`;
  return `${name} no gain`;
}

function classify(game: Game, reason: EndReason, endX: number): PlayResult {
  const base = { touchdown: false, safety: false, yards: 0 };
  if (reason.type === "incomplete") {
    return { ...base, kind: "incomplete", passerId: "qb", text: "Incomplete" };
  }
  if (reason.type === "interception") {
    const name = playerName(game, reason.interceptorId);
    return {
      ...base,
      kind: "interception",
      passerId: "qb",
      interceptorId: reason.interceptorId,
      text: `Intercepted by ${name}`,
    };
  }

  const yards = Math.round(endX - game.snapX);
  const touchdown = reason.type === "touchdown";
  const safety = reason.type === "safety";
  const tacklerId = "tacklerId" in reason ? reason.tacklerId : undefined;
  const carrierId = game.carrierId ?? "qb";

  if (game.thrown && game.caughtBy) {
    const receiver = playerName(game, game.caughtBy);
    return {
      kind: "pass",
      yards,
      touchdown,
      safety,
      passerId: "qb",
      receiverId: game.caughtBy,
      tacklerId: touchdown ? undefined : tacklerId,
      text: gainPhrase(receiver, yards, touchdown, "catch"),
    };
  }

  const contacted = reason.type === "down" || (reason.type === "safety" && !!reason.tacklerId);
  if (game.playKind === "pass" && !game.thrown && carrierId === "qb" && !touchdown && endX <= game.snapX && contacted) {
    const tackler = playerName(game, tacklerId);
    const loss = yards < 0 ? `a loss of ${-yards}` : "no gain";
    return {
      kind: "sack",
      yards,
      touchdown: false,
      safety,
      rusherId: "qb",
      tacklerId,
      text: `Sacked by ${tackler} for ${loss}`,
    };
  }

  const name = playerName(game, carrierId);
  return {
    kind: "run",
    yards,
    touchdown,
    safety,
    rusherId: carrierId,
    tacklerId: touchdown ? undefined : tacklerId,
    text: gainPhrase(name, yards, touchdown, "run"),
  };
}

function endSpot(game: Game, reason: EndReason): number {
  if (reason.type === "incomplete" || reason.type === "interception") return game.snapX;
  if (reason.type === "touchdown") return OPP_GOAL;
  return byId(game, game.carrierId)?.x ?? game.ball.x;
}

function flipDriveAt(spotX: number, ballY: number, possession: Possession): PendingChain {
  const los = clamp(mirrorYard(spotX), OWN_GOAL + 0.5, OPP_GOAL - 0.5);
  return {
    los,
    down: 1,
    lineToGain: Math.min(OPP_GOAL, los + 10),
    ballY: spotBetweenHashes(ballY),
    setup: "drive",
    possession,
  };
}

function nextChain(game: Game, reason: EndReason, endX: number): PendingChain {
  const here = game.possession;
  const them = otherPossession(here);

  if (reason.type === "touchdown") return kickoffFor(them);
  if (reason.type === "safety") return kickoffFor(them);
  if (reason.type === "interception") {
    const spot = byId(game, reason.interceptorId)?.x ?? endX;
    return flipDriveAt(spot, byId(game, reason.interceptorId)?.y ?? game.ballY, them);
  }
  if (reason.type === "incomplete") {
    const down = game.down + 1;
    if (down > 4) return flipDriveAt(game.los, game.ballY, them);
    return { los: game.los, down, lineToGain: game.lineToGain, ballY: game.ballY, setup: "spot", possession: here };
  }

  const yards = Math.round(endX - game.snapX);
  const spotted = clamp(game.snapX + yards, OWN_GOAL + 0.5, OPP_GOAL - 0.5);
  const ballY = spotBetweenHashes(byId(game, game.carrierId)?.y ?? game.ball.y);
  if (game.snapX + yards >= game.lineToGain - 0.001) {
    return { los: spotted, down: 1, lineToGain: Math.min(OPP_GOAL, spotted + 10), ballY, setup: "spot", possession: here };
  }
  const down = game.down + 1;
  if (down > 4) return flipDriveAt(spotted, ballY, them);
  return { los: spotted, down, lineToGain: game.lineToGain, ballY, setup: "spot", possession: here };
}

function tail(game: Game, result: PlayResult, pending: PendingChain): string {
  if (result.touchdown) return `${scoreLine(game)}. Kickoff — ${ballLabel(pending.possession)}`;
  if (result.safety) return `${scoreLine(game)}. Kickoff — ${ballLabel(pending.possession)}`;
  if (result.kind === "interception") {
    return `Possession change. ${ballLabel(pending.possession)} at ${yardLine(pending.los)}`;
  }
  if ((pending.setup === "drive" || pending.setup === "kickoff") && pending.possession !== game.possession) {
    return `Turnover on downs. ${ballLabel(pending.possession)} at ${yardLine(pending.los)}`;
  }
  return formatDown(pending.down, pending.lineToGain, pending.los);
}

function kickPhrase(game: Game, reason: Extract<EndReason, { type: "kick" }>): string {
  const spot = yardLine(reason.spotX);
  switch (reason.outcome) {
    case "good":
      return `Good from ${game.kickDistance}`;
    case "wide":
      return "Wide";
    case "low":
      return "Under the crossbar";
    case "short":
      return "Short";
    case "touchback":
      return "Touchback";
    case "downed":
      return `Downed at ${spot}`;
    case "out":
      return `Out of bounds at ${spot}`;
    case "returned":
      return `Returned to ${spot}`;
    case "return-td":
      return "Return touchdown";
    case "return-safety":
      return "Safety on the return";
    case "blocked": {
      const yards = Math.round(reason.spotX - game.snapX);
      if (yards < 0) return `Blocked for a loss of ${-yards}`;
      if (yards > 0) return `Blocked, ${yards} yards`;
      return "Blocked";
    }
    case "safety":
      return "Blocked for a safety";
    default:
      return "Kick";
  }
}

function settleKick(game: Game, reason: Extract<EndReason, { type: "kick" }>): void {
  const kickingFieldGoal = game.playKind === "field-goal";
  const here = game.possession;
  const them = otherPossession(here);
  const result: PlayResult = {
    kind: kickingFieldGoal ? "field-goal" : "punt",
    yards: reason.outcome === "blocked" || reason.outcome === "safety" ? 0 : game.kickYards,
    touchdown: false,
    safety: reason.outcome === "safety" || reason.outcome === "return-safety",
    good: reason.outcome === "good",
    rusherId: "rb",
    tacklerId: reason.tacklerId,
    text: kickPhrase(game, reason),
  };
  credit(game.stats, result);

  if (reason.outcome === "good") addOffensePoints(game, 3);
  if (reason.outcome === "return-td") addDefensePoints(game, 6);
  if (reason.outcome === "return-safety") addOffensePoints(game, 2);
  if (reason.outcome === "safety") addDefensePoints(game, 2);

  let pending: PendingChain;
  switch (reason.outcome) {
    case "good":
      pending = kickoffFor(them);
      break;
    case "return-td":
      pending = kickoffFor(here);
      break;
    case "return-safety":
      pending = kickoffFor(here);
      break;
    case "safety":
      pending = kickoffFor(them);
      break;
    case "touchback":
      pending = driveFor(them);
      break;
    case "downed":
    case "out":
    case "returned":
      pending = flipDriveAt(reason.spotX, game.ball.y, them);
      break;
    case "wide":
    case "low":
    case "short":
      // Missed FG — other team takes over at mirror of the previous LOS (arcade).
      pending = flipDriveAt(game.snapX, game.ballY, them);
      break;
    case "blocked":
      pending = nextChain(game, { type: "down", tacklerId: reason.tacklerId }, reason.spotX);
      break;
    default:
      pending = driveFor(them);
      break;
  }

  game.pending = pending;
  const playName = playById(game.playId).name;
  let ending = `${ballLabel(pending.possession)} at ${yardLine(pending.los)}`;
  if (reason.outcome === "good" || reason.outcome === "return-td" || reason.outcome === "return-safety" || reason.outcome === "safety") {
    ending = `${scoreLine(game)}. Kickoff — ${ballLabel(pending.possession)}`;
  } else if (reason.outcome === "touchback") {
    ending = `${ballLabel(pending.possession)} at the 25`;
  } else if (reason.outcome === "blocked") {
    ending = tail(game, result, pending);
  }

  const miss = kickingFieldGoal && reason.outcome !== "good" && reason.outcome !== "blocked" && reason.outcome !== "safety" ? "No good. " : "";
  game.resultText = `${playName} — ${miss}${result.text}. ${ending}`;

  const userOnOffense = here === "user";
  if (reason.outcome === "good") game.resultTone = userOnOffense ? "good" : "bad";
  else if (reason.outcome === "return-td") game.resultTone = userOnOffense ? "bad" : "good";
  else if (reason.outcome === "return-safety") game.resultTone = userOnOffense ? "good" : "bad";
  else if (reason.outcome === "safety") game.resultTone = userOnOffense ? "bad" : "good";
  else if (reason.outcome === "wide" || reason.outcome === "low" || reason.outcome === "short" || reason.outcome === "blocked") {
    game.resultTone = userOnOffense ? "bad" : "good";
  } else game.resultTone = "neutral";

  game.phase = "dead";
  game.deadLeft = 1.8;
  callCoverage(game);
}

export function settle(game: Game, reason: EndReason): void {
  if (game.settled) return;
  game.settled = true;
  if (reason.type === "kick") {
    settleKick(game, reason);
    return;
  }

  const endX = endSpot(game, reason);
  const result = classify(game, reason, endX);
  credit(game.stats, result);
  if (result.touchdown) addOffensePoints(game, 6);
  if (result.safety) addDefensePoints(game, 2);

  const pending = nextChain(game, reason, endX);
  game.pending = pending;
  const playName = playById(game.playId).name;
  const detail = result.safety ? `Safety. ${result.text}` : result.text;
  game.resultText = `${playName} — ${detail}. ${tail(game, result, pending)}`;

  const userOnOffense = game.possession === "user";
  if (result.touchdown) game.resultTone = userOnOffense ? "good" : "bad";
  else if (result.safety) game.resultTone = userOnOffense ? "bad" : "good";
  else if (result.kind === "interception") game.resultTone = userOnOffense ? "bad" : "good";
  else if ((pending.setup === "drive" || pending.setup === "kickoff") && pending.possession !== game.possession) {
    game.resultTone = userOnOffense ? "bad" : "good";
  }
  else if (pending.setup === "spot" && pending.down === 1) game.resultTone = userOnOffense ? "good" : "bad";
  else if (result.kind === "sack") game.resultTone = userOnOffense ? "bad" : "good";
  else game.resultTone = "neutral";

  game.phase = "dead";
  game.deadLeft = 1.8;
  callCoverage(game);
}
