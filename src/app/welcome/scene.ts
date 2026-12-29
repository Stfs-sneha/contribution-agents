import {
  Color, DirectionalLight, HemisphereLight, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PCFShadowMap,
  PerspectiveCamera, PlaneGeometry, BoxGeometry, Raycaster, Scene, ShadowMaterial, Vector2, Vector3, WebGLRenderer,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { DAYS, SEASON } from "./season";

/** Hero, Scout, Policy, Watcher, season. */
export const CHAPTERS = 5;
const COLUMNS = Math.ceil(DAYS / 7);
const RISE = 750;
const SWEEP = 38; // milliseconds from one column to the next

const paint = {
  flat: new Color("#1f6353"), low: new Color("#17503f"), sun: new Color("#f8c93e"), passed: new Color("#a5d9b4"),
  allowed: new Color("#8fdc8a"), disclose: new Color("#f8c93e"), banned: new Color("#f37a5e"), unclear: new Color("#dbe5de"),
};
const RULES = [paint.allowed, paint.disclose, paint.banned, paint.unclear];

// Camera for each chapter: angle round the field, height angle, distance, and where the field sits on screen.
type View = [azimuth: number, elevation: number, distance: number, right: number, down: number];
const WIDE: View[] = [[-0.26, 0.42, 41, 0.05, 0.285], [-0.72, 0.62, 44, 0.19, 0.06], [-0.98, 0.76, 50, 0.21, 0.02], [-0.55, 0.45, 45, 0.2, 0.08], [-0.42, 0.95, 47, 0.2, 0.02]];
const TALL: View[] = [[-1.02, 0.6, 66, 0.02, 0.265], [-1.12, 0.66, 62, 0, 0.21], [-1.2, 0.74, 64, 0, 0.23], [-1.0, 0.52, 64, 0, 0.21], [-1.12, 0.86, 66, 0, 0.225]];

const CORNERS = [-13.5, 13.5].flatMap((x) => [-3.5, 3.5].flatMap((z) => [0, 3.6].map((y) => [x, y, z] as const)));

/** The same "random" number for a block every time. */
const noise = (i: number, salt: number) => { const v = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453; return v - Math.floor(v); };
const ease = (t: number) => 1 - (1 - t) ** 4;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export type FieldScene = {
  setSkill(orgs: number[]): void;
  /** 0 is the hero, 4 the season. Fractions are between two chapters. */
  setProgress(value: number): void;
  pick(x: number, y: number): number | null;
  /** `ends`: where the words of each chapter end, in pixels from the top of the screen. */
  resize(ends: number[]): void;
  dispose(): void;
};

export function createScene(canvas: HTMLCanvasElement, options: { orgs: number[]; today: number; still: boolean }): FieldScene {
  const { today, still } = options;
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const scene = new Scene();
  const camera = new PerspectiveCamera(28, 1, 1, 200);

  scene.add(new HemisphereLight("#fdfbe8", "#0d3b31", 2.1));
  const sunlight = new DirectionalLight("#fff3cf", 2.6);
  sunlight.position.set(-14, 20, 9);
  sunlight.castShadow = true;
  sunlight.shadow.mapSize.set(2048, 1024);
  Object.assign(sunlight.shadow.camera, { left: -18, right: 18, top: 12, bottom: -12, near: 1, far: 60 });
  sunlight.shadow.bias = -0.0006;
  sunlight.shadow.normalBias = 0.03;
  scene.add(sunlight);

  const ground = new Mesh(new PlaneGeometry(90, 60), new ShadowMaterial({ color: "#04201a", opacity: 0.42 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const geometry = new RoundedBoxGeometry(0.84, 1, 0.84, 3, 0.09).translate(0, 0.5, 0);
  const blocks = new InstancedMesh(geometry, new MeshStandardMaterial({ roughness: 0.62 }), DAYS);
  blocks.castShadow = blocks.receiveShadow = true;
  blocks.frustumCulled = false;
  scene.add(blocks);

  const beam = new Mesh(new BoxGeometry(0.07, 2.6, 7.6).translate(0, 1.3, 0), new MeshBasicMaterial({ color: "#ffe9a3", transparent: true, opacity: 0, depthWrite: false }));
  scene.add(beam);

  const column = (i: number) => Math.floor(i / 7);
  const x = (i: number) => column(i) - (COLUMNS - 1) / 2;
  const z = (i: number) => (i % 7) - 3;

  const from = new Float32Array(DAYS), to = new Float32Array(DAYS).fill(0.02), now = new Float32Array(DAYS).fill(0.02);
  const fromColor = Array.from({ length: DAYS }, () => paint.low.clone());
  const toColor = Array.from({ length: DAYS }, () => paint.low.clone());
  const nowColor = Array.from({ length: DAYS }, () => paint.low.clone());
  let matched = new Set(options.orgs);
  let chapter = 0, progress = 0, shown = 0, started = 0, last = 0, frame = 0, gone = false, sweeping = false, pulseFrom = 0;

  function target(i: number): [number, Color] {
    const hit = matched.has(i);
    if (chapter === 0) return hit ? [1.3 + 1.2 * noise(i, 1), paint.sun] : [0.24, paint.flat];
    if (chapter === 1) return hit ? [0.6 + 2.9 * noise(i, 2), paint.sun] : [0.1, paint.low];
    if (chapter === 2) return hit ? [1.5, RULES[Math.floor(noise(i, 3) * 4)]!] : [0.1, paint.low];
    if (chapter === 3) return hit ? (noise(i, 4) > 0.55 ? [1.9, paint.sun] : [0.7, paint.passed]) : [0.1, paint.low];
    const mark = SEASON.findIndex((s) => i >= s.from && i <= s.to);
    if (mark >= 0) return [[2.4, 1.7, 3.6][mark]!, paint.sun];
    return i <= today ? [0.62, paint.passed] : [0.2, paint.flat];
  }

  function retarget(scan: boolean) {
    started = performance.now();
    sweeping = scan && !still;
    pulseFrom = chapter === 3 && !still ? started + 1100 : 0;
    for (let i = 0; i < DAYS; i++) {
      from[i] = now[i]!;
      fromColor[i]!.copy(nowColor[i]!);
      const [height, color] = target(i);
      to[i] = height;
      toColor[i]!.copy(color);
    }
    ask();
  }

  const matrix = new Matrix4();
  function moveBlocks(time: number): boolean {
    let busy = false;
    for (let i = 0; i < DAYS; i++) {
      const t = still ? 1 : Math.min(1, Math.max(0, (time - started - column(i) * SWEEP) / RISE));
      if (t < 1) busy = true;
      const k = ease(t);
      let height = mix(from[i]!, to[i]!, k);
      now[i] = height;
      nowColor[i]!.lerpColors(fromColor[i]!, toColor[i]!, k);
      // Followed projects lift three times, like days with news, and then rest.
      if (pulseFrom && to[i]! > 1.5) {
        const s = (time - pulseFrom) / 1000 - noise(i, 5) * 0.9;
        if (s < 4.2) busy = true;
        if (s > 0 && s < 4.2) height += 0.75 * Math.sin((s * Math.PI) / 1.4) ** 2;
      }
      matrix.makeScale(1, Math.max(0.02, height), 1).setPosition(x(i), 0, z(i));
      blocks.setMatrixAt(i, matrix);
      blocks.setColorAt(i, nowColor[i]!);
    }
    blocks.instanceMatrix.needsUpdate = true;
    blocks.instanceColor!.needsUpdate = true;
    const head = (time - started) / (SWEEP * COLUMNS);
    const lit = sweeping && head < 1;
    beam.visible = lit;
    if (lit) {
      beam.position.x = (head - 0.5) * COLUMNS;
      (beam.material as MeshBasicMaterial).opacity = 0.55 * Math.sin(Math.PI * head);
    }
    return busy || lit;
  }

  let width = 1, height = 1, wordsEnd: number[] = [];
  const corner = new Vector3();
  /** Top and bottom edge of the field on screen, as parts of the window height, before it is moved. */
  function edges(): [number, number] {
    let top = 1, bottom = 0;
    for (const [cx, cy, cz] of CORNERS) {
      const y = (1 - corner.set(cx, cy, cz).project(camera).y) / 2;
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    return [top, bottom];
  }
  function place(azimuth: number, elevation: number, distance: number) {
    camera.position.setFromSphericalCoords(distance, Math.PI / 2 - elevation, azimuth);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
  }

  function aim() {
    const tall = width / height < 1.15;
    const views = tall ? TALL : WIDE;
    const step = Math.min(CHAPTERS - 2, Math.floor(shown));
    const t = shown - step, k = t * t * (3 - 2 * t);
    const v = views[step]!.map((a, n) => mix(a, views[step + 1]![n]!, k)) as View;
    // Narrower windows need more distance to hold the whole field.
    let distance = v[2] * Math.max(1, (tall ? 0.5 : 1.6) / (width / height));
    let down = v[4];
    camera.clearViewOffset();
    place(v[0], v[1], distance);
    if (tall) {
      // The words are above the field here, so it starts where they end and shrinks to fit.
      const words = mix(wordsEnd[step] ?? 0, wordsEnd[step + 1] ?? 0, k) / height + 0.03;
      const [top, bottom] = edges();
      distance *= Math.min(1.7, Math.max(1, (bottom - top) / (Math.max(0.2, 1 - words) * 1.2)));
      place(v[0], v[1], distance);
      down = Math.max(0, words - edges()[0]);
    }
    camera.setViewOffset(width, height, -v[3] * width, -down * height, width, height);
  }

  function draw(time: number) {
    frame = 0;
    if (gone) return;
    // The same speed on fast and slow screens.
    shown = still ? Math.round(progress) : mix(shown, progress, 1 - Math.exp(-Math.min(400, time - last) / 110));
    last = time;
    if (Math.abs(shown - progress) < 0.0008) shown = progress;
    const busy = moveBlocks(time);
    aim();
    renderer.render(scene, camera);
    if (busy || (!still && shown !== progress)) ask();
  }
  function ask() { if (!frame && !gone) frame = requestAnimationFrame(draw); }

  function resize(ends: number[]) {
    wordsEnd = ends;
    width = Math.max(1, canvas.clientWidth);
    height = Math.max(1, canvas.clientHeight);
    renderer.setPixelRatio(Math.min(devicePixelRatio, width < 700 ? 1.75 : 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    ask();
  }

  const ray = new Raycaster();
  resize([]);
  retarget(true);
  return {
    setSkill(orgs) { matched = new Set(orgs); retarget(true); },
    setProgress(value) {
      progress = Math.min(CHAPTERS - 1, Math.max(0, value));
      const next = Math.round(progress);
      if (next !== chapter) { chapter = next; retarget(next === 1); } else ask();
    },
    pick(px, py) {
      ray.setFromCamera(new Vector2((px / width) * 2 - 1, 1 - (py / height) * 2), camera);
      blocks.computeBoundingSphere();
      return ray.intersectObject(blocks)[0]?.instanceId ?? null;
    },
    resize,
    dispose() {
      gone = true;
      cancelAnimationFrame(frame);
      scene.traverse((o) => { if (o instanceof Mesh) { o.geometry.dispose(); (o.material as MeshStandardMaterial).dispose(); } });
      blocks.dispose();
      renderer.dispose();
    },
  };
}
