import { DEF_BLITZES, DEF_CUSHIONS, DEF_FRONTS, DEF_SCHEMES, describeDefenseCall } from "./data/defense";
import { FORMATIONS, PLAYS, PLAY_KEY, playById, playGroup } from "./data/plays";
import { attachPointer, settleClicks } from "./input/mouse";
import { drawField, frameCamera, screenToField } from "./render/field";
import { aiCallLabel, cycleControlDefender, pickDefenderAt } from "./sim/offenseAi";
import { chainLabel } from "./sim/rules";
import { boxView } from "./sim/stats";
import {
  choosePlay,
  createGame,
  focusX,
  newGame,
  readyDefense,
  setControlId,
  setControlSide,
  setCoverage,
  setDefBlitz,
  setDefFront,
  setDefScheme,
  setFormation,
  setRunSide,
  step,
} from "./sim/world";
import type { ControlSide, CoverageCall, DefBlitz, DefFront, DefScheme, FormationId, Input, RunSide } from "./sim/types";
import "./style.css";

const STEP = 1 / 60;

const canvas = document.querySelector<HTMLCanvasElement>("#field");
const scoreEl = document.querySelector<HTMLElement>("#score");
const downEl = document.querySelector<HTMLElement>("#down");
const resultEl = document.querySelector<HTMLElement>("#result");
const playsEl = document.querySelector<HTMLElement>("#plays");
const blurbEl = document.querySelector<HTMLElement>("#blurb");
const snapBtn = document.querySelector<HTMLButtonElement>("#snap");
const newBtn = document.querySelector<HTMLButtonElement>("#new-game");
const boxEl = document.querySelector<HTMLElement>("#box");
const helpEl = document.querySelector<HTMLElement>("#help");

if (!canvas || !scoreEl || !downEl || !resultEl || !playsEl || !blurbEl || !snapBtn || !newBtn || !boxEl) {
  throw new Error("Gridiron is missing part of the page.");
}

const field: HTMLCanvasElement = canvas;
const ctx = canvas.getContext("2d");
if (!ctx) throw new Error("Canvas is unavailable.");
const context: CanvasRenderingContext2D = ctx;

const scoreNode: HTMLElement = scoreEl;
const downNode: HTMLElement = downEl;
const resultNode: HTMLElement = resultEl;
const playsNode: HTMLElement = playsEl;
const blurbNode: HTMLElement = blurbEl;
const snapNode: HTMLButtonElement = snapBtn;
const newNode: HTMLButtonElement = newBtn;
const boxNode: HTMLElement = boxEl;

const game = createGame();
const pointer = attachPointer(field);
let snapQueued = false;
let aim: { x: number; y: number } | null = null;
let last = performance.now();
let acc = 0;

const buttons = new Map<string, HTMLButtonElement>();
const sideButtons = new Map<RunSide, HTMLButtonElement>();
const formationButtons = new Map<FormationId, HTMLButtonElement>();
const sideModeButtons = new Map<ControlSide, HTMLButtonElement>();
const coverageButtons = new Map<CoverageCall, HTMLButtonElement>();
const defFrontButtons = new Map<DefFront, HTMLButtonElement>();
const defSchemeButtons = new Map<DefScheme, HTMLButtonElement>();
const defBlitzButtons = new Map<DefBlitz, HTMLButtonElement>();
let readyButton: HTMLButtonElement | null = null;

const offenseGroups: HTMLElement[] = [];
const defenseGroups: HTMLElement[] = [];

function addGroup(title: string, plays: typeof PLAYS): HTMLElement {
  const group = document.createElement("section");
  group.className = "play-group";
  const heading = document.createElement("h2");
  heading.textContent = title;
  group.append(heading);
  const row = document.createElement("div");
  row.className = "play-buttons";
  for (const play of plays) {
    const key = PLAY_KEY[play.id];
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = key ? `${key}  ${play.name}` : play.name;
    button.addEventListener("click", () => choosePlay(game, play.id));
    row.append(button);
    buttons.set(play.id, button);
  }
  group.append(row);
  if (title === "Run") {
    const sides = document.createElement("div");
    sides.className = "side-toggle";
    for (const side of ["left", "right"] as const) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = side === "left" ? "Left" : "Right";
      button.addEventListener("click", () => setRunSide(game, side));
      sides.append(button);
      sideButtons.set(side, button);
    }
    group.append(sides);
  }
  playsNode.append(group);
  return group;
}

const modeGroup = document.createElement("section");
modeGroup.className = "play-group";
const modeHeading = document.createElement("h2");
modeHeading.textContent = "Possession";
modeGroup.append(modeHeading);
const modeRow = document.createElement("div");
modeRow.className = "play-buttons";
for (const side of [
  { id: "off" as const, label: "Your ball" },
  { id: "def" as const, label: "CPU ball" },
]) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = side.label;
  button.addEventListener("click", () => setControlSide(game, side.id));
  modeRow.append(button);
  sideModeButtons.set(side.id, button);
}
modeGroup.append(modeRow);
playsNode.append(modeGroup);

const formationGroup = document.createElement("section");
formationGroup.className = "play-group";
const formationHeading = document.createElement("h2");
formationHeading.textContent = "Formation";
formationGroup.append(formationHeading);
const formationRow = document.createElement("div");
formationRow.className = "play-buttons";
for (const formation of FORMATIONS) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = formation.name;
  button.addEventListener("click", () => setFormation(game, formation.id));
  formationRow.append(button);
  formationButtons.set(formation.id, button);
}
formationGroup.append(formationRow);
playsNode.append(formationGroup);
offenseGroups.push(formationGroup);

offenseGroups.push(addGroup("Run", PLAYS.filter((play) => playGroup(play) === "run")));
offenseGroups.push(addGroup("Pass", PLAYS.filter((play) => playGroup(play) === "pass")));
offenseGroups.push(addGroup("Special teams", PLAYS.filter((play) => playGroup(play) === "special")));

function addDefenseOptionGroup<T extends string>(
  title: string,
  options: { id: T; name: string }[],
  selected: () => T,
  onPick: (id: T) => void,
  store: Map<T, HTMLButtonElement>,
): HTMLElement {
  const group = document.createElement("section");
  group.className = "play-group";
  const heading = document.createElement("h2");
  heading.textContent = title;
  group.append(heading);
  const row = document.createElement("div");
  row.className = "play-buttons";
  for (const option of options) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = option.name;
    button.addEventListener("click", () => onPick(option.id));
    row.append(button);
    store.set(option.id, button);
  }
  group.append(row);
  playsNode.append(group);
  defenseGroups.push(group);
  void selected;
  return group;
}

addDefenseOptionGroup("D Formation", DEF_FRONTS, () => game.defFront, (id) => setDefFront(game, id), defFrontButtons);
addDefenseOptionGroup("D Play", DEF_SCHEMES, () => game.defScheme, (id) => setDefScheme(game, id), defSchemeButtons);
addDefenseOptionGroup("Blitz", DEF_BLITZES, () => game.defBlitz, (id) => setDefBlitz(game, id), defBlitzButtons);
addDefenseOptionGroup("Cushion", DEF_CUSHIONS, () => game.coverage, (id) => setCoverage(game, id), coverageButtons);

const readyGroup = document.createElement("section");
readyGroup.className = "play-group";
const readyRow = document.createElement("div");
readyRow.className = "play-buttons";
readyButton = document.createElement("button");
readyButton.type = "button";
readyButton.textContent = "Ready";
readyButton.addEventListener("click", () => readyDefense(game));
readyRow.append(readyButton);
readyGroup.append(readyRow);
playsNode.append(readyGroup);
defenseGroups.push(readyGroup);

snapNode.addEventListener("click", () => {
  snapQueued = true;
});
newNode.addEventListener("click", () => newGame(game));

window.addEventListener("keydown", (event) => {
  if (event.repeat) return;
  if (event.key === "q" || event.key === "Q" || event.key === "[") {
    if (game.controlSide === "def") {
      cycleControlDefender(game, -1);
      setControlId(game, game.controlId);
    }
    return;
  }
  if (event.key === "e" || event.key === "E" || event.key === "]") {
    if (game.controlSide === "def") {
      cycleControlDefender(game, 1);
      setControlId(game, game.controlId);
    }
    return;
  }
  if (game.controlSide === "off") {
    const play = PLAYS.find((item) => PLAY_KEY[item.id] === event.key);
    if (play) {
      choosePlay(game, play.id);
      return;
    }
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      setRunSide(game, event.key === "ArrowLeft" ? "left" : "right");
      return;
    }
  }
  if (event.code === "Space") {
    event.preventDefault();
    snapQueued = true;
  }
});

function resize(): void {
  const rect = field.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.max(1, Math.round(rect.width * dpr));
  const height = Math.max(1, Math.round(rect.height * dpr));
  if (field.width !== width || field.height !== height) {
    field.width = width;
    field.height = height;
  }
}

function heading(parent: HTMLElement, tag: "h2" | "h3", text: string): void {
  const el = document.createElement(tag);
  el.textContent = text;
  parent.append(el);
}

function paragraph(parent: HTMLElement, text: string): void {
  const el = document.createElement("p");
  el.textContent = text;
  parent.append(el);
}

function renderHud(): void {
  scoreNode.textContent = `You ${game.scoreUser}  -  CPU ${game.scoreCpu}`;
  downNode.textContent = chainLabel(game);
  resultNode.textContent = game.resultText;
  resultNode.className = game.resultTone;

  const play = playById(game.playId);
  blurbNode.textContent =
    game.possession === "cpu"
      ? `${aiCallLabel(game)}. ${describeDefenseCall(game.defFront, game.defScheme, game.coverage, game.defBlitz)}. Control ${game.controlId.toUpperCase()}.`
      : `${play.blurb} CPU: ${describeDefenseCall(game.defFront, game.defScheme, game.coverage, game.defBlitz)}.`;

  const locked = game.phase === "live" || game.phase === "inAir";
  const onDefense = game.possession === "cpu";
  const calling = onDefense && game.phase === "preSnap" && !game.defReady;
  const callLocked = locked || (onDefense && game.defReady);

  for (const group of offenseGroups) group.hidden = onDefense;
  for (const group of defenseGroups) group.hidden = !onDefense;

  for (const [id, button] of sideModeButtons) {
    const selected = id === "off" ? game.possession === "user" : game.possession === "cpu";
    button.classList.toggle("selected", selected);
    button.disabled = locked;
    button.textContent = id === "off" ? "Your ball" : "CPU ball";
  }
  for (const [id, button] of buttons) {
    button.classList.toggle("selected", id === game.playId);
    button.disabled = locked || onDefense;
  }
  for (const [side, button] of sideButtons) {
    button.classList.toggle("selected", side === game.runSide);
    button.disabled = locked || onDefense;
  }
  for (const [id, button] of formationButtons) {
    button.classList.toggle("selected", id === game.formationId);
    button.disabled = locked || onDefense;
  }
  for (const [id, button] of defFrontButtons) {
    button.classList.toggle("selected", id === game.defFront);
    button.disabled = callLocked;
  }
  for (const [id, button] of defSchemeButtons) {
    button.classList.toggle("selected", id === game.defScheme);
    button.disabled = callLocked;
  }
  for (const [id, button] of defBlitzButtons) {
    button.classList.toggle("selected", id === game.defBlitz);
    button.disabled = callLocked;
  }
  for (const [id, button] of coverageButtons) {
    button.classList.toggle("selected", id === game.coverage);
    button.disabled = callLocked;
  }
  if (readyButton) {
    readyButton.disabled = !calling;
    readyButton.classList.toggle("selected", game.defReady && onDefense);
    readyButton.textContent = calling ? `Ready (${Math.max(0, Math.ceil(game.callClock))}s)` : game.defReady ? "Defense set" : "Ready";
  }

  snapNode.disabled = locked || calling;
  snapNode.textContent =
    game.phase === "dead" ? "Next play" : calling ? "Call first" : game.phase === "preSnap" ? "Snap" : "In play";

  if (helpEl) {
    helpEl.textContent = onDefense
      ? "25s to call D Formation, D Play, Blitz, and Cushion, then Ready. After that the offense snaps in 4.5s. Click a defender on the field to control them (Q/E cycles)."
      : "You have the ball. Call a play and snap. After scores you get a kickoff, then possession flips as needed.";
  }

  const box = boxView(game);
  boxNode.replaceChildren();
  heading(boxNode, "h2", "Box score");
  heading(boxNode, "h3", "Offense");
  for (const line of box.offense) paragraph(boxNode, line);
  heading(boxNode, "h3", "Defense");
  for (const line of box.defense) paragraph(boxNode, line);
  if (box.players.length) {
    heading(boxNode, "h3", "Players");
    const list = document.createElement("ul");
    for (const line of box.players) {
      const item = document.createElement("li");
      item.textContent = line;
      list.append(item);
    }
    boxNode.append(list);
  }
}

function frame(now: number): void {
  const frameDt = Math.min(0.05, (now - last) / 1000);
  last = now;
  acc += frameDt;
  resize();

  const cam = frameCamera(field.width, field.height, focusX(game));
  settleClicks(pointer, now);
  const fieldPoint = pointer.over ? screenToField(cam, pointer.canvasX, pointer.canvasY) : null;
  if (fieldPoint) aim = fieldPoint;

  // On defense, a left-click on a defender takes control. Empty-field clicks still
  // feed the normal double-click snap / kick timing path.
  if (game.controlSide === "def" && (pointer.armThrowAt !== 0 || pointer.throwQueued) && fieldPoint) {
    const picked = pickDefenderAt(game, fieldPoint.x, fieldPoint.y);
    if (picked) {
      setControlId(game, picked);
      pointer.armThrowAt = 0;
      pointer.throwQueued = false;
    } else if (game.phase === "live" || game.kickStage === "ready") {
      pointer.armThrowAt = 0;
      pointer.throwQueued = false;
    }
  } else if ((game.phase === "live" || game.kickStage === "ready") && pointer.armThrowAt !== 0) {
    pointer.throwQueued = true;
    pointer.armThrowAt = 0;
  }
  const input: Input = {
    mouseX: aim?.x ?? 0,
    mouseY: aim?.y ?? 0,
    mouseOnField: pointer.over,
    hasAim: aim !== null,
    throwQueued: pointer.throwQueued,
    snapQueued: snapQueued || pointer.snapQueued,
    plantQb: pointer.planted,
  };
  pointer.throwQueued = false;
  pointer.snapQueued = false;
  snapQueued = false;

  let steps = 0;
  while (acc >= STEP && steps < 5) {
    step(game, input, STEP);
    input.throwQueued = false;
    input.snapQueued = false;
    acc -= STEP;
    steps += 1;
  }
  if (acc > STEP) acc = 0;

  drawField(context, game, cam, fieldPoint);
  renderHud();
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
