/**
 * WebGL layer of the How It Works scene: the chart slab (black glass front, polished metal
 * edge, the screenshot on a glossy screen) and the position box (tinted acrylic), lit by a
 * studio environment with soft shadows. Loaded as its own chunk when the section approaches.
 *
 * It owns no animation. Every frame it reads the pose the CSS scene is in (the custom
 * properties GSAP scrubs on .world and .tilt) and, when anything changed, renders the same pose
 * through a camera built from the CSS perspective. So the HTML labels and cards in the CSS layer
 * above stay pinned to these objects, and reduced motion simply shows the CSS rest pose.
 *
 * Coordinates: CSS px with the origin at the scene's centre, y up (CSS y is negated), z toward
 * the viewer. Scene geometry is authored in scene units and scaled by --w, as in the CSS.
 */
import { gsap } from "gsap";
import {
  AmbientLight,
  CanvasTexture,
  Color,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  NeutralToneMapping,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  Shape,
  ShapeGeometry,
  ShadowMaterial,
  SRGBColorSpace,
  TextureLoader,
  VSMShadowMap,
  WebGLRenderer,
  type BufferGeometry,
  type Texture,
} from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { SLAB } from "./howItWorks.data";

/** The CSS scene's units: --w = min(width / W, height / H), perspective 1500 w, origin 50% 45%. */
const UNITS = { desktop: { w: 700, h: 900 }, phone: { w: 440, h: 600 } } as const;
const PERSPECTIVE = 1500;
const ORIGIN_Y = 0.45;

/** Slab build, in scene units. The screen is exactly the CSS slab (the screenshot's size). */
const BEZEL = 7;
const SLAB_RADIUS = 24;
const SCREEN_RADIUS = 15;
const BEVEL = 2.6;
const SLAB_DEPTH = 9;
/** The acrylic blocks of the position box. */
const BOX_DEPTH = 5;
const BOX_RADIUS = 2.4;
const BOX_BEVEL = 1.1;

/** Read every frame from the CSS layer; a change triggers one render. */
const POSE_PROPS = ["--ax", "--ay", "--az", "--cx", "--cy", "--cs", "--lift", "--slw", "--paste", "--shadow"] as const;

export interface SceneGL {
  destroy(): void;
}

interface Elements {
  viewport: HTMLElement;
  canvas: HTMLCanvasElement;
  tilt: HTMLElement;
  world: HTMLElement;
}

function roundedRect(width: number, height: number, radius: number): Shape {
  const x = -width / 2;
  const y = -height / 2;
  const r = Math.min(radius, width / 2, height / 2);
  const shape = new Shape();
  shape.moveTo(x + r, y);
  shape.lineTo(x + width - r, y);
  shape.quadraticCurveTo(x + width, y, x + width, y + r);
  shape.lineTo(x + width, y + height - r);
  shape.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  shape.lineTo(x + r, y + height);
  shape.quadraticCurveTo(x, y + height, x, y + height - r);
  shape.lineTo(x, y + r);
  shape.quadraticCurveTo(x, y, x + r, y);
  return shape;
}

/** A rounded block whose front face sits at z = 0, bevelled all round. */
function block(width: number, height: number, radius: number, depth: number, bevel: number): ExtrudeGeometry {
  const inner = roundedRect(Math.max(width - 2 * bevel, 1), Math.max(height - 2 * bevel, 1), Math.max(radius - bevel, 0.5));
  const geometry = new ExtrudeGeometry(inner, {
    depth: Math.max(depth - 2 * bevel, 0.1),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 6,
    curveSegments: 10,
  });
  geometry.translate(0, 0, -(depth - bevel));
  return geometry;
}

/** A flat rounded rectangle with UVs spanning 0–1 over its box (ShapeGeometry's are raw x, y). */
function screenGeometry(width: number, height: number, radius: number): BufferGeometry {
  const geometry = new ShapeGeometry(roundedRect(width, height, radius), 12);
  const position = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < position.count; i++) {
    uv.setXY(i, position.getX(i) / width + 0.5, position.getY(i) / height + 0.5);
  }
  uv.needsUpdate = true;
  return geometry;
}

/** A soft dark rounded patch, for the box's shadow on the screen (which emits, so takes no real shadow). (taste-skill-ignore: three.js lighting, not a CSS shadow) */
function softShadowTexture(): CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.filter = "blur(26px)";
  ctx.fillStyle = "#000";
  ctx.beginPath();
  ctx.roundRect(56, 56, size - 112, size - 112, 12);
  ctx.fill();
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/**
 * Returns null when WebGL is unavailable; the CSS scene then stays as it is.
 * `onReady` fires after the first frame with the chart texture is on screen.
 */
export function createSceneGL({ viewport, canvas, tilt, world }: Elements, onReady: () => void): SceneGL | null {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
  } catch {
    return null;
  }

  const phoneQuery = window.matchMedia("(max-width: 1023px)");
  const lowPower = phoneQuery.matches || window.matchMedia("(pointer: coarse)").matches;

  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  // Neutral keeps the brand's and TradingView's colours where they were chosen.
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = VSMShadowMap;

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment = pmrem.fromScene(room, 0.035).texture;
  scene.environment = environment;
  // The room is a bright, even light; the scene-level dial is the one that tames it. A material
  // given its own envMap uses its envMapIntensity instead (the screen, below).
  scene.environmentIntensity = 0.55;
  room.dispose();
  pmrem.dispose();

  const camera = new PerspectiveCamera();

  // Key: warm, high and to the left of the camera, so the bevel's top-left edge catches it
  // and the slab drops a soft shadow down and right onto the floor behind it. (taste-skill-ignore: three.js lighting)
  const key = new DirectionalLight(new Color("#fff2e0"), 2.4);
  key.castShadow = true;
  key.shadow.mapSize.set(lowPower ? 1024 : 2048, lowPower ? 1024 : 2048);
  key.shadow.radius = 14;
  key.shadow.blurSamples = 20;
  key.shadow.bias = -0.0004;
  scene.add(key, key.target);
  // Rim: cool, from behind on the right, drawing a bright line down the far edge.
  const rim = new DirectionalLight(new Color("#cfeeff"), 1.6);
  scene.add(rim, rim.target);
  scene.add(new AmbientLight(new Color("#ffffff"), 0.18));

  // Tilt (pointer) → world (pose) → content in scene units.
  const tiltGroup = new Group();
  const worldGroup = new Group();
  const unitGroup = new Group();
  tiltGroup.add(worldGroup);
  worldGroup.add(unitGroup);
  scene.add(tiltGroup);

  // ---------------------------------------------------------------- slab
  const slabW = SLAB.width + 2 * BEZEL;
  const slabH = SLAB.height + 2 * BEZEL;
  const metal = new MeshPhysicalMaterial({
    color: new Color("#d9d4cc"),
    metalness: 1,
    roughness: 0.26,
    anisotropy: 0.7,
    clearcoat: 0.5,
    clearcoatRoughness: 0.12,
  });
  const blackGlass = new MeshPhysicalMaterial({
    color: new Color("#07080a"),
    metalness: 0,
    roughness: 0.08,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
  });
  const slab = new Mesh(block(slabW, slabH, SLAB_RADIUS, SLAB_DEPTH, BEVEL), [blackGlass, metal]);
  slab.castShadow = true;
  unitGroup.add(slab);

  // The display: black glass when off, the screenshot when the chart is pasted (--paste).
  // Its own dim copy of the environment: at full strength the room's ceiling panel showed as a
  // white blob that washed the chart out once the slab lay back.
  const screenMaterial = new MeshPhysicalMaterial({
    color: new Color("#000000"),
    emissive: new Color("#ffffff"),
    emissiveIntensity: 0,
    metalness: 0,
    roughness: 0.1,
    specularIntensity: 0.35,
    clearcoat: 0.35,
    clearcoatRoughness: 0.12,
    envMapIntensity: 0.14,
    // The screenshot shows at its own colours; only the glass reflection is added on top.
    toneMapped: false,
  });
  screenMaterial.envMap = environment;
  const screen = new Mesh(screenGeometry(SLAB.width, SLAB.height, SCREEN_RADIUS), screenMaterial);
  screen.position.z = 0.25;
  unitGroup.add(screen);

  // A floor behind the slab that only shows the shadow cast on it. (taste-skill-ignore: three.js lighting)
  const floor = new Mesh(new PlaneGeometry(2400, 2400), new ShadowMaterial({ color: new Color("#1e1a16"), opacity: 0.34 }));
  floor.position.z = -80;
  floor.receiveShadow = true;
  unitGroup.add(floor);

  // ---------------------------------------------------------------- position box
  const box = SLAB.box;
  const boxX = -SLAB.width / 2 + box.left + box.width / 2;
  const entryY = SLAB.height / 2 - box.entryY; // y up
  // Transmission costs a second pass; phones get a plain translucent acrylic instead.
  const acrylicOpacity = lowPower ? 0.86 : 1;
  const acrylic = (tint: string, deep: string) =>
    new MeshPhysicalMaterial({
      color: new Color(tint),
      metalness: 0,
      roughness: 0.14,
      ior: 1.49,
      thickness: BOX_DEPTH,
      attenuationColor: new Color(deep),
      attenuationDistance: 9,
      clearcoat: 1,
      clearcoatRoughness: 0.06,
      transmission: lowPower ? 0 : 0.82,
      // Transparent so the box can arrive with the pasted chart (--paste).
      transparent: true,
      opacity: acrylicOpacity,
    });
  const boxGroup = new Group();
  const stopBlock = new Mesh(block(box.width, 10, BOX_RADIUS, BOX_DEPTH, BOX_BEVEL), acrylic("#e0465a", "#7d1022"));
  const targetBlock = new Mesh(
    block(box.width, box.targetHeight, BOX_RADIUS, BOX_DEPTH, BOX_BEVEL),
    acrylic("#a3aab4", "#3c434c"),
  );
  targetBlock.position.set(boxX, entryY - box.targetHeight / 2, 0);
  const entryMaterial = new MeshBasicMaterial({ color: "#f4f6f8", toneMapped: false, transparent: true });
  const entryLine = new Mesh(new PlaneGeometry(box.width - 1.2, 1.1), entryMaterial);
  entryLine.position.set(boxX, entryY, 0.35);
  stopBlock.castShadow = targetBlock.castShadow = true;
  boxGroup.add(stopBlock, targetBlock, entryLine);
  unitGroup.add(boxGroup);

  // The box's soft shadow on the screen, under the lifted box. (taste-skill-ignore: three.js lighting)
  const shadowMaterial = new MeshBasicMaterial({ map: softShadowTexture(), transparent: true, opacity: 0, depthWrite: false });
  const liftShadow = new Mesh(new PlaneGeometry(1, 1), shadowMaterial);
  unitGroup.add(liftShadow);

  let stopZone = -1;
  const setStopZone = (height: number) => {
    if (Math.abs(height - stopZone) < 0.01) return;
    stopZone = height;
    stopBlock.geometry.dispose();
    stopBlock.geometry = block(box.width, Math.max(height, 2), BOX_RADIUS, BOX_DEPTH, BOX_BEVEL);
    stopBlock.position.set(boxX, entryY + height / 2, 0);
    // Both zones plus a margin, centred on them, nudged down-right like the key light's throw.
    const top = entryY + height;
    const bottom = entryY - box.targetHeight;
    liftShadow.scale.set(box.width * 1.6, (top - bottom) * 1.25, 1);
    liftShadow.position.set(boxX + 6, (top + bottom) / 2 - 8, 0.4);
  };

  // ---------------------------------------------------------------- texture, then shaders
  // The physical materials compile several large shaders. compileAsync lets the driver build
  // them off the main thread where it can (KHR_parallel_shader_compile), so the first frame
  // doesn't stall a scroll that is passing through the hero.
  let ready = false;
  let disposed = false;
  let chart: Texture | null = null;
  new TextureLoader().load("/hero/chart-short.jpg", (texture) => {
    if (disposed) return void texture.dispose();
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
    chart = texture;
    screenMaterial.emissiveMap = texture;
    screenMaterial.needsUpdate = true;
    renderer
      .compileAsync(scene, camera)
      .catch(() => undefined)
      .then(() => {
        if (disposed) return;
        ready = true;
        dirty = true;
      });
  });

  // ---------------------------------------------------------------- camera from the CSS box
  let width = 0;
  let height = 0;
  let unit = 1;
  const resize = () => {
    const rect = viewport.getBoundingClientRect();
    width = Math.max(1, Math.round(rect.width));
    height = Math.max(1, Math.round(rect.height));
    const units = phoneQuery.matches ? UNITS.phone : UNITS.desktop;
    unit = Math.min(width / units.w, height / units.h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, lowPower ? 1.5 : 2));
    renderer.setSize(width, height, false);

    // The CSS camera: eye at the perspective origin, PERSPECTIVE·w in front of the z = 0 plane,
    // looking straight in, with that plane filling the box exactly.
    const d = PERSPECTIVE * unit;
    const oy = (0.5 - ORIGIN_Y) * height;
    const near = Math.max(1, d * 0.05);
    const far = d * 6;
    const k = near / d;
    camera.position.set(0, oy, d);
    camera.near = near;
    camera.far = far;
    camera.projectionMatrix.makePerspective((-width / 2) * k, (width / 2) * k, (height / 2 - oy) * k, (-height / 2 - oy) * k, near, far);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();

    // Lights sized to the scene, so shadows keep their softness at any width.
    const reach = 900 * unit;
    key.position.set(-0.55 * reach, 0.8 * reach, 1.1 * reach);
    rim.position.set(0.9 * reach, 0.15 * reach, -0.6 * reach);
    const cam = key.shadow.camera;
    cam.left = cam.bottom = -reach;
    cam.right = cam.top = reach;
    cam.near = 1;
    cam.far = 4 * reach;
    cam.updateProjectionMatrix();
    dirty = true;
  };

  // ---------------------------------------------------------------- frame
  let dirty = true;
  let lastKey = "";
  let announced = false;
  const deg = Math.PI / 180;

  const frame = () => {
    if (!ready) return;
    // Computed values resolve the CSS's var() chains, so the static and live modes read alike.
    const pose = getComputedStyle(world);
    const tiltStyle = getComputedStyle(tilt);
    const raw = [...POSE_PROPS.map((name) => pose.getPropertyValue(name)), tiltStyle.getPropertyValue("--tx"), tiltStyle.getPropertyValue("--ty")];
    const signature = `${raw.join("|")}|${width}x${height}`;
    if (!dirty && signature === lastKey) return;
    lastKey = signature;
    dirty = false;

    const num = (i: number, fallback: number) => {
      const value = parseFloat(raw[i]);
      return Number.isFinite(value) ? value : fallback;
    };
    const [ax, ay, az, cx, cy] = [0, 1, 2, 3, 4].map((i) => num(i, 0));
    const cs = num(5, 1);
    const lift = num(6, 0);
    const slw = num(7, 0);
    const paste = num(8, 1);
    const shadow = num(9, 1); // taste-skill-ignore: the lifted box shadow amount (WebGL)

    // CSS rotateX/rotateZ turn the other way once y points up; rotateY is unchanged.
    // .tilt is rotateY() rotateX() in CSS, which is Euler order YXZ.
    tiltGroup.rotation.set(-num(10, 0) * deg, num(11, 0) * deg, 0, "YXZ");
    worldGroup.position.set(cx * unit, -cy * unit, 0);
    worldGroup.rotation.set(-ax * deg, ay * deg, -az * deg, "XYZ");
    worldGroup.scale.setScalar(cs || 1);
    unitGroup.scale.setScalar(unit);

    const shown = Math.min(1, Math.max(0, paste));
    setStopZone(slw);
    boxGroup.position.z = lift + 1.2;
    boxGroup.visible = shown > 0.01;
    (stopBlock.material as MeshPhysicalMaterial).opacity = acrylicOpacity * shown;
    (targetBlock.material as MeshPhysicalMaterial).opacity = acrylicOpacity * shown;
    entryMaterial.opacity = shown;
    shadowMaterial.opacity = 0.5 * Math.min(1, Math.max(0, shadow)) * Math.min(1, lift / 40);
    screenMaterial.emissiveIntensity = chart ? shown : 0;

    renderer.render(scene, camera);
    if (!announced) {
      announced = true;
      onReady();
    }
  };

  // Only tick while the viewport is near the screen.
  let ticking = false;
  const start = () => {
    if (ticking) return;
    ticking = true;
    gsap.ticker.add(frame);
  };
  const stop = () => {
    if (!ticking) return;
    ticking = false;
    gsap.ticker.remove(frame);
  };
  const visibility = new IntersectionObserver(([entry]) => (entry.isIntersecting ? start() : stop()), {
    rootMargin: "25% 0px",
  });
  visibility.observe(viewport);
  const sizer = new ResizeObserver(resize);
  sizer.observe(viewport);
  const onMedia = () => resize();
  phoneQuery.addEventListener("change", onMedia);
  resize();

  return {
    destroy() {
      disposed = true;
      stop();
      visibility.disconnect();
      sizer.disconnect();
      phoneQuery.removeEventListener("change", onMedia);
      scene.traverse((object) => {
        if (object instanceof Mesh) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach((m) => {
            (m as MeshBasicMaterial).map?.dispose();
            m.dispose();
          });
        }
      });
      chart?.dispose();
      scene.environment?.dispose();
      renderer.dispose();
    },
  };
}
