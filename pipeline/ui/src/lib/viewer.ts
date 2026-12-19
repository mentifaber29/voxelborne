/* The 3D preview, from app.js.
 *
 * It draws an instanced-cube payload (the addGeometryToRoot/renderGeometry
 * pair) and keeps a small geometry cache. There are no textures: the planner
 * serves a flat colour for each group of cubes, so no Minecraft assets are
 * needed here.
 *
 * three.js is still loaded lazily, only when the 3D tab is first opened, but
 * it now comes from the bundle instead of unpkg.com. Vite splits the dynamic
 * import into its own chunk, so the map still costs nothing extra to show --
 * and a planner behind a slow link or a blocked CDN gets its viewer anyway.
 */
import { get } from "./api";
import type { Geometry } from "./types";

type Three = typeof import("three");

let THREE: Three | null = null;
let scene: import("three").Scene | null = null;
let camera: import("three").PerspectiveCamera | null = null;
let renderer: import("three").WebGLRenderer | null = null;
let buildRoot: import("three").Group | null = null;
let gridHelper: import("three").GridHelper | null = null;
let boxGeometry: import("three").BoxGeometry | null = null;
let orbit = { yaw: 0.9, pitch: 0.55, distance: 64, target: null as import("three").Vector3 | null };
/* Where "Reset camera" goes back to: the framing of the build on show, not the
   origin. Set by `frame` each time a build is drawn. */
let home = { x: 0, y: 0, z: 0, distance: 64 };
/* One drag at a time, and what it does is decided when it starts: the left
   button turns the view round its target, the right or middle button -- or the
   left one with Shift, Ctrl or Cmd held, for a trackpad -- slides the target
   itself, the way a 3D tool pans. */
let viewerDrag: { x: number; y: number; pan: boolean } | null = null;

const geometryCache = new Map<string, Geometry>();
const MAX_GEOMETRY_CACHE = 6;

export function isReady(): boolean {
  return renderer !== null;
}

export async function ensureViewer(host: HTMLElement): Promise<boolean> {
  if (renderer) return true;
  try {
    THREE = await import("three");
  } catch {
    return false;
  }
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0c0f13);
  camera = new THREE.PerspectiveCamera(60, 1, 0.1, 5000);
  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  host.append(renderer.domElement);

  buildRoot = new THREE.Group();
  scene.add(buildRoot);
  scene.add(new THREE.AmbientLight(0xffffff, 0.6));
  const key = new THREE.DirectionalLight(0xffffff, 0.85);
  key.position.set(120, 200, 90);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x9fc5ff, 0.35);
  fill.position.set(-80, 90, -110);
  scene.add(fill);
  gridHelper = new THREE.GridHelper(128, 64, 0x56616d, 0x2b333d);
  scene.add(gridHelper);
  boxGeometry = new THREE.BoxGeometry(1, 1, 1);
  orbit.target = new THREE.Vector3(0, 0, 0);

  const element = renderer.domElement;
  element.addEventListener("pointerdown", (event) => {
    const pan = event.button !== 0 || event.shiftKey || event.ctrlKey || event.metaKey;
    viewerDrag = { x: event.clientX, y: event.clientY, pan };
    element.classList.toggle("is-panning", pan);
    element.classList.add("is-dragging");
    // Capture keeps a drag alive when the pointer leaves the canvas. It throws
    // for a pointer id the browser has no active pointer for.
    try { element.setPointerCapture(event.pointerId); } catch { /* not capturable */ }
  });
  element.addEventListener("pointermove", (event) => {
    if (!viewerDrag) return;
    const dx = event.clientX - viewerDrag.x;
    const dy = event.clientY - viewerDrag.y;
    if (viewerDrag.pan) {
      panBy(dx, dy, element.clientHeight);
    } else {
      orbit.yaw -= dx * 0.008;
      orbit.pitch = Math.max(-1.5, Math.min(1.5, orbit.pitch + dy * 0.008));
    }
    viewerDrag = { ...viewerDrag, x: event.clientX, y: event.clientY };
    placeCamera();
  });
  const endDrag = () => {
    viewerDrag = null;
    element.classList.remove("is-dragging", "is-panning");
  };
  element.addEventListener("pointerup", endDrag);
  element.addEventListener("pointercancel", endDrag);
  // The right button pans; the browser's menu over the canvas would eat it.
  element.addEventListener("contextmenu", (event) => event.preventDefault());
  element.addEventListener("wheel", (event) => {
    event.preventDefault();
    orbit.distance = Math.max(4, Math.min(1200, orbit.distance * (event.deltaY > 0 ? 1.15 : 0.87)));
    placeCamera();
  }, { passive: false });

  renderer.setAnimationLoop(() => renderer!.render(scene!, camera!));
  return true;
}

export function resizeViewer(width: number, height: number): void {
  if (!renderer || !camera) return;
  renderer.setSize(Math.max(1, width), Math.max(1, height), false);
  camera.aspect = Math.max(1, width) / Math.max(1, height);
  camera.updateProjectionMatrix();
  placeCamera();
}

export function placeCamera(): void {
  if (!camera || !orbit.target) return;
  const t = orbit.target;
  camera.position.set(
    t.x + orbit.distance * Math.cos(orbit.pitch) * Math.sin(orbit.yaw),
    t.y + orbit.distance * Math.sin(orbit.pitch),
    t.z + orbit.distance * Math.cos(orbit.pitch) * Math.cos(orbit.yaw),
  );
  camera.lookAt(t);
  // A pan reads the camera's own axes straight after this, not a frame later.
  camera.updateMatrixWorld();
}

/* Slide the target across the screen by a drag in pixels. The step is what a
   pixel is worth at the target's depth, so the point under the pointer stays
   under it at any zoom -- a fixed step crawls when far out and jumps when
   close. */
function panBy(dx: number, dy: number, viewHeight: number): void {
  if (!THREE || !camera || !orbit.target) return;
  const perPixel =
    (2 * orbit.distance * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, viewHeight);
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
  const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
  orbit.target.addScaledVector(right, -dx * perPixel).addScaledVector(up, dy * perPixel);
}

/* Aim at a box and stand back just far enough to see all of it: the distance
   at which its bounding sphere fits the narrower of the view's two angles. */
function frame(low: number[], high: number[]): void {
  if (!camera || !orbit.target) return;
  const centre = [0, 1, 2].map((axis) => (low[axis] + high[axis]) / 2);
  const radius = Math.max(2, Math.hypot(high[0] - low[0], high[1] - low[1], high[2] - low[2]) / 2);
  const vertical = (camera.fov * Math.PI) / 360;
  const horizontal = Math.atan(Math.tan(vertical) * camera.aspect);
  const distance = Math.max(8, (radius / Math.sin(Math.min(vertical, horizontal))) * 1.3);
  home = { x: centre[0], y: centre[1], z: centre[2], distance };
  resetCamera();
}

export function resetCamera(): void {
  orbit.yaw = 0.9;
  orbit.pitch = 0.55;
  orbit.distance = home.distance;
  orbit.target?.set(home.x, home.y, home.z);
  placeCamera();
}

function clearBuildRoot(): void {
  if (!buildRoot) return;
  while (buildRoot.children.length) {
    const child = buildRoot.children.pop() as import("three").Mesh;
    child.geometry?.dispose?.();
    const materials = Array.isArray(child.material) ? child.material : [child.material];
    for (const material of materials) material?.dispose?.();
  }
}

/* Draws the geometry and returns the box its cubes fill, in scene units. */
function addGeometryToRoot(geometry: Geometry): { low: number[]; high: number[] } | null {
  if (!THREE || !buildRoot || !boxGeometry) return null;
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  const dims = geometry.dimensions;
  const offsetX = dims[0] / 2;
  const offsetZ = dims[2] / 2;
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3(1, 1, 1);
  const matrix = new THREE.Matrix4();

  for (const group of geometry.groups ?? []) {
    const material = new THREE.MeshLambertMaterial({
      color: group.color_int,
      transparent: Boolean(group.transparent),
      opacity: group.transparent ? 0.6 : 1,
    });
    const mesh = new THREE.InstancedMesh(boxGeometry, material, group.count);
    mesh.frustumCulled = false;
    mesh.renderOrder = group.transparent ? 10 : 0;
    let instance = 0;
    for (let i = 0; i < group.positions.length; i += 3) {
      position.set(
        group.positions[i] - offsetX + 0.5,
        group.positions[i + 1] + 0.5,
        group.positions[i + 2] - offsetZ + 0.5,
      );
      matrix.compose(position, quaternion, scale);
      mesh.setMatrixAt(instance, matrix);
      instance += 1;
      const at = [position.x, position.y, position.z];
      for (let axis = 0; axis < 3; axis += 1) {
        low[axis] = Math.min(low[axis], at[axis] - 0.5);
        high[axis] = Math.max(high[axis], at[axis] + 0.5);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    buildRoot.add(mesh);
  }
  return Number.isFinite(low[0]) ? { low, high } : null;
}

export function renderGeometry(geometry: Geometry): string {
  if (!gridHelper || !orbit.target) return "";
  clearBuildRoot();
  const drawn = addGeometryToRoot(geometry);
  const dims = geometry.dimensions;
  const size = Math.max(dims[0], dims[2], 16);
  gridHelper.scale.set(size / 128, 1, size / 128);
  // The camera opens on the building, not on the box it was placed in. A
  // stored result is the whole apply box: twenty blocks of ground under the
  // plot, its surroundings, and the height cleared for a canopy above it.
  // Framing that put the building small in a corner of the view. Without a
  // focus (a road is its whole box) it is what was actually drawn.
  const focus = geometry.focus;
  if (focus && focus.length === 2) {
    frame(
      [focus[0][0] - dims[0] / 2, focus[0][1], focus[0][2] - dims[2] / 2],
      [focus[1][0] + 1 - dims[0] / 2, focus[1][1] + 1, focus[1][2] + 1 - dims[2] / 2],
    );
  } else if (drawn) {
    frame(drawn.low, drawn.high);
  } else {
    frame([-dims[0] / 2, 0, -dims[2] / 2], [dims[0] / 2, dims[1], dims[2] / 2]);
  }
  return (
    `${geometry.rendered_blocks} of ${geometry.total_solid_blocks} blocks` +
    (geometry.truncated ? " (sampled)" : "") +
    ` · ${geometry.dimensions.join("×")}`
  );
}

/* What of a build is drawn: the building with the seam round it, or the whole
   site its placement stored (the graded ring, the cleared halo, the height
   above). */
export type GeometryScope = "building" | "site";

/* Nothing on show: a plot that has not been built yet was chosen. */
export function clearGeometry(): void {
  clearBuildRoot();
}

export async function loadGeometry(buildId: string, scope: GeometryScope = "building"): Promise<Geometry> {
  const key = `${buildId}:${scope}`;
  const cached = geometryCache.get(key);
  if (cached) return cached;
  const geometry = await get<Geometry>(`/builds/${buildId}/geometry?scope=${scope}`);
  geometryCache.set(key, geometry);
  while (geometryCache.size > MAX_GEOMETRY_CACHE) {
    geometryCache.delete(geometryCache.keys().next().value!);
  }
  return geometry;
}
