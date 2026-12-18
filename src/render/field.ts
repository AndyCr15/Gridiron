import { defenseLabel } from "../data/defense";
import { defenseJobs, fieldLabel, jobsFor, playById } from "../data/plays";
import { chainLabel } from "../sim/rules";
import {
  byId,
  FIELD_WIDTH,
  GOAL_POST_HALF,
  HASH_FAR,
  HASH_LENGTH,
  HASH_NEAR,
  OPP_GOAL,
  OWN_GOAL,
  PLAYING_LENGTH,
  type Game,
  type Player,
} from "../sim/types";

export type Camera = {
  scale: number;
  originX: number;
  originY: number;
};

export function frameCamera(width: number, height: number, focusX: number): Camera {
  const pad = 18;
  const scale = Math.max(4, (height - pad * 2) / FIELD_WIDTH);
  const viewX = width / scale;
  let left = focusX - viewX * 0.38;
  if (viewX >= PLAYING_LENGTH) left = (PLAYING_LENGTH - viewX) / 2;
  else left = Math.max(0, Math.min(PLAYING_LENGTH - viewX, left));
  return {
    scale,
    originX: -left * scale,
    originY: (height - FIELD_WIDTH * scale) / 2,
  };
}

export function screenToField(cam: Camera, sx: number, sy: number): { x: number; y: number } {
  return { x: (sx - cam.originX) / cam.scale, y: (sy - cam.originY) / cam.scale };
}

function world(cam: Camera, x: number, y: number): [number, number] {
  return [cam.originX + x * cam.scale, cam.originY + y * cam.scale];
}

function fillPlayer(player: Player, carrier: boolean): string {
  if (carrier) return "#ffe14a";
  if (player.team === "off") {
    if (player.role === "ol") return "#1d4f92";
    if (player.role === "qb") return "#d7ecff";
    if (player.role === "rb" || player.role === "fb") return "#3ec0ff";
    return "#9fd6ff";
  }
  if (player.role === "dl") return "#8d1f24";
  if (player.role === "lb") return "#e25b2a";
  return "#ff9a9a";
}

function yardLabel(fromOwn: number): string {
  if (fromOwn <= 50) return String(fromOwn);
  return String(100 - fromOwn);
}

function uiScale(ctx: CanvasRenderingContext2D): number {
  const cssHeight = ctx.canvas.clientHeight;
  if (cssHeight <= 0) return 1;
  return ctx.canvas.height / cssHeight;
}

function drawGoal(ctx: CanvasRenderingContext2D, cam: Camera, endX: number, outside: number): void {
  const mid = FIELD_WIDTH / 2;
  const gold = "#e3b341";
  const [baseX, baseY] = world(cam, endX + outside * 1.7, mid);
  const [neckX, neckY] = world(cam, endX + outside * 0.35, mid);
  const [barX, barTop] = world(cam, endX, mid - GOAL_POST_HALF);
  const [, barBottom] = world(cam, endX, mid + GOAL_POST_HALF);
  ctx.strokeStyle = gold;
  ctx.lineWidth = Math.max(2, cam.scale * 0.11);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(baseX, baseY);
  ctx.quadraticCurveTo(neckX, neckY, barX, (barTop + barBottom) / 2);
  ctx.stroke();
  ctx.fillStyle = "#c9842a";
  ctx.beginPath();
  ctx.ellipse(baseX, baseY, Math.max(4, cam.scale * 0.28), Math.max(3, cam.scale * 0.18), 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = gold;
  ctx.lineWidth = Math.max(3, cam.scale * 0.16);
  ctx.beginPath();
  ctx.moveTo(barX, barTop);
  ctx.lineTo(barX, barBottom);
  ctx.stroke();
  const rise = cam.scale * 1.7;
  ctx.lineWidth = Math.max(2.5, cam.scale * 0.13);
  for (const postY of [barTop, barBottom]) {
    const tipX = barX + outside * cam.scale * 0.35;
    const tipY = postY - rise;
    ctx.strokeStyle = gold;
    ctx.beginPath();
    ctx.moveTo(barX, postY);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();
    ctx.fillStyle = gold;
    ctx.beginPath();
    ctx.arc(tipX, tipY, Math.max(2.5, cam.scale * 0.16), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#ff7a1a";
    ctx.lineWidth = Math.max(1.5, cam.scale * 0.08);
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(tipX + outside * Math.max(7, cam.scale * 0.28), tipY - Math.max(5, cam.scale * 0.16));
    ctx.stroke();
  }
  ctx.lineCap = "butt";
}

function drawKickMeter(ctx: CanvasRenderingContext2D, game: Game, ui: number, height: number): void {
  const width = Math.round(220 * ui);
  const thick = Math.round(14 * ui);
  const x = Math.round((ctx.canvas.width - width) / 2);
  const y = height - Math.round(78 * ui);
  ctx.fillStyle = "rgba(8,16,28,0.82)";
  ctx.fillRect(x - Math.round(12 * ui), y - Math.round(28 * ui), width + Math.round(24 * ui), thick + Math.round(44 * ui));
  ctx.fillStyle = "rgba(255,255,255,0.18)";
  ctx.fillRect(x, y, width, thick);
  const sweet = width * 0.16;
  ctx.fillStyle = "rgba(227,179,65,0.9)";
  ctx.fillRect(x + (width - sweet) / 2, y, sweet, thick);
  const mark = x + game.kickMeter * width;
  ctx.fillStyle = "#f4f7fb";
  ctx.fillRect(mark - Math.max(2, ui), y - Math.round(4 * ui), Math.max(4, ui * 2), thick + Math.round(8 * ui));
  ctx.font = `600 ${Math.round(14 * ui)}px "Segoe UI", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  ctx.fillStyle = "#f4f7fb";
  ctx.fillText("Click when the bar is centered", x + width / 2, y - Math.round(8 * ui));
}

function strokePath(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  points: readonly (readonly [number, number])[],
  color: string,
  width: number,
): void {
  const draw = (): void => {
    ctx.beginPath();
    points.forEach(([x, y], index) => {
      const [sx, sy] = world(cam, x, y);
      if (index === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    ctx.stroke();
  };
  ctx.lineWidth = Math.max(width + 2, cam.scale * 0.28);
  ctx.strokeStyle = "rgba(0,0,0,0.35)";
  draw();
  ctx.lineWidth = Math.max(width, cam.scale * 0.12);
  ctx.strokeStyle = color;
  draw();
}

function drawDefensePreview(ctx: CanvasRenderingContext2D, game: Game, cam: Camera): void {
  if (game.playId === "punt" || game.playId === "field-goal") return;
  const jobs = defenseJobs(game.playId, game.formationId, game.defFront, game.defScheme, game.defBlitz);
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.setLineDash([6, 5]);

  for (const player of game.players) {
    if (player.team !== "def") continue;
    const job = jobs[player.id];
    if (!job) continue;

    if (job.kind === "man") {
      const target = byId(game, job.target);
      if (!target) continue;
      strokePath(ctx, cam, [[player.x, player.y], [target.x, target.y]], "rgba(255,154,154,0.95)", 1.5);
      const [tx, ty] = world(cam, target.x, target.y);
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(tx, ty, Math.max(3, cam.scale * 0.22), 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255,154,154,0.95)";
      ctx.lineWidth = Math.max(1.5, cam.scale * 0.12);
      ctx.stroke();
      ctx.setLineDash([6, 5]);
    } else if (job.kind === "zone") {
      const zx = game.los + job.dx;
      const zy = game.ballY + job.dy;
      strokePath(ctx, cam, [[player.x, player.y], [zx, zy]], "rgba(126,200,255,0.95)", 1.5);
      const [zxScreen, zyScreen] = world(cam, zx, zy);
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.ellipse(zxScreen, zyScreen, cam.scale * 1.6, cam.scale * 1.15, 0, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(126,200,255,0.9)";
      ctx.lineWidth = Math.max(1.5, cam.scale * 0.12);
      ctx.stroke();
      ctx.setLineDash([6, 5]);
    } else if (job.kind === "rush") {
      const qx = game.los - 1.2;
      const qy = player.y + (game.ballY - player.y) * 0.25;
      strokePath(ctx, cam, [[player.x, player.y], [qx, qy]], "rgba(226,91,42,0.95)", 1.5);
    }
  }
  ctx.restore();
}

function drawPreview(ctx: CanvasRenderingContext2D, game: Game, cam: Camera): void {
  if (game.phase !== "preSnap") return;
  if (game.controlSide === "def") {
    if (!game.defReady) drawDefensePreview(ctx, game, cam);
    return;
  }
  const play = playById(game.playId);
  if (play.kind !== "run" && play.kind !== "pass") return;
  const jobs = jobsFor(play, game.runSide, game.formationId);
  const ids = play.kind === "run" ? ["rb"] : ["x", "z", "fb", "te", "rb"];
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.setLineDash([7, 6]);
  for (const id of ids) {
    const job = jobs[id];
    if (!job || (job.kind !== "route" && job.kind !== "release")) continue;
    const player = byId(game, id);
    if (!player) continue;
    const points = [[player.x, player.y] as const];
    for (const point of job.points) points.push([player.alignX + point.dx, player.alignY + point.dy]);
    strokePath(ctx, cam, points, "rgba(244,247,251,0.88)", 1.5);
    const last = points[points.length - 1];
    if (!last) continue;
    const [ex, ey] = world(cam, last[0], last[1]);
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(ex, ey, Math.max(3, cam.scale * 0.22), 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(244,247,251,0.88)";
    ctx.lineWidth = Math.max(1.5, cam.scale * 0.12);
    ctx.stroke();
    ctx.setLineDash([7, 6]);
  }
  ctx.restore();
}

function drawVertical(ctx: CanvasRenderingContext2D, cam: Camera, x: number, color: string, width: number): void {
  const [sx, top] = world(cam, x, 0);
  const [, bottom] = world(cam, x, FIELD_WIDTH);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(sx, top);
  ctx.lineTo(sx, bottom);
  ctx.stroke();
}

export function drawField(
  ctx: CanvasRenderingContext2D,
  game: Game,
  cam: Camera,
  pointer: { x: number; y: number } | null,
): void {
  const { width, height } = ctx.canvas;
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#07140e";
  ctx.fillRect(0, 0, width, height);

  const [left, top] = world(cam, 0, 0);
  const [right, bottom] = world(cam, PLAYING_LENGTH, FIELD_WIDTH);
  ctx.fillStyle = "#0d5a30";
  ctx.fillRect(left, top, right - left, bottom - top);

  for (let yard = 0; yard < 100; yard += 5) {
    const x0 = OWN_GOAL + yard;
    const [sx] = world(cam, x0, 0);
    const [ex] = world(cam, x0 + 5, 0);
    ctx.fillStyle = yard % 10 === 0 ? "#187a3b" : "#1f8f45";
    ctx.fillRect(sx, top, ex - sx, bottom - top);
  }

  const [ownX] = world(cam, OWN_GOAL, 0);
  const [oppX] = world(cam, OPP_GOAL, 0);
  ctx.fillStyle = "#0c4e2c";
  ctx.fillRect(left, top, ownX - left, bottom - top);
  ctx.fillRect(oppX, top, right - oppX, bottom - top);

  ctx.strokeStyle = "rgba(255,255,255,0.85)";
  ctx.lineWidth = 2;
  ctx.strokeRect(left, top, right - left, bottom - top);
  drawVertical(ctx, cam, OWN_GOAL, "white", 2);
  drawVertical(ctx, cam, OPP_GOAL, "white", 2);

  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.strokeStyle = "rgba(255,255,255,0.8)";
  for (let yard = 1; yard < 100; yard += 1) {
    if (yard % 5 !== 0) continue;
    const x = OWN_GOAL + yard;
    const [sx, topLine] = world(cam, x, 0);
    const [, bottomLine] = world(cam, x, FIELD_WIDTH);
    ctx.moveTo(sx, topLine);
    ctx.lineTo(sx, bottomLine);
  }
  ctx.stroke();

  ctx.lineWidth = Math.max(1, cam.scale * (4 / 36));
  ctx.strokeStyle = "rgba(255,255,255,0.9)";
  ctx.beginPath();
  for (let yard = 1; yard < 100; yard += 1) {
    const x = OWN_GOAL + yard;
    const [nearX, nearInner] = world(cam, x, HASH_NEAR);
    const [, nearOuter] = world(cam, x, HASH_NEAR - HASH_LENGTH);
    ctx.moveTo(nearX, nearInner);
    ctx.lineTo(nearX, nearOuter);
    const [farX, farInner] = world(cam, x, HASH_FAR);
    const [, farOuter] = world(cam, x, HASH_FAR + HASH_LENGTH);
    ctx.moveTo(farX, farInner);
    ctx.lineTo(farX, farOuter);
  }
  ctx.stroke();

  ctx.fillStyle = "rgba(255,255,255,0.62)";
  ctx.font = `700 ${Math.max(12, cam.scale * 1.7)}px "Segoe UI", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let yard = 10; yard <= 90; yard += 10) {
    const x = OWN_GOAL + yard;
    const [sx, sy] = world(cam, x, 0);
    const label = yardLabel(yard);
    ctx.fillText(label, sx, sy + cam.scale * 3.2);
    ctx.fillText(label, sx, bottom - cam.scale * 3.2);
  }

  drawGoal(ctx, cam, 0, -1);
  drawGoal(ctx, cam, PLAYING_LENGTH, 1);

  drawVertical(ctx, cam, game.paintLos, "#7ec8ff", 3.5);
  drawVertical(ctx, cam, game.paintGain, "#ffd15c", 3.5);
  drawPreview(ctx, game, cam);

  const carrier = byId(game, game.carrierId);
  for (const player of game.players) {
    const [sx, sy] = world(cam, player.x, player.y);
    const controlled = game.controlSide === "def" && player.id === game.controlId;
    const featured = player.id === carrier?.id || controlled;
    const radius = cam.scale * (featured ? 0.69 : 0.59);
    ctx.beginPath();
    ctx.arc(sx, sy, radius, 0, Math.PI * 2);
    ctx.fillStyle = fillPlayer(player, player.id === carrier?.id);
    ctx.fill();
    ctx.lineWidth = featured ? 3 : 1.5;
    ctx.strokeStyle = controlled ? "#7ec8ff" : player.id === carrier?.id ? "#fff4b0" : "rgba(0,0,0,0.45)";
    ctx.stroke();
    ctx.fillStyle =
      player.role === "qb" || player.role === "wr" || player.role === "db" || player.id === carrier?.id || controlled
        ? "#102033"
        : "#f4f7fb";
    ctx.font = `700 ${Math.max(8, radius * 0.78)}px "Segoe UI", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const label = fieldLabel(game.playId, player.id, player.name, game.formationId);
    ctx.fillText(player.team === "def" ? defenseLabel(player.id, game.defFront, label) : label, sx, sy);
  }

  const [bx, by] = world(cam, game.ball.x, game.ball.y);
  const lift = game.ball.z * cam.scale;
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.beginPath();
  ctx.ellipse(bx, by, cam.scale * 0.42, cam.scale * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#7c3f1d";
  ctx.beginPath();
  ctx.ellipse(bx, by - lift, cam.scale * 0.46, cam.scale * 0.28, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#3d1d0b";
  ctx.lineWidth = 1;
  ctx.stroke();

  if (game.phase === "inAir") {
    const [tx, ty] = world(cam, game.ball.targetX, game.ball.targetY);
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(tx, ty, cam.scale * 1.1, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (pointer && game.phase !== "dead") {
    const [px, py] = world(cam, pointer.x, pointer.y);
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px - 8, py);
    ctx.lineTo(px + 8, py);
    ctx.moveTo(px, py - 8);
    ctx.lineTo(px, py + 8);
    ctx.stroke();
    if (game.kickStage === "ready") {
      const kicker = byId(game, game.playKind === "punt" ? "rb" : "qb");
      if (kicker) {
        const [kx, ky] = world(cam, kicker.x, kicker.y);
        ctx.strokeStyle = "rgba(227,179,65,0.9)";
        ctx.setLineDash([7, 6]);
        ctx.beginPath();
        ctx.moveTo(kx, ky);
        ctx.lineTo(px, py);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }

  const ui = uiScale(ctx);
  const bar = chainLabel(game);
  const score = `You ${game.scoreUser}  -  CPU ${game.scoreCpu}`;
  const fontSize = Math.round(17 * ui);
  const lineHeight = Math.round(fontSize * 1.45);
  const padX = Math.round(16 * ui);
  const padY = Math.round(12 * ui);
  const boxX = Math.round(16 * ui);
  const boxY = Math.round(16 * ui);
  ctx.font = `600 ${fontSize}px "Segoe UI", sans-serif`;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  const controlLine =
    game.controlSide === "def" && game.kickStage !== "kickoff"
      ? `Controlling ${game.controlId.toUpperCase()}`
      : game.possession === "user"
        ? "You are on offense"
        : "You are on defense";
  const textW = Math.max(ctx.measureText(bar).width, ctx.measureText(score).width, ctx.measureText(controlLine).width);
  ctx.fillStyle = "rgba(8,16,28,0.82)";
  ctx.fillRect(boxX, boxY, textW + padX * 2, padY * 2 + lineHeight * 3);
  ctx.fillStyle = "#f4f7fb";
  ctx.fillText(score, boxX + padX, boxY + padY);
  ctx.fillStyle = "#ffd15c";
  ctx.fillText(bar, boxX + padX, boxY + padY + lineHeight);
  ctx.fillStyle = game.controlSide === "def" ? "#7ec8ff" : "#9fd6ff";
  ctx.fillText(controlLine, boxX + padX, boxY + padY + lineHeight * 2);

  if (game.phase === "preSnap" || game.kickStage === "kickoff") {
    let banner = game.kickStage === "kickoff" ? "KICKOFF" : game.possession === "user" ? "YOUR BALL" : "CPU BALL";
    if (game.phase === "preSnap" && game.possession === "cpu" && !game.defReady) {
      banner = `CALL DEFENSE  ${Math.max(0, Math.ceil(game.callClock))}`;
    } else if (game.phase === "preSnap" && game.possession === "cpu" && game.defReady) {
      banner = `SET  SNAP IN ${Math.max(1, Math.ceil(game.autoSnapIn))}`;
    }
    const bannerSize = Math.round(22 * ui);
    ctx.font = `800 ${bannerSize}px "Segoe UI", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    const bannerW = ctx.measureText(banner).width + Math.round(28 * ui);
    const bannerH = bannerSize + Math.round(14 * ui);
    const bannerX = width / 2 - bannerW / 2;
    const bannerY = Math.round(16 * ui);
    ctx.fillStyle = game.possession === "user" ? "rgba(29,79,146,0.88)" : "rgba(141,31,36,0.88)";
    ctx.fillRect(bannerX, bannerY, bannerW, bannerH);
    ctx.fillStyle = "#f4f7fb";
    ctx.fillText(banner, width / 2, bannerY + Math.round(7 * ui));
  }

  let hint = "";
  if (game.kickStage === "kickoff") {
    hint = "Kickoff in flight";
  } else if (game.kickStage === "ready") {
    if (game.controlSide === "off") drawKickMeter(ctx, game, ui, height);
  } else if (game.phase === "preSnap" || game.phase === "dead") {
    if (game.controlSide === "def") {
      if (!game.defReady) {
        hint = "Pick formation, coverage, cushion · Ready or wait for the clock";
      } else {
        hint = `Defense set · offense snaps in ${Math.max(1, Math.ceil(game.autoSnapIn))}s · click a defender`;
      }
    } else {
      hint = "Double-click the field to snap";
    }
  } else if (game.controlSide === "def" && game.phase === "live") {
    hint = `Steer ${game.controlId.toUpperCase()} · click another to switch`;
  } else if (game.phase === "live" && game.playKind === "pass" && game.carrierId === "qb") {
    hint = "Click the field to throw";
  } else if (game.phase === "live" && carrier?.job.kind === "carry" && game.kickStage !== "return") {
    hint = "Steer with the mouse";
  }
  if (hint) {
    const hintSize = Math.round(15 * ui);
    const hintPadX = Math.round(14 * ui);
    const hintPadY = Math.round(8 * ui);
    const hintX = Math.round(16 * ui);
    ctx.font = `600 ${hintSize}px "Segoe UI", sans-serif`;
    const hintW = ctx.measureText(hint).width + hintPadX * 2;
    const hintH = hintSize + hintPadY * 2;
    const hintY = height - hintH - Math.round(16 * ui);
    ctx.fillStyle = "rgba(8,16,28,0.82)";
    ctx.fillRect(hintX, hintY, hintW, hintH);
    ctx.fillStyle = "#f4f7fb";
    ctx.fillText(hint, hintX + hintPadX, hintY + hintPadY);
  }
}
