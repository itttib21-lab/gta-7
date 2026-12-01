import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { VEHICLE_SPECS } from './constants';
import { mergeGroupMeshesByMaterial } from './optimizer';
import { VehicleType, WeaponId } from './types';

/**
 * Creates a sleek, beveled automotive lower body with subtle aerodynamic hood slope and tucked sills!
 */
function createStreamlinedChassisGeometry(
  w: number,
  h: number,
  l: number,
  radius: number,
  hoodSlope = 0.08
): THREE.BufferGeometry {
  const r = Math.min(radius, w * 0.24, h * 0.42, l * 0.14);
  const geo = new RoundedBoxGeometry(w, h, l, 2, r);
  const pos = geo.attributes.position;
  const halfH = h * 0.5;
  const halfL = l * 0.5;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    const z = pos.getZ(i);
    const yNorm = (y + halfH) / Math.max(0.001, h); // 0 bottom .. 1 top
    // Aerodynamic hood nose drop on the upper front third
    if (z > halfL * 0.22 && yNorm > 0.35) {
      const fz = (z - halfL * 0.22) / Math.max(0.01, halfL * 0.78);
      const fy = (yNorm - 0.35) / 0.65;
      y -= hoodSlope * fz * fz * fy;
      x *= 1 - 0.045 * fz * fz;
    }
    // Slight subtle taper near bottom rocker panels for sculpted automotive silhouette
    if (yNorm < 0.25) {
      const fb = (0.25 - yNorm) / 0.25;
      x *= 1 - 0.03 * fb;
    }
    pos.setXYZ(i, x, y, z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a smooth, tapered aerodynamic cabin greenhouse with raked windshield and sloped rear glass!
 */
function createStreamlinedCabinGeometry(
  w: number,
  h: number,
  l: number,
  radius: number,
  topScaleX = 0.84,
  frontRake = 0.24,
  rearRake = 0.22
): THREE.BufferGeometry {
  const r = Math.min(radius, w * 0.22, h * 0.38, l * 0.18);
  const geo = new RoundedBoxGeometry(w, h, l, 2, r);
  const pos = geo.attributes.position;
  const halfH = h * 0.5;
  const halfL = l * 0.5;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    const y = pos.getY(i);
    let z = pos.getZ(i);
    const yNorm = Math.max(0, Math.min(1, (y + halfH) / Math.max(0.001, h)));
    // Smooth roof tumblehome (narrowing sides towards roof)
    const widthScale = THREE.MathUtils.lerp(1.0, topScaleX, Math.pow(yNorm, 1.15));
    x *= widthScale;
    // Raked front windshield (+Z) and rear fastback/hatchback (-Z)
    if (z > 0) {
      const zFrac = z / Math.max(0.01, halfL);
      z -= frontRake * l * yNorm * zFrac;
    } else if (z < 0) {
      const zFrac = -z / Math.max(0.01, halfL);
      z += rearRake * l * yNorm * zFrac;
    }
    pos.setXYZ(i, x, y, z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

export type CharacterAppearance =
  | 'player'
  | 'mateo'
  | 'viki'
  | 'danny'
  | 'dima'
  | 'elena'
  | 'gromov'
  | 'police'
  | 'swat'
  | 'syndicate'
  | 'boss'
  | 'beach'
  | 'suit'
  | 'vendor'
  | 'clubber'
  | 'medic'
  | 'tourist'
  | 'skater'
  | 'bodyguard'
  | 'civilian';

export type IdlePose =
  | 'idle'
  | 'dance'
  | 'wave'
  | 'talk'
  | 'panic'
  | 'door_open'
  | 'hijack'
  | 'climb_in'
  | 'roll'
  | 'jump'
  | 'reload'
  | 'surrender'
  | 'tumble'
  | 'talk_emphatic'
  | 'point'
  | 'cross_arms'
  | 'phone_call'
  | 'lean_cool'
  | 'aim_standoff'
  | 'nod_agree'
  | 'hack_tablet'
  | 'celebrate'
  | 'tactical_crouch'
  | 'bike_ride'
  | 'fist_bump'
  | 'hands_on_hips'
  | 'shrug_skeptic'
  | 'salute'
  | 'laugh_warm'
  | 'inspect_map'
  | 'draw_weapon'
  | 'brace_cover'
  | 'toast_drink'
  | 'bench_sit'
  | 'gym_workout'
  | 'gym_bench'
  | 'gym_dumbbells'
  | 'gym_treadmill'
  | 'gym_boxing';

export type GymGear = 'none' | 'barbell' | 'dumbbells' | 'gloves';

export interface PetDogRig {
  root: THREE.Group;
  tail: THREE.Mesh;
  legs: THREE.Mesh[];
  animate: (dt: number, speed: number, elapsed: number) => void;
}

export interface CharacterRig {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  weaponMount: THREE.Group;
  weaponMeshes: Partial<Record<WeaponId, THREE.Group>>;
  setWeapon: (w: WeaponId) => void;
  setMask: (wearing: boolean) => void;
  setPhysique: (fat: number, muscle: number) => void;
  setGymTank?: (wearing: boolean) => void;
  setGymGear?: (gear: GymGear) => void;
  setBarbellWeightTier?: (tier: 0 | 1 | 2) => void;
  applyOutfit: (jacketHex: number, shirtHex: number, pantsHex: number) => void;
  resetOutfit: () => void;
  animate: (
    dt: number,
    speed: number,
    aiming: boolean,
    punchTimer: number,
    idlePose?: IdlePose,
    actionProgress?: number,
    recoilTimer?: number,
    comboStep?: number
  ) => void;
}

export interface VehicleHeadlightRig {
  groundMesh: THREE.Mesh;
  groundMat: THREE.MeshBasicMaterial;
  coneGroup: THREE.Group;
  coneMat: THREE.MeshBasicMaterial;
  flareGroup: THREE.Group;
  flareMat: THREE.SpriteMaterial;
  tailGround: THREE.Mesh;
  tailGroundMat: THREE.MeshBasicMaterial;
  offsetX: number;
  mountY: number;
  mountZ: number;
  isSingle: boolean;
  tintHex: number;
  baseGroundLen: number;
  baseGroundW: number;
}

export interface VehicleRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  driverDoorPivot?: THREE.Group;
  wheels: THREE.Group[];
  frontWheels: THREE.Group[];
  headlights: THREE.MeshStandardMaterial[];
  headlightBeams?: THREE.Object3D;
  headlightRig: VehicleHeadlightRig;
  brakeLights: THREE.MeshStandardMaterial[];
  paintMaterials: THREE.MeshStandardMaterial[];
  redLightMesh?: THREE.Mesh;
  blueLightMesh?: THREE.Mesh;
  underglow?: THREE.Mesh;
  bossTurret?: THREE.Group;
  bossMuzzle?: THREE.Mesh;
  motoRider?: CharacterRig;
  fireMount: THREE.Vector3;
}

// ==========================================
// PROCEDURAL SOFT HEADLIGHT & GLOW TEXTURES
// ==========================================
let cachedDualBeamTex: THREE.CanvasTexture | null | undefined;
let cachedSingleBeamTex: THREE.CanvasTexture | null | undefined;
let cachedVolConeTex: THREE.CanvasTexture | null | undefined;
let cachedLensFlareTex: THREE.CanvasTexture | null | undefined;
let cachedSoftGlowTex: THREE.CanvasTexture | null | undefined;

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function getHeadlightGroundTexture(isSingle: boolean): THREE.CanvasTexture | null {
  if (isSingle && cachedSingleBeamTex !== undefined) return cachedSingleBeamTex;
  if (!isSingle && cachedDualBeamTex !== undefined) return cachedDualBeamTex;
  if (typeof document === 'undefined') {
    if (isSingle) cachedSingleBeamTex = null;
    else cachedDualBeamTex = null;
    return null;
  }
  const W = 256;
  const H = 512;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx || typeof ctx.createImageData !== 'function') {
    if (isSingle) cachedSingleBeamTex = null;
    else cachedDualBeamTex = null;
    return null;
  }
  const img = ctx.createImageData(W, H);
  const data = img.data;

  // Note: PlaneGeometry rotated -PI/2 around X maps cy=0 (v=1) to -Z (bumper) and cy=H-1 (v=0) to +Z (far road ahead).
  for (let y = 0; y < H; y++) {
    const t = y / (H - 1); // 0 = right in front of bumper, 1 = far end of light pool
    const fadeIn = smoothstep01(0.0, 0.085, t);
    const fadeOut = smoothstep01(1.0, 0.72, t);
    const distAtten = Math.pow(1 - t, 1.38);
    const coreAtten = Math.pow(1 - t, 2.35);

    for (let x = 0; x < W; x++) {
      const u = x / (W - 1);
      const edgeMask = smoothstep01(0.0, 0.14, u) * smoothstep01(1.0, 0.86, u);

      let sum = 0;
      let coreSum = 0;
      if (isSingle) {
        const sigma = 0.055 + t * 0.25;
        const dx = (u - 0.5) / sigma;
        const g = Math.exp(-0.5 * dx * dx);
        const gc = Math.exp(-0.5 * (dx * 1.95) * (dx * 1.95));
        sum = g * 1.15;
        coreSum = gc * 0.9;
      } else {
        // Dual headlights: slightly diverging overlapping fan beams with realistic hot center merge
        const sigma = 0.048 + t * 0.22;
        const cxL = 0.365 - t * 0.075;
        const cxR = 0.635 + t * 0.075;
        const dxL = (u - cxL) / sigma;
        const dxR = (u - cxR) / sigma;
        const gL = Math.exp(-0.5 * dxL * dxL);
        const gR = Math.exp(-0.5 * dxR * dxR);
        const cL = Math.exp(-0.5 * (dxL * 1.85) * (dxL * 1.85));
        const cR = Math.exp(-0.5 * (dxR * 1.85) * (dxR * 1.85));
        // Soft natural compression where left & right cones overlap
        sum = 1 - Math.exp(-1.12 * (gL + gR));
        coreSum = 1 - Math.exp(-1.05 * (cL + cR));
      }

      const raw = (sum * distAtten * 0.82 + coreSum * coreAtten * 0.52) * fadeIn * fadeOut * edgeMask;
      const intensity = Math.max(0, Math.min(1, raw));
      const idx = (y * W + x) * 4;
      // Slightly warmer outer penumbra, crisp white-cream inner hot core
      const warmth = Math.min(1, coreSum * coreAtten * 1.2);
      data[idx] = 255;
      data[idx + 1] = Math.round(244 + warmth * 11);
      data[idx + 2] = Math.round(220 + warmth * 35);
      data[idx + 3] = Math.round(intensity * 255);
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  if (isSingle) cachedSingleBeamTex = tex;
  else cachedDualBeamTex = tex;
  return tex;
}

function getHeadlightConeTexture(): THREE.CanvasTexture | null {
  if (cachedVolConeTex !== undefined) return cachedVolConeTex;
  if (typeof document === 'undefined') {
    cachedVolConeTex = null;
    return null;
  }
  const W = 64;
  const H = 128;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx || typeof ctx.createImageData !== 'function') {
    cachedVolConeTex = null;
    return null;
  }
  const img = ctx.createImageData(W, H);
  const data = img.data;
  // Cone tip (headlight lens) is at v=1 (cy=0); open wide end is at v=0 (cy=H-1)
  for (let y = 0; y < H; y++) {
    const t = y / (H - 1);
    const fadeIn = smoothstep01(0.0, 0.08, t);
    const fadeOut = smoothstep01(1.0, 0.78, t);
    const falloff = Math.pow(1 - t, 2.15);
    const a = Math.round(Math.max(0, Math.min(1, fadeIn * fadeOut * falloff)) * 255);
    for (let x = 0; x < W; x++) {
      const idx = (y * W + x) * 4;
      data[idx] = 255;
      data[idx + 1] = 250;
      data[idx + 2] = 238;
      data[idx + 3] = a;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  cachedVolConeTex = tex;
  return tex;
}

function getHeadlightFlareTexture(): THREE.CanvasTexture | null {
  if (cachedLensFlareTex !== undefined) return cachedLensFlareTex;
  if (typeof document === 'undefined') {
    cachedLensFlareTex = null;
    return null;
  }
  const S = 128;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  if (!ctx || typeof ctx.createImageData !== 'function') {
    cachedLensFlareTex = null;
    return null;
  }
  const img = ctx.createImageData(S, S);
  const data = img.data;
  for (let y = 0; y < S; y++) {
    const ny = (y / (S - 1)) * 2 - 1;
    for (let x = 0; x < S; x++) {
      const nx = (x / (S - 1)) * 2 - 1;
      const r = Math.hypot(nx, ny);
      const circleFade = smoothstep01(1.0, 0.75, r);
      const core = Math.exp(-r * r * 14.0);
      const halo = Math.exp(-r * 3.8) * 0.52;
      // Subtle horizontal anamorphic headlight streak
      const streak = Math.exp(-Math.abs(nx) * 3.0 - Math.abs(ny) * 18.0) * 0.42;
      const val = Math.max(0, Math.min(1, (core + halo + streak) * circleFade));
      const idx = (y * S + x) * 4;
      data[idx] = 255;
      data[idx + 1] = Math.round(248 + core * 7);
      data[idx + 2] = Math.round(232 + core * 23);
      data[idx + 3] = Math.round(val * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedLensFlareTex = tex;
  return tex;
}

function getSoftGlowTexture(): THREE.CanvasTexture | null {
  if (cachedSoftGlowTex !== undefined) return cachedSoftGlowTex;
  if (typeof document === 'undefined') {
    cachedSoftGlowTex = null;
    return null;
  }
  const S = 128;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  if (!ctx || typeof ctx.createImageData !== 'function') {
    cachedSoftGlowTex = null;
    return null;
  }
  const img = ctx.createImageData(S, S);
  const data = img.data;
  for (let y = 0; y < S; y++) {
    const ny = (y / (S - 1)) * 2 - 1;
    for (let x = 0; x < S; x++) {
      const nx = (x / (S - 1)) * 2 - 1;
      const r = Math.hypot(nx, ny);
      const v = r >= 1 ? 0 : Math.pow(1 - r, 2.2);
      const idx = (y * S + x) * 4;
      data[idx] = 255;
      data[idx + 1] = 255;
      data[idx + 2] = 255;
      data[idx + 3] = Math.round(v * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedSoftGlowTex = tex;
  return tex;
}

export function applyVehicleHeadlightVisuals(
  rig: VehicleRig,
  strength: number,
  opts?: { highBeam?: boolean; fogBoost?: number; grounded?: boolean; braking?: boolean; tailActive?: boolean }
): void {
  const hr = rig.headlightRig;
  const high = Boolean(opts?.highBeam);
  const fog = opts?.fogBoost ?? 0;
  const grounded = opts?.grounded ?? true;
  const active = strength > 0.02;

  for (const hl of rig.headlights) {
    hl.emissiveIntensity = active ? 1.5 + strength * (high ? 3.2 : 2.3) : 0.35;
  }

  // 1. Soft dual-beam projection on asphalt (AdditiveBlending, zero hard rectangle edges!)
  hr.groundMesh.visible = active && grounded;
  if (hr.groundMesh.visible) {
    const lenMul = high ? 1.38 : 1.0;
    const widthMul = high ? 1.16 : 1.0;
    hr.groundMesh.scale.set(widthMul, lenMul, 1);
    hr.groundMesh.position.z = hr.mountZ + (hr.baseGroundLen * lenMul) * 0.5 - 0.35;
    hr.groundMat.opacity = Math.min(high ? 0.62 : 0.44, strength * (high ? 0.58 : 0.42));
  }

  // 2. Subtle volumetric light cones in the air directly from the lenses
  hr.coneGroup.visible = active;
  if (active) {
    const coneLenMul = high ? 1.35 : 1.0;
    const coneWideMul = high ? 1.15 : 1.0;
    hr.coneGroup.scale.set(coneWideMul, coneWideMul, coneLenMul);
    hr.coneMat.opacity = Math.min(0.24, strength * (0.075 + fog * 0.08 + (high ? 0.055 : 0)));
  }

  // 3. Soft lens glow coronas on the headlight housings
  hr.flareGroup.visible = active;
  if (active) {
    const flareScale = (hr.isSingle ? 0.78 : 0.92) * (high ? 1.32 : 1.0);
    for (const child of hr.flareGroup.children) {
      child.scale.set(flareScale * 1.25, flareScale * 0.88, 1);
    }
    hr.flareMat.opacity = Math.min(0.92, strength * (high ? 0.88 : 0.66));
  }

  // 4. Red taillight / brake-light reflection pool on the road behind the car
  const tailOn = (opts?.tailActive ?? active) || Boolean(opts?.braking);
  hr.tailGround.visible = tailOn && grounded;
  if (hr.tailGround.visible) {
    const brakeBoost = opts?.braking ? 0.24 : 0;
    hr.tailGroundMat.opacity = Math.min(0.42, (active ? strength * 0.16 : 0) + brakeBoost);
  }
}

const CIV_SHIRTS = [0xec4899, 0x06b6d4, 0xf59e0b, 0x10b981, 0x6366f1, 0xf43f5e, 0xe2e8f0, 0x8b5cf6];
const CIV_PANTS = [0x1e293b, 0x334155, 0x3f3f46, 0x1e3a5f, 0x44403c];
const SKIN_TONES = [0xf2c9a0, 0xe0ac7e, 0xc68652, 0xf6d5b8];

const SHARED_WEAPON_MATS = {
  darkMetal: new THREE.MeshStandardMaterial({ color: 0x1b212a, roughness: 0.3, metalness: 0.82 }),
  gunSteel: new THREE.MeshStandardMaterial({ color: 0x3b4656, roughness: 0.28, metalness: 0.88 }),
  polymerMat: new THREE.MeshStandardMaterial({ color: 0x14171d, roughness: 0.68, metalness: 0.2 }),
  woodMat: new THREE.MeshStandardMaterial({ color: 0x7c4521, roughness: 0.62, metalness: 0.08 }),
  brassMat: new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.25, metalness: 0.9 }),
  grenadeMat: new THREE.MeshStandardMaterial({ color: 0x365938, roughness: 0.52, metalness: 0.35 }),
  sightCyan: new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
  sightRed: new THREE.MeshBasicMaterial({ color: 0xff3b5c }),
};

function makeWeaponMeshes(): Partial<Record<WeaponId, THREE.Group>> {
  const { darkMetal, gunSteel, polymerMat, woodMat, brassMat, grenadeMat, sightCyan, sightRed } = SHARED_WEAPON_MATS;

  // === 1. ПИСТОЛЕТ «СОКОЛ-9» (Tactical 9mm Semiautomatic) ===
  const pistol = new THREE.Group();
  const pSlide = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.072, 0.3), gunSteel);
  pSlide.position.set(0, 0.055, 0.14);
  const pPort = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.028, 0.075), darkMetal);
  pPort.position.set(0, 0.07, 0.15);
  const pFrame = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.042, 0.26), polymerMat);
  pFrame.position.set(0, 0.015, 0.13);
  const pBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.08, 8), darkMetal);
  pBarrel.rotation.x = Math.PI / 2;
  pBarrel.position.set(0, 0.056, 0.31);
  const pGrip = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.155, 0.088), polymerMat);
  pGrip.position.set(0, -0.055, 0.03);
  pGrip.rotation.x = 0.22;
  const pMagBase = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.024, 0.095), gunSteel);
  pMagBase.position.set(0, -0.132, 0.012);
  pMagBase.rotation.x = 0.22;
  const pGuard = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.05, 0.08), polymerMat);
  pGuard.position.set(0, -0.022, 0.11);
  const pFrontSight = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.018, 0.02), sightCyan);
  pFrontSight.position.set(0, 0.098, 0.27);
  const pRearSight = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.016, 0.02), darkMetal);
  pRearSight.position.set(0, 0.096, 0.015);
  pistol.add(pSlide, pPort, pFrame, pBarrel, pGrip, pMagBase, pGuard, pFrontSight, pRearSight);

  // === 2. ПП «УРАГАН-М» (Compact Tactical SMG + Reflex Sight + Suppressor) ===
  const smg = new THREE.Group();
  const sRec = new THREE.Mesh(new THREE.BoxGeometry(0.084, 0.115, 0.38), darkMetal);
  sRec.position.set(0, 0.048, 0.15);
  const sRail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.02, 0.32), gunSteel);
  sRail.position.set(0, 0.11, 0.15);
  const sOpticFrame = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.052, 0.08), polymerMat);
  sOpticFrame.position.set(0, 0.142, 0.12);
  const sOpticDot = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.032, 0.084), sightRed);
  sOpticDot.position.set(0, 0.142, 0.12);
  const sShroud = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.036, 0.15, 8), gunSteel);
  sShroud.rotation.x = Math.PI / 2;
  sShroud.position.set(0, 0.056, 0.39);
  const sSuppressor = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.16, 10), polymerMat);
  sSuppressor.rotation.x = Math.PI / 2;
  sSuppressor.position.set(0, 0.056, 0.53);
  const sGrip = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.15, 0.075), polymerMat);
  sGrip.position.set(0, -0.052, 0.02);
  sGrip.rotation.x = 0.24;
  const sForegrip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.11, 8), polymerMat);
  sForegrip.position.set(0, -0.045, 0.3);
  sForegrip.rotation.x = -0.18;
  const sMag = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.24, 0.068), gunSteel);
  sMag.position.set(0, -0.1, 0.18);
  sMag.rotation.x = 0.12;
  const sStockRodL = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.22, 6), gunSteel);
  sStockRodL.rotation.x = Math.PI / 2;
  sStockRodL.position.set(-0.03, 0.052, -0.13);
  const sStockRodR = sStockRodL.clone();
  sStockRodR.position.x = 0.03;
  const sStockPad = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.12, 0.03), polymerMat);
  sStockPad.position.set(0, 0.035, -0.24);
  smg.add(
    sRec,
    sRail,
    sOpticFrame,
    sOpticDot,
    sShroud,
    sSuppressor,
    sGrip,
    sForegrip,
    sMag,
    sStockRodL,
    sStockRodR,
    sStockPad
  );

  // === 3. АВТОМАТ «АК-77» (Sculpted Assault Rifle with Curved Mag, Wood Furniture & Optic) ===
  const rifle = new THREE.Group();
  const rRec = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.11, 0.34), darkMetal);
  rRec.position.set(0, 0.048, 0.16);
  const rDustCover = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.04, 0.3, 8), gunSteel);
  rDustCover.rotation.x = Math.PI / 2;
  rDustCover.position.set(0, 0.095, 0.15);
  const rHandguard = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.088, 0.26), woodMat);
  rHandguard.position.set(0, 0.045, 0.45);
  const rGasTube = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.25, 8), darkMetal);
  rGasTube.rotation.x = Math.PI / 2;
  rGasTube.position.set(0, 0.092, 0.45);
  const rBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.34, 8), darkMetal);
  rBarrel.rotation.x = Math.PI / 2;
  rBarrel.position.set(0, 0.056, 0.69);
  const rMuzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.022, 0.07, 8), gunSteel);
  rMuzzle.rotation.x = Math.PI / 2;
  rMuzzle.position.set(0, 0.056, 0.87);
  const rFrontPost = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.068, 0.028), darkMetal);
  rFrontPost.position.set(0, 0.096, 0.79);
  const rScope = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.026, 0.14, 8), polymerMat);
  rScope.rotation.x = Math.PI / 2;
  rScope.position.set(0, 0.142, 0.16);
  const rScopeLens = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.144, 8), sightCyan);
  rScopeLens.rotation.x = Math.PI / 2;
  rScopeLens.position.set(0, 0.142, 0.16);
  const rStock = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.125, 0.28), woodMat);
  rStock.position.set(0, 0.025, -0.14);
  rStock.rotation.x = -0.08;
  const rButt = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.135, 0.03), polymerMat);
  rButt.position.set(0, 0.014, -0.28);
  const rGrip = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.145, 0.074), woodMat);
  rGrip.position.set(0, -0.055, 0.04);
  rGrip.rotation.x = 0.28;
  // Iconic 2-segment curved banana magazine
  const rMagTop = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.15, 0.088), darkMetal);
  rMagTop.position.set(0, -0.065, 0.28);
  rMagTop.rotation.x = 0.18;
  const rMagBot = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.15, 0.082), darkMetal);
  rMagBot.position.set(0, -0.19, 0.335);
  rMagBot.rotation.x = 0.45;
  rifle.add(
    rRec,
    rDustCover,
    rHandguard,
    rGasTube,
    rBarrel,
    rMuzzle,
    rFrontPost,
    rScope,
    rScopeLens,
    rStock,
    rButt,
    rGrip,
    rMagTop,
    rMagBot
  );

  // === 4. ГРАНАТА «РГД-7» (Sculpted Fragmentation Grenade with Ribs, Lever & Brass Ring) ===
  const grenade = new THREE.Group();
  const gSphere = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 10), grenadeMat);
  gSphere.scale.set(0.92, 1.15, 0.92);
  gSphere.position.set(0, 0, 0.08);
  for (const ry of [-0.045, 0, 0.045]) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.011, 6, 12), darkMetal);
    rib.rotation.x = Math.PI / 2;
    rib.position.set(0, ry, 0.08);
    grenade.add(rib);
  }
  const gNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.044, 0.06, 8), gunSteel);
  gNeck.position.set(0, 0.125, 0.08);
  const gSpoon = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.14, 0.022), darkMetal);
  gSpoon.position.set(0.082, 0.065, 0.08);
  gSpoon.rotation.z = -0.22;
  const gPinRing = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.008, 6, 12), brassMat);
  gPinRing.position.set(-0.048, 0.132, 0.08);
  grenade.add(gSphere, gNeck, gSpoon, gPinRing);

  return { pistol, smg, rifle, grenade };
}

// ============================================================================
// SCULPTED PROCEDURAL CHARACTER ASSETS (TEXTURES & ANATOMICAL GEOMETRY)
// ============================================================================

interface CharTexturePack {
  fabricMap: THREE.CanvasTexture;
  fabricBump: THREE.CanvasTexture;
  denimMap: THREE.CanvasTexture;
  denimBump: THREE.CanvasTexture;
}

let _charTexPack: CharTexturePack | null = null;
const _faceTexCache = new Map<string, THREE.CanvasTexture>();

function getCharTexturePack(): CharTexturePack | null {
  if (_charTexPack) return _charTexPack;
  if (typeof document === 'undefined') return null;

  const makeTex = (size: number, draw: (ctx: CanvasRenderingContext2D, s: number) => void, isColor = true) => {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    if (ctx) draw(ctx, size);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 3);
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  // Subtle neutral-bright leather / tailored wool weave (multiplies cleanly with any outfit hex!)
  const fabricMap = makeTex(128, (ctx, s) => {
    ctx.fillStyle = '#f5f5f7';
    ctx.fillRect(0, 0, s, s);
    let rng = 1337;
    const rand = () => {
      rng = (rng * 16807) % 2147483647;
      return (rng - 1) / 2147483646;
    };
    for (let y = 0; y < s; y += 2) {
      for (let x = 0; x < s; x += 2) {
        const v = Math.floor(236 + rand() * 19);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 2, 2);
      }
    }
    ctx.strokeStyle = 'rgba(0,0,0,0.035)';
    ctx.lineWidth = 1;
    for (let i = 0; i < s; i += 8) {
      ctx.beginPath();
      ctx.moveTo(0, i + 0.5);
      ctx.lineTo(s, i + 0.5);
      ctx.stroke();
    }
  });

  const fabricBump = makeTex(
    128,
    (ctx, s) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, s, s);
      let rng = 7919;
      const rand = () => {
        rng = (rng * 16807) % 2147483647;
        return (rng - 1) / 2147483646;
      };
      for (let y = 0; y < s; y += 2) {
        for (let x = 0; x < s; x += 2) {
          const v = Math.floor(110 + rand() * 44);
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.fillRect(x, y, 2, 2);
        }
      }
    },
    false
  );

  // Subtle diagonal denim / tailored twill weave
  const denimMap = makeTex(128, (ctx, s) => {
    ctx.fillStyle = '#f2f3f6';
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = 'rgba(0,0,0,0.055)';
    ctx.lineWidth = 1.4;
    for (let i = -s; i < s * 2; i += 4) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + s, s);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    for (let i = -s; i < s * 2; i += 4) {
      ctx.beginPath();
      ctx.moveTo(i + 2, 0);
      ctx.lineTo(i + s + 2, s);
      ctx.stroke();
    }
  });

  const denimBump = makeTex(
    128,
    (ctx, s) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = '#9c9c9c';
      ctx.lineWidth = 1.5;
      for (let i = -s; i < s * 2; i += 4) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + s, s);
        ctx.stroke();
      }
    },
    false
  );

  _charTexPack = { fabricMap, fabricBump, denimMap, denimBump };
  return _charTexPack;
}

function getHeroFaceTexture(
  skinHex: number,
  opts: { isFemale: boolean; stubble?: boolean; warmBlush?: boolean }
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const key = `${skinHex.toString(16)}|${opts.isFemale ? 1 : 0}|${opts.stubble ? 1 : 0}|${opts.warmBlush ? 1 : 0}`;
  const cached = _faceTexCache.get(key);
  if (cached) return cached;

  const W = 256;
  const H = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  // Extract exact sRGB bytes directly (avoid THREE.Color linear conversion double-darkening!)
  const r = (skinHex >> 16) & 255;
  const g = (skinHex >> 8) & 255;
  const b = skinHex & 255;

  ctx.fillStyle = `rgb(${r},${g},${b})`;
  ctx.fillRect(0, 0, W, H);

  // SphereGeometry maps +Z (front center of face) to u = 0.25 -> cx = 64!
  const cx = 64;

  // Soft warm forehead / nose-bridge highlight
  const hl = ctx.createRadialGradient(cx, 100, 3, cx, 114, 42);
  hl.addColorStop(0, 'rgba(255,248,240,0.14)');
  hl.addColorStop(1, 'rgba(255,248,240,0)');
  ctx.fillStyle = hl;
  ctx.fillRect(0, 50, 140, 140);

  // Subtle healthy rosy cheek warmth
  const blushAlpha = opts.isFemale ? 0.18 : opts.warmBlush ? 0.09 : 0.06;
  for (const bx of [cx - 21, cx + 21]) {
    const bg = ctx.createRadialGradient(bx, 136, 2, bx, 136, 16);
    bg.addColorStop(0, `rgba(228,118,128,${blushAlpha})`);
    bg.addColorStop(1, 'rgba(228,118,128,0)');
    ctx.fillStyle = bg;
    ctx.fillRect(bx - 18, 118, 36, 36);
  }

  // Soft orbital eye-socket ambient shadow so 3D eyes nestle naturally
  for (const ex of [cx - 13, cx + 13]) {
    const eg = ctx.createRadialGradient(ex, 117, 2, ex, 117, 11);
    eg.addColorStop(0, opts.isFemale ? 'rgba(98,64,78,0.14)' : 'rgba(85,54,40,0.11)');
    eg.addColorStop(1, 'rgba(85,54,40,0)');
    ctx.fillStyle = eg;
    ctx.fillRect(ex - 13, 104, 26, 26);
  }

  // Subtle nose-wing & under-nose soft contour shadow (adds sculpted realism without harsh 3D seams!)
  const noseShade = ctx.createRadialGradient(cx, 146, 1, cx, 146, 9);
  noseShade.addColorStop(0, 'rgba(92,52,38,0.22)');
  noseShade.addColorStop(1, 'rgba(92,52,38,0)');
  ctx.fillStyle = noseShade;
  ctx.fillRect(cx - 10, 136, 20, 18);

  // Gentle under-chin sculpted depth shading
  const chinShade = ctx.createLinearGradient(0, 204, 0, 252);
  chinShade.addColorStop(0, 'rgba(72,42,30,0)');
  chinShade.addColorStop(1, 'rgba(58,34,24,0.18)');
  ctx.fillStyle = chinShade;
  ctx.fillRect(0, 204, W, 52);

  // Subtle handsome designer 5-o'clock stubble (Mateo / Dima — soft & natural, never a dark patch!)
  if (opts.stubble) {
    const sg = ctx.createRadialGradient(cx, 186, 6, cx, 184, 34);
    sg.addColorStop(0, 'rgba(42,30,24,0.22)');
    sg.addColorStop(0.7, 'rgba(46,34,26,0.15)');
    sg.addColorStop(1, 'rgba(46,34,26,0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.ellipse(cx, 186, 30, 25, 0, 0, Math.PI * 2);
    ctx.fill();

    // Fine organic stubble grain along lower jaw & chin
    let rng = 4211;
    const rand = () => {
      rng = (rng * 16807) % 2147483647;
      return (rng - 1) / 2147483646;
    };
    ctx.fillStyle = 'rgba(32,22,18,0.22)';
    for (let i = 0; i < 360; i++) {
      const a = rand() * Math.PI * 2;
      const rad = Math.sqrt(rand());
      const px = cx + Math.cos(a) * rad * 26;
      const py = 184 + Math.sin(a) * rad * 22;
      if (py < 156) continue;
      if (Math.abs(px - cx) < 10.5 && Math.abs(py - 165) < 6.0) continue;
      ctx.fillRect(px, py, 1.2, 1.2);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  _faceTexCache.set(key, tex);
  return tex;
}

interface LoftRing {
  y: number;
  rx: number;
  rz: number;
  zOff?: number;
  xOff?: number;
  chestBoost?: number;
  shoulderSquare?: number;
  backPinch?: number;
}

function evalLoftRingPoint(ring: LoftRing, angle: number, outOffset = 0): [number, number, number] {
  const sinA = Math.sin(angle); // +1 = +X (char left), -1 = -X (char right)
  const cosA = Math.cos(angle); // +1 = +Z (front), -1 = -Z (back)
  let rx = ring.rx + outOffset;
  let rz = ring.rz + outOffset;

  // Subtle shoulder squaring on upper chest (gentle superellipse blend)
  if (ring.shoulderSquare && ring.shoulderSquare > 0) {
    const diag = Math.abs(sinA * cosA) * 2;
    const sq = 1 + ring.shoulderSquare * diag * diag;
    rx *= sq;
    rz *= 1 + ring.shoulderSquare * 0.45 * diag * diag;
  }

  let x = sinA * rx + (ring.xOff ?? 0);
  let z = cosA * rz + (ring.zOff ?? 0);

  // Natural twin chest/pectoral fullness on front (+Z) & subtle spinal contour on back (-Z)
  if (ring.chestBoost && cosA > 0) {
    const chestWave = Math.pow(cosA, 1.6) * (0.65 + 0.35 * Math.sin(Math.min(Math.PI, Math.abs(sinA) * Math.PI * 1.35)));
    z += ring.chestBoost * chestWave;
  }
  if (ring.backPinch && cosA < -0.25) {
    const centerBack = Math.pow(Math.max(0, -cosA - 0.25) / 0.75, 2) * Math.max(0, 1 - Math.abs(sinA) * 2.2);
    z += ring.backPinch * centerBack;
  }

  return [x, ring.y, z];
}

function createLoftedGeo(
  rings: LoftRing[],
  radSeg: number,
  closeBottom = true,
  closeTop = true,
  outOffset = 0
): THREE.BufferGeometry {
  const numRings = rings.length;
  const cols = radSeg + 1;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const yMin = rings[0].y;
  const ySpan = Math.max(0.001, rings[numRings - 1].y - yMin);

  for (let r = 0; r < numRings; r++) {
    const ring = rings[r];
    const v = (ring.y - yMin) / ySpan;
    for (let c = 0; c <= radSeg; c++) {
      const u = c / radSeg;
      const a = u * Math.PI * 2;
      const [x, y, z] = evalLoftRingPoint(ring, a, outOffset);
      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }

  for (let r = 0; r < numRings - 1; r++) {
    for (let c = 0; c < radSeg; c++) {
      const p00 = r * cols + c;
      const p01 = p00 + 1;
      const p10 = (r + 1) * cols + c;
      const p11 = p10 + 1;
      indices.push(p00, p01, p11, p00, p11, p10);
    }
  }

  if (closeBottom) {
    const bRing = rings[0];
    const centerIdx = positions.length / 3;
    positions.push(bRing.xOff ?? 0, bRing.y, bRing.zOff ?? 0);
    uvs.push(0.5, 0);
    for (let c = 0; c < radSeg; c++) {
      indices.push(centerIdx, c + 1, c);
    }
  }

  if (closeTop) {
    const tRing = rings[numRings - 1];
    const topStart = (numRings - 1) * cols;
    const centerIdx = positions.length / 3;
    positions.push(tRing.xOff ?? 0, tRing.y, tRing.zOff ?? 0);
    uvs.push(0.5, 1);
    for (let c = 0; c < radSeg; c++) {
      indices.push(centerIdx, topStart + c, topStart + c + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // Weld UV seam normals across column c=0 and c=radSeg so there is ZERO vertical front crease!
  const norm = geo.attributes.normal;
  if (norm) {
    for (let r = 0; r < numRings; r++) {
      const i0 = r * cols;
      const i1 = r * cols + radSeg;
      let nx = norm.getX(i0) + norm.getX(i1);
      let ny = norm.getY(i0) + norm.getY(i1);
      let nz = norm.getZ(i0) + norm.getZ(i1);
      const len = Math.hypot(nx, ny, nz);
      if (len > 1e-6) {
        nx /= len;
        ny /= len;
        nz /= len;
        norm.setXYZ(i0, nx, ny, nz);
        norm.setXYZ(i1, nx, ny, nz);
      }
    }
    norm.needsUpdate = true;
  }
  return geo;
}

/**
 * Creates a smooth surface-conforming 3D cloth panel hugging the torso loft (for open shirts, lapels, yokes, trims!).
 */
function createTorsoPatchGeo(
  rings: LoftRing[],
  yStart: number,
  yEnd: number,
  angleRangeFn: (t: number) => [number, number],
  outOffset: number,
  vSteps = 8,
  uSteps = 8
): THREE.BufferGeometry {
  const sampleRing = (y: number): LoftRing => {
    if (y <= rings[0].y) return rings[0];
    const last = rings[rings.length - 1];
    if (y >= last.y) return last;
    for (let i = 0; i < rings.length - 1; i++) {
      const a = rings[i];
      const b = rings[i + 1];
      if (y >= a.y && y <= b.y) {
        const f = (y - a.y) / Math.max(0.0001, b.y - a.y);
        return {
          y,
          rx: a.rx + (b.rx - a.rx) * f,
          rz: a.rz + (b.rz - a.rz) * f,
          zOff: (a.zOff ?? 0) + ((b.zOff ?? 0) - (a.zOff ?? 0)) * f,
          xOff: (a.xOff ?? 0) + ((b.xOff ?? 0) - (a.xOff ?? 0)) * f,
          chestBoost: (a.chestBoost ?? 0) + ((b.chestBoost ?? 0) - (a.chestBoost ?? 0)) * f,
          shoulderSquare: (a.shoulderSquare ?? 0) + ((b.shoulderSquare ?? 0) - (a.shoulderSquare ?? 0)) * f,
          backPinch: (a.backPinch ?? 0) + ((b.backPinch ?? 0) - (a.backPinch ?? 0)) * f,
        };
      }
    }
    return last;
  };

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const cols = uSteps + 1;

  for (let r = 0; r <= vSteps; r++) {
    const t = r / vSteps;
    const y = yStart + (yEnd - yStart) * t;
    const ring = sampleRing(y);
    const [a0, a1] = angleRangeFn(t);
    for (let c = 0; c <= uSteps; c++) {
      const u = c / uSteps;
      const a = a0 + (a1 - a0) * u;
      const [x, py, z] = evalLoftRingPoint(ring, a, outOffset);
      positions.push(x, py, z);
      uvs.push(u, t);
    }
  }

  for (let r = 0; r < vSteps; r++) {
    for (let c = 0; c < uSteps; c++) {
      const p00 = r * cols + c;
      const p01 = p00 + 1;
      const p10 = (r + 1) * cols + c;
      const p11 = p10 + 1;
      indices.push(p00, p01, p11, p00, p11, p10);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

interface AnatomicalMorphTarget {
  geo: THREE.BufferGeometry;
  leanPos: Float32Array;
  buffPos: Float32Array;
  leanNorm: Float32Array;
  buffNorm: Float32Array;
}

function gauss(x: number, center: number, width: number): number {
  const d = (x - center) / width;
  return Math.exp(-d * d);
}

/**
 * Seamless anatomical vertex displacement for muscular torso (V-taper, square athletic pecs,
 * traps flowing cleanly into neck, broad V-lats with spine furrow, subtle lean ab definition — ZERO attached spheres!).
 */
function displaceTorsoMuscle(
  x: number,
  y: number,
  z: number,
  isFemale: boolean,
  absStrength = 1.0
): [number, number, number] {
  const k = isFemale ? 0.36 : 1.0;

  // 1. Athletic V-taper width & chest-cavity depth expansion (waist stays tight & lean!)
  const vBand = smoothstep01(0.95, 1.32, y) * smoothstep01(1.445, 1.385, y);
  const sideBroad = (0.21 * vBand + 0.045 * smoothstep01(0.84, 1.05, y)) * k;
  const depthBroad = (0.14 * vBand + 0.03 * smoothstep01(0.85, 1.15, y)) * k;

  let nx = x * (1 + sideBroad);
  let ny = y;
  let nz = z * (1 + depthBroad);

  // 2. Smooth natural Trapezius slope flowing seamlessly from neck to broad shoulders!
  const trapY = gauss(y, 1.405, 0.048);
  const trapX = smoothstep01(0.045, 0.11, Math.abs(x)) * smoothstep01(0.21, 0.125, Math.abs(x));
  ny += 0.022 * trapY * trapX * k;
  nz -= 0.009 * trapY * trapX * (z < 0.02 ? 1 : 0.35) * k;

  // 3. Broad, crisp athletic Pectorals (broad masculine shelf, NOT round balloons!)
  if (z > 0.025 && !isFemale) {
    const frontMask = smoothstep01(0.025, 0.075, z);
    const pecY = smoothstep01(1.165, 1.21, y) * smoothstep01(1.365, 1.275, y);
    const ax = Math.abs(x);
    const pecLat = smoothstep01(0.008, 0.045, ax) * smoothstep01(0.205, 0.125, ax);
    const sternumCleft = gauss(ax, 0, 0.016) * pecY * frontMask;
    nz += (0.024 * pecY * pecLat - 0.0055 * sternumCleft) * frontMask;
  } else if (z > 0.025 && isFemale) {
    const frontMask = smoothstep01(0.03, 0.08, z);
    const toneY = gauss(y, 1.24, 0.075);
    nz += 0.007 * toneY * frontMask;
  }

  // 4. Broad V-Back: Latissimus wings + smooth shoulder-blade fullness + crisp central spine furrow!
  if (z < -0.02) {
    const backMask = smoothstep01(-0.02, -0.065, z);
    const latY = smoothstep01(1.02, 1.24, y) * smoothstep01(1.40, 1.30, y);
    const ax = Math.abs(x);
    const latWing = smoothstep01(0.035, 0.11, ax) * smoothstep01(0.23, 0.14, ax);
    const spineFurrow = gauss(ax, 0, 0.026) * smoothstep01(0.95, 1.15, y) * smoothstep01(1.40, 1.28, y);
    nz -= (0.021 * latY * latWing - 0.0075 * spineFurrow) * backMask * k;
    nx += Math.sign(x) * 0.016 * latY * latWing * backMask * k;
  }

  // 5. Subtle anatomical 6-pack abs & obliques relief baked seamlessly into the smooth abdomen surface!
  if (z > 0.055 && absStrength > 0.01) {
    const abMask = smoothstep01(0.055, 0.09, z) * smoothstep01(0.91, 0.96, y) * smoothstep01(1.175, 1.135, y);
    const ax = Math.abs(x);
    const rectus = smoothstep01(0.006, 0.024, ax) * smoothstep01(0.092, 0.056, ax);
    const abBands = 0.55 + 0.45 * Math.cos(((y - 1.055) / 0.058) * Math.PI * 2);
    const lineaAlba = gauss(ax, 0, 0.012);
    const relief = (0.0052 * rectus * abBands - 0.0028 * lineaAlba) * abMask * absStrength * (isFemale ? 0.5 : 1.0);
    nz += relief;
  }

  return [nx, ny, nz];
}

/**
 * Seamless anatomical vertex displacement for upper arm (3-head deltoid cap, biceps brachii peak, triceps horseshoe!).
 */
function displaceUpperArmMuscle(
  x: number,
  y: number,
  z: number,
  side: -1 | 1,
  isFemale: boolean
): [number, number, number] {
  const k = isFemale ? 0.42 : 1.0;
  const outDir = x * side;

  const deltY = gauss(y, -0.022, 0.068);
  const deltOut = 1 + 0.44 * deltY * k;
  const deltDepth = 1 + 0.38 * deltY * k;

  const bicepY = gauss(y, -0.145, 0.064);
  const frontW = smoothstep01(-0.01, 0.032, z);

  const tricepY = gauss(y, -0.132, 0.072);
  const backW = smoothstep01(0.01, -0.028, z);

  const elbowKeep = 0.35 + 0.65 * smoothstep01(-0.268, -0.19, y);

  let nx = x * (deltOut + 0.24 * Math.max(bicepY, tricepY) * elbowKeep * k);
  let nz = z * (deltDepth + 0.2 * Math.max(bicepY, tricepY) * elbowKeep * k);
  nx += side * 0.013 * deltY * smoothstep01(-0.02, 0.025, outDir) * k;
  nz += 0.021 * bicepY * frontW * elbowKeep * k;
  nz -= 0.019 * tricepY * backW * elbowKeep * k;
  const ny = y + 0.008 * gauss(y, 0.02, 0.035) * k;

  return [nx, ny, nz];
}

/**
 * Seamless anatomical vertex displacement for athletic forearm (muscular upper brachioradialis tapering to lean wrist!).
 */
function displaceForearmMuscle(
  x: number,
  y: number,
  z: number,
  side: -1 | 1,
  isFemale: boolean
): [number, number, number] {
  const k = isFemale ? 0.38 : 1.0;
  // Blend smoothly from elbow joint (y=0) into brachioradialis peak (-0.078) and taper cleanly toward wrist (-0.23)
  const upperFore = (0.38 * gauss(y, 0.0, 0.045) + gauss(y, -0.078, 0.075)) * smoothstep01(-0.228, -0.13, y);
  const nx = x * (1 + 0.32 * upperFore * k) + side * 0.004 * upperFore * k;
  const nz = z * (1 + 0.3 * upperFore * k) + 0.0055 * upperFore * smoothstep01(0, 0.025, z) * k;
  return [nx, y, nz];
}

/**
 * Seamless anatomical vertex displacement for athletic thigh (quadriceps sweep + hamstring fullness!).
 */
function displaceThighMuscle(
  x: number,
  y: number,
  z: number,
  side: -1 | 1,
  isFemale: boolean
): [number, number, number] {
  const k = isFemale ? 0.42 : 1.0;
  const quadY = gauss(y, -0.175, 0.125) * smoothstep01(-0.37, -0.28, y);
  const frontW = smoothstep01(-0.02, 0.04, z);
  const nx = x * (1 + 0.22 * quadY * k) + side * 0.008 * quadY * k;
  const nz = z * (1 + 0.18 * quadY * k) + 0.012 * quadY * frontW * k;
  return [nx, y, nz];
}

/**
 * Seamless anatomical vertex displacement for athletic calf (gastrocnemius sweep tapering cleanly to ankle!).
 */
function displaceCalfMuscle(
  x: number,
  y: number,
  z: number,
  isFemale: boolean
): [number, number, number] {
  const k = isFemale ? 0.45 : 1.0;
  const calfY = gauss(y, -0.13, 0.078) * smoothstep01(-0.32, -0.21, y);
  const backW = smoothstep01(0.01, -0.03, z);
  const nx = x * (1 + 0.2 * calfY * k);
  const nz = z * (1 + 0.18 * calfY * k) - 0.013 * calfY * backW * k;
  return [nx, y, nz];
}

function createAnatomicalMorphTarget(
  geo: THREE.BufferGeometry,
  displaceFn: (x: number, y: number, z: number) => [number, number, number],
  seamRadSeg = 0,
  seamNumRings = 0
): AnatomicalMorphTarget {
  const posAttr = geo.attributes.position as THREE.BufferAttribute;
  const normAttr = geo.attributes.normal as THREE.BufferAttribute;
  const leanPos = new Float32Array(posAttr.array);
  const leanNorm = new Float32Array(normAttr.array);

  for (let i = 0; i < posAttr.count; i++) {
    const [nx, ny, nz] = displaceFn(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i));
    posAttr.setXYZ(i, nx, ny, nz);
  }
  geo.computeVertexNormals();
  if (seamRadSeg > 0 && seamNumRings > 0) {
    const cols = seamRadSeg + 1;
    const n = geo.attributes.normal;
    for (let r = 0; r < seamNumRings; r++) {
      const i0 = r * cols;
      const i1 = r * cols + seamRadSeg;
      if (i1 < n.count) {
        let nx = n.getX(i0) + n.getX(i1);
        let ny = n.getY(i0) + n.getY(i1);
        let nz = n.getZ(i0) + n.getZ(i1);
        const len = Math.hypot(nx, ny, nz);
        if (len > 1e-6) {
          nx /= len;
          ny /= len;
          nz /= len;
          n.setXYZ(i0, nx, ny, nz);
          n.setXYZ(i1, nx, ny, nz);
        }
      }
    }
  }
  const buffPos = new Float32Array(posAttr.array);
  const buffNorm = new Float32Array(normAttr.array);

  (posAttr.array as Float32Array).set(leanPos);
  (normAttr.array as Float32Array).set(leanNorm);
  posAttr.needsUpdate = true;
  normAttr.needsUpdate = true;

  return { geo, leanPos, buffPos, leanNorm, buffNorm };
}

function applyAnatomicalMorph(target: AnatomicalMorphTarget, t: number): void {
  const k = Math.max(0, Math.min(1.28, t));
  const posArr = target.geo.attributes.position.array as Float32Array;
  const normArr = target.geo.attributes.normal.array as Float32Array;
  const { leanPos, buffPos, leanNorm, buffNorm } = target;
  for (let i = 0; i < posArr.length; i++) {
    posArr[i] = leanPos[i] + (buffPos[i] - leanPos[i]) * k;
    normArr[i] = leanNorm[i] + (buffNorm[i] - leanNorm[i]) * k;
  }
  for (let i = 0; i < normArr.length; i += 3) {
    const len = Math.hypot(normArr[i], normArr[i + 1], normArr[i + 2]);
    if (len > 1e-6) {
      normArr[i] /= len;
      normArr[i + 1] /= len;
      normArr[i + 2] /= len;
    }
  }
  target.geo.attributes.position.needsUpdate = true;
  target.geo.attributes.normal.needsUpdate = true;
}

function subdivideLoftRings(rings: LoftRing[], factor: number): LoftRing[] {
  if (factor <= 1) return rings;
  const out: LoftRing[] = [];
  for (let i = 0; i < rings.length - 1; i++) {
    const a = rings[i];
    const b = rings[i + 1];
    for (let s = 0; s < factor; s++) {
      const f = s / factor;
      out.push({
        y: a.y + (b.y - a.y) * f,
        rx: a.rx + (b.rx - a.rx) * f,
        rz: a.rz + (b.rz - a.rz) * f,
        xOff: (a.xOff ?? 0) + ((b.xOff ?? 0) - (a.xOff ?? 0)) * f,
        zOff: (a.zOff ?? 0) + ((b.zOff ?? 0) - (a.zOff ?? 0)) * f,
        chestBoost: (a.chestBoost ?? 0) + ((b.chestBoost ?? 0) - (a.chestBoost ?? 0)) * f,
        shoulderSquare: (a.shoulderSquare ?? 0) + ((b.shoulderSquare ?? 0) - (a.shoulderSquare ?? 0)) * f,
        backPinch: (a.backPinch ?? 0) + ((b.backPinch ?? 0) - (a.backPinch ?? 0)) * f,
      });
    }
  }
  out.push(rings[rings.length - 1]);
  return out;
}

/**
 * Anatomically sculpted organic human head (graceful oval jawline, cheekbones, orbital eye sockets, brow & occiput!).
 */
function createSculptedHeadGeo(isFemale: boolean, highDetail: boolean): THREE.BufferGeometry {
  const wSeg = highDetail ? 24 : 12;
  const hSeg = highDetail ? 18 : 9;
  const geo = new THREE.SphereGeometry(1, wSeg, hSeg);
  const pos = geo.attributes.position;

  const rx = isFemale ? 0.095 : 0.103;
  const ry = isFemale ? 0.123 : 0.13;
  const rz = isFemale ? 0.107 : 0.114;

  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i);
    const ny = pos.getY(i);
    const nz = pos.getZ(i);

    let x = nx * rx;
    let y = ny * ry;
    let z = nz * rz;

    // 1. Fuller natural back-of-skull (occiput)
    if (nz < -0.15 && ny > -0.25) {
      const backMask = Math.max(0, -nz - 0.15) * Math.max(0, 1 - Math.abs(ny - 0.25) * 1.4);
      z -= 0.008 * backMask;
    }

    // 2. Refined organic jawline & chin taper (NO cylinder bucket seam!)
    if (ny < 0.06) {
      const t = Math.min(1, (0.06 - ny) / 1.06);
      let jawTaper = isFemale ? 1 - (0.37 * t * t + 0.08 * t) : 1 - 0.27 * t * t;
      if (!isFemale) {
        // Subtle masculine gonial jaw angle
        const jawAngle = Math.exp(-Math.pow((ny + 0.44) / 0.22, 2)) * Math.abs(nx);
        jawTaper += 0.048 * jawAngle;
      }
      x *= jawTaper;

      // Sculpted forward chin prominence
      if (nz > 0.2 && ny < -0.38 && ny > -0.92) {
        const chinMask = Math.exp(-Math.pow((ny + 0.72) / 0.2, 2)) * Math.pow(nz, 1.5);
        z += (isFemale ? 0.0065 : 0.011) * chinMask;
      }

      // Soften bottom of skull where neck joins cleanly
      if (ny < -0.78) {
        const bot = (Math.abs(ny) - 0.78) / 0.22;
        y += 0.006 * bot;
      }
    }

    // 3. Subtle attractive cheekbones
    if (nz > 0.2) {
      const cheekMask =
        Math.exp(-Math.pow((ny + 0.04) / 0.2, 2)) *
        Math.exp(-Math.pow((Math.abs(nx) - 0.62) / 0.28, 2)) *
        Math.pow(nz, 0.7);
      x += Math.sign(nx) * (isFemale ? 0.006 : 0.0045) * cheekMask;
      z += 0.0045 * cheekMask;
    }

    // 4. Gentle eye-socket recession, sculpted nose bridge & brow ridge (front face)
    if (nz > 0.5) {
      const eyeSocketL = Math.exp(-Math.pow((nx - 0.34) / 0.21, 2) - Math.pow((ny - 0.12) / 0.16, 2));
      const eyeSocketR = Math.exp(-Math.pow((nx + 0.34) / 0.21, 2) - Math.pow((ny - 0.12) / 0.16, 2));
      z -= 0.0085 * (eyeSocketL + eyeSocketR) * nz;

      const browMask =
        Math.exp(-Math.pow((ny - 0.31) / 0.1, 2)) * Math.max(0, 1 - Math.abs(nx) * 1.45) * Math.pow(nz, 1.2);
      z += (isFemale ? 0.0025 : 0.0055) * browMask;

      // Seamless sculpted nose bridge, rounded tip & delicate nostril wings directly integrated into head geometry!
      const noseProfile =
        ny < 0.24 && ny > -0.22
          ? Math.exp(-Math.pow(nx / (isFemale ? 0.11 : 0.128), 2)) *
            Math.max(0, 1 - Math.abs(ny + 0.04) / 0.24) *
            Math.pow(nz, 2)
          : 0;
      const noseTipBoost =
        Math.exp(-Math.pow(nx / (isFemale ? 0.135 : 0.155), 2)) *
        Math.exp(-Math.pow((ny + 0.145) / 0.085, 2)) *
        Math.pow(nz, 2);
      z += (isFemale ? 0.013 : 0.016) * noseProfile + (isFemale ? 0.014 : 0.017) * noseTipBoost;
    }

    pos.setXYZ(i, x, y, z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Anatomically tailored hair skull-cap: high natural forehead hairline (NEVER covers eyes!),
 * clean temple contour, and lower sculpted nape at the back of the head!
 */
function createAnatomicalHairCapGeo(isFemale: boolean, highDetail: boolean, volumeScale = 1.0): THREE.BufferGeometry {
  const wSeg = highDetail ? 24 : 12;
  const hSeg = highDetail ? 14 : 8;
  const rawTheta = Math.PI * 0.74;
  const geo = new THREE.SphereGeometry(1, wSeg, hSeg, 0, Math.PI * 2, 0, rawTheta);
  const pos = geo.attributes.position;

  const rx = isFemale ? 0.095 : 0.103;
  const ry = isFemale ? 0.123 : 0.13;
  const rz = isFemale ? 0.107 : 0.114;

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const uy = pos.getY(i);
    const uz = pos.getZ(i);
    const theta0 = Math.acos(Math.max(-1, Math.min(1, uy)));
    const frac = theta0 / rawTheta; // 0 = crown top, 1 = hairline boundary
    const phi = Math.atan2(uz, -ux); // PI/2 = +Z (forehead), -PI/2 = -Z (nape)
    const front = Math.sin(phi); // +1 = dead center forehead, 0 = temples, -1 = back nape
    const side = Math.abs(Math.cos(phi));

    // Anatomical hairline boundary thetaMax(phi):
    // Forehead stays high (~60 deg -> well above eyebrows!), temples hug above ears (~88 deg), nape wraps low (~128 deg)!
    let thetaMax: number;
    if (front >= 0) {
      // Smoothly transition from forehead (0.335*PI) to temples (0.49*PI) with gentle natural curve
      const fCurve = Math.pow(front, 1.35);
      thetaMax = THREE.MathUtils.lerp(Math.PI * (isFemale ? 0.52 : 0.49), Math.PI * (isFemale ? 0.34 : 0.33), fCurve);
      // Tiny flattering sideburn dip right in front of ears
      const templePeak = Math.exp(-Math.pow((front - 0.38) / 0.22, 2));
      thetaMax += (isFemale ? 0.025 : 0.04) * Math.PI * templePeak;
    } else {
      const bCurve = Math.pow(-front, 0.85);
      thetaMax = THREE.MathUtils.lerp(Math.PI * (isFemale ? 0.52 : 0.49), Math.PI * (isFemale ? 0.72 : 0.69), bCurve);
    }

    const theta = frac * thetaMax;
    const st = Math.sin(theta);
    const ct = Math.cos(theta);
    const nx = -Math.cos(phi) * st;
    const ny = ct;
    const nz = Math.sin(phi) * st;

    // Hair thickness tapers gracefully to scalp at hairline boundary (zero thick helmet edge!)
    const edgeFade = Math.sin(Math.min(1, frac * 1.15) * Math.PI * 0.5) * (1 - 0.72 * Math.pow(frac, 4));
    const lift = (0.007 + 0.011 * edgeFade * volumeScale) * (1 + 0.25 * Math.max(0, ny));
    // Subtle organic hair-strand flow grooves
    const groove = 0.0016 * Math.sin(phi * 16 + frac * 3.5) * (1 - Math.pow(frac, 3)) * st;
    const d = lift + groove;

    let x = nx * (rx + d + side * 0.002);
    let y = ny * (ry + d * 1.12);
    let z = nz * (rz + d);

    // Match skull back occiput & lower nape curve so hair never clips inside the head
    if (nz < -0.15 && ny > -0.25) {
      const backMask = Math.max(0, -nz - 0.15) * Math.max(0, 1 - Math.abs(ny - 0.25) * 1.4);
      z -= 0.009 * backMask;
    }
    if (ny < 0.06) {
      const t = Math.min(1, (0.06 - ny) / 1.06);
      const jawTaper = isFemale ? 1 - (0.32 * t * t + 0.05 * t) : 1 - 0.24 * t * t;
      x *= jawTaper;
    }

    pos.setXYZ(i, x, y, z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a sleek sculpted curved & tapered ribbon-oval hair lock along a 3D spline!
 */
function createHairLockGeo(
  points: THREE.Vector3[],
  widthStart: number,
  widthMid: number,
  widthEnd: number,
  thickRatio = 0.52,
  segLen = 10,
  radSeg = 7
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(segLen, false);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const cols = radSeg + 1;

  for (let i = 0; i <= segLen; i++) {
    const t = i / segLen;
    const p = curve.getPointAt(t);
    // Smooth quadratic width interpolation (full mid-lock, gracefully tapered ends!)
    const w =
      t < 0.5
        ? THREE.MathUtils.lerp(widthStart, widthMid, Math.sin(t * Math.PI))
        : THREE.MathUtils.lerp(widthMid, widthEnd, Math.pow((t - 0.5) * 2, 1.35));
    const th = w * thickRatio;

    // Orient ribbon width tangentially around head center (0, 0.01, 0) so locks hug the skull cleanly!
    const radial = new THREE.Vector3(p.x, p.y - 0.01, p.z).normalize();
    const tangent = frames.tangents[i];
    const side = new THREE.Vector3().crossVectors(tangent, radial);
    if (side.lengthSq() < 1e-4) {
      side.copy(frames.binormals[i]);
    } else {
      side.normalize();
    }
    const out = new THREE.Vector3().crossVectors(side, tangent).normalize();

    for (let c = 0; c <= radSeg; c++) {
      const u = c / radSeg;
      const a = u * Math.PI * 2;
      const ca = Math.cos(a) * w;
      const sa = Math.sin(a) * th;
      positions.push(
        p.x + side.x * ca + out.x * sa,
        p.y + side.y * ca + out.y * sa,
        p.z + side.z * ca + out.z * sa
      );
      uvs.push(u, t);
    }
  }

  for (let i = 0; i < segLen; i++) {
    for (let c = 0; c < radSeg; c++) {
      const p00 = i * cols + c;
      const p01 = p00 + 1;
      const p10 = (i + 1) * cols + c;
      const p11 = p10 + 1;
      indices.push(p00, p11, p01, p00, p10, p11);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function createCharacterMesh(appearance: CharacterAppearance, seed = 0): CharacterRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  let torsoColor = 0x263244;
  let pantsColor = 0x1e293b;
  let accentColor = 0x38bdf8;
  let skinColor = SKIN_TONES[seed % SKIN_TONES.length];
  let hasHat = false;
  let hatColor = 0x0f172a;
  let hasShades = false;
  let scale = 1.0;

  if (appearance === 'player' || appearance === 'mateo') {
    // Mateo «Тигр» Дуарте: rich charcoal biker leather, warm golden-amber henley, deep indigo denim!
    torsoColor = 0x242830;
    pantsColor = 0x22334c;
    accentColor = 0xe89b2d;
    skinColor = 0xe3b186;
    hasShades = false;
  } else if (appearance === 'viki') {
    // Вики «Вектор»: sleek twilight-plum cropped moto jacket, glowing teal-cyan top, fitted obsidian pants!
    torsoColor = 0x301a54;
    pantsColor = 0x181f2e;
    accentColor = 0x16d2e4;
    skinColor = 0xf6d5b8;
    hasShades = false;
    scale = 0.96;
  } else if (appearance === 'danny') {
    // Дэнни «Кэш»: luxury deep wine-burgundy blazer, crisp ivory shirt, gold tie, sleek charcoal trousers & tinted gold aviators!
    torsoColor = 0x69142b;
    pantsColor = 0x1c2330;
    accentColor = 0xf4efe6;
    skinColor = 0xf0c59c;
    hasShades = true;
    scale = 1.03;
  } else if (appearance === 'dima') {
    torsoColor = 0x33445a;
    pantsColor = 0x1f2b3a;
    accentColor = 0xf59e0b;
    skinColor = 0xedc095;
    scale = 1.04;
  } else if (appearance === 'elena') {
    torsoColor = 0xb81d5c;
    pantsColor = 0x1e2046;
    accentColor = 0xfce7f3;
    skinColor = 0xf7d3b2;
    scale = 0.96;
  } else if (appearance === 'gromov') {
    torsoColor = 0x1e3a8a;
    pantsColor = 0x141e33;
    accentColor = 0xe2e8f0;
    skinColor = 0xe5b88f;
    hasHat = true;
    hatColor = 0x1e3a8a;
    scale = 1.04;
  } else if (appearance === 'police') {
    torsoColor = 0x1d3557;
    pantsColor = 0x111827;
    accentColor = 0xe2e8f0;
    hasHat = true;
    hatColor = 0x1d3557;
  } else if (appearance === 'swat') {
    torsoColor = 0x161c28;
    pantsColor = 0x0f141e;
    accentColor = 0x1e3a8a;
    hasShades = true;
    scale = 1.06;
  } else if (appearance === 'syndicate') {
    torsoColor = 0x1c1c22;
    pantsColor = 0x111116;
    accentColor = 0xe11d48;
    hasShades = true;
  } else if (appearance === 'boss') {
    torsoColor = 0xf4f5f7;
    pantsColor = 0x181c24;
    accentColor = 0xbe123c;
    skinColor = 0xebd0b5;
    hasShades = true;
    scale = 1.12;
  } else if (appearance === 'beach') {
    const beachTops = [0xfef08a, 0x38bdf8, 0xfb7185, 0x4ade80, 0xf97316];
    const beachShorts = [0x0ea5e9, 0xf43f5e, 0xfacc15, 0x14b8a6];
    torsoColor = beachTops[seed % beachTops.length];
    pantsColor = beachShorts[(seed * 2) % beachShorts.length];
    accentColor = 0xffffff;
    hasShades = seed % 2 === 0;
  } else if (appearance === 'suit') {
    torsoColor = seed % 2 === 0 ? 0x1f2c3f : 0x334155;
    pantsColor = 0x141b29;
    accentColor = 0xf1f5f9;
    hasShades = seed % 3 === 0;
  } else if (appearance === 'vendor') {
    torsoColor = 0x059669;
    pantsColor = 0x1e293b;
    accentColor = 0xfef08a;
    hasHat = true;
    hatColor = 0x047857;
  } else if (appearance === 'clubber') {
    const clubColors = [0xff2a6d, 0x9333ea, 0x05d9e8, 0xf43f5e, 0xd946ef];
    torsoColor = clubColors[seed % clubColors.length];
    pantsColor = 0x14141c;
    accentColor = 0xfde047;
    hasShades = seed % 2 === 0;
  } else if (appearance === 'medic') {
    torsoColor = 0xf8fafc;
    pantsColor = 0x0284c7;
    accentColor = 0xef4444;
  } else if (appearance === 'tourist') {
    const hawaiiShirts = [0x06b6d4, 0xfb7185, 0xfacc15, 0x34d399, 0xf472b6, 0x38bdf8];
    const touristShorts = [0xfef3c7, 0xdbeafe, 0xfde68a, 0xe2e8f0];
    torsoColor = hawaiiShirts[seed % hawaiiShirts.length];
    pantsColor = touristShorts[(seed * 3) % touristShorts.length];
    accentColor = 0xff2a6d;
    hasShades = true;
    hasHat = seed % 2 === 0;
    hatColor = 0xfde68a;
  } else if (appearance === 'skater') {
    const neonTops = [0xff2a6d, 0x05d9e8, 0xa855f7, 0xfef08a, 0x22d3ee];
    torsoColor = neonTops[seed % neonTops.length];
    pantsColor = seed % 2 === 0 ? 0xf8fafc : 0x1e1b4b;
    accentColor = 0xfde047;
    hasShades = seed % 2 === 0;
  } else if (appearance === 'bodyguard') {
    torsoColor = seed % 2 === 0 ? 0xf8fafc : 0xe2e8f0;
    pantsColor = 0xebeff5;
    accentColor = seed % 2 === 0 ? 0x06b6d4 : 0xf43f5e;
    hasShades = true;
    scale = 1.05;
  } else {
    torsoColor = CIV_SHIRTS[seed % CIV_SHIRTS.length];
    pantsColor = CIV_PANTS[(seed * 3) % CIV_PANTS.length];
    accentColor = 0xf8fafc;
  }

  root.scale.setScalar(scale);

  const isFemale =
    appearance === 'viki' ||
    appearance === 'elena' ||
    (appearance === 'civilian' && seed % 3 === 1) ||
    (appearance === 'clubber' && seed % 2 === 1) ||
    (appearance === 'skater' && seed % 2 === 0) ||
    (appearance === 'tourist' && seed % 2 === 1);
  const isSuited =
    appearance === 'danny' ||
    appearance === 'boss' ||
    appearance === 'suit' ||
    appearance === 'syndicate' ||
    appearance === 'bodyguard';
  const hasHolster =
    appearance === 'player' ||
    appearance === 'mateo' ||
    appearance === 'viki' ||
    appearance === 'danny' ||
    appearance === 'police' ||
    appearance === 'gromov' ||
    appearance === 'swat' ||
    appearance === 'syndicate' ||
    appearance === 'boss' ||
    appearance === 'bodyguard';
  const isProtag = appearance === 'player' || appearance === 'mateo' || appearance === 'viki' || appearance === 'danny';
  const isCrowd =
    appearance === 'civilian' ||
    appearance === 'beach' ||
    appearance === 'skater' ||
    appearance === 'tourist' ||
    appearance === 'suit' ||
    appearance === 'clubber' ||
    appearance === 'vendor';
  const isStoryNpc = isProtag || appearance === 'elena' || appearance === 'dima' || appearance === 'gromov' || appearance === 'boss';
  const highDetail = isStoryNpc;

  // Textured tactile fabrics for protagonists & story heroes; crisp lean PBR for large crowds!
  const texPack = highDetail ? getCharTexturePack() : null;
  const jacketTrimColor = new THREE.Color(torsoColor).multiplyScalar(0.72).getHex();

  const torsoMat = new THREE.MeshStandardMaterial({
    color: torsoColor,
    roughness: appearance === 'player' || appearance === 'mateo' || appearance === 'viki' ? 0.44 : 0.56,
    metalness: appearance === 'player' || appearance === 'mateo' || appearance === 'viki' ? 0.14 : 0.08,
    map: texPack?.fabricMap ?? null,
    bumpMap: texPack?.fabricBump ?? null,
    bumpScale: 0.008,
  });
  const jacketTrimMat = new THREE.MeshStandardMaterial({
    color: jacketTrimColor,
    roughness: 0.62,
    metalness: 0.12,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: pantsColor,
    roughness: 0.72,
    metalness: 0.05,
    map: texPack?.denimMap ?? null,
    bumpMap: texPack?.denimBump ?? null,
    bumpScale: 0.007,
  });
  const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.58, metalness: 0.02 });
  const faceTex = highDetail
    ? getHeroFaceTexture(skinColor, {
        isFemale,
        stubble: appearance === 'player' || appearance === 'mateo' || appearance === 'dima',
        warmBlush: isProtag || appearance === 'elena',
      })
    : null;
  const faceMat = faceTex
    ? new THREE.MeshStandardMaterial({ color: 0xffffff, map: faceTex, roughness: 0.54, metalness: 0.02 })
    : skinMat;

  const accentMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.52, metalness: 0.06 });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: appearance === 'danny' ? 0x161214 : appearance === 'viki' ? 0x161b29 : 0x1a1f2b,
    roughness: appearance === 'danny' ? 0.28 : 0.42,
    metalness: appearance === 'danny' ? 0.26 : 0.14,
  });
  const soleMat = new THREE.MeshStandardMaterial({
    color: isSuited || appearance === 'swat' || appearance === 'viki' ? 0x0f1219 : 0xe5e7eb,
    roughness: 0.68,
  });
  const leatherMat = new THREE.MeshStandardMaterial({ color: 0x14171f, roughness: 0.38, metalness: 0.24 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xf4bc3a, metalness: 0.86, roughness: 0.22 });
  const silverMat = new THREE.MeshStandardMaterial({ color: 0xd8e0ec, metalness: 0.88, roughness: 0.2 });

  // Adaptive geometry LOD: silky high-detail protagonists (seamless anatomical morph meshes!), lean high-FPS crowds!
  const radSeg = isProtag ? 24 : highDetail ? 18 : 10;
  const limbSeg = isProtag ? 18 : highDetail ? 14 : 9;
  const sphW = highDetail ? 14 : 9;
  const sphH = highDetail ? 10 : 7;

  // Seamless vertex-morph targets driven live by setPhysique(fat, muscle) & bicep-curl flex (ZERO attached balls!)
  const torsoMorphTargets: AnatomicalMorphTarget[] = [];
  const limbMorphTargets: AnatomicalMorphTarget[] = [];
  const armMorphTargetsL: AnatomicalMorphTarget[] = [];
  const armMorphTargetsR: AnatomicalMorphTarget[] = [];

  // === 1. SCULPTED ANATOMICAL LEGS (NATURAL PROPORTIONS, SEAMLESS QUAD/CALF MORPH & SLEEK FOOTWEAR!) ===
  const legHipX = isFemale ? 0.086 : 0.095;
  const buildLeg = (side: -1 | 1): { leg: THREE.Group; kneeGroup: THREE.Group } => {
    const leg = new THREE.Group();
    leg.position.set(side * legHipX, 0.82, 0);

    const thighRingsBase: LoftRing[] = isFemale
      ? [
          { y: -0.38, rx: 0.047, rz: 0.049 },
          { y: -0.26, rx: 0.056, rz: 0.059, zOff: 0.002 },
          { y: -0.11, rx: 0.069, rz: 0.074, zOff: 0.001 },
          { y: 0.0, rx: 0.074, rz: 0.078, zOff: -0.003 },
          { y: 0.045, rx: 0.058, rz: 0.062, zOff: -0.004 },
        ]
      : [
          { y: -0.38, rx: 0.052, rz: 0.054 },
          { y: -0.25, rx: 0.063, rz: 0.067, zOff: 0.003 },
          { y: -0.1, rx: 0.074, rz: 0.079, zOff: 0.002 },
          { y: 0.0, rx: 0.078, rz: 0.081, zOff: -0.002 },
          { y: 0.045, rx: 0.062, rz: 0.065, zOff: -0.003 },
        ];
    const thighRings = isProtag ? subdivideLoftRings(thighRingsBase, 2) : thighRingsBase;
    const thighGeo = createLoftedGeo(thighRings, limbSeg, true, true);
    if (isProtag) {
      limbMorphTargets.push(
        createAnatomicalMorphTarget(
          thighGeo,
          (x, y, z) => displaceThighMuscle(x, y, z, side, isFemale),
          limbSeg,
          thighRings.length
        )
      );
    }
    const thigh = new THREE.Mesh(thighGeo, pantsMat);
    thigh.castShadow = true;

    const kneeGroup = new THREE.Group();
    kneeGroup.position.set(0, -0.38, 0);

    const kneeCap = new THREE.Mesh(new THREE.SphereGeometry(isFemale ? 0.048 : 0.053, sphW, sphH), pantsMat);
    kneeCap.scale.set(0.96, 1.0, 1.02);

    const calfRingsBase: LoftRing[] = isFemale
      ? [
          { y: -0.355, rx: 0.036, rz: 0.039 },
          { y: -0.26, rx: 0.043, rz: 0.047, zOff: -0.004 },
          { y: -0.13, rx: 0.051, rz: 0.056, zOff: -0.006 },
          { y: -0.03, rx: 0.047, rz: 0.049, zOff: -0.001 },
          { y: 0.0, rx: 0.046, rz: 0.048 },
        ]
      : [
          { y: -0.355, rx: 0.042, rz: 0.045 },
          { y: -0.25, rx: 0.048, rz: 0.052, zOff: -0.004 },
          { y: -0.12, rx: 0.056, rz: 0.061, zOff: -0.006 },
          { y: -0.03, rx: 0.052, rz: 0.054, zOff: -0.001 },
          { y: 0.0, rx: 0.05, rz: 0.052 },
        ];
    const calfRings = isProtag ? subdivideLoftRings(calfRingsBase, 2) : calfRingsBase;
    const calfGeo = createLoftedGeo(calfRings, limbSeg, true, true);
    if (isProtag) {
      limbMorphTargets.push(
        createAnatomicalMorphTarget(
          calfGeo,
          (x, y, z) => displaceCalfMuscle(x, y, z, isFemale),
          limbSeg,
          calfRings.length
        )
      );
    }
    const calf = new THREE.Mesh(calfGeo, pantsMat);
    calf.castShadow = true;

    // Subtle tailored trouser cuff fold right above shoe collar
    const pantHem = new THREE.Mesh(
      new THREE.CylinderGeometry(isFemale ? 0.04 : 0.046, isFemale ? 0.042 : 0.048, 0.032, limbSeg),
      pantsMat
    );
    pantHem.position.set(0, -0.34, 0.002);

    // Sleek sculpted urban sneaker / ankle boot / dress loafer (foot sole bottom at y = -0.44 -> world y = 0.00!)
    const shoeW = isFemale ? 0.088 : 0.098;
    const shoeUpper = new THREE.Mesh(new RoundedBoxGeometry(shoeW, 0.072, 0.195, highDetail ? 2 : 1, 0.026), shoeMat);
    shoeUpper.position.set(0, -0.382, 0.032);
    const shoeToe = new THREE.Mesh(new THREE.SphereGeometry(shoeW * 0.49, sphW, sphH), shoeMat);
    shoeToe.scale.set(1.0, 0.56, 1.38);
    shoeToe.position.set(0, -0.395, 0.118);
    const shoeCollar = new THREE.Mesh(
      new THREE.CylinderGeometry(isFemale ? 0.041 : 0.046, isFemale ? 0.045 : 0.05, 0.045, limbSeg),
      shoeMat
    );
    shoeCollar.position.set(0, -0.356, -0.008);
    const shoeSole = new THREE.Mesh(new RoundedBoxGeometry(shoeW + 0.008, 0.028, 0.242, 1, 0.011), soleMat);
    shoeSole.position.set(0, -0.426, 0.046);

    kneeGroup.add(kneeCap, calf, pantHem, shoeUpper, shoeToe, shoeCollar, shoeSole);

    // Stylish sneaker accent stripe for Mateo / street protagonists
    if (appearance === 'player' || appearance === 'mateo') {
      const laceAccent = new THREE.Mesh(new RoundedBoxGeometry(shoeW * 0.56, 0.014, 0.075, 1, 0.005), accentMat);
      laceAccent.position.set(0, -0.355, 0.068);
      laceAccent.rotation.x = 0.32;
      kneeGroup.add(laceAccent);
    } else if (appearance === 'viki') {
      // Sleek subtle glowing cyan ankle-boot heel trim!
      const bootTrim = new THREE.Mesh(
        new THREE.BoxGeometry(shoeW + 0.006, 0.012, 0.055),
        new THREE.MeshStandardMaterial({ color: 0x05d9e8, emissive: 0x05d9e8, emissiveIntensity: 0.55, roughness: 0.3 })
      );
      bootTrim.position.set(0, -0.415, -0.045);
      kneeGroup.add(bootTrim);
    }

    if (appearance === 'swat') {
      const kneePad = new THREE.Mesh(new RoundedBoxGeometry(0.095, 0.095, 0.065, 1, 0.022), leatherMat);
      kneePad.position.set(0, 0, 0.042);
      kneeGroup.add(kneePad);
    } else if (appearance === 'skater') {
      const wheelMat = new THREE.MeshStandardMaterial({
        color: 0xff2a6d,
        emissive: 0xff2a6d,
        emissiveIntensity: 0.6,
        roughness: 0.35,
      });
      for (const wz of [-0.02, 0.11]) {
        const wMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.135, 8), wheelMat);
        wMesh.rotation.z = Math.PI / 2;
        wMesh.position.set(0, -0.44, wz);
        kneeGroup.add(wMesh);
      }
    }

    leg.add(thigh, kneeGroup);
    return { leg, kneeGroup };
  };

  const { leg: leftLeg, kneeGroup: leftKnee } = buildLeg(-1);
  const { leg: rightLeg, kneeGroup: rightKnee } = buildLeg(1);

  // === 2. SCULPTED ANATOMICAL PELVIS + CONTINUOUS ORGANIC TORSO (ZERO FLAT CYLINDER EDGE!) ===
  const pelvisRings: LoftRing[] = isFemale
    ? [
        { y: 0.72, rx: 0.138, rz: 0.088, zOff: -0.005 },
        { y: 0.78, rx: 0.165, rz: 0.104, zOff: -0.008 },
        { y: 0.85, rx: 0.152, rz: 0.096, zOff: -0.004 },
        { y: 0.9, rx: 0.132, rz: 0.088, zOff: 0.0 },
      ]
    : [
        { y: 0.72, rx: 0.148, rz: 0.092, zOff: -0.004 },
        { y: 0.78, rx: 0.164, rz: 0.102, zOff: -0.005 },
        { y: 0.85, rx: 0.158, rz: 0.098, zOff: -0.002 },
        { y: 0.9, rx: 0.148, rz: 0.094, zOff: 0.0 },
      ];
  const pelvis = new THREE.Mesh(createLoftedGeo(pelvisRings, radSeg, true, true), pantsMat);
  pelvis.castShadow = true;

  const torsoRingsBase: LoftRing[] = isFemale
    ? [
        { y: 0.84, rx: 0.154, rz: 0.098, zOff: -0.004 },
        { y: 0.91, rx: 0.134, rz: 0.089, zOff: 0.002 },
        { y: 0.99, rx: 0.122, rz: 0.084, zOff: 0.006, backPinch: 0.008 },
        { y: 1.1, rx: 0.143, rz: 0.097, zOff: 0.006, backPinch: 0.006 },
        { y: 1.22, rx: 0.16, rz: 0.111, zOff: 0.01, chestBoost: 0.019 },
        { y: 1.32, rx: 0.175, rz: 0.095, zOff: 0.002, shoulderSquare: 0.045 },
        { y: 1.385, rx: 0.155, rz: 0.082, zOff: -0.003 },
        { y: 1.42, rx: 0.095, rz: 0.065, zOff: -0.004 },
        { y: 1.44, rx: 0.056, rz: 0.055, zOff: -0.004 },
      ]
    : [
        { y: 0.83, rx: 0.163, rz: 0.102, zOff: -0.003 },
        { y: 0.9, rx: 0.156, rz: 0.098, zOff: 0.001 },
        { y: 0.99, rx: 0.148, rz: 0.095, zOff: 0.004, backPinch: 0.007 },
        { y: 1.1, rx: 0.166, rz: 0.106, zOff: 0.005, backPinch: 0.005 },
        { y: 1.22, rx: 0.192, rz: 0.115, zOff: 0.006, chestBoost: 0.013 },
        { y: 1.33, rx: 0.212, rz: 0.107, zOff: 0.002, shoulderSquare: 0.065 },
        { y: 1.39, rx: 0.188, rz: 0.092, zOff: -0.003 },
        { y: 1.422, rx: 0.11, rz: 0.072, zOff: -0.004 },
        { y: 1.442, rx: 0.064, rz: 0.062, zOff: -0.004 },
      ];
  // Dense vertical loft rings for protagonists so seamless vertex-morph pecs, traps, lats & abs shade like butter!
  const torsoRings = isProtag ? subdivideLoftRings(torsoRingsBase, 3) : torsoRingsBase;

  // Playable protagonists keep their upper jacket in a toggleable group so gym tank-top mode
  // cleanly exposes sculpted bare shoulders, traps, pecs, biceps, triceps & forearms!
  const jacketGroup = new THREE.Group();
  const torsoTarget: THREE.Group = isProtag ? jacketGroup : body;

  const chestCore = new THREE.Mesh(createLoftedGeo(torsoRings, radSeg, true, true), torsoMat);
  chestCore.userData.seamRings = torsoRings.length;
  chestCore.castShadow = true;

  // Sculpted anatomically proportional neck (strong, natural height — NO giraffe neck!)
  const neckRings: LoftRing[] = isFemale
    ? [
        { y: 1.42, rx: 0.055, rz: 0.055, zOff: -0.004 },
        { y: 1.475, rx: 0.047, rz: 0.049, zOff: -0.002 },
        { y: 1.535, rx: 0.049, rz: 0.051, zOff: 0.0 },
      ]
    : [
        { y: 1.42, rx: 0.065, rz: 0.064, zOff: -0.004 },
        { y: 1.48, rx: 0.059, rz: 0.06, zOff: -0.002 },
        { y: 1.545, rx: 0.061, rz: 0.062, zOff: 0.0 },
      ];
  const neck = new THREE.Mesh(createLoftedGeo(neckRings, limbSeg, false, true), skinMat);

  // Surface-conforming open-jacket Inner Shirt Panel (clean tailored V-opening, ZERO bleed-through!)
  const hasOpenJacket =
    isProtag ||
    isSuited ||
    appearance === 'elena' ||
    appearance === 'dima' ||
    appearance === 'civilian' ||
    appearance === 'clubber';
  const jacketBottomY = appearance === 'viki' ? 0.92 : 0.855;

  if (hasOpenJacket) {
    const shirtSpanBot = isSuited ? 0.16 : 0.25;
    const shirtSpanTop = isSuited ? 0.42 : 0.46;
    const innerShirtPatch = new THREE.Mesh(
      createTorsoPatchGeo(
        torsoRings,
        jacketBottomY + 0.01,
        1.438,
        (t) => {
          const half = THREE.MathUtils.lerp(shirtSpanBot, shirtSpanTop, Math.pow(t, 0.82));
          return [-half, half];
        },
        0.0085,
        isProtag ? 20 : highDetail ? 14 : 7,
        isProtag ? 14 : highDetail ? 10 : 6
      ),
      accentMat
    );
    // Clean crew/turtleneck shirt collar band wrapping cleanly outside torso neck-top (ZERO jagged intersection!)
    const shirtNeckBand = new THREE.Mesh(
      new THREE.CylinderGeometry(isFemale ? 0.059 : 0.07, isFemale ? 0.088 : 0.102, 0.04, limbSeg),
      accentMat
    );
    shirtNeckBand.scale.set(1.0, 1.0, 0.92);
    shirtNeckBand.position.set(0, 1.436, -0.004);
    torsoTarget.add(innerShirtPatch, shirtNeckBand);

    // Contoured folded Jacket Lapels hugging the exact chest curvature (ZERO blocky bars!)
    for (const side of [-1, 1] as const) {
      const lapelPatch = new THREE.Mesh(
        createTorsoPatchGeo(
          torsoRings,
          jacketBottomY + 0.02,
          1.432,
          (t) => {
            const inner = THREE.MathUtils.lerp(shirtSpanBot, shirtSpanTop, Math.pow(t, 0.82)) - 0.02;
            const width = isSuited ? 0.18 + 0.15 * Math.sin(t * Math.PI) : 0.15 + 0.11 * t;
            return side < 0 ? [-(inner + width), -inner] : [inner, inner + width];
          },
          0.0145,
          isProtag ? 18 : highDetail ? 12 : 5,
          isProtag ? 6 : 4
        ),
        torsoMat
      );
      torsoTarget.add(lapelPatch);
    }
  }

  // Sculpted Upturned Standing Jacket Collar wrapping smoothly around the neck
  const collarRings: LoftRing[] = isFemale
    ? [
        { y: 1.415, rx: 0.088, rz: 0.078, zOff: -0.004 },
        { y: 1.475, rx: 0.074, rz: 0.072, zOff: -0.008 },
      ]
    : [
        { y: 1.42, rx: 0.098, rz: 0.086, zOff: -0.004 },
        { y: 1.485, rx: 0.082, rz: 0.078, zOff: -0.008 },
      ];
  const collarPatch = new THREE.Mesh(
    createTorsoPatchGeo(collarRings, collarRings[0].y, collarRings[1].y, () => [0.58, Math.PI * 2 - 0.58], 0.004, 3, 12),
    jacketTrimMat
  );
  // Make collar double-sided so inner fold never disappears from elevated cameras
  const collarMat = jacketTrimMat.clone();
  collarMat.side = THREE.DoubleSide;
  collarPatch.material = collarMat;

  // Tailored Ribbed Jacket Hem / Waistband (clean 3D separation between jacket & trousers from ALL 360°!)
  const hemPatch = new THREE.Mesh(
    createTorsoPatchGeo(
      torsoRings,
      jacketBottomY - 0.01,
      jacketBottomY + 0.048,
      () => (hasOpenJacket ? [0.34, Math.PI * 2 - 0.34] : [0, Math.PI * 2]),
      0.0065,
      2,
      radSeg
    ),
    jacketTrimMat
  );

  // Fitted Leather Belt + Brushed Metallic Buckle
  const beltRings: LoftRing[] = [
    { y: 0.822, rx: (isFemale ? 0.155 : 0.163) + 0.004, rz: (isFemale ? 0.098 : 0.102) + 0.004, zOff: -0.003 },
    { y: 0.862, rx: (isFemale ? 0.152 : 0.16) + 0.004, rz: (isFemale ? 0.096 : 0.1) + 0.004, zOff: -0.002 },
  ];
  const belt = new THREE.Mesh(createLoftedGeo(beltRings, radSeg, false, false), leatherMat);
  const buckleMat = appearance === 'viki' ? new THREE.MeshStandardMaterial({ color: 0x05d9e8, emissive: 0x05d9e8, emissiveIntensity: 0.5, metalness: 0.7, roughness: 0.2 }) : appearance === 'danny' || appearance === 'mateo' || appearance === 'player' ? goldMat : silverMat;
  const buckle = new THREE.Mesh(new RoundedBoxGeometry(0.062, 0.042, 0.022, 1, 0.006), buckleMat);
  buckle.position.set(0, 0.842, (isFemale ? 0.102 : 0.106) + 0.002);

  // Tailored Back-of-Jacket Yoke Seam & Subtle Contrast Trim (crucial for 3rd-person camera beauty!)
  if (highDetail) {
    const backYoke = new THREE.Mesh(
      createTorsoPatchGeo(torsoRings, 1.29, 1.37, () => [Math.PI - 1.15, Math.PI + 1.15], 0.0045, 3, 10),
      jacketTrimMat
    );
    torsoTarget.add(backYoke);

    // Subtle back denim pockets on pants (visible in 3rd-person view!)
    for (const side of [-1, 1] as const) {
      const pocket = new THREE.Mesh(
        createTorsoPatchGeo(
          pelvisRings,
          0.745,
          0.815,
          () => (side < 0 ? [Math.PI - 0.62, Math.PI - 0.16] : [Math.PI + 0.16, Math.PI + 0.62]),
          0.004,
          2,
          4
        ),
        new THREE.MeshStandardMaterial({
          color: new THREE.Color(pantsColor).multiplyScalar(0.84).getHex(),
          roughness: 0.78,
        })
      );
      body.add(pocket);
    }
  }

  // === DYNAMIC 3D BELLY & ANATOMICAL MUSCLE SCULPTURE + SLEEVELESS GYM TANK TOP! ===
  const bellyGroup = new THREE.Group();
  bellyGroup.position.set(0, 0.99, 0.05);
  let bellyMain: THREE.Mesh | null = null;
  let bellyJacketWrap: THREE.Mesh | null = null;
  if (isProtag) {
    bellyMain = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 10), accentMat);
    bellyMain.scale.set(1.06, 0.94, 0.98);
    bellyJacketWrap = new THREE.Mesh(
      new THREE.SphereGeometry(0.175, 14, 10, Math.PI * 0.18, Math.PI * 1.64),
      torsoMat
    );
    bellyJacketWrap.rotation.y = Math.PI;
    bellyJacketWrap.scale.set(1.08, 0.96, 0.96);
    bellyGroup.add(bellyMain, bellyJacketWrap);
  }
  bellyGroup.visible = false;

  // === SLEEVELESS ATHLETIC GYM TANK TOP (100% SEAMLESS ANATOMICAL MORPH — ZERO ATTACHED SPHERES!) ===
  const muscleGroup = new THREE.Group();
  const gymTankGroup = new THREE.Group();
  gymTankGroup.visible = false;

  const tankAccentHex =
    appearance === 'viki' ? 0x05d9e8 : appearance === 'danny' ? 0xf59e0b : 0x10b981;
  // Athletic heather-graphite compression fabric so sculpted pec shelves, V-lats & abs pop cleanly under lighting!
  const tankMat = new THREE.MeshStandardMaterial({
    color: appearance === 'viki' ? 0x263345 : appearance === 'danny' ? 0x38322e : 0x2d3a4b,
    roughness: 0.56,
    metalness: 0.08,
  });
  const tankTrimMat = new THREE.MeshStandardMaterial({
    color: tankAccentHex,
    emissive: tankAccentHex,
    emissiveIntensity: 0.28,
    roughness: 0.42,
    metalness: 0.15,
  });

  if (isProtag) {
    // Seamless bare-skin upper torso core (sculpted bare collarbone, traps, broad shoulders & upper back!)
    const tankCore = new THREE.Mesh(createLoftedGeo(torsoRings, radSeg, true, true), skinMat);
    tankCore.userData.seamRings = torsoRings.length;
    tankCore.castShadow = true;

    // Fitted compression tank-top body hugging waist, abs, pecs & mid-back smoothly up to chest line
    const tankFabric = new THREE.Mesh(
      createTorsoPatchGeo(torsoRings, 0.84, 1.32, () => [0, Math.PI * 2], 0.0068, 20, radSeg),
      tankMat
    );
    tankFabric.userData.seamRings = 21;
    tankFabric.castShadow = true;

    // Symmetrical athletic shoulder straps & clean V-racerback (perfectly symmetrical from all 360°!)
    for (const s of [-1, 1] as const) {
      const frontStrap = new THREE.Mesh(
        createTorsoPatchGeo(
          torsoRings,
          1.305,
          1.425,
          (t) => {
            const c = THREE.MathUtils.lerp(0.62, 0.72, t);
            return s < 0 ? [-(c + 0.19), -(c - 0.19)] : [c - 0.19, c + 0.19];
          },
          0.008,
          7,
          5
        ),
        tankMat
      );
      const sideStripe = new THREE.Mesh(
        createTorsoPatchGeo(
          torsoRings,
          0.855,
          1.28,
          () => (s < 0 ? [-Math.PI * 0.55, -Math.PI * 0.45] : [Math.PI * 0.45, Math.PI * 0.55]),
          0.0088,
          14,
          2
        ),
        tankTrimMat
      );
      gymTankGroup.add(frontStrap, sideStripe);
    }

    // Symmetrical athletic racerback panel cleanly bridging between shoulder blades
    const racerBack = new THREE.Mesh(
      createTorsoPatchGeo(
        torsoRings,
        1.305,
        1.425,
        (t) => {
          const half = THREE.MathUtils.lerp(0.56, 0.68, t);
          return [Math.PI - half, Math.PI + half];
        },
        0.008,
        7,
        8
      ),
      tankMat
    );
    const tankChestStripe = new THREE.Mesh(
      createTorsoPatchGeo(torsoRings, 1.308, 1.324, () => [-0.46, 0.46], 0.009, 2, 10),
      tankTrimMat
    );
    const tankHemStripe = new THREE.Mesh(
      createTorsoPatchGeo(torsoRings, 0.842, 0.86, () => [0, Math.PI * 2], 0.0084, 1, radSeg),
      tankTrimMat
    );

    gymTankGroup.add(tankCore, tankFabric, racerBack, tankChestStripe, tankHemStripe);
  }

  torsoTarget.add(chestCore, collarPatch, hemPatch);
  if (isProtag) {
    body.add(pelvis, jacketGroup, gymTankGroup, neck, belt, buckle, bellyGroup);
  } else {
    body.add(pelvis, neck, belt, buckle, bellyGroup, muscleGroup);
  }

  if (hasHolster) {
    const holster = new THREE.Mesh(new RoundedBoxGeometry(0.055, 0.15, 0.085, 1, 0.012), leatherMat);
    holster.position.set((isFemale ? 0.165 : 0.174), 0.79, 0.01);
    holster.rotation.z = 0.1;
    body.add(holster);
  }

  // === SIGNATURE CHARACTER WARDROBE DETAILS ===
  if (isSuited || appearance === 'police' || appearance === 'gromov') {
    const tieHex =
      appearance === 'boss' || appearance === 'syndicate'
        ? 0xdc2626
        : appearance === 'danny'
        ? 0xf4b938
        : 0x0f172a;
    const tieMat = new THREE.MeshStandardMaterial({
      color: tieHex,
      roughness: appearance === 'danny' ? 0.28 : 0.4,
      metalness: appearance === 'danny' ? 0.35 : 0.08,
    });
    // Surface-conforming tapered silk tie hugging the EXACT chest curvature (ZERO clipping!)
    const tiePatch = new THREE.Mesh(
      createTorsoPatchGeo(
        torsoRings,
        0.96,
        1.395,
        (t) => {
          // Pointed diamond tip at bottom (t=0..0.14), gently narrowing upward to knot (t=1)
          const half =
            t < 0.14
              ? THREE.MathUtils.lerp(0.005, 0.135, t / 0.14)
              : THREE.MathUtils.lerp(0.135, 0.068, (t - 0.14) / 0.86);
          return [-half, half];
        },
        0.0125,
        12,
        4
      ),
      tieMat
    );
    const knot = new THREE.Mesh(new RoundedBoxGeometry(0.038, 0.032, 0.024, 1, 0.008), tieMat);
    knot.position.set(0, 1.388, 0.118);
    torsoTarget.add(tiePatch, knot);

    if (appearance === 'danny' || appearance === 'boss') {
      // Crisp folded blazer chest pocket square hugging the left blazer chest panel!
      const pocketSq = new THREE.Mesh(
        createTorsoPatchGeo(torsoRings, 1.245, 1.268, () => [0.54, 0.86], 0.014, 2, 3),
        appearance === 'danny' ? goldMat : tieMat
      );
      torsoTarget.add(pocketSq);
    }
  }

  if (appearance === 'player' || appearance === 'mateo') {
    // Sleek warm metallic-gold front bomber zipper tracks hugging the tailored lapel edges + back racing trim!
    const zipMat = goldMat;
    for (const side of [-1, 1] as const) {
      const zipPatch = new THREE.Mesh(
        createTorsoPatchGeo(
          torsoRings,
          jacketBottomY + 0.04,
          1.39,
          (t) => {
            const edge = THREE.MathUtils.lerp(0.24, 0.44, Math.pow(t, 0.82));
            return side < 0 ? [-(edge + 0.025), -edge] : [edge, edge + 0.025];
          },
          0.0165,
          10,
          2
        ),
        zipMat
      );
      torsoTarget.add(zipPatch);
    }
    // Signature warm amber-gold back yoke racing piping + vertical tailored leather seams (heroic 3rd-person look!)
    const backStripe = new THREE.Mesh(
      createTorsoPatchGeo(torsoRings, 1.28, 1.302, () => [Math.PI - 0.92, Math.PI + 0.92], 0.007, 2, 10),
      zipMat
    );
    for (const side of [-1, 1] as const) {
      const backSeam = new THREE.Mesh(
        createTorsoPatchGeo(
          torsoRings,
          jacketBottomY + 0.05,
          1.285,
          (t) => {
            const a = Math.PI + side * THREE.MathUtils.lerp(0.38, 0.56, t);
            return [a - 0.032, a + 0.032];
          },
          0.0055,
          6,
          2
        ),
        jacketTrimMat
      );
      torsoTarget.add(backSeam);
    }
    // Delicate V-draped silver chain necklace + subtle metallic dog-tag pendant resting on his amber henley!
    const chainCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.062, 1.432, 0.048),
      new THREE.Vector3(-0.042, 1.375, 0.098),
      new THREE.Vector3(0, 1.328, 0.118),
      new THREE.Vector3(0.042, 1.375, 0.098),
      new THREE.Vector3(0.062, 1.432, 0.048),
    ]);
    const chain = new THREE.Mesh(new THREE.TubeGeometry(chainCurve, 14, 0.0032, 6, false), silverMat);
    const dogTag = new THREE.Mesh(new RoundedBoxGeometry(0.016, 0.024, 0.005, 1, 0.002), silverMat);
    dogTag.position.set(0, 1.314, 0.123);
    dogTag.rotation.x = -0.18;
    torsoTarget.add(backStripe, chain, dogTag);
  } else if (appearance === 'viki') {
    // Razor-thin contoured glowing cyan cyber-noir piping along lapels & sleek back V-yoke!
    const cyanPipingMat = new THREE.MeshStandardMaterial({
      color: 0x05d9e8,
      emissive: 0x05d9e8,
      emissiveIntensity: 0.72,
      roughness: 0.25,
    });
    for (const side of [-1, 1] as const) {
      const lapelPipe = new THREE.Mesh(
        createTorsoPatchGeo(
          torsoRings,
          jacketBottomY + 0.025,
          1.415,
          (t) => {
            const edge = THREE.MathUtils.lerp(0.24, 0.44, Math.pow(t, 0.82));
            return side < 0 ? [-(edge + 0.026), -edge] : [edge, edge + 0.026];
          },
          0.0165,
          12,
          2
        ),
        cyanPipingMat
      );
      torsoTarget.add(lapelPipe);
    }
    // Chic glowing cyan back shoulder-blade accent stripe (looks iconic from behind!)
    const backPipe = new THREE.Mesh(
      createTorsoPatchGeo(torsoRings, 1.285, 1.306, () => [Math.PI - 0.85, Math.PI + 0.85], 0.007, 2, 10),
      cyanPipingMat
    );
    const hemPipe = new THREE.Mesh(
      createTorsoPatchGeo(torsoRings, jacketBottomY + 0.036, jacketBottomY + 0.048, () => [Math.PI - 0.7, Math.PI + 0.7], 0.0085, 1, 8),
      cyanPipingMat
    );
    torsoTarget.add(backPipe, hemPipe);
  } else if (appearance === 'police' || appearance === 'gromov') {
    const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.014, 6), goldMat);
    badge.rotation.x = Math.PI / 2;
    badge.position.set(0.095, 1.26, 0.122);
    badge.rotation.y = 0.35;
    const radio = new THREE.Mesh(new RoundedBoxGeometry(0.042, 0.075, 0.032, 1, 0.008), leatherMat);
    radio.position.set(-0.12, 1.33, 0.09);
    body.add(badge, radio);
  } else if (appearance === 'swat') {
    const vestMat = new THREE.MeshStandardMaterial({ color: 0x0b0f19, roughness: 0.48, metalness: 0.35 });
    const vest = new THREE.Mesh(new RoundedBoxGeometry(0.38, 0.44, 0.27, 2, 0.05), vestMat);
    vest.position.set(0, 1.17, 0.005);
    const padL = new THREE.Mesh(new THREE.SphereGeometry(0.082, 12, 10), vestMat);
    padL.scale.set(0.95, 0.75, 1.1);
    padL.position.set(-0.22, 1.35, 0);
    const padR = padL.clone();
    padR.position.x = 0.22;
    const swatStripe = new THREE.Mesh(
      new RoundedBoxGeometry(0.24, 0.055, 0.285, 2, 0.012),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.9 })
    );
    swatStripe.position.set(0, 1.28, 0.005);
    for (const px of [-0.1, 0, 0.1]) {
      const pouch = new THREE.Mesh(new RoundedBoxGeometry(0.076, 0.12, 0.055, 1, 0.014), leatherMat);
      pouch.position.set(px, 1.03, 0.145);
      body.add(pouch);
    }
    body.add(vest, padL, padR, swatStripe);
  }

  // === 3. SCULPTED HANDSOME / PRETTY HEAD, EXPRESSIVE EYES, CONTOURED LIPS & REAL 3D HAIRSTYLES! ===
  const head = new THREE.Group();
  head.position.set(0, isFemale ? 1.592 : 1.605, 0.004);

  const cranium = new THREE.Mesh(createSculptedHeadGeo(isFemale, highDetail), faceMat);
  cranium.castShadow = true;

  // Sculpted ears angled naturally back on the sides of the head
  const earGeo = new THREE.SphereGeometry(0.023, highDetail ? 10 : 6, highDetail ? 8 : 5);
  const earL = new THREE.Mesh(earGeo, skinMat);
  earL.scale.set(0.4, 1.15, 0.7);
  earL.position.set(-(isFemale ? 0.094 : 0.102), 0.002, -0.006);
  earL.rotation.y = -0.24;
  const earR = earL.clone();
  earR.position.x = -earL.position.x;
  earR.rotation.y = 0.24;

  // Subtle sculpted nose: smooth tapered bridge + soft blended tip (matches faceMat skin tone 100%!)
  const noseGroup = new THREE.Group();
  const noseZ = isFemale ? 0.105 : 0.112;
  const noseProfile = new THREE.Shape();
  noseProfile.moveTo(0, 0.017);
  noseProfile.lineTo(isFemale ? 0.011 : 0.014, -0.014);
  noseProfile.quadraticCurveTo(isFemale ? 0.013 : 0.016, -0.02, 0.002, -0.021);
  noseProfile.lineTo(-0.006, -0.02);
  noseProfile.lineTo(-0.006, 0.017);
  noseProfile.closePath();
  const noseGeo = new THREE.ExtrudeGeometry(noseProfile, {
    depth: isFemale ? 0.009 : 0.012,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.0035,
    bevelSegments: highDetail ? 3 : 1,
  });
  noseGeo.center();
  // Rotate so the extruded profile projects cleanly along +Z (forward)
  noseGeo.rotateY(-Math.PI / 2);
  const noseMesh = new THREE.Mesh(noseGeo, skinMat);
  noseMesh.position.set(0, -0.004, noseZ + (isFemale ? 0.002 : 0.003));
  noseGroup.add(noseMesh);

  const hairColorHex =
    appearance === 'boss'
      ? 0xd8dce3
      : appearance === 'viki'
      ? 0x151529
      : appearance === 'elena'
      ? 0x3b1d14
      : appearance === 'danny'
      ? 0x322117
      : appearance === 'player' || appearance === 'mateo'
      ? 0x1f1612
      : seed % 4 === 0
      ? 0x1c1917
      : seed % 4 === 1
      ? 0x4b2e19
      : seed % 4 === 2
      ? 0x6b4a2b
      : 0x26262a;

  // Expressive Sculpted Eyes: Almond sclera, rich colored iris, dark pupil, bright catchlight, flush eyelid lash & arched brows!
  const irisHex =
    appearance === 'viki'
      ? 0x1da8c8
      : appearance === 'danny'
      ? 0x3b6e8f
      : appearance === 'elena'
      ? 0x3e7a5a
      : appearance === 'player' || appearance === 'mateo'
      ? 0x633a1b
      : seed % 3 === 0
      ? 0x4b321e
      : seed % 3 === 1
      ? 0x3a647a
      : 0x3e5c42;

  const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f6f9, roughness: 0.18, metalness: 0.02 });
  const irisMat = new THREE.MeshStandardMaterial({ color: irisHex, roughness: 0.14, metalness: 0.12 });
  const pupilMat = new THREE.MeshStandardMaterial({ color: 0x090b10, roughness: 0.08 });
  const catchlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const lashMat = new THREE.MeshStandardMaterial({ color: 0x121014, roughness: 0.65 });
  const browMat = new THREE.MeshStandardMaterial({
    color: appearance === 'boss' ? 0x9ca3af : new THREE.Color(hairColorHex).multiplyScalar(0.85).getHex(),
    roughness: 0.78,
  });

  const eyeX = isFemale ? 0.0335 : 0.036;
  const eyeY = 0.015;
  const eyeZ = isFemale ? 0.094 : 0.099;

  for (const s of [-1, 1] as const) {
    const ex = s * eyeX;
    const eyeGrp = new THREE.Group();
    eyeGrp.position.set(ex, eyeY, eyeZ);
    eyeGrp.rotation.y = s * 0.22;

    const sclera = new THREE.Mesh(
      new THREE.SphereGeometry(isFemale ? 0.0155 : 0.0145, highDetail ? 12 : 7, highDetail ? 9 : 6),
      eyeWhiteMat
    );
    sclera.scale.set(1.24, isFemale ? 0.8 : 0.68, 0.52);

    const iris = new THREE.Mesh(new THREE.SphereGeometry(isFemale ? 0.0094 : 0.0086, highDetail ? 10 : 6, 7), irisMat);
    iris.scale.set(1.0, 1.0, 0.34);
    iris.position.set(0, -0.0005, 0.0068);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(isFemale ? 0.0049 : 0.0045, 8, 6), pupilMat);
    pupil.scale.set(1.0, 1.0, 0.3);
    pupil.position.set(0, -0.0005, 0.0086);

    eyeGrp.add(sclera, iris, pupil);

    if (highDetail) {
      // Crisp specular eye catchlight — instant life & warmth!
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.0022, 6, 5), catchlightMat);
      glint.position.set(0.003, 0.0026, 0.0096);
      eyeGrp.add(glint);

      // Sleek curved upper eyeliner / lash hugging right along the upper rim of the iris (NO gap!)
      const lashCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.017 * s, 0.002, 0.005),
        new THREE.Vector3(0.0, isFemale ? 0.0105 : 0.0088, 0.0084),
        new THREE.Vector3((isFemale ? 0.0195 : 0.017) * s, isFemale ? 0.0042 : 0.0018, 0.0048),
      ]);
      const lash = new THREE.Mesh(
        new THREE.TubeGeometry(lashCurve, 8, isFemale ? 0.0021 : 0.0016, 5, false),
        lashMat
      );
      // Soft skin upper-eyelid hood sitting flush just above the lash line!
      const lid = new THREE.Mesh(
        new THREE.SphereGeometry(isFemale ? 0.0168 : 0.0158, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.36),
        skinMat
      );
      lid.scale.set(1.26, isFemale ? 0.8 : 0.72, 0.62);
      lid.position.set(0, 0.0036, 0.0005);
      lid.rotation.x = 0.2;
      eyeGrp.add(lid, lash);
    }

    // Gracefully arched sculpted eyebrow (curved TubeGeometry for highDetail so female brows look super pretty!)
    if (highDetail) {
      const browCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.016 * s, isFemale ? -0.0015 : -0.0022, 0.002),
        new THREE.Vector3(0.003 * s, isFemale ? 0.0032 : 0.0018, 0.0045),
        new THREE.Vector3(0.018 * s, isFemale ? -0.0008 : 0.0012, -0.0015),
      ]);
      const brow = new THREE.Mesh(
        new THREE.TubeGeometry(browCurve, 8, isFemale ? 0.0025 : 0.0039, 5, false),
        browMat
      );
      brow.position.set(ex * 1.01, eyeY + (isFemale ? 0.022 : 0.0195), eyeZ + 0.0045);
      brow.rotation.y = s * 0.22;
      head.add(eyeGrp, brow);
    } else {
      const brow = new THREE.Mesh(
        new THREE.CapsuleGeometry(isFemale ? 0.003 : 0.0042, isFemale ? 0.028 : 0.03, 4, 6),
        browMat
      );
      brow.rotation.z = Math.PI / 2 + s * (isFemale ? 0.05 : 0.08);
      brow.rotation.y = s * 0.24;
      brow.position.set(ex * 1.01, eyeY + (isFemale ? 0.022 : 0.0195), eyeZ + 0.0065);
      head.add(eyeGrp, brow);
    }
  }

  // Softly contoured curved 3D lips centered at local (0,0,0) then placed at (0, mouthY, mouthZ) so Z-flattening NEVER shifts them!
  const lipColor =
    appearance === 'viki'
      ? 0xc45473
      : appearance === 'elena'
      ? 0xd05b74
      : isFemale
      ? 0xc86878
      : new THREE.Color(skinColor).lerp(new THREE.Color(0x9a554c), 0.38).getHex();
  const lipMat = new THREE.MeshStandardMaterial({
    color: lipColor,
    roughness: isFemale ? 0.32 : 0.56,
    metalness: 0.04,
  });
  const mouthY = -0.052;
  const mouthZ = isFemale ? 0.0985 : 0.1055;
  const lipHalfW = isFemale ? 0.021 : 0.023;
  const smileLift = isFemale ? 0.0028 : 0.0014;
  const lipCurveUp = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-lipHalfW, smileLift, -0.0075),
    new THREE.Vector3(-lipHalfW * 0.38, 0.0028, -0.0005),
    new THREE.Vector3(0, 0.0016, 0.001),
    new THREE.Vector3(lipHalfW * 0.38, 0.0028, -0.0005),
    new THREE.Vector3(lipHalfW, smileLift, -0.0075),
  ]);
  const upperLip = new THREE.Mesh(
    new THREE.TubeGeometry(lipCurveUp, highDetail ? 10 : 6, isFemale ? 0.0038 : 0.0032, 6, false),
    lipMat
  );
  upperLip.position.set(0, mouthY, mouthZ);
  upperLip.scale.set(1, 1, 0.72);
  const lipCurveLow = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-lipHalfW * 0.92, smileLift * 0.65, -0.0072),
    new THREE.Vector3(-lipHalfW * 0.35, -0.0022, -0.0005),
    new THREE.Vector3(0, -0.003, 0.0012),
    new THREE.Vector3(lipHalfW * 0.35, -0.0022, -0.0005),
    new THREE.Vector3(lipHalfW * 0.92, smileLift * 0.65, -0.0072),
  ]);
  const lowerLip = new THREE.Mesh(
    new THREE.TubeGeometry(lipCurveLow, highDetail ? 10 : 6, isFemale ? 0.0044 : 0.0035, 6, false),
    lipMat
  );
  lowerLip.position.set(0, mouthY, mouthZ);
  lowerLip.scale.set(1, 1, 0.72);

  head.add(cranium, earL, earR, noseGroup, upperLip, lowerLip);

  // Subtle chic glowing cyan cyber ear-cuff on Viki's right ear
  if (appearance === 'viki') {
    const earCuff = new THREE.Mesh(
      new THREE.TorusGeometry(0.016, 0.0032, 6, 12, Math.PI * 1.15),
      new THREE.MeshStandardMaterial({ color: 0x05d9e8, emissive: 0x05d9e8, emissiveIntensity: 0.85, roughness: 0.2 })
    );
    earCuff.position.set(-0.098, -0.002, -0.004);
    earCuff.rotation.y = Math.PI * 0.45;
    head.add(earCuff);
  }

  // Groomed short beard contour ONLY for non-textured NPCs if needed; Mateo & Dima use realistic painted 5-o'clock stubble!
  const hairMat = new THREE.MeshStandardMaterial({
    color: hairColorHex,
    roughness: isFemale ? 0.42 : 0.56,
    metalness: isFemale ? 0.14 : 0.08,
  });

  if (appearance === 'swat') {
    // Sleek Rounded Ballistic Tactical Helmet + Curved Reflective Blue Visor + NVG Mount
    const helmetMat = new THREE.MeshStandardMaterial({ color: 0x101624, roughness: 0.32, metalness: 0.55 });
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.132, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), helmetMat);
    helmet.scale.set(1.0, 1.05, 1.08);
    helmet.position.set(0, 0.025, -0.004);
    const nvgMount = new THREE.Mesh(new RoundedBoxGeometry(0.048, 0.042, 0.045, 2, 0.01), leatherMat);
    nvgMount.position.set(0, 0.105, 0.125);
    const visor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.126, 0.12, 0.078, 16, 1, true, -Math.PI * 0.36, Math.PI * 0.72),
      new THREE.MeshStandardMaterial({
        color: 0x0284c7,
        roughness: 0.1,
        metalness: 0.92,
        emissive: 0x0369a1,
        emissiveIntensity: 0.45,
        side: THREE.DoubleSide,
      })
    );
    visor.position.set(0, 0.02, 0.01);
    head.add(helmet, nvgMount, visor);
  } else {
    // Sculpted anatomical hair cap with true forehead hairline (NEVER hides eyes!)
    const hairCap = new THREE.Mesh(
      createAnatomicalHairCapGeo(isFemale, highDetail, appearance === 'viki' || appearance === 'elena' ? 1.15 : 1.0),
      hairMat
    );
    head.add(hairCap);

    if (appearance === 'player' || appearance === 'mateo') {
      // Mateo: Sleek low-profile sculpted swept-back hair (flat natural layered waves — ZERO bulbous fingers!)
      const quiffSpecs: Array<{ pts: [number, number, number][]; w0: number; wm: number; w1: number }> = [
        {
          pts: [
            [-0.022, 0.092, 0.098],
            [-0.008, 0.134, 0.082],
            [0.012, 0.144, 0.016],
            [0.016, 0.122, -0.078],
            [0.01, 0.068, -0.118],
          ],
          w0: 0.026,
          wm: 0.046,
          w1: 0.02,
        },
        {
          pts: [
            [0.03, 0.086, 0.092],
            [0.044, 0.128, 0.068],
            [0.056, 0.132, 0.002],
            [0.054, 0.104, -0.078],
            [0.04, 0.052, -0.11],
          ],
          w0: 0.022,
          wm: 0.04,
          w1: 0.018,
        },
        {
          pts: [
            [-0.054, 0.082, 0.08],
            [-0.066, 0.118, 0.054],
            [-0.068, 0.122, -0.012],
            [-0.058, 0.096, -0.082],
            [-0.042, 0.048, -0.108],
          ],
          w0: 0.02,
          wm: 0.036,
          w1: 0.016,
        },
        // Subtle swept side-fringe framing right temple cleanly
        {
          pts: [
            [0.014, 0.116, 0.094],
            [-0.028, 0.102, 0.102],
            [-0.066, 0.076, 0.084],
          ],
          w0: 0.018,
          wm: 0.022,
          w1: 0.007,
        },
      ];
      for (const qs of quiffSpecs) {
        const lock = new THREE.Mesh(
          createHairLockGeo(
            qs.pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
            qs.w0,
            qs.wm,
            qs.w1,
            0.3,
            10,
            7
          ),
          hairMat
        );
        head.add(lock);
      }
    } else if (appearance === 'viki') {
      // Viki: Gorgeous asymmetrical chic neo-noir layered bob with finely tapered tips + sleek curved cyan highlight!
      const bobSpecs: Array<{ pts: [number, number, number][]; w0: number; wm: number; w1: number; isCyan?: boolean }> = [
        // Soft sweeping side-bang curving across upper forehead -> left cheek -> tapered tip!
        {
          pts: [
            [-0.046, 0.115, 0.075],
            [0.012, 0.102, 0.098],
            [0.074, 0.064, 0.082],
            [0.095, -0.015, 0.048],
            [0.076, -0.092, 0.028],
          ],
          w0: 0.024,
          wm: 0.036,
          w1: 0.005,
        },
        // Signature sleek holographic CYAN sculpted accent lock sweeping gracefully along her left cheek!
        {
          pts: [
            [0.032, 0.098, 0.094],
            [0.084, 0.056, 0.08],
            [0.101, -0.016, 0.054],
            [0.084, -0.096, 0.034],
          ],
          w0: 0.01,
          wm: 0.014,
          w1: 0.0035,
          isCyan: true,
        },
        // Right-side cheek-framing curved layered bob lock (tapered tip curving softly toward jaw!)
        {
          pts: [
            [-0.052, 0.11, 0.066],
            [-0.092, 0.058, 0.046],
            [-0.098, -0.018, 0.014],
            [-0.076, -0.094, -0.006],
          ],
          w0: 0.022,
          wm: 0.034,
          w1: 0.005,
        },
        // Left & Right mid-back bob drapes curving inward cleanly at the nape
        {
          pts: [
            [0.058, 0.104, 0.008],
            [0.096, 0.035, -0.034],
            [0.09, -0.048, -0.052],
            [0.064, -0.108, -0.042],
          ],
          w0: 0.024,
          wm: 0.038,
          w1: 0.008,
        },
        {
          pts: [
            [-0.058, 0.104, 0.008],
            [-0.096, 0.035, -0.034],
            [-0.09, -0.048, -0.052],
            [-0.064, -0.108, -0.042],
          ],
          w0: 0.024,
          wm: 0.038,
          w1: 0.008,
        },
        // Smooth layered back bob waves curving inward to the nape
        {
          pts: [
            [0.036, 0.104, -0.062],
            [0.05, 0.024, -0.104],
            [0.044, -0.062, -0.1],
            [0.028, -0.118, -0.072],
          ],
          w0: 0.026,
          wm: 0.042,
          w1: 0.01,
        },
        {
          pts: [
            [0.0, 0.106, -0.072],
            [0.0, 0.022, -0.112],
            [0.0, -0.065, -0.106],
            [0.0, -0.12, -0.076],
          ],
          w0: 0.028,
          wm: 0.044,
          w1: 0.011,
        },
        {
          pts: [
            [-0.036, 0.104, -0.062],
            [-0.05, 0.024, -0.104],
            [-0.044, -0.062, -0.1],
            [-0.028, -0.118, -0.072],
          ],
          w0: 0.026,
          wm: 0.042,
          w1: 0.01,
        },
      ];
      const cyanHairMat = new THREE.MeshStandardMaterial({
        color: 0x05d9e8,
        emissive: 0x06b6d4,
        emissiveIntensity: 0.55,
        roughness: 0.3,
        metalness: 0.18,
      });
      for (const bs of bobSpecs) {
        const lock = new THREE.Mesh(
          createHairLockGeo(
            bs.pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
            bs.w0,
            bs.wm,
            bs.w1,
            bs.isCyan ? 0.52 : 0.38,
            10,
            7
          ),
          bs.isCyan ? cyanHairMat : hairMat
        );
        head.add(lock);
      }
    } else if (appearance === 'danny' || appearance === 'boss') {
      // Danny & Boss: Sleek combed-back executive side-part wave (flatter sculpted profile!)
      const execSpecs: Array<{ pts: [number, number, number][]; w0: number; wm: number; w1: number; silver?: boolean }> = [
        {
          pts: [
            [-0.038, 0.092, 0.094],
            [-0.012, 0.134, 0.076],
            [0.018, 0.14, 0.008],
            [0.02, 0.116, -0.082],
            [0.01, 0.058, -0.118],
          ],
          w0: 0.024,
          wm: 0.044,
          w1: 0.02,
        },
        {
          pts: [
            [0.024, 0.088, 0.092],
            [0.052, 0.128, 0.066],
            [0.064, 0.128, -0.006],
            [0.058, 0.098, -0.082],
            [0.04, 0.048, -0.112],
          ],
          w0: 0.022,
          wm: 0.038,
          w1: 0.018,
        },
        {
          pts: [
            [-0.068, 0.076, 0.07],
            [-0.082, 0.11, 0.034],
            [-0.08, 0.108, -0.038],
            [-0.058, 0.058, -0.104],
          ],
          w0: 0.018,
          wm: 0.03,
          w1: 0.016,
        },
        ...(appearance === 'danny'
          ? [
              {
                pts: [
                  [0.09, 0.04, 0.04],
                  [0.1, 0.046, -0.008],
                  [0.092, 0.034, -0.056],
                ] as [number, number, number][],
                w0: 0.009,
                wm: 0.013,
                w1: 0.007,
                silver: true,
              },
              {
                pts: [
                  [-0.09, 0.04, 0.04],
                  [-0.1, 0.046, -0.008],
                  [-0.092, 0.034, -0.056],
                ] as [number, number, number][],
                w0: 0.009,
                wm: 0.013,
                w1: 0.007,
                silver: true,
              },
            ]
          : []),
      ];
      const silverHairMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.52 });
      for (const es of execSpecs) {
        const lock = new THREE.Mesh(
          createHairLockGeo(
            es.pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
            es.w0,
            es.wm,
            es.w1,
            0.3,
            9,
            6
          ),
          es.silver ? silverHairMat : hairMat
        );
        head.add(lock);
      }
    } else if (appearance === 'elena' || isFemale) {
      // Flowing layered shoulder-length waves framing the cheeks & draping cleanly down the back!
      const lenEnd = appearance === 'elena' ? -0.175 : -0.135;
      const femLocks: Array<[number, number, number][]> = [
        [
          [-0.035, 0.114, 0.08],
          [0.025, 0.098, 0.096],
          [0.082, 0.055, 0.072],
          [0.095, -0.035, 0.035],
          [0.084, lenEnd, 0.012],
        ],
        [
          [-0.052, 0.108, 0.068],
          [-0.088, 0.052, 0.045],
          [-0.098, -0.035, 0.014],
          [-0.085, lenEnd, -0.012],
        ],
        [
          [0.045, 0.102, -0.05],
          [0.062, 0.015, -0.1],
          [0.054, lenEnd + 0.01, -0.092],
        ],
        [
          [0.0, 0.105, -0.068],
          [0.0, 0.015, -0.114],
          [0.0, lenEnd - 0.01, -0.1],
        ],
        [
          [-0.045, 0.102, -0.05],
          [-0.062, 0.015, -0.1],
          [-0.054, lenEnd + 0.01, -0.092],
        ],
      ];
      for (const pts of femLocks) {
        const lock = new THREE.Mesh(
          createHairLockGeo(
            pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
            0.024,
            0.04,
            0.018,
            0.44,
            highDetail ? 9 : 6,
            highDetail ? 7 : 5
          ),
          hairMat
        );
        head.add(lock);
      }
    } else if (!hasHat) {
      // Clean sculpted short wave on top for male NPCs (Dima, civilians, bodyguards!)
      const topWave = new THREE.Mesh(
        createHairLockGeo(
          [
            new THREE.Vector3(0, 0.096, 0.09),
            new THREE.Vector3(0, 0.138, 0.045),
            new THREE.Vector3(0, 0.132, -0.045),
            new THREE.Vector3(0, 0.085, -0.105),
          ],
          0.038,
          0.065,
          0.04,
          0.34,
          6,
          6
        ),
        hairMat
      );
      head.add(topWave);
    }
  }

  if (hasHat) {
    const capMat = new THREE.MeshStandardMaterial({ color: hatColor, roughness: 0.52 });
    const capCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.108, 0.075, 14), capMat);
    capCrown.position.set(0, 0.132, -0.004);
    const capBand = new THREE.Mesh(new THREE.CylinderGeometry(0.111, 0.111, 0.024, 14), leatherMat);
    capBand.position.set(0, 0.095, -0.004);
    const brim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.114, 0.118, 0.016, 12, 1, false, -Math.PI * 0.42, Math.PI * 0.84),
      leatherMat
    );
    brim.position.set(0, 0.088, 0.05);
    brim.rotation.x = 0.15;
    head.add(capCrown, capBand, brim);
    if (appearance === 'police' || appearance === 'gromov') {
      const capEmblem = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 6), goldMat);
      capEmblem.position.set(0, 0.128, 0.112);
      head.add(capEmblem);
    }
  }

  // Sleek Sculpted Aviator Sunglasses (semi-transparent tinted glass + thin metallic frames + ear temples!)
  if (hasShades && appearance !== 'swat') {
    const isLuxuryAviator = appearance === 'danny' || appearance === 'boss';
    const lensMat = new THREE.MeshStandardMaterial({
      color: appearance === 'syndicate' ? 0xc81e30 : isLuxuryAviator ? 0x1b120c : 0x0b0e16,
      roughness: 0.06,
      metalness: 0.88,
      transparent: isLuxuryAviator,
      opacity: isLuxuryAviator ? 0.78 : 0.94,
      emissive: appearance === 'syndicate' ? 0x6b101d : 0x000000,
      emissiveIntensity: 0.35,
    });
    const frameMat = isLuxuryAviator ? goldMat : silverMat;

    // Iconic sleek wide aviator teardrop lens silhouette
    const lensShape = new THREE.Shape();
    lensShape.moveTo(-0.028, 0.016);
    lensShape.quadraticCurveTo(0.0, 0.02, 0.03, 0.014);
    lensShape.quadraticCurveTo(0.032, -0.012, 0.012, -0.022);
    lensShape.quadraticCurveTo(-0.014, -0.023, -0.028, -0.008);
    lensShape.closePath();
    const lensGeo = new THREE.ExtrudeGeometry(lensShape, { depth: 0.004, bevelEnabled: false });

    const shadeZ = eyeZ + 0.019;
    for (const s of [-1, 1] as const) {
      const lens = new THREE.Mesh(lensGeo, lensMat);
      lens.position.set(s * 0.039, eyeY - 0.002, shadeZ);
      lens.scale.x = s;
      lens.rotation.y = s * 0.2;
      // Thin metallic double-bar upper brow rim
      const rim = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.0045, 0.006), frameMat);
      rim.position.set(s * 0.039, eyeY + 0.017, shadeZ + 0.002);
      rim.rotation.y = s * 0.2;
      // Sleek metallic temple arm running back to ear!
      const temple = new THREE.Mesh(new THREE.BoxGeometry(0.0042, 0.0045, 0.105), frameMat);
      temple.position.set(s * 0.084, eyeY + 0.013, shadeZ - 0.052);
      temple.rotation.y = -s * 0.2;
      head.add(lens, rim, temple);
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.0045, 0.006), frameMat);
    bridge.position.set(0, eyeY + 0.016, shadeZ + 0.005);
    head.add(bridge);
  }

  // === TACTICAL 3D STEALTH BALACLAVA / HALF-MASK (fitted to refined head!) ===
  const maskGroup = new THREE.Group();
  if (isProtag) {
    const maskMat = new THREE.MeshStandardMaterial({ color: 0x0b0f19, roughness: 0.74, metalness: 0.15 });
    const maskWrap = new THREE.Mesh(createSculptedHeadGeo(isFemale, false), maskMat);
    maskWrap.scale.set(1.06, 1.04, 1.06);
    const maskNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.068, 0.11, 12), maskMat);
    maskNeck.position.set(0, -0.105, 0.0);
    const maskAccent = new THREE.Mesh(
      new RoundedBoxGeometry(0.11, 0.032, 0.025, 1, 0.008),
      new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x7f1d1d, emissiveIntensity: 0.45, roughness: 0.35 })
    );
    maskAccent.position.set(0, -0.042, eyeZ + 0.016);
    const maskSlit = new THREE.Mesh(
      new RoundedBoxGeometry(0.125, 0.032, 0.025, 1, 0.008),
      new THREE.MeshStandardMaterial({ color: 0x05d9e8, emissive: 0x0284c7, emissiveIntensity: 0.75, roughness: 0.15, metalness: 0.85 })
    );
    maskSlit.position.set(0, eyeY + 0.002, eyeZ + 0.016);
    maskGroup.add(maskWrap, maskNeck, maskAccent, maskSlit);
  }
  maskGroup.visible = false;
  head.add(maskGroup);

  // === 4. SCULPTED SEAMLESS ARMS (VERTEX-MORPH DELTS/BICEPS/TRICEPS/FOREARMS — ZERO FLOATING BALLS!) ===
  const baseArmOffsetX = isFemale ? 0.168 : 0.198;
  interface ArmMuscleRefs {
    upperArm: THREE.Mesh;
    elbow: THREE.Mesh;
    forearm: THREE.Mesh;
    cuff: THREE.Mesh | null;
    handGrp: THREE.Group;
  }

  const buildArm = (side: -1 | 1): { arm: THREE.Group; elbowGroup: THREE.Group; refs: ArmMuscleRefs } => {
    const arm = new THREE.Group();
    arm.position.set(side * baseArmOffsetX, isFemale ? 1.325 : 1.335, 0);

    // Sculpted deltoid sleeve cap nestled seamlessly under the torso shoulder slope!
    const upperRingsBase: LoftRing[] = isFemale
      ? [
          { y: -0.25, rx: 0.036, rz: 0.038 },
          { y: -0.135, rx: 0.043, rz: 0.046 },
          { y: -0.025, rx: 0.047, rz: 0.05, xOff: -side * 0.005 },
          { y: 0.025, rx: 0.041, rz: 0.044, xOff: -side * 0.014 },
          { y: 0.048, rx: 0.022, rz: 0.024, xOff: -side * 0.024 },
        ]
      : [
          { y: -0.26, rx: 0.043, rz: 0.045 },
          { y: -0.135, rx: 0.052, rz: 0.055 },
          { y: -0.025, rx: 0.056, rz: 0.059, xOff: -side * 0.006 },
          { y: 0.026, rx: 0.048, rz: 0.051, xOff: -side * 0.016 },
          { y: 0.052, rx: 0.026, rz: 0.028, xOff: -side * 0.026 },
        ];
    const upperRings = isProtag ? subdivideLoftRings(upperRingsBase, 3) : upperRingsBase;
    const upperGeo = createLoftedGeo(upperRings, limbSeg, true, true);
    if (isProtag) {
      const mt = createAnatomicalMorphTarget(
        upperGeo,
        (x, y, z) => displaceUpperArmMuscle(x, y, z, side, isFemale),
        limbSeg,
        upperRings.length
      );
      if (side < 0) armMorphTargetsL.push(mt);
      else armMorphTargetsR.push(mt);
    }
    const upperArm = new THREE.Mesh(upperGeo, torsoMat);
    upperArm.castShadow = true;

    const elbowGroup = new THREE.Group();
    elbowGroup.position.set(0, isFemale ? -0.255 : -0.265, 0);

    const forearmMat = appearance === 'dima' || appearance === 'beach' ? skinMat : torsoMat;
    const elbow = new THREE.Mesh(new THREE.SphereGeometry(isFemale ? 0.037 : 0.043, sphW, sphH), forearmMat);

    const foreRingsBase: LoftRing[] = isFemale
      ? [
          { y: -0.235, rx: 0.028, rz: 0.03 },
          { y: -0.15, rx: 0.033, rz: 0.036 },
          { y: -0.06, rx: 0.039, rz: 0.042 },
          { y: 0.0, rx: 0.037, rz: 0.039 },
        ]
      : [
          { y: -0.245, rx: 0.033, rz: 0.035 },
          { y: -0.155, rx: 0.039, rz: 0.042 },
          { y: -0.065, rx: 0.046, rz: 0.049 },
          { y: 0.0, rx: 0.043, rz: 0.045 },
        ];
    const foreRings = isProtag ? subdivideLoftRings(foreRingsBase, 2) : foreRingsBase;
    const foreGeo = createLoftedGeo(foreRings, limbSeg, true, true);
    if (isProtag) {
      const mt = createAnatomicalMorphTarget(
        foreGeo,
        (x, y, z) => displaceForearmMuscle(x, y, z, side, isFemale),
        limbSeg,
        foreRings.length
      );
      if (side < 0) armMorphTargetsL.push(mt);
      else armMorphTargetsR.push(mt);
    }
    const forearm = new THREE.Mesh(foreGeo, forearmMat);
    forearm.castShadow = true;

    // Sleek ribbed sleeve cuff (plus subtle luxury watch on left wrist for protagonists!)
    const cuffY = isFemale ? -0.218 : -0.226;
    let cuff: THREE.Mesh | null = null;
    if (forearmMat !== skinMat) {
      cuff = new THREE.Mesh(
        new THREE.CylinderGeometry(isFemale ? 0.031 : 0.036, isFemale ? 0.03 : 0.035, 0.03, limbSeg),
        jacketTrimMat
      );
      cuff.position.y = cuffY;
      elbowGroup.add(cuff);
    }
    if (side === -1 && (isProtag || appearance === 'boss')) {
      const watchBand = new THREE.Mesh(
        new THREE.CylinderGeometry(isFemale ? 0.031 : 0.036, isFemale ? 0.031 : 0.036, 0.016, 10),
        appearance === 'viki' ? silverMat : goldMat
      );
      watchBand.position.y = cuffY - 0.018;
      elbowGroup.add(watchBand);
    }

    // Sculpted Realistic Hand (tapered palm + gently curled fingers + anatomical thumb!)
    const handY = isFemale ? -0.268 : -0.278;
    const handGrp = new THREE.Group();
    handGrp.position.set(0, handY, 0.004);
    const hScale = isFemale ? 0.88 : 1.0;

    const palm = new THREE.Mesh(new RoundedBoxGeometry(0.032 * hScale, 0.068 * hScale, 0.056 * hScale, 1, 0.011), skinMat);
    const fingers = new THREE.Mesh(new RoundedBoxGeometry(0.026 * hScale, 0.052 * hScale, 0.048 * hScale, 1, 0.01), skinMat);
    fingers.position.set(-side * 0.004 * hScale, -0.046 * hScale, 0.004 * hScale);
    fingers.rotation.z = -side * 0.16;
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.0095 * hScale, 0.022 * hScale, 4, 6), skinMat);
    thumb.position.set(-side * 0.006 * hScale, -0.01 * hScale, 0.032 * hScale);
    thumb.rotation.x = 0.42;
    thumb.rotation.z = -side * 0.25;
    handGrp.add(palm, fingers, thumb);

    elbowGroup.add(elbow, forearm, handGrp);
    arm.add(upperArm, elbowGroup);
    return {
      arm,
      elbowGroup,
      refs: { upperArm, elbow, forearm, cuff, handGrp },
    };
  };

  // Register seamless anatomical vertex morph on EVERY torso jacket & tank-top mesh in one clean pass!
  if (isProtag) {
    for (const grp of [jacketGroup, gymTankGroup]) {
      const absWeight = grp === gymTankGroup ? 1.0 : 0.72;
      grp.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.geometry instanceof THREE.BufferGeometry) {
          // Skip small rigid jewelry pendants (dog-tag / tie knot) positioned at non-zero local offset
          if (obj.position.lengthSq() > 0.001) return;
          const seamRings = (obj.userData.seamRings as number | undefined) ?? 0;
          torsoMorphTargets.push(
            createAnatomicalMorphTarget(
              obj.geometry,
              (x, y, z) => displaceTorsoMuscle(x, y, z, isFemale, absWeight),
              seamRings > 0 ? radSeg : 0,
              seamRings
            )
          );
        }
      });
    }
  }

  const { arm: leftArm, elbowGroup: leftElbow, refs: leftArmRefs } = buildArm(-1);
  const { arm: rightArm, elbowGroup: rightElbow, refs: rightArmRefs } = buildArm(1);

  // === INTERACTIVE 3D GYM WORKOUT GEAR (BARBELL + WEIGHT TIERS, PAIR OF DUMBBELLS, BOXING GLOVES!) ===
  const gymBarbell = new THREE.Group();
  const gymBarbellPlatesTier1: THREE.Mesh[] = [];
  const gymBarbellPlatesTier2: THREE.Mesh[] = [];
  const gymDumbbellL = new THREE.Group();
  const gymDumbbellR = new THREE.Group();
  const gymGloveL = new THREE.Group();
  const gymGloveR = new THREE.Group();
  gymBarbell.visible = false;
  gymDumbbellL.visible = false;
  gymDumbbellR.visible = false;
  gymGloveL.visible = false;
  gymGloveR.visible = false;

  if (isProtag) {
    const chromeGymMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.16 });
    const knurlMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.82, roughness: 0.42 });
    const plateBlackMat = new THREE.MeshStandardMaterial({ color: 0x111827, metalness: 0.45, roughness: 0.48 });
    const plateAccentMat = new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x059669,
      emissiveIntensity: 0.35,
      metalness: 0.35,
      roughness: 0.35,
    });
    const plateGoldMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.3,
      metalness: 0.55,
      roughness: 0.3,
    });

    // 1. Olympic 3D Bench-Press Barbell (centered at (0,0,0), shaft along X axis!)
    const barShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 1.76, 10), chromeGymMat);
    barShaft.rotation.z = Math.PI / 2;
    barShaft.castShadow = true;
    gymBarbell.add(barShaft);
    for (const s of [-1, 1] as const) {
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.24, 8), knurlMat);
      grip.rotation.z = Math.PI / 2;
      grip.position.x = s * 0.34;
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.036, 10), chromeGymMat);
      collar.rotation.z = Math.PI / 2;
      collar.position.x = s * 0.56;
      // Base 20kg inner plates (always shown on barbell)
      const p0 = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.044, 16), plateBlackMat);
      p0.rotation.z = Math.PI / 2;
      p0.position.x = s * 0.61;
      const p0Rim = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.012, 6, 16), plateAccentMat);
      p0Rim.rotation.y = Math.PI / 2;
      p0Rim.position.x = s * 0.633;
      // Tier 1 middle plates (100 kg!)
      const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.215, 0.046, 16), plateBlackMat);
      p1.rotation.z = Math.PI / 2;
      p1.position.x = s * 0.675;
      p1.visible = true;
      gymBarbellPlatesTier1.push(p1);
      // Tier 2 Titan outer plates (150 kg!)
      const p2 = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.048, 16), plateGoldMat);
      p2.rotation.z = Math.PI / 2;
      p2.position.x = s * 0.74;
      p2.visible = false;
      gymBarbellPlatesTier2.push(p2);
      gymBarbell.add(grip, collar, p0, p0Rim, p1, p2);
    }
    body.add(gymBarbell);

    // 2. Heavy Hex 3D Dumbbells (attached directly to left & right hands!)
    const buildDumbbellMesh = (target: THREE.Group) => {
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.24, 8), chromeGymMat);
      handle.rotation.z = Math.PI / 2;
      target.add(handle);
      for (const s of [-1, 1] as const) {
        const innerDisk = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.048, 6), plateBlackMat);
        innerDisk.rotation.z = Math.PI / 2;
        innerDisk.position.x = s * 0.1;
        const outerDisk = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.036, 6), plateBlackMat);
        outerDisk.rotation.z = Math.PI / 2;
        outerDisk.position.x = s * 0.142;
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.008, 6, 12), plateAccentMat);
        ring.rotation.y = Math.PI / 2;
        ring.position.x = s * 0.125;
        target.add(innerDisk, outerDisk, ring);
      }
      target.position.set(0, isFemale ? -0.28 : -0.292, 0.025);
    };
    buildDumbbellMesh(gymDumbbellL);
    buildDumbbellMesh(gymDumbbellR);
    leftElbow.add(gymDumbbellL);
    rightElbow.add(gymDumbbellR);

    // 3. Red Leather Boxing Gloves + White Wrist Wraps (attached over fists!)
    const gloveMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.34, metalness: 0.1 });
    const wrapMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.72 });
    const buildGloveMesh = (target: THREE.Group, side: -1 | 1) => {
      const pad = new THREE.Mesh(new THREE.SphereGeometry(0.078, 12, 10), gloveMat);
      pad.scale.set(0.92, 1.15, 1.08);
      pad.position.set(0, -0.015, 0.012);
      const thumbPad = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), gloveMat);
      thumbPad.position.set(-side * 0.052, 0.005, 0.038);
      thumbPad.scale.set(0.8, 1.15, 0.9);
      const wristWrap = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.044, 0.072, 10), wrapMat);
      wristWrap.position.set(0, 0.068, 0);
      target.add(pad, thumbPad, wristWrap);
      target.position.set(0, isFemale ? -0.278 : -0.288, 0.008);
    };
    buildGloveMesh(gymGloveL, -1);
    buildGloveMesh(gymGloveR, 1);
    leftElbow.add(gymGloveL);
    rightElbow.add(gymGloveR);
  }

  const weaponMount = new THREE.Group();
  weaponMount.position.set(0, isFemale ? -0.275 : -0.285, 0.055);
  rightElbow.add(weaponMount);

  const weaponMeshes: Partial<Record<WeaponId, THREE.Group>> = isCrowd ? {} : makeWeaponMeshes();
  for (const wMesh of Object.values(weaponMeshes)) {
    if (wMesh) {
      wMesh.visible = false;
      weaponMount.add(wMesh);
    }
  }

  // === CINEMATIC HAND PROPS FOR CUTSCENES (ONLY BUILT FOR STORY/PLAYABLE CHARACTERS!) ===
  const propPhone = new THREE.Group();
  const propTablet = new THREE.Group();
  const propDrink = new THREE.Group();
  let tabHolo: THREE.Mesh | null = null;
  if (isStoryNpc) {
    const phoneBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.125, 0.015),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.25, metalness: 0.75 })
    );
    const phoneScreen = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.105, 0.017),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    propPhone.add(phoneBody, phoneScreen);
    propPhone.position.set(0.02, -0.285, 0.06);
    propPhone.rotation.set(0.3, -0.4, 0.1);
    propPhone.visible = false;
    rightElbow.add(propPhone);

    const tabBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.018, 0.2),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.3, metalness: 0.7 })
    );
    const tabScreen = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.022, 0.165),
      new THREE.MeshBasicMaterial({ color: 0x05d9e8 })
    );
    tabHolo = new THREE.Mesh(
      new THREE.ConeGeometry(0.14, 0.22, 8, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.26, side: THREE.DoubleSide })
    );
    tabHolo.position.y = 0.12;
    tabHolo.rotation.x = Math.PI;
    propTablet.add(tabBody, tabScreen, tabHolo);
    propTablet.position.set(0.06, -0.285, 0.14);
    propTablet.rotation.set(0.55, 0.25, 0.05);
    propTablet.visible = false;
    leftElbow.add(propTablet);

    const glassStem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.036, 0.09, 8),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.12, metalness: 0.3 })
    );
    const glassCup = new THREE.Mesh(
      new THREE.ConeGeometry(0.072, 0.1, 10),
      new THREE.MeshStandardMaterial({
        color: 0xff2a6d,
        emissive: 0xff2a6d,
        emissiveIntensity: 0.6,
        roughness: 0.18,
      })
    );
    glassCup.rotation.x = Math.PI;
    glassCup.position.y = 0.085;
    const straw = new THREE.Mesh(
      new THREE.CylinderGeometry(0.006, 0.006, 0.11, 6),
      new THREE.MeshBasicMaterial({ color: 0xfef08a })
    );
    straw.position.set(0.025, 0.12, 0);
    straw.rotation.z = -0.35;
    propDrink.add(glassStem, glassCup, straw);
    propDrink.position.set(0, -0.295, 0.07);
    propDrink.rotation.x = Math.PI * 0.48;
    propDrink.visible = false;
  } else {
    propPhone.visible = false;
    propTablet.visible = false;
    propDrink.visible = false;
  }
  rightElbow.add(propDrink);

  body.add(leftLeg, rightLeg, head, leftArm, rightArm);

  let walkPhase = seed * 1.3;
  let currentWeapon: WeaponId = 'fists';
  let currentMuscleNorm = 0.18;
  let currentFatNorm = 0.15;
  let lastAppliedArmMorphL = 0;
  let lastAppliedArmMorphR = 0;
  let gymTankActive = false;

  const setWeapon = (w: WeaponId) => {
    currentWeapon = w;
    for (const [key, mesh] of Object.entries(weaponMeshes)) {
      if (mesh) mesh.visible = key === w;
    }
  };

  let idlePhase = seed * 2.1;

  const animate = (
    dt: number,
    speed: number,
    aiming: boolean,
    punchTimer: number,
    idlePose: IdlePose = 'idle',
    actionProgress = 0,
    recoilTimer = 0,
    comboStep = 0
  ) => {
    idlePhase += dt * 4.2;
    const blend = Math.min(1, dt * 11.5);
    const lerpTo = (cur: number, target: number, k = blend) => cur + (target - cur) * k;

    // Show cinematic hand props automatically for matching cutscene poses!
    propPhone.visible = idlePose === 'phone_call' && speed <= 0.25;
    propTablet.visible = (idlePose === 'hack_tablet' || idlePose === 'inspect_map') && speed <= 0.25;
    propDrink.visible = idlePose === 'toast_drink' && speed <= 0.25;
    if (propTablet.visible && tabHolo) {
      tabHolo.rotation.y += dt * 2.2;
    }

    // Subtle organic chest breathing even when standing still
    body.scale.y = 1 + Math.sin(idlePhase * 0.65) * 0.008;

    // Reset dynamic action rotations smoothly (framerate-independent exponential damping!)
    const decay = Math.exp(-Math.max(0.012, dt) * 14);
    body.rotation.x *= decay;
    body.rotation.y *= decay;
    body.rotation.z *= decay;
    body.position.z *= decay;
    leftArm.rotation.z *= decay;
    rightArm.rotation.z *= decay;
    leftArm.rotation.y *= decay;
    rightArm.rotation.y *= decay;
    leftElbow.rotation.x *= decay;
    rightElbow.rotation.x *= decay;
    leftElbow.rotation.y *= decay;
    rightElbow.rotation.y *= decay;
    leftElbow.rotation.z *= decay;
    rightElbow.rotation.z *= decay;
    leftLeg.rotation.z *= decay;
    rightLeg.rotation.z *= decay;
    leftKnee.rotation.x *= decay;
    rightKnee.rotation.x *= decay;
    head.rotation.x *= decay;
    head.rotation.z *= decay;

    // Live seamless bicep/deltoid pump flex helper (swells vertex-morphed arm muscle smoothly during curls/presses!)
    const setArmPumpFlex = (leftFlex: number, rightFlex: number) => {
      if (!isProtag) return;
      const baseMorph = currentMuscleNorm * (1.0 - currentFatNorm * 0.25);
      const targetL = Math.min(1.25, baseMorph + leftFlex * 0.28);
      const targetR = Math.min(1.25, baseMorph + rightFlex * 0.28);
      if (Math.abs(targetL - lastAppliedArmMorphL) > 0.004) {
        lastAppliedArmMorphL = targetL;
        for (const mt of armMorphTargetsL) applyAnatomicalMorph(mt, targetL);
      }
      if (Math.abs(targetR - lastAppliedArmMorphR) > 0.004) {
        lastAppliedArmMorphR = targetR;
        for (const mt of armMorphTargetsR) applyAnatomicalMorph(mt, targetR);
      }
    };
    setArmPumpFlex(0, 0);

    // Helper that keeps firearms pointing dead-level horizontally forward (NEVER tilted up at the sky!)
    const syncWeaponOrientation = (isAimingPose: boolean, recoilKick = 0) => {
      if (currentWeapon === 'fists' || currentWeapon === 'grenade') {
        weaponMount.rotation.set(0, 0, 0);
        return;
      }
      // Counter-rotate BOTH torso pitch (body.rotation.x) AND shoulder+elbow pitch
      // so the weapon barrel is ALWAYS dead-level horizontal (+Z) even while sprinting!
      const parentPitchX = body.rotation.x + rightArm.rotation.x + rightElbow.rotation.x;
      if (isAimingPose) {
        weaponMount.rotation.x = -parentPitchX - recoilKick * 0.11;
        weaponMount.rotation.y = 0;
        weaponMount.rotation.z = 0;
      } else {
        // Tactical low-ready carry: barrel points slightly downward-forward (~+0.30 rad), NEVER upward!
        weaponMount.rotation.x = -parentPitchX + 0.3;
        weaponMount.rotation.y = 0.08;
        weaponMount.rotation.z = 0;
      }
    };

    if (idlePose === 'roll') {
      // Full 360-degree forward combat dive-roll elevated around hip center (never clips underground!)
      const p = Math.max(0, Math.min(1, actionProgress));
      const arc = Math.sin(p * Math.PI);
      body.rotation.x = p * Math.PI * 2;
      body.position.y = 0.88 * arc + 0.08;
      leftArm.rotation.x = -1.35;
      rightArm.rotation.x = -1.35;
      leftLeg.rotation.x = 1.05;
      rightLeg.rotation.x = 1.05;
      head.rotation.y = 0;
      syncWeaponOrientation(false);
      return;
    }

    if (idlePose === 'bike_ride') {
      // Anatomically accurate sportbike posture:
      // Pelvis firmly on black saddle, torso leaning forward over tank, knees straddling frame,
      // calves bent back onto footpegs, hands gripping the left & right clip-on handlebars!
      const steerTilt = Math.max(-1, Math.min(1, actionProgress));
      const torsoPitch = 0.56 + Math.sin(idlePhase * 0.5) * 0.015;
      body.rotation.x = torsoPitch;
      body.rotation.y = steerTilt * 0.08;
      body.rotation.z = -steerTilt * 0.06;
      // Compensate pivot around y=0 so pelvis (at local y=0.81) stays pinned exactly on the saddle!
      body.position.y = 0.81 * (1 - Math.cos(torsoPitch)) - 0.02;
      body.position.z = -0.81 * Math.sin(torsoPitch);

      // Shoulders reach forward-down toward clip-on grips + natural relaxed elbow bend
      leftArm.rotation.x = -1.16 + steerTilt * 0.08;
      rightArm.rotation.x = -1.16 - steerTilt * 0.08;
      leftArm.rotation.z = -0.18;
      rightArm.rotation.z = 0.18;
      leftArm.rotation.y = 0.08;
      rightArm.rotation.y = -0.08;
      leftElbow.rotation.x = -0.36;
      rightElbow.rotation.x = -0.36;

      // Thighs spread slightly outward around frame/tank, knees bent back onto footpegs!
      leftLeg.rotation.x = -1.34;
      rightLeg.rotation.x = -1.34;
      leftLeg.rotation.z = -0.32;
      rightLeg.rotation.z = 0.32;
      leftKnee.rotation.x = 1.48;
      rightKnee.rotation.x = 1.48;

      // Head lifted level looking ahead down the road & into corners
      head.rotation.x = -torsoPitch * 0.84;
      head.rotation.y = steerTilt * 0.24;
      head.rotation.z = steerTilt * 0.08;
      syncWeaponOrientation(false);
      return;
    }

    if (idlePose === 'bench_sit') {
      // Natural seated bench posture with 90-degree bent knees & relaxed arms
      body.rotation.x = -0.06;
      body.position.y = -0.34;
      body.position.z = 0;
      leftLeg.rotation.x = -1.42;
      rightLeg.rotation.x = -1.42;
      leftLeg.rotation.z = -0.06;
      rightLeg.rotation.z = 0.06;
      leftKnee.rotation.x = 1.44;
      rightKnee.rotation.x = 1.44;
      leftArm.rotation.x = -0.32;
      rightArm.rotation.x = -0.32;
      leftArm.rotation.z = -0.08;
      rightArm.rotation.z = 0.08;
      leftElbow.rotation.x = -0.42;
      rightElbow.rotation.x = -0.42;
      head.rotation.x = 0.04;
      head.rotation.y = Math.sin(idlePhase * 0.3) * 0.22;
      syncWeaponOrientation(false);
      return;
    }

    if (idlePose === 'gym_workout') {
      // Energetic gym curl / overhead press pump animation (used by ambient gym NPCs!)
      const rep = (Math.sin(idlePhase * 2.4) + 1) * 0.5;
      body.rotation.x = -0.06 + rep * 0.08;
      body.position.y = -0.03 + rep * 0.04;
      leftArm.rotation.x = -0.75 - rep * 0.95;
      rightArm.rotation.x = -0.75 - rep * 0.95;
      leftArm.rotation.z = -0.22 - rep * 0.14;
      rightArm.rotation.z = 0.22 + rep * 0.14;
      leftElbow.rotation.x = -0.45 - rep * 1.15;
      rightElbow.rotation.x = -0.45 - rep * 1.15;
      leftLeg.rotation.z = -0.1;
      rightLeg.rotation.z = 0.1;
      head.rotation.x = -0.08 * rep;
      syncWeaponOrientation(false);
      return;
    }

    if (idlePose === 'gym_bench') {
      // === INTERACTIVE BENCH PRESS (SUPINE ON BENCH + ANALYTIC 2-BONE IK KEEPING HANDS LOCKED ON 3D BARBELL!) ===
      const rep = Math.max(0, Math.min(1, actionProgress));
      // Subtle athletic exertion micro-tremor when pressing heavy weight halfway up!
      const strain = Math.sin(rep * Math.PI) * (0.008 + Math.min(1, recoilTimer) * 0.014);
      const tremor = Math.sin(idlePhase * 16) * strain;

      // Lie flat on narrow athletic leather bench pad (back at y=0.55, chest directly beneath rack bar!)
      body.rotation.x = -Math.PI * 0.5;
      body.rotation.y = 0;
      body.rotation.z = tremor * 0.4;
      body.position.set(0, 0.65 + Math.sin(idlePhase * 1.1) * 0.004, 0.94);

      // Knees straddle outside the 42cm bench pad and both sneakers plant firmly flat on the gym floor!
      leftLeg.rotation.set(0.55, 0, -0.48);
      rightLeg.rotation.set(0.55, 0, 0.48);
      leftKnee.rotation.set(1.02, 0, 0);
      rightKnee.rotation.set(1.02, 0, 0);

      // Head resting on bench pad, slight effort chin-tuck when straining
      head.rotation.set(0.08 - rep * 0.06, 0, 0);

      // Analytic 2-bone IK in shoulder-bar plane so BOTH palms stay glued to the barbell shaft at 0..1 rep!
      const L1 = isFemale ? 0.255 : 0.265;
      const L2 = isFemale ? 0.268 : 0.278;
      const shoulderX = Math.abs(rightArm.position.x);
      const shoulderY = rightArm.position.y;
      const gripX = isFemale ? 0.31 : 0.345;
      const barZ = 0.205 + rep * 0.315 + tremor;
      const dx = Math.max(0.02, gripX - shoulderX);
      const d = Math.min(L1 + L2 - 0.008, Math.hypot(dx, barZ));
      const phi = Math.atan2(dx, barZ);
      const cosGamma = Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)));
      const gamma = Math.acos(cosGamma);
      const alpha = phi + gamma; // shoulder abduction flare
      const cosInterior = Math.max(-1, Math.min(1, (L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2)));
      const beta = Math.PI - Math.acos(cosInterior); // elbow flexion back onto bar

      leftArm.rotation.set(-Math.PI * 0.5, 0, -alpha);
      rightArm.rotation.set(-Math.PI * 0.5, 0, alpha);
      leftElbow.rotation.set(0, 0, beta);
      rightElbow.rotation.set(0, 0, -beta);

      gymBarbell.position.set(0, shoulderY - 0.012, barZ);
      gymBarbell.rotation.set(0, 0, tremor * 0.55);

      // Pump pecs & arms dynamically under heavy press!
      const flexAmt = 0.35 + (1 - Math.abs(rep - 0.55) * 1.4) * 0.65;
      setArmPumpFlex(Math.max(0.2, flexAmt), Math.max(0.2, flexAmt));
      syncWeaponOrientation(false);
      return;
    }

    if (idlePose === 'gym_dumbbells') {
      // === INTERACTIVE HEAVY DUMBBELL BICEP CURLS (LIVE BICEP PUMP + ATHLETIC STANCE!) ===
      const rep = Math.max(0, Math.min(1, actionProgress));
      const curlCurve = rep * rep * (3 - 2 * rep); // smoothstep heavy weight curve
      const altBias = comboStep % 2 === 0 ? 1 : -1;
      const leftCurl = Math.max(0, Math.min(1, curlCurve + (altBias > 0 ? 0.06 : -0.04) * Math.sin(rep * Math.PI)));
      const rightCurl = Math.max(0, Math.min(1, curlCurve + (altBias < 0 ? 0.06 : -0.04) * Math.sin(rep * Math.PI)));

      // Planted wide athletic curl stance with realistic slight torso brace!
      body.position.set(0, -0.035 + curlCurve * 0.018, 0);
      body.rotation.x = 0.05 - curlCurve * 0.13;
      body.rotation.y = altBias * 0.05 * Math.sin(rep * Math.PI);
      body.rotation.z = -altBias * 0.035 * Math.sin(rep * Math.PI);

      leftLeg.rotation.set(-0.08, 0, -0.14);
      rightLeg.rotation.set(-0.08, 0, 0.14);
      leftKnee.rotation.set(0.16, 0, 0);
      rightKnee.rotation.set(0.16, 0, 0);

      // Elbows pinned tightly to ribs while forearms curl heavy dumbbells all the way to shoulders!
      leftArm.rotation.set(-0.08 - leftCurl * 0.24, 0, -0.12 - leftCurl * 0.06);
      rightArm.rotation.set(-0.08 - rightCurl * 0.24, 0, 0.12 + rightCurl * 0.06);
      leftElbow.rotation.set(-0.22 - leftCurl * 2.02, 0.12 * leftCurl, 0.06 * leftCurl);
      rightElbow.rotation.set(-0.22 - rightCurl * 2.02, -0.12 * rightCurl, -0.06 * rightCurl);

      head.rotation.set(0.05 - curlCurve * 0.12, Math.sin(idlePhase * 0.35) * 0.08, 0);
      setArmPumpFlex(leftCurl, rightCurl);
      syncWeaponOrientation(false);
      return;
    }

    if (idlePose === 'gym_treadmill') {
      // === INTERACTIVE TREADMILL CARDIO RUN (DYNAMIC STRIDE DRIVEN BY REAL PACE!) ===
      const pace = Math.max(0.15, Math.min(1.35, actionProgress));
      walkPhase += dt * (4.2 + pace * 10.5);
      const s = Math.sin(walkPhase);
      const c = Math.cos(walkPhase);
      const stride = 0.32 + pace * 0.68;

      body.position.set(0, Math.abs(c) * (0.045 + pace * 0.055) - 0.02, 0);
      body.rotation.x = 0.08 + pace * 0.14;
      body.rotation.y = -s * (0.08 + pace * 0.08);
      body.rotation.z = s * 0.035;

      // High-knee athletic sprint stride on moving treadmill deck
      leftLeg.rotation.set(s * stride * 0.95, 0, -0.04);
      rightLeg.rotation.set(-s * stride * 0.95, 0, 0.04);
      leftKnee.rotation.set(Math.max(0.12, -s * stride * 0.95 + 0.42 + pace * 0.35), 0, 0);
      rightKnee.rotation.set(Math.max(0.12, s * stride * 0.95 + 0.42 + pace * 0.35), 0, 0);

      // Bent runner arms pumping briskly opposite legs
      leftArm.rotation.set(-s * stride * 0.9 - 0.22, 0, -0.14);
      rightArm.rotation.set(s * stride * 0.9 - 0.22, 0, 0.14);
      leftElbow.rotation.set(-1.28 - pace * 0.32 + s * 0.25, 0, 0.14);
      rightElbow.rotation.set(-1.28 - pace * 0.32 - s * 0.25, 0, -0.14);

      head.rotation.set(-0.08 - pace * 0.06, s * 0.04, 0);
      setArmPumpFlex(0.25, 0.25);
      syncWeaponOrientation(false);
      return;
    }

    if (idlePose === 'gym_boxing') {
      // === INTERACTIVE HEAVY PUNCHING BAG COMBO (4-STRIKE BOXING: JAB / CROSS / HOOK / UPPERCUT!) ===
      const strike = Math.max(0, Math.min(1, actionProgress));
      // Sharp fast extension + snappy retraction curve
      const snap = strike > 0 ? Math.sin(Math.min(1, strike * 1.25) * Math.PI) : 0;
      const bounce = Math.sin(idlePhase * 1.9);
      const sway = Math.cos(idlePhase * 1.3);

      // Classic orthodox boxing guard stance (left foot forward, high gloves protecting chin!)
      body.position.set(0, -0.055 + Math.abs(bounce) * 0.025, snap * 0.065);
      body.rotation.x = 0.1 + snap * 0.08;
      body.rotation.y = 0.28 + sway * 0.07;
      body.rotation.z = sway * 0.04;

      leftLeg.rotation.set(-0.28, 0, -0.14);
      rightLeg.rotation.set(0.26, 0, 0.14);
      leftKnee.rotation.set(0.32, 0, 0);
      rightKnee.rotation.set(0.28, 0, 0);

      // Guard baseline (both gloves held high near cheekbones)
      leftArm.rotation.set(-0.78 + bounce * 0.06, 0.22, -0.22);
      rightArm.rotation.set(-0.72 - bounce * 0.06, -0.22, 0.22);
      leftElbow.rotation.set(-1.52, 0, 0.28);
      rightElbow.rotation.set(-1.58, 0, -0.28);
      head.rotation.set(-0.08, -0.24 - sway * 0.05, 0.04);

      const moveIdx = Math.abs(comboStep) % 4;
      if (snap > 0.01) {
        if (moveIdx === 0) {
          // 0: Crisp Left Jab!
          body.rotation.y -= snap * 0.42;
          leftArm.rotation.set(-1.55 * snap + -0.78 * (1 - snap), 0.12, -0.08);
          leftElbow.rotation.set(-1.52 * (1 - snap) - 0.08 * snap, 0, 0.06);
          head.rotation.y = -body.rotation.y * 0.78;
        } else if (moveIdx === 1) {
          // 1: Heavy Right Cross with full hip torque!
          body.rotation.y += snap * 0.72;
          body.rotation.x += snap * 0.1;
          rightArm.rotation.set(-1.58 * snap + -0.72 * (1 - snap), -0.1, 0.06);
          rightElbow.rotation.set(-1.58 * (1 - snap) - 0.06 * snap, 0, -0.05);
          head.rotation.y = -body.rotation.y * 0.78;
        } else if (moveIdx === 2) {
          // 2: Whipping Left Hook!
          body.rotation.y -= snap * 0.85;
          body.rotation.z -= snap * 0.12;
          leftArm.rotation.set(-1.35 * snap + -0.78 * (1 - snap), -0.65 * snap, -0.78 * snap);
          leftElbow.rotation.set(-1.42, 0.55 * snap, 0.45 * snap);
          head.rotation.y = -body.rotation.y * 0.72;
        } else {
          // 3: Explosive Right Uppercut!
          body.position.y += (strike < 0.35 ? -0.06 : 0.07) * snap;
          body.rotation.y += snap * 0.65;
          body.rotation.x -= snap * 0.16;
          rightArm.rotation.set(-1.95 * snap + -0.45 * (1 - snap), -0.15, 0.24 * snap);
          rightElbow.rotation.set(-1.48, 0, -0.25);
          head.rotation.y = -body.rotation.y * 0.75;
        }
      }
      setArmPumpFlex(0.45 + snap * 0.45, 0.45 + snap * 0.45);
      syncWeaponOrientation(false);
      return;
    }

    if (idlePose === 'tumble') {
      // Yanked-out car driver / high-speed bailout backward tumble on asphalt!
      const p = Math.max(0, Math.min(1, actionProgress));
      if (p < 0.65) {
        const tp = p / 0.65;
        body.rotation.x = -Math.PI * 0.55 * Math.sin(tp * Math.PI * 0.85) - tp * Math.PI * 0.45;
        body.rotation.z = Math.sin(tp * Math.PI * 2) * 0.45;
        body.position.y = Math.max(-0.45, 0.25 * Math.sin(tp * Math.PI) - tp * 0.45);
        leftArm.rotation.x = -2.2;
        rightArm.rotation.x = -2.0;
        leftLeg.rotation.x = 0.6;
        rightLeg.rotation.x = -0.45;
      } else {
        // Scramble back up onto feet
        const gp = (p - 0.65) / 0.35;
        body.rotation.x = -Math.PI * 0.48 * (1 - gp);
        body.position.y = -0.35 * (1 - gp);
        leftArm.rotation.x = -0.8 * (1 - gp);
        rightArm.rotation.x = -0.8 * (1 - gp);
        leftLeg.rotation.x = 0.45 * (1 - gp);
        rightLeg.rotation.x = -0.25 * (1 - gp);
      }
      return;
    }

    if (idlePose === 'door_open') {
      // Grab car handle and pull driver door open!
      const p = Math.max(0, Math.min(1, actionProgress));
      const reach = Math.sin(p * Math.PI);
      body.rotation.y = -0.35 * reach;
      body.position.y = -0.04 * reach;
      leftArm.rotation.x = -1.35 * reach;
      leftArm.rotation.z = -0.25 * reach;
      rightArm.rotation.x = -0.35 * reach;
      leftLeg.rotation.x = 0.2 * reach;
      rightLeg.rotation.x = -0.2 * reach;
      return;
    }

    if (idlePose === 'hijack') {
      // Two-handed forceful grab & yank throwing occupied driver out of the car!
      const p = Math.max(0, Math.min(1, actionProgress));
      const yank = Math.sin(p * Math.PI);
      body.rotation.y = (p < 0.45 ? 0.45 : -0.65) * yank;
      body.rotation.x = 0.22 * yank;
      body.position.y = -0.06 * yank;
      leftArm.rotation.x = -1.65 * yank;
      rightArm.rotation.x = -1.55 * yank;
      leftArm.rotation.z = -0.35 * yank;
      rightArm.rotation.z = 0.35 * yank;
      leftLeg.rotation.x = -0.35 * yank;
      rightLeg.rotation.x = 0.35 * yank;
      return;
    }

    if (idlePose === 'climb_in') {
      // Duck head & slide smoothly into the car seat!
      const p = Math.max(0, Math.min(1, actionProgress));
      body.rotation.x = 0.32 * Math.sin(p * Math.PI);
      body.position.y = -0.28 * p;
      leftArm.rotation.x = -0.95;
      rightArm.rotation.x = -0.85;
      leftLeg.rotation.x = -0.85 * Math.sin(p * Math.PI);
      rightLeg.rotation.x = 0.45 * Math.sin(p * Math.PI);
      return;
    }

    if (idlePose === 'jump') {
      // Silky GTA VI Athletic Running Jump (Takeoff crouch -> Gravity parabola -> Running stride / Standing tuck -> Soft landing)!
      const p = Math.max(0, Math.min(1, actionProgress));
      const isRunningJump = speed > 1.25;
      const holdingGun = currentWeapon !== 'fists' && currentWeapon !== 'grenade';

      if (p < 0.13) {
        // Quick athletic knee-bend push-off
        const t = p / 0.13;
        body.position.y = -0.14 * Math.sin(t * Math.PI * 0.5);
        body.rotation.x = (isRunningJump ? 0.24 : 0.16) * t;
        leftLeg.rotation.x = -0.38 * t;
        rightLeg.rotation.x = (isRunningJump ? 0.34 : -0.24) * t;
        leftArm.rotation.x = 0.45 * t;
        rightArm.rotation.x = aiming && holdingGun ? -Math.PI * 0.47 : holdingGun ? -0.35 : 0.35 * t;
      } else if (p < 0.85) {
        // True gravity parabola arc (peak height 1.02m)
        const u = (p - 0.13) / 0.72;
        const air = 4 * u * (1 - u);
        const stride = Math.sin(u * Math.PI * 0.94);
        body.position.y = (isRunningJump ? 1.02 : 0.94) * air;
        if (isRunningJump) {
          // Dynamic forward hurdle stride leap!
          body.rotation.x = 0.18 * air + 0.08;
          leftLeg.rotation.x = -0.82 * stride;
          rightLeg.rotation.x = 0.64 * stride;
          leftArm.rotation.x = -0.92 * stride;
          rightArm.rotation.x =
            aiming && holdingGun ? -Math.PI * 0.47 : holdingGun ? -0.45 : 0.65 * stride;
          leftArm.rotation.z = -0.16 * air;
          rightArm.rotation.z = aiming && holdingGun ? 0 : 0.16 * air;
        } else {
          // Clean vertical jump tuck
          body.rotation.x = 0.1 * air;
          leftLeg.rotation.x = -0.52 * air;
          rightLeg.rotation.x = -0.34 * air;
          leftArm.rotation.x = -0.85 * air;
          rightArm.rotation.x = aiming && holdingGun ? -Math.PI * 0.47 : holdingGun ? -0.38 : -0.78 * air;
          leftArm.rotation.z = -0.24 * air;
          rightArm.rotation.z = aiming && holdingGun ? 0 : 0.24 * air;
        }
      } else {
        // Cushioned landing compression seamlessly blending back into run stride
        const l = (p - 0.85) / 0.15;
        const land = Math.sin(l * Math.PI);
        body.position.y = -0.13 * land;
        body.rotation.x = (isRunningJump ? 0.2 : 0.14) * land;
        leftLeg.rotation.x = -0.32 * land;
        rightLeg.rotation.x = (isRunningJump ? 0.24 : -0.2) * land;
        leftArm.rotation.x = -0.25 * land;
        rightArm.rotation.x = aiming && holdingGun ? -Math.PI * 0.47 : holdingGun ? -0.32 : -0.2 * land;
      }

      if (aiming && (currentWeapon === 'smg' || currentWeapon === 'rifle')) {
        leftArm.rotation.x = -1.3;
        leftArm.rotation.z = 0.4;
      }
      syncWeaponOrientation(aiming && holdingGun, recoilTimer > 0 ? Math.sin(Math.min(1, recoilTimer * 6) * Math.PI) : 0);
      return;
    }

    if (idlePose === 'surrender') {
      // Hands raised high above head when police attempt 1★ arrest!
      body.position.y = Math.sin(idlePhase * 0.7) * 0.02;
      leftArm.rotation.x = -2.65;
      rightArm.rotation.x = -2.65;
      leftArm.rotation.z = -0.35;
      rightArm.rotation.z = 0.35;
      leftLeg.rotation.x *= 0.8;
      rightLeg.rotation.x *= 0.8;
      head.rotation.y = Math.sin(idlePhase * 1.4) * 0.32;
      syncWeaponOrientation(false);
      return;
    }

    if (speed > 0.25) {
      walkPhase += dt * Math.min(14, speed * 1.9);
      const runFactor = Math.min(1, Math.max(0, (speed - 2.0) / 7.0));
      const swing = Math.sin(walkPhase) * Math.min(0.88, speed * 0.125);
      const holdingGun = currentWeapon !== 'fists' && currentWeapon !== 'grenade';
      leftLeg.rotation.x = swing;
      rightLeg.rotation.x = -swing;
      // Natural articulated knee flexion on swing-through recovery & landing cushion!
      const lBend = Math.max(0, Math.sin(walkPhase - 0.55));
      const rBend = Math.max(0, Math.sin(walkPhase + Math.PI - 0.55));
      const kneeAmp = 0.48 + runFactor * 0.65;
      leftKnee.rotation.x = lBend * kneeAmp + 0.08;
      rightKnee.rotation.x = rBend * kneeAmp + 0.08;

      if (idlePose === 'panic') {
        leftArm.rotation.x = -Math.PI * 0.85 + Math.sin(walkPhase * 1.5) * 0.25;
        rightArm.rotation.x = -Math.PI * 0.85 - Math.sin(walkPhase * 1.5) * 0.25;
        leftArm.rotation.z = -0.2;
        rightArm.rotation.z = 0.2;
        leftElbow.rotation.x = -0.42;
        rightElbow.rotation.x = -0.42;
      } else {
        const armSwing = swing * (0.75 + runFactor * 0.32);
        leftArm.rotation.x = -armSwing;
        rightArm.rotation.x =
          aiming && holdingGun
            ? -Math.PI * 0.47
            : holdingGun
            ? -0.34 + armSwing * 0.25
            : armSwing;
        leftArm.rotation.z = lerpTo(leftArm.rotation.z, -0.06);
        rightArm.rotation.z = lerpTo(rightArm.rotation.z, aiming && holdingGun ? 0 : 0.06);
        // Natural athletic elbow bend during walk & sprint!
        const elbowBase = -(0.24 + runFactor * 0.58);
        leftElbow.rotation.x = elbowBase - Math.max(0, -armSwing) * 0.28;
        rightElbow.rotation.x =
          aiming && holdingGun ? -0.06 : holdingGun ? -0.34 : elbowBase - Math.max(0, armSwing) * 0.28;
        if (aiming && (currentWeapon === 'smg' || currentWeapon === 'rifle')) {
          leftArm.rotation.x = -1.26;
          leftArm.rotation.z = 0.38;
          leftElbow.rotation.x = -0.32;
        }
      }
      // Subtle organic torso counter-twist, weight shift & forward sprint lean!
      body.rotation.x = 0.03 + runFactor * 0.13;
      body.rotation.y = aiming && holdingGun ? -0.14 : -swing * (0.1 + runFactor * 0.06);
      body.rotation.z = swing * 0.025;
      body.position.y = Math.abs(Math.cos(walkPhase)) * (0.042 + runFactor * 0.026);
      head.rotation.y *= 0.85;
    } else {
      leftLeg.rotation.x *= 0.8;
      rightLeg.rotation.x *= 0.8;
      if (idlePose === 'dance') {
        const beat = Math.sin(idlePhase * 1.9);
        body.position.y = Math.abs(beat) * 0.11;
        leftArm.rotation.x = -1.65 + beat * 0.55;
        rightArm.rotation.x = -1.65 - beat * 0.55;
        leftArm.rotation.z = -0.35 + beat * 0.2;
        rightArm.rotation.z = 0.35 - beat * 0.2;
        head.rotation.y = Math.sin(idlePhase) * 0.25;
      } else if (idlePose === 'wave') {
        body.position.y = Math.sin(idlePhase * 0.7) * 0.02;
        leftArm.rotation.x *= 0.8;
        leftArm.rotation.z *= 0.8;
        rightArm.rotation.x = -2.35;
        rightArm.rotation.z = 0.25 + Math.sin(idlePhase * 2.2) * 0.38;
        head.rotation.y = Math.sin(idlePhase * 0.6) * 0.15;
      } else if (idlePose === 'talk') {
        body.position.y = Math.sin(idlePhase * 0.8) * 0.015;
        leftArm.rotation.x = -0.55 + Math.sin(idlePhase * 1.3) * 0.25;
        rightArm.rotation.x = -0.65 + Math.cos(idlePhase * 1.5) * 0.28;
        leftArm.rotation.z = -0.14 + Math.sin(idlePhase * 1.1) * 0.1;
        rightArm.rotation.z = 0.14 - Math.cos(idlePhase * 1.2) * 0.1;
        head.rotation.y = Math.sin(idlePhase * 0.9) * 0.24;
        head.rotation.x = Math.sin(idlePhase * 1.6) * 0.08;
      } else if (idlePose === 'talk_emphatic') {
        // Expressive cinema dialogue: smooth blended two-hand gestures, shoulder weight shift, expressive head beats!
        const g1 = Math.sin(idlePhase * 1.65);
        const g2 = Math.cos(idlePhase * 1.25);
        body.position.y = lerpTo(body.position.y, Math.abs(g1) * 0.024);
        body.rotation.y = lerpTo(body.rotation.y, g2 * 0.16);
        body.rotation.x = lerpTo(body.rotation.x, 0.05 + Math.max(0, g1) * 0.06);
        leftLeg.rotation.x = lerpTo(leftLeg.rotation.x, 0.08 * g2);
        rightLeg.rotation.x = lerpTo(rightLeg.rotation.x, -0.08 * g2);
        leftArm.rotation.x = lerpTo(leftArm.rotation.x, -0.92 + g1 * 0.44);
        rightArm.rotation.x = lerpTo(rightArm.rotation.x, -1.04 - g2 * 0.48);
        leftArm.rotation.z = lerpTo(leftArm.rotation.z, -0.28 + g2 * 0.18);
        rightArm.rotation.z = lerpTo(rightArm.rotation.z, 0.28 - g1 * 0.18);
        head.rotation.y = lerpTo(head.rotation.y, g2 * 0.24);
        head.rotation.x = lerpTo(head.rotation.x, g1 * 0.12);
        head.rotation.z = lerpTo(head.rotation.z, Math.sin(idlePhase * 0.9) * 0.07);
      } else if (idlePose === 'point') {
        // Dramatic pointing toward landmark/car/city with smooth torso twist!
        const pulse = Math.sin(idlePhase * 1.4);
        body.position.y = lerpTo(body.position.y, 0.015 * pulse);
        body.rotation.y = lerpTo(body.rotation.y, -0.24);
        body.rotation.x = lerpTo(body.rotation.x, 0.06);
        rightArm.rotation.x = lerpTo(rightArm.rotation.x, -1.52 + pulse * 0.12);
        rightArm.rotation.z = lerpTo(rightArm.rotation.z, 0.12 + pulse * 0.07);
        leftArm.rotation.x = lerpTo(leftArm.rotation.x, -0.35 + pulse * 0.1);
        leftArm.rotation.z = lerpTo(leftArm.rotation.z, -0.14);
        head.rotation.y = lerpTo(head.rotation.y, 0.2 + pulse * 0.12);
        head.rotation.x = lerpTo(head.rotation.x, -0.05);
      } else if (idlePose === 'cross_arms') {
        const breath = Math.sin(idlePhase * 0.65);
        body.position.y = lerpTo(body.position.y, breath * 0.012);
        body.rotation.y = lerpTo(body.rotation.y, 0.16);
        body.rotation.x = lerpTo(body.rotation.x, -0.04);
        leftArm.rotation.x = lerpTo(leftArm.rotation.x, -1.05);
        rightArm.rotation.x = lerpTo(rightArm.rotation.x, -1.05);
        leftArm.rotation.z = lerpTo(leftArm.rotation.z, 0.46);
        rightArm.rotation.z = lerpTo(rightArm.rotation.z, -0.46);
        head.rotation.x = lerpTo(head.rotation.x, Math.sin(idlePhase * 1.1) * 0.09);
        head.rotation.y = lerpTo(head.rotation.y, Math.sin(idlePhase * 0.45) * 0.14);
      } else if (idlePose === 'phone_call') {
        const g = Math.sin(idlePhase * 1.6);
        body.position.y = lerpTo(body.position.y, Math.abs(g) * 0.015);
        body.rotation.y = lerpTo(body.rotation.y, Math.sin(idlePhase * 0.55) * 0.12);
        rightArm.rotation.x = lerpTo(rightArm.rotation.x, -2.18);
        rightArm.rotation.z = lerpTo(rightArm.rotation.z, -0.26);
        leftArm.rotation.x = lerpTo(leftArm.rotation.x, -0.65 + g * 0.34);
        leftArm.rotation.z = lerpTo(leftArm.rotation.z, -0.22 + g * 0.14);
        head.rotation.z = lerpTo(head.rotation.z, 0.13);
        head.rotation.x = lerpTo(head.rotation.x, g * 0.08);
        head.rotation.y = lerpTo(head.rotation.y, Math.sin(idlePhase * 0.7) * 0.18);
      } else if (idlePose === 'lean_cool') {
        const sway = Math.sin(idlePhase * 0.6);
        body.position.y = lerpTo(body.position.y, -0.03 + sway * 0.01);
        body.rotation.x = lerpTo(body.rotation.x, -0.09);
        body.rotation.z = lerpTo(body.rotation.z, 0.06 * sway);
        leftLeg.rotation.x = lerpTo(leftLeg.rotation.x, 0.16);
        rightLeg.rotation.x = lerpTo(rightLeg.rotation.x, -0.1);
        leftArm.rotation.x = lerpTo(leftArm.rotation.x, -0.25);
        leftArm.rotation.z = lerpTo(leftArm.rotation.z, -0.18);
        rightArm.rotation.x = lerpTo(rightArm.rotation.x, -0.5 + sway * 0.16);
        rightArm.rotation.z = lerpTo(rightArm.rotation.z, 0.12);
        head.rotation.y = lerpTo(head.rotation.y, sway * 0.22);
      } else if (idlePose === 'aim_standoff' || idlePose === 'draw_weapon') {
        const breath = Math.sin(idlePhase * 1.2);
        const snap = idlePose === 'draw_weapon' ? Math.min(1, actionProgress * 2.8) : 1;
        body.position.y = lerpTo(body.position.y, -0.04 + breath * 0.015);
        body.rotation.y = lerpTo(body.rotation.y, -0.25 * snap);
        body.rotation.x = lerpTo(body.rotation.x, 0.07 * snap);
        rightArm.rotation.x = lerpTo(rightArm.rotation.x, (-Math.PI * 0.48 + breath * 0.04) * snap);
        rightArm.rotation.z = lerpTo(rightArm.rotation.z, 0.04);
        leftArm.rotation.x = lerpTo(leftArm.rotation.x, (-1.25 + breath * 0.04) * snap);
        leftArm.rotation.z = lerpTo(leftArm.rotation.z, 0.35 * snap);
        leftLeg.rotation.x = lerpTo(leftLeg.rotation.x, 0.22 * snap);
        rightLeg.rotation.x = lerpTo(rightLeg.rotation.x, -0.22 * snap);
        head.rotation.y = lerpTo(head.rotation.y, 0.22 * snap);
      } else if (idlePose === 'nod_agree') {
        const nod = Math.sin(idlePhase * 1.9);
        body.position.y = lerpTo(body.position.y, Math.max(0, nod) * 0.014);
        head.rotation.x = lerpTo(head.rotation.x, Math.max(-0.04, nod * 0.2));
        head.rotation.y = lerpTo(head.rotation.y, Math.sin(idlePhase * 0.5) * 0.11);
        leftArm.rotation.x = lerpTo(leftArm.rotation.x, -0.42 + nod * 0.14);
        rightArm.rotation.x = lerpTo(rightArm.rotation.x, -0.52 - nod * 0.14);
        leftArm.rotation.z = lerpTo(leftArm.rotation.z, -0.14);
        rightArm.rotation.z = lerpTo(rightArm.rotation.z, 0.14);
      } else if (idlePose === 'hack_tablet') {
        const tap = Math.sin(idlePhase * 3.8);
        body.position.y = lerpTo(body.position.y, -0.02 + Math.sin(idlePhase * 0.9) * 0.01);
        body.rotation.x = lerpTo(body.rotation.x, 0.08);
        head.rotation.x = lerpTo(head.rotation.x, 0.24);
        head.rotation.y = lerpTo(head.rotation.y, Math.sin(idlePhase * 0.7) * 0.1);
        leftArm.rotation.x = lerpTo(leftArm.rotation.x, -1.08 + tap * 0.05);
        leftArm.rotation.z = lerpTo(leftArm.rotation.z, 0.28);
        rightArm.rotation.x = lerpTo(rightArm.rotation.x, -1.02 - tap * 0.1);
        rightArm.rotation.z = lerpTo(rightArm.rotation.z, -0.26);
      } else if (idlePose === 'inspect_map') {
        // Holding glowing holo-tablet in left hand while gesturing/explaining tactical route with right hand!
        const g = Math.sin(idlePhase * 1.5);
        body.position.y = lerpTo(body.position.y, -0.03);
        body.rotation.x = lerpTo(body.rotation.x, 0.14);
        body.rotation.y = lerpTo(body.rotation.y, -0.12 + g * 0.12);
        leftArm.rotation.x = lerpTo(leftArm.rotation.x, -1.12);
        leftArm.rotation.z = lerpTo(leftArm.rotation.z, 0.25);
        rightArm.rotation.x = lerpTo(rightArm.rotation.x, -1.2 + g * 0.26);
        rightArm.rotation.z = lerpTo(rightArm.rotation.z, -0.18 + g * 0.22);
        head.rotation.x = lerpTo(head.rotation.x, 0.2 + Math.cos(idlePhase * 1.1) * 0.08);
        head.rotation.y = lerpTo(head.rotation.y, g * 0.18);
      } else if (idlePose === 'fist_bump') {
        // Friendly squad fist-bump / dap-up with rhythmic forward lean and warm nod!
        const bump = Math.pow(Math.max(0, Math.sin(idlePhase * 1.35)), 2);
        body.position.y = lerpTo(body.position.y, 0.02 * bump);
        body.rotation.x = lerpTo(body.rotation.x, 0.14 * bump);
        body.rotation.y = lerpTo(body.rotation.y, -0.18 * bump);
        rightArm.rotation.x = lerpTo(rightArm.rotation.x, -0.85 - 0.65 * bump);
        rightArm.rotation.z = lerpTo(rightArm.rotation.z, -0.12 + 0.15 * bump);
        leftArm.rotation.x = lerpTo(leftArm.rotation.x, -0.3 + 0.1 * bump);
        leftArm.rotation.z = lerpTo(leftArm.rotation.z, -0.14);
        head.rotation.x = lerpTo(head.rotation.x, 0.16 * bump);
      } else if (idlePose === 'hands_on_hips') {
        // Heroic confident squad leader stance!
        const sway = Math.sin(idlePhase * 0.7);
        body.position.y = lerpTo(body.position.y, 0.015 * sway);
        body.rotation.x = lerpTo(body.rotation.x, -0.05);
        body.rotation.y = lerpTo(body.rotation.y, sway * 0.14);
        leftArm.rotation.x = lerpTo(leftArm.rotation.x, -0.35);
        rightArm.rotation.x = lerpTo(rightArm.rotation.x, -0.35);
        leftArm.rotation.z = lerpTo(leftArm.rotation.z, -0.45);
        rightArm.rotation.z = lerpTo(rightArm.rotation.z, 0.45);
        head.rotation.y = lerpTo(head.rotation.y, sway * 0.22);
        head.rotation.x = lerpTo(head.rotation.x, -0.06);
      } else if (idlePose === 'shrug_skeptic') {
        // Expressive palm-up shrug + head tilt!
        const sh = 0.5 + 0.5 * Math.sin(idlePhase * 1.4);
        body.position.y = lerpTo(body.position.y, 0.02 * sh);
        body.rotation.x = lerpTo(body.rotation.x, -0.04 * sh);
        leftArm.rotation.x = lerpTo(leftArm.rotation.x, -0.85 - 0.25 * sh);
        rightArm.rotation.x = lerpTo(rightArm.rotation.x, -0.85 - 0.25 * sh);
        leftArm.rotation.z = lerpTo(leftArm.rotation.z, -0.42 - 0.22 * sh);
        rightArm.rotation.z = lerpTo(rightArm.rotation.z, 0.42 + 0.22 * sh);
        head.rotation.z = lerpTo(head.rotation.z, 0.2 * sh);
        head.rotation.y = lerpTo(head.rotation.y, Math.sin(idlePhase * 0.8) * 0.18);
      } else if (idlePose === 'salute') {
        // Crisp tactical salute!
        body.position.y = lerpTo(body.position.y, 0.02);
        body.rotation.x = lerpTo(body.rotation.x, -0.04);
        rightArm.rotation.x = lerpTo(rightArm.rotation.x, -2.42);
        rightArm.rotation.z = lerpTo(rightArm.rotation.z, -0.22);
        leftArm.rotation.x = lerpTo(leftArm.rotation.x, -0.05);
        leftArm.rotation.z = lerpTo(leftArm.rotation.z, -0.08);
        head.rotation.x = lerpTo(head.rotation.x, -0.05);
      } else if (idlePose === 'laugh_warm') {
        // Genuine upbeat laugh with head tilt back & rhythmic shoulder chuckle!
        const ch = Math.sin(idlePhase * 3.1);
        body.position.y = lerpTo(body.position.y, Math.abs(ch) * 0.035);
        body.rotation.x = lerpTo(body.rotation.x, -0.14 - Math.abs(ch) * 0.06);
        leftArm.rotation.x = lerpTo(leftArm.rotation.x, -0.65 + ch * 0.22);
        rightArm.rotation.x = lerpTo(rightArm.rotation.x, -0.75 - ch * 0.22);
        leftArm.rotation.z = lerpTo(leftArm.rotation.z, -0.24);
        rightArm.rotation.z = lerpTo(rightArm.rotation.z, 0.24);
        head.rotation.x = lerpTo(head.rotation.x, -0.22 - ch * 0.08);
        head.rotation.y = lerpTo(head.rotation.y, Math.sin(idlePhase * 1.1) * 0.16);
      } else if (idlePose === 'brace_cover') {
        // Tense low crouch behind cover scanning surroundings!
        const scan = Math.sin(idlePhase * 1.3);
        body.position.y = lerpTo(body.position.y, -0.26);
        body.rotation.x = lerpTo(body.rotation.x, 0.24);
        body.rotation.y = lerpTo(body.rotation.y, scan * 0.28);
        leftLeg.rotation.x = lerpTo(leftLeg.rotation.x, -0.62);
        rightLeg.rotation.x = lerpTo(rightLeg.rotation.x, 0.52);
        rightArm.rotation.x = lerpTo(rightArm.rotation.x, -1.1);
        leftArm.rotation.x = lerpTo(leftArm.rotation.x, -0.95);
        head.rotation.y = lerpTo(head.rotation.y, scan * 0.42);
      } else if (idlePose === 'toast_drink') {
        // Raising a glowing cocktail glass in victory toast!
        const lift = 0.5 + 0.5 * Math.sin(idlePhase * 1.25);
        body.position.y = lerpTo(body.position.y, 0.025 * lift);
        body.rotation.y = lerpTo(body.rotation.y, -0.14 + 0.14 * lift);
        rightArm.rotation.x = lerpTo(rightArm.rotation.x, -1.65 - 0.45 * lift);
        rightArm.rotation.z = lerpTo(rightArm.rotation.z, 0.18);
        leftArm.rotation.x = lerpTo(leftArm.rotation.x, -0.35);
        leftArm.rotation.z = lerpTo(leftArm.rotation.z, -0.22);
        head.rotation.x = lerpTo(head.rotation.x, -0.1 * lift);
        head.rotation.y = lerpTo(head.rotation.y, Math.sin(idlePhase * 0.7) * 0.18);
      } else if (idlePose === 'celebrate') {
        // Victory double-fist pump + energetic bounce!
        const pump = Math.sin(idlePhase * 2.4);
        body.position.y = lerpTo(body.position.y, Math.max(0, pump) * 0.14);
        leftArm.rotation.x = lerpTo(leftArm.rotation.x, -2.4 + pump * 0.35);
        rightArm.rotation.x = lerpTo(rightArm.rotation.x, -2.4 - pump * 0.35);
        leftArm.rotation.z = lerpTo(leftArm.rotation.z, -0.35);
        rightArm.rotation.z = lerpTo(rightArm.rotation.z, 0.35);
        head.rotation.x = lerpTo(head.rotation.x, -0.15);
      } else if (idlePose === 'tactical_crouch') {
        // Danny / SWAT low combat-ready stance with weapon leveled dead forward!
        const breath = Math.sin(idlePhase * 1.1);
        body.position.y = lerpTo(body.position.y, -0.22 + breath * 0.012);
        body.rotation.x = lerpTo(body.rotation.x, 0.16);
        body.rotation.y = lerpTo(body.rotation.y, -0.22);
        leftLeg.rotation.x = lerpTo(leftLeg.rotation.x, -0.55);
        rightLeg.rotation.x = lerpTo(rightLeg.rotation.x, 0.45);
        rightArm.rotation.x = lerpTo(rightArm.rotation.x, -Math.PI * 0.47);
        leftArm.rotation.x = lerpTo(leftArm.rotation.x, -1.3);
        leftArm.rotation.z = lerpTo(leftArm.rotation.z, 0.42);
        head.rotation.y = lerpTo(head.rotation.y, 0.18);
      } else {
        const holdingGun = currentWeapon !== 'fists' && currentWeapon !== 'grenade';
        const breath = Math.sin(idlePhase * 0.55);
        leftArm.rotation.x = lerpTo(leftArm.rotation.x, 0.03 + breath * 0.025);
        leftArm.rotation.z = lerpTo(leftArm.rotation.z, -0.055 - breath * 0.01);
        leftElbow.rotation.x = lerpTo(leftElbow.rotation.x, -0.15);
        rightArm.rotation.z = lerpTo(rightArm.rotation.z, aiming && holdingGun ? 0 : 0.055 + breath * 0.01);
        rightArm.rotation.x =
          aiming && holdingGun
            ? -Math.PI * 0.47
            : holdingGun
            ? -0.28 + Math.sin(idlePhase * 0.4) * 0.02
            : lerpTo(rightArm.rotation.x, 0.02 - breath * 0.02);
        rightElbow.rotation.x =
          aiming && holdingGun ? -0.06 : holdingGun ? -0.26 : lerpTo(rightElbow.rotation.x, -0.15);
        if (aiming && (currentWeapon === 'smg' || currentWeapon === 'rifle')) {
          leftArm.rotation.x = -1.26;
          leftArm.rotation.z = 0.38;
          leftElbow.rotation.x = -0.32;
        }
        body.position.y *= 0.8;
        head.rotation.y = Math.sin(idlePhase * 0.35) * 0.12;
        head.rotation.x *= 0.8;
        head.rotation.z *= 0.8;
      }
    }

    // Reload animation overlay (works even while walking!)
    if (idlePose === 'reload') {
      const p = Math.max(0, Math.min(1, actionProgress));
      const cycle = Math.sin(p * Math.PI);
      rightArm.rotation.x = -1.15 - 0.25 * Math.sin(p * Math.PI * 2);
      rightArm.rotation.z = -0.25 * cycle;
      leftArm.rotation.x = p < 0.45 ? -0.45 : -1.28;
      leftArm.rotation.z = 0.42 * cycle;
      body.rotation.y = -0.18 * cycle;
    }

    // Crisp weapon recoil kick!
    let recoilKick = 0;
    if (recoilTimer > 0 && currentWeapon !== 'fists') {
      recoilKick = Math.sin(Math.min(1, recoilTimer * 6) * Math.PI);
      rightArm.rotation.x -= 0.18 * recoilKick;
      body.rotation.x -= 0.05 * recoilKick;
    }

    // Always synchronize weaponMount pitch so gun barrel is DEAD LEVEL forward when aiming and tactical low-ready otherwise (NEVER pointing up at the sky!)
    const isAimingNow =
      (aiming || idlePose === 'aim_standoff' || idlePose === 'tactical_crouch' || idlePose === 'draw_weapon') &&
      currentWeapon !== 'fists' &&
      currentWeapon !== 'grenade';
    syncWeaponOrientation(isAimingNow, recoilKick);

    // 3-Hit Melee Combo (Right Cross -> Left Hook -> Spinning Roundhouse Kick!)
    if (punchTimer > 0 && currentWeapon === 'fists') {
      const swing = Math.sin(punchTimer * Math.PI);
      const hit = comboStep % 3;
      if (hit === 0) {
        rightArm.rotation.x = -Math.PI * 0.58 * swing;
        body.rotation.y = -0.45 * swing;
      } else if (hit === 1) {
        leftArm.rotation.x = -Math.PI * 0.62 * swing;
        leftArm.rotation.z = 0.35 * swing;
        body.rotation.y = 0.5 * swing;
      } else {
        // Spinning roundhouse kick!
        rightLeg.rotation.x = -1.55 * swing;
        leftArm.rotation.x = -0.8 * swing;
        rightArm.rotation.x = 0.55 * swing;
        body.rotation.y = (1 - punchTimer) * Math.PI * 2;
        body.position.y = 0.14 * swing;
      }
    }
  };

  const defaultJacket = torsoColor;
  const defaultShirt = accentColor;
  const defaultPants = pantsColor;

  const syncJacketTrimColor = (jacketHex: number) => {
    const shade = new THREE.Color(jacketHex).multiplyScalar(0.72);
    jacketTrimMat.color.copy(shade);
    collarMat.color.copy(shade);
  };

  const applyOutfit = (jacketHex: number, shirtHex: number, pantsHex: number) => {
    torsoMat.color.setHex(jacketHex);
    accentMat.color.setHex(shirtHex);
    pantsMat.color.setHex(pantsHex);
    syncJacketTrimColor(jacketHex);
  };

  const resetOutfit = () => {
    torsoMat.color.setHex(defaultJacket);
    accentMat.color.setHex(defaultShirt);
    pantsMat.color.setHex(defaultPants);
    syncJacketTrimColor(defaultJacket);
  };

  const setMask = (wearing: boolean) => {
    maskGroup.visible = wearing;
  };

  const setGymTank = (wearing: boolean) => {
    if (!isProtag) return;
    gymTankActive = wearing;
    jacketGroup.visible = !wearing;
    gymTankGroup.visible = wearing;

    // Expose bare sculpted arms, delts, biceps, triceps & forearms in tank-top mode!
    const sleeveMat = wearing ? skinMat : torsoMat;
    for (const refs of [leftArmRefs, rightArmRefs]) {
      refs.upperArm.material = sleeveMat;
      refs.elbow.material = sleeveMat;
      refs.forearm.material = sleeveMat;
      if (refs.cuff) refs.cuff.visible = !wearing;
    }

    // Keep belly fabric matching active top
    if (bellyMain) bellyMain.material = wearing ? tankMat : accentMat;
    if (bellyJacketWrap) bellyJacketWrap.visible = !wearing;
  };

  const setGymGear = (gear: GymGear) => {
    if (!isProtag) return;
    gymBarbell.visible = gear === 'barbell';
    gymDumbbellL.visible = gear === 'dumbbells';
    gymDumbbellR.visible = gear === 'dumbbells';
    gymGloveL.visible = gear === 'gloves';
    gymGloveR.visible = gear === 'gloves';
    // Hide bare fingers inside boxing gloves so nothing clips out of the leather pad
    leftArmRefs.handGrp.visible = gear !== 'gloves';
    rightArmRefs.handGrp.visible = gear !== 'gloves';
  };

  const setBarbellWeightTier = (tier: 0 | 1 | 2) => {
    if (!isProtag) return;
    for (const p of gymBarbellPlatesTier1) p.visible = tier >= 1;
    for (const p of gymBarbellPlatesTier2) p.visible = tier >= 2;
  };

  const setPhysique = (fat: number, muscle: number) => {
    const f = Math.max(0, Math.min(100, fat)) / 100;
    const m = Math.max(0, Math.min(100, muscle)) / 100;
    currentFatNorm = f;
    currentMuscleNorm = m;

    // 1. Growing 3D Belly (becomes noticeably round above 20% fat, huge at 80-100%!)
    if (f > 0.18) {
      const bf = (f - 0.18) / 0.82;
      bellyGroup.visible = true;
      bellyGroup.scale.set(0.65 + bf * 0.78, 0.62 + bf * 0.68, 0.58 + bf * 1.05);
      bellyGroup.position.set(0, 0.99 - bf * 0.04, 0.04 + bf * 0.11);
    } else {
      bellyGroup.visible = false;
    }

    // 2. SEAMLESS ANATOMICAL VERTEX-MORPH SCULPTING (ZERO attached spheres, ZERO seams!)
    // Smoothly sculpts pec shelves, clavicular chest, traps, V-taper lats, spine furrow, subtle lean abs,
    // 3-head deltoids, biceps peak, triceps horseshoe, athletic forearms, quads & calves directly into the skin/cloth lofts!
    if (isProtag) {
      // Lean conditioning subtly enhances muscle contour when low fat; excess fat softens definition slightly
      const morphT = m * (1.0 - f * 0.25);
      for (const mt of torsoMorphTargets) applyAnatomicalMorph(mt, morphT);
      for (const mt of limbMorphTargets) applyAnatomicalMorph(mt, morphT);
      lastAppliedArmMorphL = morphT;
      lastAppliedArmMorphR = morphT;
      for (const mt of armMorphTargetsL) applyAnatomicalMorph(mt, morphT);
      for (const mt of armMorphTargetsR) applyAnatomicalMorph(mt, morphT);

      // Subtle overall fat girth expansion on torso while muscle width comes purely from the sculpted V-taper morph!
      const torsoFatX = 1.0 + f * 0.09;
      const torsoFatZ = 1.0 + f * 0.11;
      jacketGroup.scale.set(torsoFatX, 1.0, torsoFatZ);
      gymTankGroup.scale.set(torsoFatX, 1.0, torsoFatZ);

      // Strong neck thickening & seamless elbow fullness proportional to muscularity (ZERO pinch at elbow!)
      const neckScale = 1.0 + m * 0.13 + f * 0.08;
      neck.scale.set(neckScale, 1.0, neckScale * 0.98);
      const elbowScale = 1.0 + morphT * (isFemale ? 0.12 : 0.26);
      leftArmRefs.elbow.scale.set(elbowScale, 1.0 + morphT * 0.14, elbowScale);
      rightArmRefs.elbow.scale.set(elbowScale, 1.0 + morphT * 0.14, elbowScale);
    }

    // 3. Arm & Leg socket stance + fat fullness (muscle shape comes cleanly from the vertex morph!)
    const armFat = 1.0 + f * 0.16;
    leftArm.scale.set(armFat, 1.0, armFat);
    rightArm.scale.set(armFat, 1.0, armFat);
    const armX = baseArmOffsetX + m * (isFemale ? 0.028 : 0.036) + f * 0.022;
    leftArm.position.x = -armX;
    rightArm.position.x = armX;

    const legFat = 1.0 + f * 0.22;
    leftLeg.scale.set(legFat, 1.0, legFat);
    rightLeg.scale.set(legFat, 1.0, legFat);
  };

  // Optimize articulated character draw calls (~78 meshes -> ~10-14 meshes) while keeping ALL joints, muscles & gym gear live!
  if (isCrowd) {
    root.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = false;
    });
  }
  // Only playable protagonists dynamically swap outfits/muscles/gym-tank at runtime — NPCs merge aggressively!
  const charDynMats = isProtag
    ? new Set<THREE.Material>([torsoMat, accentMat, pantsMat, jacketTrimMat, collarMat, tankMat, tankTrimMat, skinMat])
    : new Set<THREE.Material>();
  const bodySkip = new Set<THREE.Object3D>([
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    bellyGroup,
    muscleGroup,
    jacketGroup,
    gymTankGroup,
    gymBarbell,
  ]);
  mergeGroupMeshesByMaterial(body, bodySkip, charDynMats);
  mergeGroupMeshesByMaterial(head, new Set<THREE.Object3D>([maskGroup]), charDynMats);

  if (!isProtag) {
    mergeGroupMeshesByMaterial(leftArm, new Set<THREE.Object3D>([leftElbow]), charDynMats);
    mergeGroupMeshesByMaterial(leftElbow, new Set<THREE.Object3D>([propTablet]), charDynMats);
    mergeGroupMeshesByMaterial(rightArm, new Set<THREE.Object3D>([rightElbow]), charDynMats);
    mergeGroupMeshesByMaterial(rightElbow, new Set<THREE.Object3D>([weaponMount, propPhone, propDrink]), charDynMats);
    mergeGroupMeshesByMaterial(leftLeg, new Set<THREE.Object3D>([leftKnee]), charDynMats);
    mergeGroupMeshesByMaterial(leftKnee, undefined, charDynMats);
    mergeGroupMeshesByMaterial(rightLeg, new Set<THREE.Object3D>([rightKnee]), charDynMats);
    mergeGroupMeshesByMaterial(rightKnee, undefined, charDynMats);
  }
  for (const wMesh of Object.values(weaponMeshes)) {
    if (wMesh) {
      const wasVis = wMesh.visible;
      wMesh.visible = true;
      mergeGroupMeshesByMaterial(wMesh);
      wMesh.visible = wasVis;
    }
  }

  // Keep reference so TypeScript knows gymTankActive is actively tracked
  void currentFatNorm;
  void gymTankActive;

  return {
    root,
    body,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    weaponMount,
    weaponMeshes,
    setWeapon,
    setMask,
    setPhysique,
    setGymTank,
    setGymGear,
    setBarbellWeightTier,
    applyOutfit,
    resetOutfit,
    animate,
  };
}

export function createVehicleMesh(
  type: VehicleType,
  colorHex?: number,
  isTaxi = false,
  riderSeed = 1
): VehicleRig {
  const spec = VEHICLE_SPECS[type];
  const color = isTaxi ? 0xfacc15 : colorHex ?? spec.colors[Math.floor(Math.random() * spec.colors.length)];

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const isGlossy =
    type === 'sports' ||
    type === 'supercar' ||
    type === 'boss' ||
    type === 'moto' ||
    type === 'muscle' ||
    type === 'hovercar' ||
    type === 'aerocar';
  const paintMat = new THREE.MeshPhysicalMaterial({
    color,
    roughness: type === 'aerocar' ? 0.15 : isGlossy ? 0.16 : 0.24,
    metalness: type === 'aerocar' ? 0.84 : isGlossy ? 0.68 : 0.42,
    clearcoat: 1.0,
    clearcoatRoughness: isGlossy ? 0.06 : 0.12,
    envMapIntensity: type === 'aerocar' ? 1.85 : 1.55,
  });
  const paintMaterials: THREE.MeshStandardMaterial[] = [paintMat];

  const trimMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.48, metalness: 0.36 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: type === 'boss' ? 0x050810 : 0x102235,
    roughness: 0.04,
    metalness: 0.86,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.9,
  });
  const isXenonHeadlight =
    type === 'supercar' ||
    type === 'sports' ||
    type === 'police' ||
    type === 'police_boat' ||
    type === 'swat' ||
    type === 'aerocar' ||
    type === 'moto' ||
    type === 'boss';
  const headlightTintHex = isXenonHeadlight ? 0xeaf6ff : 0xfff0cc;
  const headlightMat = new THREE.MeshStandardMaterial({
    color: isXenonHeadlight ? 0xf5fbff : 0xfff8dc,
    emissive: isXenonHeadlight ? 0xcceeff : 0xffe4a0,
    emissiveIntensity: 1.9,
  });
  const headlights = [headlightMat];
  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    emissive: 0xff2a4b,
    emissiveIntensity: 1.05,
  });
  const brakeLights = [brakeLightMat];

  const w = spec.width;
  const l = spec.length;
  const h = spec.height;
  const liftY = type === 'monster' ? 0.36 : 0;

  // Lower chassis
  const lowerH =
    type === 'supercar'
      ? 0.48
      : type === 'sports'
      ? 0.56
      : type === 'van' || type === 'swat'
      ? 0.95
      : type === 'monster'
      ? 0.74
      : 0.68;
  const cabinW = w * 0.86;
  const cabinH =
    type === 'supercar'
      ? 0.4
      : type === 'sports' || type === 'muscle'
      ? 0.48
      : type === 'van' || type === 'swat'
      ? 1.15
      : type === 'suv' || type === 'monster'
      ? 0.74
      : 0.58;
  const cabinL =
    type === 'van' || type === 'swat'
      ? l * 0.78
      : type === 'suv'
      ? l * 0.62
      : type === 'monster'
      ? l * 0.44
      : type === 'supercar'
      ? l * 0.46
      : l * 0.48;
  const cabinZ =
    type === 'van' || type === 'swat'
      ? -0.22
      : type === 'monster'
      ? 0.25
      : type === 'sports' || type === 'supercar'
      ? -0.22
      : -0.15;

  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.2, metalness: 0.9 });
  const chassisY = 0.38 + liftY + lowerH * 0.5;
  const hlY = 0.38 + liftY + lowerH * 0.58;

  const cabinPaint =
    type === 'police'
      ? new THREE.MeshPhysicalMaterial({
          color: 0xf8fafc,
          roughness: 0.22,
          metalness: 0.24,
          clearcoat: 0.9,
          clearcoatRoughness: 0.1,
        })
      : paintMat;
  const isSleekCar =
    type === 'supercar' || type === 'sports' || type === 'muscle' || type === 'hovercar' || type === 'aerocar';
  const isBoxyUtility = type === 'van' || type === 'swat';
  const cabinTopScaleX = isSleekCar ? 0.78 : isBoxyUtility ? 0.9 : 0.84;
  const cabinFrontRake = isSleekCar ? 0.3 : isBoxyUtility ? 0.12 : 0.22;
  const cabinRearRake = isSleekCar ? 0.32 : isBoxyUtility ? 0.06 : 0.2;
  const cabinGeo = createStreamlinedCabinGeometry(
    cabinW,
    cabinH,
    cabinL,
    isBoxyUtility ? 0.14 : 0.18,
    cabinTopScaleX,
    cabinFrontRake,
    cabinRearRake
  );
  let cabin = new THREE.Mesh(cabinGeo, cabinPaint);
  let motoRider: CharacterRig | undefined;

  if (type === 'moto') {
    // === SMOOTH SCULPTED CYBER SUPERBIKE «ВАЙПЕР-900» ===
    const frameBody = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.42, l * 0.64, 3, 0.12), paintMat);
    frameBody.position.set(0, 0.66, 0.04);
    frameBody.castShadow = true;

    const frontFairing = new THREE.Mesh(new RoundedBoxGeometry(0.54, 0.46, 0.68, 3, 0.16), paintMat);
    frontFairing.position.set(0, 0.86, l * 0.28);
    frontFairing.rotation.x = 0.3;

    const windscreen = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.34, 0.08, 3, 0.03), glassMat);
    windscreen.position.set(0, 1.12, l * 0.33);
    windscreen.rotation.x = -0.58;

    const tank = new THREE.Mesh(new RoundedBoxGeometry(0.48, 0.28, 0.64, 3, 0.11), paintMat);
    tank.position.set(0, 0.96, 0.14);

    const saddle = new THREE.Mesh(new RoundedBoxGeometry(0.38, 0.14, 0.72, 3, 0.06), trimMat);
    saddle.position.set(0, 0.88, -0.34);

    const tailCowl = new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.22, 0.58, 3, 0.09), paintMat);
    tailCowl.position.set(0, 0.94, -0.78);
    tailCowl.rotation.x = -0.22;

    const engineBlock = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.36, 0.52, 2, 0.08), chromeMat);
    engineBlock.position.set(0, 0.54, 0.05);

    const forkL = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.78, 14), chromeMat);
    forkL.position.set(-0.16, 0.68, l * 0.35);
    forkL.rotation.x = -0.34;
    const forkR = forkL.clone();
    forkR.position.x = 0.16;

    const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.78, 14), trimMat);
    handlebar.rotation.z = Math.PI / 2;
    handlebar.position.set(0, 1.09, l * 0.19);

    // Rubber handlebar grips & rider chrome footpegs aligned with sportbike seating posture
    const gripGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.16, 12);
    gripGeo.rotateZ(Math.PI / 2);
    const gripL = new THREE.Mesh(gripGeo, trimMat);
    gripL.position.set(-0.34, 1.09, l * 0.19);
    const gripR = gripL.clone();
    gripR.position.x = 0.34;

    const pegGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.16, 10);
    pegGeo.rotateZ(Math.PI / 2);
    const footpegL = new THREE.Mesh(pegGeo, chromeMat);
    footpegL.position.set(-0.30, 0.385, -0.25);
    const footpegR = footpegL.clone();
    footpegR.position.x = 0.30;

    const motoHeadlight = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.15, 0.1, 2, 0.04), headlightMat);
    motoHeadlight.position.set(0, 0.9, l * 0.44);
    const motoTail = new THREE.Mesh(new RoundedBoxGeometry(0.3, 0.1, 0.08, 2, 0.03), brakeLightMat);
    motoTail.position.set(0, 0.96, -l * 0.48);

    const pipeGeo = new THREE.CylinderGeometry(0.045, 0.055, 0.75, 14);
    pipeGeo.rotateX(Math.PI / 2);
    const mPipeL = new THREE.Mesh(pipeGeo, chromeMat);
    mPipeL.position.set(-0.24, 0.44, -0.52);
    const mPipeR = mPipeL.clone();
    mPipeR.position.x = 0.24;

    bodyGroup.add(
      frameBody,
      frontFairing,
      windscreen,
      tank,
      saddle,
      tailCowl,
      engineBlock,
      forkL,
      forkR,
      handlebar,
      gripL,
      gripR,
      footpegL,
      footpegR,
      motoHeadlight,
      motoTail,
      mPipeL,
      mPipeR
    );

    // Mounted 3D NPC Biker Rig (visible whenever an NPC drives this motorcycle, hidden when parked or player-ridden)
    const riderApp: CharacterAppearance =
      riderSeed % 3 === 0 ? 'skater' : riderSeed % 3 === 1 ? 'bodyguard' : 'civilian';
    motoRider = createCharacterMesh(riderApp, riderSeed + 31);
    motoRider.setWeapon('fists');

    // Sleek full-face motorcycle helmet with dark tinted visor & matching bike color stripe
    const helmetMat = new THREE.MeshStandardMaterial({
      color: riderSeed % 2 === 0 ? 0x111827 : color,
      roughness: 0.24,
      metalness: 0.55,
    });
    const visorMat = new THREE.MeshStandardMaterial({
      color: 0x090d16,
      emissive: color,
      emissiveIntensity: 0.14,
      roughness: 0.08,
      metalness: 0.9,
    });
    const helmetShell = new THREE.Mesh(new THREE.SphereGeometry(0.145, 14, 10), helmetMat);
    helmetShell.scale.set(0.98, 1.06, 1.12);
    helmetShell.position.set(0, 0.018, -0.004);
    const chinGuard = new THREE.Mesh(new RoundedBoxGeometry(0.185, 0.085, 0.135, 1, 0.02), helmetMat);
    chinGuard.position.set(0, -0.052, 0.075);
    const visor = new THREE.Mesh(new RoundedBoxGeometry(0.208, 0.072, 0.095, 1, 0.018), visorMat);
    visor.position.set(0, 0.015, 0.102);
    const helmetStripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.042, 0.022, 0.25),
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.35,
        roughness: 0.25,
      })
    );
    helmetStripe.position.set(0, 0.16, -0.008);
    motoRider.head.add(helmetShell, chinGuard, visor, helmetStripe);

    // Anchor pelvis flush on the bike saddle (same local offset as player moto rider!)
    motoRider.root.position.set(0, 0.21, -0.27);
    motoRider.animate(0, 0, false, 0, 'bike_ride', 0);
    motoRider.root.visible = false;
    bodyGroup.add(motoRider.root);
  } else {
    // Smooth Aerodynamic Rounded Chassis (beveled fenders + subtly sloped hood!)
    const chassisGeo = createStreamlinedChassisGeometry(
      w,
      lowerH,
      l,
      isBoxyUtility ? 0.13 : 0.19,
      isSleekCar ? 0.13 : isBoxyUtility ? 0.04 : 0.09
    );
    const chassis = new THREE.Mesh(chassisGeo, paintMat);
    chassis.position.y = 0.38 + liftY + lowerH * 0.5;
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    bodyGroup.add(chassis);

    // Smooth Beveled Bumpers
    const frontBumper = new THREE.Mesh(new RoundedBoxGeometry(w + 0.05, 0.24, 0.26, 3, 0.08), trimMat);
    frontBumper.position.set(0, 0.44 + liftY, l * 0.5 + 0.03);
    const rearBumper = new THREE.Mesh(new RoundedBoxGeometry(w + 0.05, 0.24, 0.26, 3, 0.08), trimMat);
    rearBumper.position.set(0, 0.44 + liftY, -l * 0.5 - 0.03);
    bodyGroup.add(frontBumper, rearBumper);

    cabin.position.set(0, 0.38 + liftY + lowerH + cabinH * 0.45, cabinZ);
    cabin.castShadow = true;
    bodyGroup.add(cabin);

    // Contour-matched aerodynamic greenhouse glass (follows exact windshield & roof slope!)
    const sideGlassGeo = createStreamlinedCabinGeometry(
      cabinW + 0.035,
      cabinH * 0.66,
      cabinL * 0.84,
      0.1,
      cabinTopScaleX,
      cabinFrontRake * 0.85,
      cabinRearRake * 0.85
    );
    const windowBand = new THREE.Mesh(sideGlassGeo, glassMat);
    windowBand.position.set(0, cabin.position.y + 0.015, cabinZ);

    const frontRearGlassGeo = createStreamlinedCabinGeometry(
      cabinW * 0.87,
      cabinH * 0.68,
      cabinL + 0.035,
      0.1,
      cabinTopScaleX,
      cabinFrontRake,
      cabinRearRake
    );
    const windshield = new THREE.Mesh(frontRearGlassGeo, glassMat);
    windshield.position.set(0, cabin.position.y + 0.015, cabinZ);
    bodyGroup.add(windowBand, windshield);

    // Rounded Headlights, Front Grille, License Plate, Dual Exhausts, Smooth Wing Mirrors & Taillights
    const hlL = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.16, 0.1, 2, 0.04), headlightMat);
    hlL.position.set(-w * 0.32, hlY, l * 0.5);
    const hlR = hlL.clone();
    hlR.position.x = w * 0.32;

    const tlL = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.15, 0.1, 2, 0.04), brakeLightMat);
    tlL.position.set(-w * 0.32, hlY, -l * 0.5);
    const tlR = tlL.clone();
    tlR.position.x = w * 0.32;

    const grille = new THREE.Mesh(new RoundedBoxGeometry(w * 0.44, 0.22, 0.08, 2, 0.03), trimMat);
    grille.position.set(0, hlY - 0.06, l * 0.5 + 0.01);
    const grilleTrim = new THREE.Mesh(new RoundedBoxGeometry(w * 0.48, 0.05, 0.09, 2, 0.018), chromeMat);
    grilleTrim.position.set(0, hlY + 0.06, l * 0.5 + 0.018);

    const plate = new THREE.Mesh(
      new RoundedBoxGeometry(0.48, 0.16, 0.06, 2, 0.015),
      new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.4 })
    );
    plate.position.set(0, 0.56 + liftY, -l * 0.5 - 0.025);

    const exhGeo = new THREE.CylinderGeometry(0.065, 0.065, 0.22, 14);
    exhGeo.rotateX(Math.PI / 2);
    const exhL = new THREE.Mesh(exhGeo, chromeMat);
    exhL.position.set(-w * 0.28, 0.36 + liftY, -l * 0.5 - 0.05);
    const exhR = exhL.clone();
    exhR.position.x = w * 0.28;

    // Smooth aerodynamic side wing mirrors (not on sub)
    if (type !== 'sub') {
      const mirrorL = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.13, 0.16, 3, 0.05), paintMat);
      mirrorL.position.set(-w * 0.52, 0.38 + liftY + lowerH + 0.08, cabinZ + cabinL * 0.32);
      const mirrorR = mirrorL.clone();
      mirrorR.position.x = w * 0.52;
      bodyGroup.add(mirrorL, mirrorR);
    }
    bodyGroup.add(hlL, hlR, tlL, tlR, grille, grilleTrim, plate, exhL, exhR);
  }

  // Type-specific iconic details
  let redLightMesh: THREE.Mesh | undefined;
  let blueLightMesh: THREE.Mesh | undefined;
  let underglow: THREE.Mesh | undefined;
  let bossTurret: THREE.Group | undefined;
  let bossMuzzle: THREE.Mesh | undefined;

  if (type === 'sports') {
    // Hood air intake + Rear GT wing spoiler + LED rear strip + neon underglow
    const hoodScoop = new THREE.Mesh(new THREE.BoxGeometry(w * 0.46, 0.08, 0.72), trimMat);
    hoodScoop.position.set(0, 0.38 + lowerH + 0.03, l * 0.28);
    const tailStrip = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, 0.07, 0.09), brakeLightMat);
    tailStrip.position.set(0, hlY, -l * 0.5 - 0.015);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(w * 0.98, 0.08, 0.38), trimMat);
    wing.position.set(0, 0.38 + lowerH + 0.34, -l * 0.44);
    const strutL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.32, 0.12), trimMat);
    strutL.position.set(-w * 0.32, 0.38 + lowerH + 0.16, -l * 0.44);
    const strutR = strutL.clone();
    strutR.position.x = w * 0.32;
    bodyGroup.add(hoodScoop, tailStrip, wing, strutL, strutR);

    const glowMat = new THREE.MeshBasicMaterial({
      color: 0x05d9e8,
      map: getSoftGlowTexture() ?? undefined,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    underglow = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.45, l * 1.15), glowMat);
    underglow.rotation.x = -Math.PI / 2;
    underglow.position.y = 0.08;
    root.add(underglow);
  } else if (type === 'police') {
    // White side door panels + blue Centurion livery stripe + Heavy Front Bullbar!
    const sideWhite = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.03, lowerH * 0.82, l * 0.46),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 })
    );
    sideWhite.position.set(0, chassisY, -0.05);
    const blueStripe = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.05, 0.14, l * 0.88),
      new THREE.MeshStandardMaterial({ color: 0x2563eb, emissive: 0x1d4ed8, emissiveIntensity: 0.5 })
    );
    blueStripe.position.set(0, chassisY - 0.04, 0);

    // Heavy front steel push-bar (PIT maneuver bullbar)
    const bullCenter = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, 0.1, 0.12), trimMat);
    bullCenter.position.set(0, 0.72, l * 0.5 + 0.24);
    const bullLow = bullCenter.clone();
    bullLow.position.y = 0.48;
    const bullL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.48, 0.22), trimMat);
    bullL.position.set(-w * 0.28, 0.6, l * 0.5 + 0.16);
    const bullR = bullL.clone();
    bullR.position.x = w * 0.28;
    bodyGroup.add(sideWhite, blueStripe, bullCenter, bullLow, bullL, bullR);

    // Lightbar base + red & blue beacons
    const barY = cabin.position.y + cabinH * 0.5 + 0.1;
    const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.08, 0.28), trimMat);
    barBase.position.set(0, barY - 0.03, cabinZ + 0.1);
    const redMat = new THREE.MeshStandardMaterial({
      color: 0xff2222,
      emissive: 0xff1111,
      emissiveIntensity: 2.5,
    });
    const blueMat = new THREE.MeshStandardMaterial({
      color: 0x2266ff,
      emissive: 0x1155ff,
      emissiveIntensity: 2.5,
    });
    redLightMesh = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.14, 0.24), redMat);
    redLightMesh.position.set(-0.32, barY + 0.04, cabinZ + 0.1);
    blueLightMesh = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.14, 0.24), blueMat);
    blueLightMesh.position.set(0.32, barY + 0.04, cabinZ + 0.1);
    bodyGroup.add(barBase, redLightMesh, blueLightMesh);
  } else if (type === 'boss') {
    // Crimson trim + gold bullbar + menacing crimson underglow
    const crimsonMat = new THREE.MeshStandardMaterial({
      color: 0xe11d48,
      emissive: 0xe11d48,
      emissiveIntensity: 1.2,
    });
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.12, l * 0.94), crimsonMat);
    stripe.position.set(0, 0.62, 0);
    const grille = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.55, 0.38, 0.12),
      new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.2, metalness: 0.9 })
    );
    grille.position.set(0, 0.72, l * 0.5 + 0.04);
    bodyGroup.add(stripe, grille);

    const glowMat = new THREE.MeshBasicMaterial({ color: 0xe11d48, transparent: true, opacity: 0.55 });
    underglow = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.2, l * 0.95), glowMat);
    underglow.rotation.x = -Math.PI / 2;
    underglow.position.y = 0.08;
    root.add(underglow);

    // Expert-Difficulty Roof-Mounted Rotary Heavy Machine-Gun Turret (hidden until enabled on Expert!)
    bossTurret = new THREE.Group();
    const turretBaseMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.85 });
    const turretGoldMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.25, metalness: 0.9 });
    const turretPedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.24, 12), turretBaseMat);
    const turretHousing = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.34, 0.72), turretBaseMat);
    turretHousing.position.set(0, 0.24, -0.05);
    const ammoDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.32, 10), turretGoldMat);
    ammoDrum.rotation.z = Math.PI / 2;
    ammoDrum.position.set(0.38, 0.22, -0.05);
    const barrelGeo = new THREE.CylinderGeometry(0.055, 0.065, 1.35, 8);
    barrelGeo.rotateX(Math.PI / 2);
    const barrelL = new THREE.Mesh(barrelGeo, turretBaseMat);
    barrelL.position.set(-0.1, 0.26, 0.75);
    const barrelR = new THREE.Mesh(barrelGeo, turretBaseMat);
    barrelR.position.set(0.1, 0.26, 0.75);
    const barrelClamp = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.12), crimsonMat);
    barrelClamp.position.set(0, 0.26, 1.15);
    const laserSight = new THREE.Mesh(
      new THREE.SphereGeometry(0.075, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xff1133 })
    );
    laserSight.position.set(0, 0.44, 0.34);
    bossMuzzle = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.95 })
    );
    bossMuzzle.position.set(0, 0.26, 1.52);
    bossMuzzle.visible = false;
    bossTurret.add(turretPedestal, turretHousing, ammoDrum, barrelL, barrelR, barrelClamp, laserSight, bossMuzzle);
    bossTurret.position.set(0, cabin.position.y + cabinH * 0.5 + 0.08, cabinZ - 0.1);
    bossTurret.visible = false;
    bodyGroup.add(bossTurret);
  } else if (type === 'swat') {
    // SWAT Armored Tactical Truck: matte side armor plates, heavy steel ram, roof turret hatch & strobes!
    const armorPlateMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.72 });
    const swatStripeMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.65,
    });
    const sideArmor = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.85, l * 0.74), armorPlateMat);
    sideArmor.position.set(0, 1.05, -0.2);
    const swatStripe = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, 0.14, l * 0.8), swatStripeMat);
    swatStripe.position.set(0, 1.06, -0.16);
    const roofHatch = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.54, 0.2, 10), armorPlateMat);
    roofHatch.position.set(0, cabin.position.y + cabinH * 0.5 + 0.1, -0.65);

    // Massive SWAT breaching ram bumper
    const ramMain = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.44, 0.24), armorPlateMat);
    ramMain.position.set(0, 0.68, l * 0.5 + 0.22);
    const bullL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.62, 0.26), trimMat);
    bullL.position.set(-w * 0.36, 0.7, l * 0.5 + 0.14);
    const bullR = bullL.clone();
    bullR.position.x = w * 0.36;
    bodyGroup.add(sideArmor, swatStripe, roofHatch, ramMain, bullL, bullR);

    // Tactical strobe bar
    const barY = cabin.position.y + cabinH * 0.5 + 0.1;
    const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.1, 0.3), trimMat);
    barBase.position.set(0, barY - 0.03, cabinZ + cabinL * 0.32);
    const redMat = new THREE.MeshStandardMaterial({ color: 0xff2222, emissive: 0xff1111, emissiveIntensity: 2.6 });
    const blueMat = new THREE.MeshStandardMaterial({ color: 0x2266ff, emissive: 0x1155ff, emissiveIntensity: 2.6 });
    redLightMesh = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.16, 0.26), redMat);
    redLightMesh.position.set(-0.38, barY + 0.04, cabinZ + cabinL * 0.32);
    blueLightMesh = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.16, 0.26), blueMat);
    blueLightMesh.position.set(0.38, barY + 0.04, cabinZ + cabinL * 0.32);
    bodyGroup.add(barBase, redLightMesh, blueLightMesh);
  } else if (type === 'van') {
    // Yellow/orange hazard stripe on armored van
    const hazardMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4 });
    const sideBand = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.22, l * 0.82), hazardMat);
    sideBand.position.set(0, 1.02, -0.15);
    bodyGroup.add(sideBand);
  } else if (type === 'hovercar') {
    // Grounded Classic Noir Grand-Touring Coupe («Вера GT-Классик»): racing stripes, hood intake, chrome rear lip & twin exhausts!
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25, metalness: 0.35 });
    const stripeL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.03, l * 0.88), stripeMat);
    stripeL.position.set(-0.22, h * 0.65, 0.02);
    const stripeR = stripeL.clone();
    stripeR.position.x = 0.22;

    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.14, 0.85), trimMat);
    intake.position.set(0, h * 0.7, l * 0.24);

    const rearLip = new THREE.Mesh(new THREE.BoxGeometry(w * 0.96, 0.08, 0.3), trimMat);
    rearLip.position.set(0, h * 0.78, -l * 0.45);

    const pipeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.18, metalness: 0.92 });
    const pipeL = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.32, 10), pipeMat);
    pipeL.rotation.x = Math.PI / 2;
    pipeL.position.set(-0.55, 0.34, -l * 0.51);
    const pipeR = pipeL.clone();
    pipeR.position.x = 0.55;

    bodyGroup.add(stripeL, stripeR, intake, rearLip, pipeL, pipeR);
  } else if (type === 'sub') {
    // Hydrofoil boat / compact submersible hull details
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.92, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.1, metalness: 0.9, transparent: true, opacity: 0.82 })
    );
    dome.position.set(0, 1.35, 0.3);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.95, 1.2), paintMat);
    fin.position.set(0, 1.75, -1.2);
    const bow = new THREE.Mesh(new THREE.ConeGeometry(w * 0.52, 1.6, 4), paintMat);
    bow.rotation.x = Math.PI / 2;
    bow.rotation.y = Math.PI / 4;
    bow.position.set(0, 0.72, l * 0.5 + 0.65);
    bodyGroup.add(dome, fin, bow);
  } else if (type === 'police_boat') {
    // Coast Guard / Police Interceptor Boat («Шторм-ПД»): flush pointed marine bow, white-blue livery, cabin & lightbar!
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.28, metalness: 0.15 });
    const blueStripeMat = new THREE.MeshStandardMaterial({
      color: 0x2563eb,
      emissive: 0x1d4ed8,
      emissiveIntensity: 0.55,
      roughness: 0.3,
    });
    const bowShape = new THREE.Shape();
    bowShape.moveTo(-w * 0.52, 0);
    bowShape.lineTo(w * 0.52, 0);
    bowShape.lineTo(0, 1.95);
    bowShape.closePath();
    const bowGeo = new THREE.ExtrudeGeometry(bowShape, { depth: 0.62, bevelEnabled: false });
    bowGeo.rotateX(Math.PI / 2);
    const bow = new THREE.Mesh(bowGeo, whiteMat);
    bow.position.set(0, 1.05, l * 0.5 - 0.08);
    const sideDeck = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.56, l * 0.94), whiteMat);
    sideDeck.position.set(0, 0.77, -0.04);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, 0.16, l * 0.92), blueStripeMat);
    stripe.position.set(0, 0.72, -0.04);
    // Twin outboard motors at stern
    for (const mx of [-0.55, 0.55]) {
      const motor = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.78, 0.44), trimMat);
      motor.position.set(mx, 0.58, -l * 0.5 - 0.18);
      bodyGroup.add(motor);
    }
    // Roof radar mast + flashing red/blue police lightbar!
    const barY = cabin.position.y + cabinH * 0.5 + 0.12;
    const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.09, 0.3), trimMat);
    barBase.position.set(0, barY - 0.03, cabinZ + 0.1);
    const redMat = new THREE.MeshStandardMaterial({
      color: 0xff2222,
      emissive: 0xff1111,
      emissiveIntensity: 2.6,
    });
    const blueMat = new THREE.MeshStandardMaterial({
      color: 0x2266ff,
      emissive: 0x1155ff,
      emissiveIntensity: 2.6,
    });
    redLightMesh = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.16, 0.26), redMat);
    redLightMesh.position.set(-0.34, barY + 0.05, cabinZ + 0.1);
    blueLightMesh = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.16, 0.26), blueMat);
    blueLightMesh.position.set(0.34, barY + 0.05, cabinZ + 0.1);
    bodyGroup.add(bow, sideDeck, stripe, barBase, redLightMesh, blueLightMesh);
  } else if (type === 'muscle') {
    // Classic Retro V8 Muscle («Валькирия V8»): Chrome supercharger blower + twin stripes + rear louvers + ducktail!
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.25, metalness: 0.4 });
    const stL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.03, l * 0.94), stripeMat);
    stL.position.set(-0.26, 0.38 + lowerH + 0.015, 0);
    const stR = stL.clone();
    stR.position.x = 0.26;
    const blowerBase = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.24, 0.62), chromeMat);
    blowerBase.position.set(0, 0.38 + lowerH + 0.14, l * 0.27);
    const blowerIntake = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.24), trimMat);
    blowerIntake.position.set(0, 0.38 + lowerH + 0.28, l * 0.34);
    const ducktail = new THREE.Mesh(new THREE.BoxGeometry(w * 0.96, 0.16, 0.26), paintMat);
    ducktail.position.set(0, 0.38 + lowerH + 0.1, -l * 0.45);
    ducktail.rotation.x = 0.35;
    bodyGroup.add(stL, stR, blowerBase, blowerIntake, ducktail);
  } else if (type === 'supercar') {
    // Ultra-Low Hypercar («Солярис Apex»): Aero side intakes, glowing mid-V12 bay, full-width tail blade & neon underglow!
    const carbonMat = new THREE.MeshStandardMaterial({ color: 0x090d16, roughness: 0.32, metalness: 0.72 });
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, 0.07, 0.55), carbonMat);
    splitter.position.set(0, 0.36, l * 0.45);
    const scoopL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.32, 1.05), carbonMat);
    scoopL.position.set(-w * 0.51, 0.62, -0.1);
    const scoopR = scoopL.clone();
    scoopR.position.x = w * 0.51;
    const v12Glow = new THREE.Mesh(
      new THREE.BoxGeometry(0.75, 0.08, 0.92),
      new THREE.MeshBasicMaterial({ color: 0x05d9e8 })
    );
    v12Glow.position.set(0, 0.38 + lowerH + 0.04, -l * 0.26);
    const tailBlade = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, 0.08, 0.1), brakeLightMat);
    tailBlade.position.set(0, hlY + 0.06, -l * 0.51);
    const gtWing = new THREE.Mesh(new THREE.BoxGeometry(w * 1.08, 0.07, 0.44), carbonMat);
    gtWing.position.set(0, 0.38 + lowerH + 0.36, -l * 0.45);
    const sL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 0.2), carbonMat);
    sL.position.set(-w * 0.38, 0.38 + lowerH + 0.18, -l * 0.44);
    const sR = sL.clone();
    sR.position.x = w * 0.38;
    bodyGroup.add(splitter, scoopL, scoopR, v12Glow, tailBlade, gtWing, sL, sR);

    const glowMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      map: getSoftGlowTexture() ?? undefined,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    underglow = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.55, l * 1.2), glowMat);
    underglow.rotation.x = -Math.PI / 2;
    underglow.position.y = 0.08;
    root.add(underglow);
  } else if (type === 'monster') {
    // Lifted 6x6 Off-Road Armored Truck («Голиаф 6x6»): Bullbar, rooftop LED bar, bed rollbar & spare wheel!
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.78 });
    const bull = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, 0.46, 0.24), steelMat);
    bull.position.set(0, 0.48 + liftY + 0.22, l * 0.5 + 0.22);
    const ledBarBase = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 0.12, 0.16), steelMat);
    ledBarBase.position.set(0, cabin.position.y + cabinH * 0.5 + 0.12, cabinZ + cabinL * 0.42);
    const ledBarGlow = new THREE.Mesh(new THREE.BoxGeometry(w * 0.66, 0.09, 0.18), headlightMat);
    ledBarGlow.position.set(0, cabin.position.y + cabinH * 0.5 + 0.12, cabinZ + cabinL * 0.44);
    const rollL = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.95, 8), chromeMat);
    rollL.position.set(-w * 0.4, 0.38 + liftY + lowerH + 0.42, -l * 0.18);
    const rollR = rollL.clone();
    rollR.position.x = w * 0.4;
    const rollTop = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, w * 0.82, 8), chromeMat);
    rollTop.rotation.z = Math.PI / 2;
    rollTop.position.set(0, 0.38 + liftY + lowerH + 0.88, -l * 0.18);
    bodyGroup.add(bull, ledBarBase, ledBarGlow, rollL, rollR, rollTop);
  } else if (type === 'moto') {
    const glowMat = new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
      map: getSoftGlowTexture() ?? undefined,
      transparent: true,
      opacity: 0.58,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    underglow = new THREE.Mesh(new THREE.PlaneGeometry(1.35, l * 1.05), glowMat);
    underglow.rotation.x = -Math.PI / 2;
    underglow.position.y = 0.06;
    root.add(underglow);
  } else if (type === 'aerocar') {
    // Secret 1986 DeLorean / Deluxo Flying Prototype («Вера-Аэро X-86»)!
    const cyanGlowMat = new THREE.MeshStandardMaterial({
      color: 0x05d9e8,
      emissive: 0x06b6d4,
      emissiveIntensity: 2.2,
      roughness: 0.12,
      metalness: 0.5,
    });
    const pinkGlowMat = new THREE.MeshStandardMaterial({
      color: 0xff2a6d,
      emissive: 0xff2a6d,
      emissiveIntensity: 1.8,
      roughness: 0.15,
      metalness: 0.4,
    });
    const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.32, metalness: 0.85 });

    // Side retro-futuristic neon light-lines (cyan & Vice City magenta)
    const sideLineL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, l * 0.88), cyanGlowMat);
    sideLineL.position.set(-w * 0.505, 0.72, 0);
    const sideLineR = sideLineL.clone();
    sideLineR.position.x = w * 0.505;
    const lowerPinkL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, l * 0.76), pinkGlowMat);
    lowerPinkL.position.set(-w * 0.505, 0.52, 0);
    const lowerPinkR = lowerPinkL.clone();
    lowerPinkR.position.x = w * 0.505;

    // Rear slatted louvers + Twin Reactor Vents + Glowing Flux Core!
    for (let i = 0; i < 4; i++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(w * 0.76, 0.05, 0.18), darkMetalMat);
      slat.position.set(0, 1.06 + i * 0.06, -l * 0.22 - i * 0.22);
      slat.rotation.x = 0.22;
      bodyGroup.add(slat);
    }
    const fluxCore = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.42, 10), cyanGlowMat);
    fluxCore.position.set(0, 1.15, -l * 0.34);

    // Twin Jet Thruster Nozzles at rear with glowing plasma rings!
    for (const sx of [-0.46, 0.46]) {
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 0.55, 12), darkMetalMat);
      nozzle.rotation.x = Math.PI / 2;
      nozzle.position.set(sx, 0.84, -l * 0.5 - 0.12);
      const flame = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.06, 0.48, 10), cyanGlowMat);
      flame.rotation.x = Math.PI / 2;
      flame.position.set(sx, 0.84, -l * 0.5 - 0.36);
      bodyGroup.add(nozzle, flame);
    }

    // 4 Illuminated Hover-Turbine Thruster Rings under corners (repulsor pads!)
    for (const [hx, hz] of [
      [-w * 0.46, l * 0.34],
      [w * 0.46, l * 0.34],
      [-w * 0.46, -l * 0.34],
      [w * 0.46, -l * 0.34],
    ]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.06, 8, 16), cyanGlowMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(hx, 0.16, hz);
      bodyGroup.add(ring);
    }

    // Compact retractable aero-wing fins on rear fenders
    const finL = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 1.15), paintMat);
    finL.position.set(-w * 0.62, 0.78, -l * 0.22);
    finL.rotation.z = -0.14;
    const finR = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 1.15), paintMat);
    finR.position.set(w * 0.62, 0.78, -l * 0.22);
    finR.rotation.z = 0.14;

    bodyGroup.add(sideLineL, sideLineR, lowerPinkL, lowerPinkR, fluxCore, finL, finR);

    const glowMat = new THREE.MeshBasicMaterial({
      color: 0x05d9e8,
      map: getSoftGlowTexture() ?? undefined,
      transparent: true,
      opacity: 0.7,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    underglow = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.72, l * 1.25), glowMat);
    underglow.rotation.x = -Math.PI / 2;
    underglow.position.y = 0.07;
    root.add(underglow);
  }

  if (isTaxi) {
    const taxiSign = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.2, 0.34),
      new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfacc15, emissiveIntensity: 1.4, roughness: 0.3 })
    );
    taxiSign.position.set(0, h + 0.14, 0.05);
    const checkerBar = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.04, 0.14, l * 0.72),
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.6 })
    );
    checkerBar.position.set(0, 0.52, 0);
    bodyGroup.add(taxiSign, checkerBar);
  }

  // Smooth 24-segment Rounded Tires + Deep Alloy 5-Spoke Rims!
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x111317, roughness: 0.78 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.16, metalness: 0.92 });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.75 });
  const wheelRadius =
    type === 'monster'
      ? 0.64
      : type === 'suv' || type === 'van' || type === 'swat'
      ? 0.44
      : type === 'moto'
      ? 0.36
      : 0.38;
  const tireW = type === 'monster' ? 0.48 : type === 'moto' ? 0.18 : 0.3;
  const wheelGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, tireW * 0.86, 20);
  wheelGeo.rotateZ(Math.PI / 2);
  const sidewallGeo = new THREE.TorusGeometry(wheelRadius * 0.78, tireW * 0.26, 8, 20);
  sidewallGeo.rotateY(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(wheelRadius * 0.6, wheelRadius * 0.6, tireW * 0.94, 18);
  rimGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(wheelRadius * 0.22, wheelRadius * 0.22, tireW + 0.02, 12);
  hubGeo.rotateZ(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(tireW + 0.015, wheelRadius * 1.1, wheelRadius * 0.13);

  const wheelPositions: [number, number, boolean][] =
    type === 'sub' || type === 'police_boat'
      ? []
      : type === 'moto'
      ? [
          [0, l * 0.36, true],
          [0, -l * 0.36, false],
        ]
      : type === 'monster'
      ? [
          [-w * 0.5, l * 0.34, true],
          [w * 0.5, l * 0.34, true],
          [-w * 0.5, -l * 0.08, false],
          [w * 0.5, -l * 0.08, false],
          [-w * 0.5, -l * 0.36, false],
          [w * 0.5, -l * 0.36, false],
        ]
      : [
          [-w * 0.455, l * 0.31, true],
          [w * 0.455, l * 0.31, true],
          [-w * 0.455, -l * 0.31, false],
          [w * 0.455, -l * 0.31, false],
        ];

  const wheels: THREE.Group[] = [];
  const frontWheels: THREE.Group[] = [];

  for (const [wx, wz, isFront] of wheelPositions) {
    const pivot = new THREE.Group();
    pivot.position.set(wx, wheelRadius, wz);
    const spinGroup = new THREE.Group();
    const tire = new THREE.Mesh(wheelGeo, tireMat);
    const sidewall = new THREE.Mesh(sidewallGeo, tireMat);
    const rim = new THREE.Mesh(rimGeo, hubMat);
    const hub = new THREE.Mesh(hubGeo, rimMat);
    spinGroup.add(tire, sidewall, rim, hub);
    // 5-Spoke Alloy Rim accents
    for (let s = 0; s < 3; s++) {
      const sp = new THREE.Mesh(spokeGeo, rimMat);
      sp.rotation.x = (s * Math.PI) / 3;
      spinGroup.add(sp);
    }
    pivot.add(spinGroup);
    root.add(pivot);
    wheels.push(spinGroup);
    if (isFront) frontWheels.push(pivot);
  }

  // === REALISTIC MULTI-LAYER HEADLIGHT SYSTEM (soft dual ground beams + 3D volumetric cones + lens coronas + rear taillight glow) ===
  const isSingleBeam = type === 'moto';
  const hlOffsetX = isSingleBeam ? 0 : w * 0.32;
  const hlMountY = isSingleBeam ? 0.9 : hlY;
  const hlMountZ = isSingleBeam ? l * 0.46 : l * 0.505;
  const baseGroundLen = isSingleBeam ? 16.5 : 19.5;
  const baseGroundW = isSingleBeam ? 6.4 : Math.max(7.6, w * 4.2);

  // 1) Soft additive ground light pool (smooth dual/single diverging beams, fades to 0 on all 4 edges)
  const groundBeamMat = new THREE.MeshBasicMaterial({
    color: headlightTintHex,
    map: getHeadlightGroundTexture(isSingleBeam) ?? undefined,
    transparent: true,
    opacity: 0.38,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const groundBeamMesh = new THREE.Mesh(new THREE.PlaneGeometry(baseGroundW, baseGroundLen), groundBeamMat);
  groundBeamMesh.rotation.x = -Math.PI / 2;
  groundBeamMesh.position.set(0, 0.14, hlMountZ + baseGroundLen * 0.5 - 0.35);
  groundBeamMesh.renderOrder = 2;
  groundBeamMesh.visible = false;
  root.add(groundBeamMesh);

  // 2) Subtle 3D volumetric air cones anchored directly to the headlight lenses (tilted down toward road)
  const coneGroup = new THREE.Group();
  const coneLen = isSingleBeam ? 8.2 : 9.6;
  const coneRadius = isSingleBeam ? 1.55 : 1.72;
  const coneGeo = new THREE.ConeGeometry(coneRadius, coneLen, 16, 1, true);
  coneGeo.translate(0, -coneLen * 0.5, 0);
  coneGeo.rotateX(-Math.PI / 2);
  const coneMat = new THREE.MeshBasicMaterial({
    color: headlightTintHex,
    map: getHeadlightConeTexture() ?? undefined,
    transparent: true,
    opacity: 0.08,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  if (isSingleBeam) {
    const c = new THREE.Mesh(coneGeo, coneMat);
    c.position.set(0, hlMountY, hlMountZ + 0.04);
    c.rotation.x = 0.095; // Slight downward aim onto asphalt
    coneGroup.add(c);
  } else {
    for (const side of [-1, 1]) {
      const c = new THREE.Mesh(coneGeo, coneMat);
      c.position.set(side * hlOffsetX, hlMountY, hlMountZ + 0.04);
      c.rotation.x = 0.085;
      c.rotation.y = side * 0.045; // Subtle outward fan spread
      coneGroup.add(c);
    }
  }
  coneGroup.renderOrder = 3;
  coneGroup.visible = false;
  bodyGroup.add(coneGroup);

  // 3) Soft glowing lens coronas directly over the headlight housings
  const flareGroup = new THREE.Group();
  const flareMat = new THREE.SpriteMaterial({
    color: headlightTintHex,
    map: getHeadlightFlareTexture() ?? undefined,
    transparent: true,
    opacity: 0.65,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  if (isSingleBeam) {
    const fl = new THREE.Sprite(flareMat);
    fl.position.set(0, hlMountY, hlMountZ + 0.11);
    fl.scale.set(0.95, 0.68, 1);
    flareGroup.add(fl);
  } else {
    for (const side of [-1, 1]) {
      const fl = new THREE.Sprite(flareMat);
      fl.position.set(side * hlOffsetX, hlMountY, hlMountZ + 0.11);
      fl.scale.set(1.12, 0.78, 1);
      flareGroup.add(fl);
    }
  }
  flareGroup.visible = false;
  bodyGroup.add(flareGroup);

  // 4) Soft red taillight / brake-light asphalt reflection pool behind the car
  const tailGroundMat = new THREE.MeshBasicMaterial({
    color: 0xff2a44,
    map: getSoftGlowTexture() ?? undefined,
    transparent: true,
    opacity: 0.16,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const tailGround = new THREE.Mesh(new THREE.PlaneGeometry(w * 2.1, 3.6), tailGroundMat);
  tailGround.rotation.x = -Math.PI / 2;
  tailGround.position.set(0, 0.13, -l * 0.5 - 1.25);
  tailGround.renderOrder = 2;
  tailGround.visible = false;
  root.add(tailGround);

  const headlightRig: VehicleHeadlightRig = {
    groundMesh: groundBeamMesh,
    groundMat: groundBeamMat,
    coneGroup,
    coneMat,
    flareGroup,
    flareMat,
    tailGround,
    tailGroundMat,
    offsetX: hlOffsetX,
    mountY: hlMountY,
    mountZ: hlMountZ,
    isSingle: isSingleBeam,
    tintHex: headlightTintHex,
    baseGroundLen,
    baseGroundW,
  };
  const headlightBeams: THREE.Object3D = groundBeamMesh;

  // Hinged 3D Frameless Flush Driver-Side Door (cleanly flush with body panel — NO floating black glass box!)
  let driverDoorPivot: THREE.Group | undefined;
  if (type !== 'sub' && type !== 'moto') {
    const doorLen = Math.min(1.22, cabinL * 0.56);
    const doorPanelH = lowerH * 0.72;
    const doorCenterY = 0.38 + liftY + lowerH * 0.5;
    driverDoorPivot = new THREE.Group();
    driverDoorPivot.position.set(w * 0.5 - 0.012, doorCenterY, cabinZ + doorLen * 0.48);

    const doorPanel = new THREE.Mesh(new RoundedBoxGeometry(0.048, doorPanelH, doorLen, 2, 0.018), paintMat);
    doorPanel.position.set(0, 0, -doorLen * 0.5);
    // Dark inner door card (visible nicely when the door swings open)
    const doorInner = new THREE.Mesh(new RoundedBoxGeometry(0.022, doorPanelH * 0.88, doorLen * 0.92, 2, 0.01), trimMat);
    doorInner.position.set(-0.022, 0, -doorLen * 0.5);
    // Sleek flush chrome handle & lower side trim accent
    const doorHandle = new THREE.Mesh(new RoundedBoxGeometry(0.036, 0.042, 0.2, 2, 0.014), chromeMat);
    doorHandle.position.set(0.026, doorPanelH * 0.26, -doorLen * 0.76);
    const doorMolding = new THREE.Mesh(new RoundedBoxGeometry(0.018, 0.032, doorLen * 0.92, 2, 0.008), chromeMat);
    doorMolding.position.set(0.022, -doorPanelH * 0.16, -doorLen * 0.5);

    driverDoorPivot.add(doorPanel, doorInner, doorHandle, doorMolding);
    bodyGroup.add(driverDoorPivot);

    // Matching flush passenger-side chrome handle & molding for clean symmetry
    const passHandle = new THREE.Mesh(new RoundedBoxGeometry(0.036, 0.042, 0.2, 2, 0.014), chromeMat);
    passHandle.position.set(-(w * 0.5 + 0.012), doorCenterY + doorPanelH * 0.26, cabinZ + doorLen * 0.48 - doorLen * 0.76);
    const passMolding = new THREE.Mesh(new RoundedBoxGeometry(0.018, 0.032, doorLen * 0.92, 2, 0.008), chromeMat);
    passMolding.position.set(-(w * 0.5 + 0.008), doorCenterY - doorPanelH * 0.16, cabinZ - doorLen * 0.02);
    bodyGroup.add(passHandle, passMolding);
  }

  // Optimize vehicle draw calls (~38 meshes -> ~9 meshes) while keeping doors, wheels, headlights, sirens & paint live!
  const vehDynMats = new Set<THREE.Material>([...paintMaterials, ...headlights, ...brakeLights]);
  const vehSkip = new Set<THREE.Object3D>();
  if (driverDoorPivot) vehSkip.add(driverDoorPivot);
  if (redLightMesh) vehSkip.add(redLightMesh);
  if (blueLightMesh) vehSkip.add(blueLightMesh);
  if (underglow) vehSkip.add(underglow);
  if (bossTurret) vehSkip.add(bossTurret);
  if (motoRider) vehSkip.add(motoRider.root);
  vehSkip.add(coneGroup);
  vehSkip.add(flareGroup);
  mergeGroupMeshesByMaterial(bodyGroup, vehSkip, vehDynMats);
  if (driverDoorPivot) {
    mergeGroupMeshesByMaterial(driverDoorPivot, undefined, vehDynMats);
  }
  for (const wh of wheels) {
    mergeGroupMeshesByMaterial(wh, undefined, vehDynMats);
  }

  return {
    root,
    bodyGroup,
    driverDoorPivot,
    wheels,
    frontWheels,
    headlights,
    headlightBeams,
    headlightRig,
    brakeLights,
    paintMaterials,
    redLightMesh,
    blueLightMesh,
    underglow,
    bossTurret,
    bossMuzzle,
    motoRider,
    fireMount: new THREE.Vector3(0, 0.9, l * 0.32),
  };
}

export function createPetDogMesh(): PetDogRig {
  const root = new THREE.Group();
  const furMat = new THREE.MeshStandardMaterial({ color: 0x9a6338, roughness: 0.85 });
  const darkFur = new THREE.MeshStandardMaterial({ color: 0x292524, roughness: 0.85 });
  const collarMat = new THREE.MeshStandardMaterial({ color: 0x05d9e8, emissive: 0x06b6d4, emissiveIntensity: 1.1 });

  const body = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.38, 0.82, 3, 0.14), furMat);
  body.position.set(0, 0.5, 0);
  body.castShadow = true;

  const saddle = new THREE.Mesh(new RoundedBoxGeometry(0.44, 0.22, 0.44, 3, 0.08), darkFur);
  saddle.position.set(0, 0.58, -0.02);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.045, 10, 18), collarMat);
  collar.rotation.x = Math.PI * 0.35;
  collar.position.set(0, 0.64, 0.38);

  const head = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.3, 0.34, 3, 0.12), furMat);
  head.position.set(0, 0.76, 0.5);
  const snout = new THREE.Mesh(new RoundedBoxGeometry(0.19, 0.15, 0.24, 3, 0.065), darkFur);
  snout.position.set(0, 0.7, 0.72);
  const earL = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.16, 10), darkFur);
  earL.position.set(-0.11, 0.96, 0.44);
  const earR = earL.clone();
  earR.position.x = 0.11;

  const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.3, 6, 10), furMat);
  tail.rotation.x = Math.PI / 2 + 0.5;
  tail.position.set(0, 0.66, -0.52);

  const legs: THREE.Mesh[] = [];
  const legGeo = new THREE.CapsuleGeometry(0.058, 0.26, 6, 10);
  for (const [lx, lz] of [
    [-0.14, 0.28],
    [0.14, 0.28],
    [-0.14, -0.28],
    [0.14, -0.28],
  ]) {
    const leg = new THREE.Mesh(legGeo, darkFur);
    leg.position.set(lx, 0.19, lz);
    leg.castShadow = true;
    root.add(leg);
    legs.push(leg);
  }

  root.add(body, saddle, collar, head, snout, earL, earR, tail);

  let phase = 0;
  const animate = (dt: number, speed: number, elapsed: number) => {
    tail.rotation.y = Math.sin(elapsed * 10) * 0.45;
    if (speed > 0.3) {
      phase += dt * Math.min(18, speed * 2.5);
      const s = Math.sin(phase) * 0.7;
      legs[0].rotation.x = s;
      legs[1].rotation.x = -s;
      legs[2].rotation.x = -s;
      legs[3].rotation.x = s;
    } else {
      for (const l of legs) l.rotation.x *= 0.8;
    }
  };

  return { root, tail, legs, animate };
}

export interface PursuitChopperRig {
  root: THREE.Group;
  mainRotor: THREE.Group;
  tailRotor: THREE.Mesh;
  spotlightCone: THREE.Mesh;
  groundSpot: THREE.Mesh;
  redBeacon: THREE.Mesh;
  blueBeacon: THREE.Mesh;
}

export function createPursuitHelicopterMesh(): PursuitChopperRig {
  const root = new THREE.Group();
  const hullMat = new THREE.MeshPhysicalMaterial({ color: 0x0f172a, roughness: 0.28, metalness: 0.65, clearcoat: 0.8 });
  const whiteMat = new THREE.MeshPhysicalMaterial({ color: 0xf8fafc, roughness: 0.25, clearcoat: 0.7 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0ea5e9,
    roughness: 0.06,
    metalness: 0.9,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.85,
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.48, metalness: 0.6 });

  const cabin = new THREE.Mesh(new RoundedBoxGeometry(2.6, 2.0, 5.4, 4, 0.55), hullMat);
  const stripe = new THREE.Mesh(new RoundedBoxGeometry(2.66, 0.48, 4.4, 3, 0.14), whiteMat);
  stripe.position.y = -0.1;
  const nose = new THREE.Mesh(new THREE.SphereGeometry(1.18, 20, 14), glassMat);
  nose.scale.set(1.02, 0.78, 1.35);
  nose.position.set(0, -0.12, 2.65);

  // Smooth tapered tail boom + beveled vertical stabilizer
  const tailBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.46, 5.6, 16), hullMat);
  tailBoom.rotation.x = Math.PI / 2;
  tailBoom.position.set(0, 0.35, -5.0);
  const tailFin = new THREE.Mesh(new RoundedBoxGeometry(0.18, 2.1, 1.1, 2, 0.06), whiteMat);
  tailFin.position.set(0, 0.85, -7.6);

  // Landing skids
  const skidL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 4.8), darkMat);
  skidL.position.set(-1.35, -1.5, 0.4);
  const skidR = skidL.clone();
  skidR.position.x = 1.35;
  for (const sx of [-1.35, 1.35]) {
    for (const sz of [-0.9, 1.4]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.75, 0.12), darkMat);
      strut.position.set(sx, -1.12, sz);
      root.add(strut);
    }
  }

  // Main spinning rotor
  const mainRotor = new THREE.Group();
  mainRotor.position.set(0, 1.45, 0.2);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.7, 8), darkMat);
  mast.position.y = -0.25;
  const b1 = new THREE.Mesh(new THREE.BoxGeometry(11.2, 0.09, 0.42), darkMat);
  const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.09, 11.2), darkMat);
  mainRotor.add(mast, b1, b2);

  // Tail rotor
  const tailRotor = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.0, 0.22), darkMat);
  tailRotor.position.set(0.45, 0.85, -7.6);

  // Police flashing strobes
  const redBeacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0xff2233 })
  );
  redBeacon.position.set(-1.3, -0.6, 1.2);
  const blueBeacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0x2277ff })
  );
  blueBeacon.position.set(1.3, -0.6, 1.2);

  // Volumetric searchlight cone + ground spotlight disc!
  const spotlightCone = new THREE.Mesh(
    new THREE.ConeGeometry(9.5, 42, 16, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  spotlightCone.position.set(0, -21, 3.5);
  spotlightCone.rotation.x = 0.08;

  const groundSpot = new THREE.Mesh(
    new THREE.CircleGeometry(10.5, 22),
    new THREE.MeshBasicMaterial({
      color: 0xf0f9ff,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    })
  );
  groundSpot.rotation.x = -Math.PI / 2;
  groundSpot.position.set(0, -39.8, 5.2);

  root.add(cabin, stripe, nose, tailBoom, tailFin, skidL, skidR, mainRotor, tailRotor, redBeacon, blueBeacon, spotlightCone, groundSpot);
  return { root, mainRotor, tailRotor, spotlightCone, groundSpot, redBeacon, blueBeacon };
}

export function createRoadblockMesh(): THREE.Group {
  const g = new THREE.Group();
  const legMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6, metalness: 0.5 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x991b1b, emissiveIntensity: 0.45 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
  const flareMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });

  for (const bx of [-3.2, 3.2]) {
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.0, 0.55), legMat);
    legL.position.set(bx - 1.2, 0.5, 0);
    const legR = legL.clone();
    legR.position.x = bx + 1.2;
    const board = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.42, 0.12), whiteMat);
    board.position.set(bx, 0.85, 0);
    const stripe1 = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.44, 0.14), redMat);
    stripe1.position.set(bx - 0.8, 0.85, 0);
    const stripe2 = stripe1.clone();
    stripe2.position.x = bx + 0.8;
    const flare = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 6), flareMat);
    flare.position.set(bx, 0.18, 0.9);
    g.add(legL, legR, board, stripe1, stripe2, flare);
  }
  return g;
}

export interface CctvCameraRig {
  root: THREE.Group;
  headGroup: THREE.Group;
  ledMat: THREE.MeshBasicMaterial;
  coneMat: THREE.MeshBasicMaterial;
  coneMesh: THREE.Mesh;
}

export function createCctvCameraMesh(): CctvCameraRig {
  const root = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.7 });
  const housingMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35, metalness: 0.4 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4, metalness: 0.6 });

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 5.2, 8), poleMat);
  pole.position.y = 2.6;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.85), poleMat);
  arm.position.set(0, 5.05, 0.38);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 4.92, 0.78);

  const camBody = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.24, 0.56, 2, 0.04), housingMat);
  camBody.rotation.x = 0.35;
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.12, 10), darkMat);
  lens.rotation.x = Math.PI / 2 + 0.35;
  lens.position.set(0, -0.1, 0.28);

  const ledMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), ledMat);
  led.position.set(0.11, 0.08, 0.26);

  // Subtle translucent surveillance scan cone on ground/air
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    transparent: true,
    opacity: 0.11,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const coneGeo = new THREE.ConeGeometry(4.2, 9.5, 12, 1, true);
  const coneMesh = new THREE.Mesh(coneGeo, coneMat);
  coneMesh.position.set(0, -2.6, 4.2);
  coneMesh.rotation.x = -Math.PI * 0.34;

  headGroup.add(camBody, lens, led, coneMesh);
  root.add(pole, arm, headGroup);
  return { root, headGroup, ledMat, coneMat, coneMesh };
}

export function createCctvTerminalMesh(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.65 });
  const screenMat = new THREE.MeshBasicMaterial({ color: 0x06b6d4 });
  const accentMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

  const cabinet = new THREE.Mesh(new RoundedBoxGeometry(0.95, 1.85, 0.62, 2, 0.05), bodyMat);
  cabinet.position.y = 0.925;
  const screen = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.44, 0.04), screenMat);
  screen.position.set(0, 1.32, 0.31);
  const topBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), accentMat);
  topBeacon.position.set(0, 2.02, 0);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.85, 1.08, 24),
    new THREE.MeshBasicMaterial({ color: 0x06b6d4, transparent: true, opacity: 0.45, side: THREE.DoubleSide })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;

  g.add(cabinet, screen, topBeacon, ring);
  return g;
}

export function createWitnessAlertMesh(): THREE.Group {
  const g = new THREE.Group();
  const bg = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.24, 0),
    new THREE.MeshBasicMaterial({ color: 0xfacc15 })
  );
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.28, 0.38, 16),
    new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide })
  );
  g.add(bg, ring);
  return g;
}


