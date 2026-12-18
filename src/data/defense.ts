import type {
  CoverageCall,
  DefBlitz,
  DefFront,
  DefScheme,
  FormationId,
  Game,
  Job,
  PlayId,
} from "../sim/types";
import { OWN_GOAL } from "../sim/types";
import type { Spot } from "./plays";

export const DEF_FRONTS: { id: DefFront; name: string }[] = [
  { id: "short", name: "Short yardage" },
  { id: "regular", name: "Regular" },
  { id: "nickel", name: "Nickel" },
];

export const DEF_SCHEMES: { id: DefScheme; name: string }[] = [
  { id: "man", name: "Man to man" },
  { id: "cover-2", name: "Cover 2" },
  { id: "cover-3", name: "Cover 3" },
];

export const DEF_BLITZES: { id: DefBlitz; name: string }[] = [
  { id: "none", name: "None" },
  { id: "mlb", name: "MLB" },
  { id: "wlb", name: "WLB" },
  { id: "slb", name: "SLB" },
  { id: "ss", name: "SS" },
  { id: "both-outside", name: "Both OLB" },
];

export const DEF_CUSHIONS: { id: CoverageCall; name: string }[] = [
  { id: "press", name: "Press" },
  { id: "normal", name: "Normal" },
  { id: "soft", name: "Soft" },
];

const SHORT_SPOTS: Record<string, Spot> = {
  le: { x: 0.9, y: -3.6 },
  dt1: { x: 0.9, y: -1.1 },
  dt2: { x: 0.9, y: 1.1 },
  re: { x: 0.9, y: 3.6 },
  wlb: { x: 2.6, y: -5.2 },
  mlb: { x: 2.8, y: 0.2 },
  slb: { x: 2.6, y: 5.2 },
  lcb: { x: 2.4, y: -12 },
  rcb: { x: 2.4, y: 12 },
  ss: { x: 3.4, y: 6.2 },
  fs: { x: 7.5, y: 0 },
};

const NICKEL_SPOTS: Record<string, Spot> = {
  le: { x: 1.15, y: -4.4 },
  dt1: { x: 1.15, y: -1.4 },
  dt2: { x: 1.15, y: 1.4 },
  re: { x: 1.15, y: 4.4 },
  wlb: { x: 4.2, y: 5.6 },
  mlb: { x: 4.4, y: 0.2 },
  slb: { x: 3.4, y: -9.2 },
  lcb: { x: 3.6, y: -14 },
  rcb: { x: 3.6, y: 15 },
  ss: { x: 6.2, y: 7.5 },
  fs: { x: 13, y: 0 },
};

/** Creep blitzers a half-yard closer so the call is readable pre-snap. */
const BLITZ_CREEP: Partial<Record<DefBlitz, Record<string, Spot>>> = {
  mlb: { mlb: { x: 2.2, y: 0.2 } },
  wlb: { wlb: { x: 2.4, y: -5 } },
  slb: { slb: { x: 2.4, y: 5 } },
  ss: { ss: { x: 4.2, y: 5.5 } },
  "both-outside": {
    wlb: { x: 2.4, y: -5 },
    slb: { x: 2.4, y: 5 },
  },
};

export function defenseSpots(front: DefFront, blitz: DefBlitz = "none"): Record<string, Spot> {
  const base = front === "short" ? { ...SHORT_SPOTS } : front === "nickel" ? { ...NICKEL_SPOTS } : {};
  const creep = BLITZ_CREEP[blitz];
  if (!creep) return base;
  return { ...base, ...creep };
}

const RUSH: Record<string, Job> = {
  le: { kind: "rush" },
  dt1: { kind: "rush" },
  dt2: { kind: "rush" },
  re: { kind: "rush" },
};

function manJobs(offenseFormation: FormationId, front: DefFront): Record<string, Job> {
  const slot = offenseFormation === "shotgun" ? "fb" : "te";
  const nickel = front === "nickel";
  return {
    ...RUSH,
    lcb: { kind: "man", target: "x" },
    rcb: { kind: "man", target: "z" },
    ss: { kind: "man", target: slot },
    mlb: { kind: "man", target: "rb" },
    wlb: nickel ? { kind: "zone", dx: 5, dy: 5.5 } : { kind: "zone", dx: 5, dy: -6.5 },
    slb: nickel ? { kind: "man", target: offenseFormation === "shotgun" ? "te" : "fb" } : { kind: "zone", dx: 5, dy: 6.5 },
    fs: { kind: "zone", dx: 15, dy: 0 },
  };
}

function cover2Jobs(front: DefFront): Record<string, Job> {
  const nickel = front === "nickel";
  return {
    ...RUSH,
    lcb: { kind: "zone", dx: 5, dy: -12 },
    rcb: { kind: "zone", dx: 5, dy: 12 },
    fs: { kind: "zone", dx: 14, dy: -7 },
    ss: { kind: "zone", dx: 14, dy: 7 },
    mlb: { kind: "zone", dx: 5, dy: 0 },
    wlb: { kind: "zone", dx: 5.5, dy: nickel ? 5 : -6 },
    slb: { kind: "zone", dx: nickel ? 6 : 5.5, dy: nickel ? -8 : 6 },
  };
}

function cover3Jobs(front: DefFront): Record<string, Job> {
  const nickel = front === "nickel";
  return {
    ...RUSH,
    lcb: { kind: "zone", dx: 13, dy: -11 },
    rcb: { kind: "zone", dx: 13, dy: 11 },
    fs: { kind: "zone", dx: 15, dy: 0 },
    ss: { kind: "zone", dx: 7, dy: 5 },
    mlb: { kind: "zone", dx: 5, dy: 0.2 },
    wlb: { kind: "zone", dx: 5.5, dy: nickel ? 5.5 : -6.5 },
    slb: { kind: "zone", dx: nickel ? 6 : 5.5, dy: nickel ? -8.5 : 6.5 },
  };
}

function blitzers(blitz: DefBlitz): string[] {
  if (blitz === "none") return [];
  if (blitz === "both-outside") return ["wlb", "slb"];
  return [blitz];
}

/** Find someone still in coverage who can take a vacated man assignment. */
function coverageFiller(jobs: Record<string, Job>, prefer: string[]): string | null {
  for (const id of prefer) {
    const job = jobs[id];
    if (job && job.kind !== "rush") return id;
  }
  return null;
}

function applyBlitz(jobs: Record<string, Job>, blitz: DefBlitz, scheme: DefScheme): Record<string, Job> {
  const next: Record<string, Job> = { ...jobs };
  const rushers = blitzers(blitz);
  if (!rushers.length) return next;

  for (const id of rushers) {
    const previous = next[id];
    next[id] = { kind: "rush" };

    if (scheme === "man" && previous?.kind === "man") {
      const filler =
        id === "mlb"
          ? coverageFiller(next, ["wlb", "ss", "slb", "fs"])
          : id === "ss"
            ? coverageFiller(next, ["mlb", "fs", "wlb", "slb"])
            : id === "wlb"
              ? coverageFiller(next, ["mlb", "ss", "fs"])
              : coverageFiller(next, ["mlb", "ss", "fs"]);
      if (filler) next[filler] = { kind: "man", target: previous.target };
    } else if (scheme !== "man" && previous?.kind === "zone") {
      // Underneath hole: pull a deep/robber defender down into the vacated zone.
      const filler =
        id === "mlb"
          ? coverageFiller(next, ["ss", "fs", "wlb", "slb"])
          : id === "ss"
            ? coverageFiller(next, ["mlb", "fs", "wlb"])
            : id === "wlb"
              ? coverageFiller(next, ["mlb", "ss", "fs"])
              : coverageFiller(next, ["mlb", "ss", "fs"]);
      if (filler) next[filler] = { kind: "zone", dx: previous.dx, dy: previous.dy };
    }
  }
  return next;
}

export function defenseJobsFor(
  _playId: PlayId,
  offenseFormation: FormationId,
  front: DefFront,
  scheme: DefScheme,
  blitz: DefBlitz = "none",
): Record<string, Job> {
  const base =
    scheme === "cover-2" ? cover2Jobs(front) : scheme === "cover-3" ? cover3Jobs(front) : manJobs(offenseFormation, front);
  return applyBlitz(base, blitz, scheme);
}

export function defenseLabel(playerId: string, front: DefFront, name: string): string {
  if (front === "nickel" && playerId === "slb") return "N";
  return name;
}

export function describeDefenseCall(
  front: DefFront,
  scheme: DefScheme,
  coverage: CoverageCall,
  blitz: DefBlitz = "none",
): string {
  const frontName = DEF_FRONTS.find((item) => item.id === front)?.name ?? front;
  const schemeName = DEF_SCHEMES.find((item) => item.id === scheme)?.name ?? scheme;
  const shell = coverage === "press" ? "Press" : coverage === "soft" ? "Soft" : "Normal";
  const blitzName = DEF_BLITZES.find((item) => item.id === blitz)?.name ?? blitz;
  const blitzBit = blitz === "none" ? shell : `${shell} · Blitz ${blitzName}`;
  return `${frontName} · ${schemeName} · ${blitzBit}`;
}

export function defaultFrontForDistance(distance: number): DefFront {
  if (distance <= 2) return "short";
  if (distance >= 8) return "nickel";
  return "regular";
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

export function coverageForDistance(distance: number): CoverageCall {
  if (distance >= 12) return "soft";
  if (distance <= 3) return "press";
  return "normal";
}

/** CPU defensive playcall when the user is on offense. */
export function chooseDefenseCall(game: Game): {
  front: DefFront;
  scheme: DefScheme;
  blitz: DefBlitz;
  coverage: CoverageCall;
} {
  const los = game.pending?.los ?? game.los;
  const lineToGain = game.pending?.lineToGain ?? game.lineToGain;
  const down = game.pending?.down ?? game.down;
  const toGain = Math.max(0, lineToGain - los);
  const fromOwn = los - OWN_GOAL;
  const toGoal = 100 - fromOwn;
  const obviousPass = down >= 3 || toGain >= 8;
  const shortYardage = toGain <= 2;

  const front = pickWeighted<DefFront>([
    { value: "short", weight: shortYardage ? 6 : toGoal <= 8 ? 3 : 0.4 },
    { value: "regular", weight: shortYardage ? 1.5 : obviousPass ? 2 : 5 },
    { value: "nickel", weight: shortYardage ? 0.3 : obviousPass ? 5 : 2 },
  ]);

  const scheme = pickWeighted<DefScheme>([
    { value: "man", weight: shortYardage ? 5 : obviousPass ? 1.5 : 3 },
    { value: "cover-2", weight: shortYardage ? 1 : obviousPass ? 3.5 : 2.5 },
    { value: "cover-3", weight: shortYardage ? 1.2 : obviousPass ? 3 : 2.5 },
  ]);

  const blitz = pickWeighted<DefBlitz>([
    { value: "none", weight: shortYardage ? 2 : obviousPass ? 2.5 : 5 },
    { value: "mlb", weight: shortYardage ? 3.5 : down === 3 ? 2.5 : 1.2 },
    { value: "ss", weight: obviousPass ? 2.2 : 0.8 },
    { value: "wlb", weight: 1 },
    { value: "slb", weight: 1 },
    { value: "both-outside", weight: shortYardage ? 1.5 : down === 3 && toGain >= 7 ? 1.8 : 0.35 },
  ]);

  return {
    front,
    scheme,
    blitz,
    coverage: coverageForDistance(toGain),
  };
}

export function applyCpuDefenseCall(game: Game): void {
  const call = chooseDefenseCall(game);
  game.defFront = call.front;
  game.defScheme = call.scheme;
  game.defBlitz = call.blitz;
  game.coverage = call.coverage;
  game.coverageLate = Math.random() < 0.08;
}
