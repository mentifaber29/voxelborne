/* The 2D map, unchanged from app.js.
 *
 * Canvas drawing is imperative and Svelte does not interfere with it: every
 * line below is the code that was in app.js, with types added. What is gone is
 * the fourteen `drawMap()` calls scattered through the rest of the app -- one
 * `$effect` in MapStage.svelte reads this state, so Svelte knows when the map
 * is stale and calls it. Nobody has to remember to.
 */
import { planner } from "./planner.svelte";
import { statusColour } from "./status";
import type { Plot, Terrain } from "./types";

export function buildTerrainImage(terrain: Terrain | null): HTMLCanvasElement | null {
  if (!terrain) return null;
  const [sizeX, sizeZ] = terrain.size;
  const image = new ImageData(sizeX, sizeZ);
  const data = image.data;
  for (let x = 0; x < sizeX; x += 1) {
    const shadeRow = terrain.shade[x];
    const waterRow = terrain.water[x];
    const knownRow = terrain.known[x];
    for (let z = 0; z < sizeZ; z += 1) {
      // ImageData is row-major: row = z (south), column = x (east), which is
      // the map seen from above with north up.
      const offset = (z * sizeX + x) * 4;
      if (!knownRow[z]) {
        // Never looked at. Distinct from dark ground on purpose: unsurveyed is
        // the one hard refusal the solver makes, so it has to be visible.
        data[offset] = 26; data[offset + 1] = 28; data[offset + 2] = 33;
      } else if (waterRow[z]) {
        const v = shadeRow[z];
        data[offset] = 30 + v * 0.1;
        data[offset + 1] = 70 + v * 0.15;
        data[offset + 2] = 130 + v * 0.25;
      } else {
        const v = 40 + shadeRow[z] * 0.62;
        data[offset] = v * 0.92; data[offset + 1] = v; data[offset + 2] = v * 0.84;
      }
      data[offset + 3] = 255;
    }
  }
  const canvas = document.createElement("canvas");
  canvas.width = sizeX;
  canvas.height = sizeZ;
  canvas.getContext("2d")!.putImageData(image, 0, 0);
  return canvas;
}

export function worldToScreen(wx: number, wz: number): [number, number] {
  const origin = planner.terrain?.origin ?? [0, 0];
  const view = planner.view;
  return [
    (wx - origin[0]) * view.scale + view.panX,
    (wz - origin[1]) * view.scale + view.panY,
  ];
}

export function screenToWorld(sx: number, sy: number): [number, number] {
  const origin = planner.terrain?.origin ?? [0, 0];
  const view = planner.view;
  return [
    Math.round((sx - view.panX) / view.scale + origin[0]),
    Math.round((sy - view.panY) / view.scale + origin[1]),
  ];
}

/** Below this the box is not a map yet, whatever the layout claims. */
const MIN_FITTABLE = 64;

export function fitMapToRegion(width: number, height: number): void {
  const settlement = planner.settlement;
  if (!settlement) return;
  // Not laid out yet -- a hidden tab, or the first frame. Fitting to a tiny box
  // locks in a nonsense scale that nothing later recomputes, because `fitted`
  // is a one-shot: a 40px-wide stage clamps the scale to its 0.2 floor and the
  // settlement stays a speck in the corner for the rest of the session. app.js
  // guards at 2px, which is only wide enough to catch a box of literally zero.
  // Waiting for a box that could hold a map costs nothing -- the observer calls
  // back again when it grows.
  if (width < MIN_FITTABLE || height < MIN_FITTABLE) return;
  const scale = Math.min(width / settlement.size[0], height / settlement.size[1]) * 0.92;
  const chosen = Math.max(0.2, scale);
  planner.view = {
    scale: chosen,
    panX: (width - settlement.size[0] * chosen) / 2,
    panY: (height - settlement.size[1] * chosen) / 2,
    userAdjusted: false,
  };
}

export function plotAt(screenX: number, screenY: number): Plot | null {
  const [wx, wz] = screenToWorld(screenX, screenY);
  // Reverse order so the topmost drawn rectangle wins the click.
  for (let index = planner.plots.length - 1; index >= 0; index -= 1) {
    const plot = planner.plots[index];
    if (!plot.origin) continue;
    const [w, , d] = plot.size;
    if (
      wx >= plot.origin[0] && wx < plot.origin[0] + w &&
      wz >= plot.origin[2] && wz < plot.origin[2] + d
    ) {
      return plot;
    }
  }
  return null;
}

export function drawMap(
  canvas: HTMLCanvasElement,
  terrainImage: HTMLCanvasElement | null,
  width: number,
  height: number,
): void {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== width * ratio || canvas.height !== height * ratio) {
    canvas.width = width * ratio;
    canvas.height = height * ratio;
  }
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#0f1319";
  ctx.fillRect(0, 0, width, height);

  const terrain = planner.terrain;
  if (terrainImage && terrain) {
    const step = terrain.step;
    const [ox, oy] = worldToScreen(terrain.origin[0], terrain.origin[1]);
    ctx.imageSmoothingEnabled = planner.view.scale < 2;
    ctx.drawImage(
      terrainImage,
      ox,
      oy,
      terrainImage.width * step * planner.view.scale,
      terrainImage.height * step * planner.view.scale,
    );
  }

  drawRoads(ctx);
  for (const plot of planner.plots) {
    if (plot.kind === "road") drawRoadPlot(ctx, plot);
    else drawPlot(ctx, plot);
  }
  drawDrawnRoad(ctx);
}

/* The intended network: which buildings a road connects. Once the roads have
   actually been laid this is the plan behind the paving, so it stays faint and
   dashed and the real cells are drawn on top of it. */
function drawRoads(ctx: CanvasRenderingContext2D): void {
  const roads = planner.plan?.roads ?? [];
  if (!roads.length) return;
  const centres = new Map(
    planner.plots.filter((plot) => plot.centre).map((plot) => [plot.key, plot.centre!]),
  );
  ctx.save();
  ctx.strokeStyle = "rgba(216, 170, 82, 0.5)";
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 4]);
  for (const [from, to] of roads) {
    const a = centres.get(from);
    const b = centres.get(to);
    if (!a || !b) continue;
    ctx.beginPath();
    ctx.moveTo(...worldToScreen(a[0], a[1]));
    ctx.lineTo(...worldToScreen(b[0], b[1]));
    ctx.stroke();
  }
  ctx.restore();
}

/* A road is drawn as the line it is, not as the box around it. A diagonal
   segment's bounding box is mostly not road, and filling it would tell you a
   settlement is paved over when it has a path across it. */
function drawRoadPlot(ctx: CanvasRenderingContext2D, plot: Plot): void {
  if (!plot.roadCells?.length) return;
  const dragging = planner.drag?.key === plot.key ? planner.drag : null;
  // The line moves with the hand rather than the box around it: a road IS its
  // cells, and watching a rectangle slide while the path stays put is the
  // opposite of what dragging one is supposed to show.
  const shift = dragging && plot.centre && dragging.centre
    ? [dragging.centre[0] - plot.centre[0], dragging.centre[1] - plot.centre[1]]
    : [0, 0];
  const width = Math.max(1, planner.plan?.roadStyle?.width || 3);
  const colour = dragging?.valid === true
    ? "#55d68a"
    : dragging?.valid === false
      ? "#e2685f"
      : statusColour(plot.status);
  const selected = plot.key === planner.selectedKey;
  ctx.save();
  ctx.globalAlpha = dragging ? 0.9 : selected ? 0.95 : 0.7;
  ctx.strokeStyle = colour;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(selected ? 2.5 : 1.5, width * planner.view.scale);
  ctx.beginPath();
  plot.roadCells.forEach(([x, z], index) => {
    const [sx, sy] = worldToScreen(x + shift[0] + 0.5, z + shift[1] + 0.5);
    if (index === 0) ctx.moveTo(sx, sy);
    else ctx.lineTo(sx, sy);
  });
  ctx.stroke();
  ctx.restore();
}

/* A road being drawn: the route the server found through the points so far,
   the rubber band to wherever the pointer is, and the points themselves.
   The cells are the honest preview -- a straight line between two clicks is
   not what gets built -- and the dots are what makes a polyline editable by
   eye, because otherwise the corners a road was drawn through are invisible
   the moment the route is laid over them. */
function drawDrawnRoad(ctx: CanvasRenderingContext2D): void {
  const draw = planner.drawRoad;
  if (!draw?.points.length) return;
  const width = Math.max(1, planner.plan?.roadStyle?.width || 3);
  const last = draw.points[draw.points.length - 1];
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (draw.cells?.length) {
    ctx.strokeStyle = "#55d68a";
    ctx.globalAlpha = 0.9;
    ctx.lineWidth = Math.max(2, width * planner.view.scale);
    ctx.beginPath();
    draw.cells.forEach(([x, z], index) => {
      const [sx, sy] = worldToScreen(x + 0.5, z + 0.5);
      if (index === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    ctx.stroke();
  } else if (draw.points.length > 1) {
    // Nothing routable through them (yet): show what was asked for, in the
    // colour that says it was refused.
    ctx.strokeStyle = "#e2685f";
    ctx.globalAlpha = 0.8;
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    draw.points.forEach(([x, z], index) => {
      const [sx, sy] = worldToScreen(x + 0.5, z + 0.5);
      if (index === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    ctx.stroke();
    ctx.setLineDash([]);
  }

  if (draw.hover) {
    ctx.strokeStyle = "#8fa4c8";
    ctx.globalAlpha = 0.7;
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    const [ax, ay] = worldToScreen(last[0] + 0.5, last[1] + 0.5);
    const [bx, by] = worldToScreen(draw.hover[0] + 0.5, draw.hover[1] + 0.5);
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.globalAlpha = 1;
  ctx.fillStyle = "#e8edf2";
  ctx.strokeStyle = "#0f1319";
  ctx.lineWidth = 1;
  const radius = Math.max(2.5, Math.min(5, planner.view.scale * 0.9));
  draw.points.forEach(([x, z]) => {
    const [sx, sy] = worldToScreen(x + 0.5, z + 0.5);
    ctx.beginPath();
    ctx.arc(sx, sy, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  });
  ctx.restore();
}

function drawPlot(ctx: CanvasRenderingContext2D, plot: Plot): void {
  if (!plot.origin) return;
  const dragging = planner.drag?.key === plot.key ? planner.drag : null;
  const centre = (dragging?.centre ?? plot.centre)!;
  const [w, , d] = plot.size;
  const [sx, sy] = worldToScreen(centre[0] - Math.floor(w / 2), centre[1] - Math.floor(d / 2));
  const width = w * planner.view.scale;
  const height = d * planner.view.scale;
  const colour = dragging?.valid === true
    ? "#55d68a"
    : dragging?.valid === false
      ? "#ff6b6b"
      : statusColour(plot.status);
  const selected = plot.key === planner.selectedKey;

  ctx.save();
  ctx.globalAlpha = dragging ? 0.55 : 0.32;
  ctx.fillStyle = colour;
  ctx.fillRect(sx, sy, width, height);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = colour;
  ctx.lineWidth = selected ? 2.5 : 1.2;
  // Pinned means a human put it there. Worth seeing at a glance, because it is
  // the one thing an automatic re-solve will not touch.
  if (plot.pinned) ctx.setLineDash([4, 3]);
  ctx.strokeRect(sx, sy, width, height);
  ctx.setLineDash([]);

  if (planner.view.scale >= 2.5) {
    ctx.fillStyle = "rgba(232, 237, 242, 0.92)";
    ctx.font = "11px 'Segoe UI', Arial, sans-serif";
    ctx.fillText(plot.key, sx + 3, sy + 12);
  }
  ctx.restore();
}
