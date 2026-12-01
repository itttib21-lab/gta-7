import * as THREE from 'three';
import {
  BLOCK_COORDS,
  BLOCK_SIZE,
  getDistrictAt,
  HIDDEN_BRIEFCASES,
  INTERACTIVE_BUILDINGS,
  LANDMARKS,
  OCEAN_BOUNDS,
  ROAD_COORDS,
  ROAD_WIDTH,
  STREET_INTERACTABLES,
  WORLD_BOUNDS,
} from './constants';
import {
  mergeGroupMeshesByMaterial,
  optimizeStaticScene,
  SceneOptimizationStats,
  SpatialColliderGrid,
} from './optimizer';
import { FacadeStyle, TextureLibrary } from './textures';
import {
  BoxCollider,
  BuildingFootprint,
  GraphicsQuality,
  InteractiveBuildingDef,
  InteractiveBuildingType,
  TimePreset,
  WeatherType,
} from './types';

export interface DestructibleProp {
  mesh: THREE.Group;
  x: number;
  z: number;
  knocked: boolean;
  fallTimer: number;
  fallDirX: number;
  fallDirZ: number;
}

interface SkyKeyframe {
  hour: number;
  zenith: number;
  horizon: number;
  fog: number;
  sunColor: number;
  sunInt: number;
  hemiSky: number;
  hemiGround: number;
  hemiInt: number;
  winEmissive: number;
  lampEmissive: number;
  starOpacity: number;
  nightFactor: number;
}

const SKY_KEYFRAMES: SkyKeyframe[] = [
  {
    hour: 0.0,
    zenith: 0x070a22,
    horizon: 0x241545,
    fog: 0x171438,
    sunColor: 0x7da2ff,
    sunInt: 0.72,
    hemiSky: 0x383882,
    hemiGround: 0x120d26,
    hemiInt: 0.65,
    winEmissive: 1.65,
    lampEmissive: 3.4,
    starOpacity: 1.0,
    nightFactor: 1.0,
  },
  {
    hour: 4.8,
    zenith: 0x14153d,
    horizon: 0x5c2463,
    fog: 0x3b1f4f,
    sunColor: 0xb68cf0,
    sunInt: 0.68,
    hemiSky: 0x58428c,
    hemiGround: 0x1c1430,
    hemiInt: 0.66,
    winEmissive: 1.3,
    lampEmissive: 2.7,
    starOpacity: 0.6,
    nightFactor: 0.78,
  },
  {
    hour: 6.3,
    zenith: 0x2f6cb5,
    horizon: 0xff8a7a,
    fog: 0xe69788,
    sunColor: 0xffb36e,
    sunInt: 1.72,
    hemiSky: 0xffc4b5,
    hemiGround: 0x423045,
    hemiInt: 0.9,
    winEmissive: 0.42,
    lampEmissive: 0.85,
    starOpacity: 0.05,
    nightFactor: 0.22,
  },
  {
    hour: 8.8,
    zenith: 0x1a82e6,
    horizon: 0xa8e8ff,
    fog: 0x90d9f5,
    sunColor: 0xfff3d1,
    sunInt: 2.25,
    hemiSky: 0xc2f0ff,
    hemiGround: 0x5a5763,
    hemiInt: 1.02,
    winEmissive: 0.14,
    lampEmissive: 0.12,
    starOpacity: 0.0,
    nightFactor: 0.0,
  },
  {
    hour: 13.5,
    zenith: 0x1274db,
    horizon: 0x98e6ff,
    fog: 0x8ad8f5,
    sunColor: 0xfff8e6,
    sunInt: 2.38,
    hemiSky: 0xd4f4ff,
    hemiGround: 0x615d68,
    hemiInt: 1.06,
    winEmissive: 0.08,
    lampEmissive: 0.08,
    starOpacity: 0.0,
    nightFactor: 0.0,
  },
  {
    hour: 17.4,
    zenith: 0x3b4fa8,
    horizon: 0xff8e63,
    fog: 0xe38b7d,
    sunColor: 0xffa657,
    sunInt: 2.08,
    hemiSky: 0xffb8a8,
    hemiGround: 0x4a2f4d,
    hemiInt: 0.96,
    winEmissive: 0.48,
    lampEmissive: 0.95,
    starOpacity: 0.0,
    nightFactor: 0.2,
  },
  {
    hour: 19.1,
    zenith: 0x2d1452,
    horizon: 0xff4081,
    fog: 0x782464,
    sunColor: 0xff6e54,
    sunInt: 1.48,
    hemiSky: 0xff7eb6,
    hemiGround: 0x2b1640,
    hemiInt: 0.88,
    winEmissive: 1.22,
    lampEmissive: 2.6,
    starOpacity: 0.3,
    nightFactor: 0.62,
  },
  {
    hour: 21.0,
    zenith: 0x0d1033,
    horizon: 0x331b5c,
    fog: 0x1d1845,
    sunColor: 0x7da2ff,
    sunInt: 0.78,
    hemiSky: 0x3a3b82,
    hemiGround: 0x140e29,
    hemiInt: 0.68,
    winEmissive: 1.58,
    lampEmissive: 3.25,
    starOpacity: 0.88,
    nightFactor: 0.94,
  },
  {
    hour: 24.0,
    zenith: 0x070a22,
    horizon: 0x241545,
    fog: 0x171438,
    sunColor: 0x7da2ff,
    sunInt: 0.72,
    hemiSky: 0x383882,
    hemiGround: 0x120d26,
    hemiInt: 0.65,
    winEmissive: 1.65,
    lampEmissive: 3.4,
    starOpacity: 1.0,
    nightFactor: 1.0,
  },
];

export interface MountainTunnelCutout {
  axis: 'x' | 'z';
  centerX: number;
  centerZ: number;
  halfLength: number;
  halfWidth: number;
  clearHeight: number;
  ceilingTopY: number;
}

export interface MountainCollider {
  x: number;
  z: number;
  baseRadius: number;
  baseY: number;
  height: number;
  sides: number;
  rotY: number;
  tunnels?: MountainTunnelCutout[];
}

function tileHorizontalUV<T extends THREE.BufferGeometry>(
  geo: T,
  worldW: number,
  worldD: number,
  tileMeters = 18
): T {
  const uv = geo.attributes.uv;
  if (!uv) return geo;
  const norm = geo.attributes.normal;
  const sx = Math.max(1, worldW / tileMeters);
  const sz = Math.max(1, worldD / tileMeters);
  const isBox = geo instanceof THREE.BoxGeometry;
  for (let i = 0; i < uv.count; i++) {
    if (isBox && norm && Math.abs(norm.getY(i)) < 0.5) continue;
    uv.setXY(i, uv.getX(i) * sx, uv.getY(i) * sz);
  }
  uv.needsUpdate = true;
  return geo;
}

export class CityWorld {
  public scene: THREE.Scene;
  public colliders: BoxCollider[] = [];
  public mountainColliders: MountainCollider[] = [];
  public tunnels: MountainTunnelCutout[] = [];
  public footprints: BuildingFootprint[] = [];
  public destructibles: DestructibleProp[] = [];
  public waterMesh!: THREE.Mesh;
  public chopperRotor?: THREE.Group;
  public chopperGroup?: THREE.Group;
  public payNSprayRing!: THREE.Mesh;
  public nightFactor = 0;

  // === Railway & Passenger Train State ===
  private animals: { group: THREE.Group; homeX: number; homeZ: number; angle: number; speed: number; radius: number }[] = [];
  private trainCars: THREE.Group[] = [];
  private trainTrackPoints: THREE.Vector3[] = [];
  private trainTrackLengths: number[] = [];
  private trainTotalLength = 0;
  private trainDist = 0;
  private trainSpeed = 0;
  private trainStopTimer = 0;
  private trainLastStationIdx = -1;
  private trainStations: { name: string; x: number; z: number; dist: number }[] = [];

  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private ambientLight!: THREE.AmbientLight;
  private windowMaterials: THREE.MeshStandardMaterial[] = [];
  private facadeMaterialPool = new Map<string, THREE.MeshStandardMaterial>();
  private facadeWeatherMeta: {
    mat: THREE.MeshStandardMaterial;
    baseColor: THREE.Color;
    baseRoughness: number;
    baseMetalness: number;
    isReflective: boolean;
  }[] = [];
  private wetRoadMats: THREE.MeshStandardMaterial[] = [];
  private neonTrimMats: { mat: THREE.MeshStandardMaterial; baseColor: THREE.Color; phase: number }[] = [];
  private stormBeaconMat!: THREE.MeshStandardMaterial;
  private wetPuddleMat!: THREE.MeshStandardMaterial;
  private wetPuddlesGroup?: THREE.Group;
  public wetness = 0;
  private lampBulbMat!: THREE.MeshStandardMaterial;
  private lampHaloMat?: THREE.SpriteMaterial;
  private waterMat?: THREE.ShaderMaterial;
  private liveWindowMats: { mat: THREE.MeshStandardMaterial; phase: number; speed: number; warmColor: THREE.Color }[] = [];
  private darkGlass3DMat!: THREE.MeshStandardMaterial;
  private storefrontMat!: THREE.MeshStandardMaterial;
  private buildingSeedCounter = 1;
  public enterableBuildings: InteractiveBuildingDef[] = [];

  // Celestial Sky Dome + Sun + Moon + Stars
  private skyGroup!: THREE.Group;
  private skyMat!: THREE.ShaderMaterial;
  private sunMesh!: THREE.Mesh;
  private moonMesh!: THREE.Mesh;
  private starMat!: THREE.PointsMaterial;
  private starField!: THREE.Points;

  // Animated World Landmarks
  private ferrisWheel?: THREE.Group;
  private lighthouseBeam?: THREE.Group;
  private veritasCrownRing?: THREE.Mesh;
  private atcRadar?: THREE.Group;
  private yachts: { group: THREE.Group; baseY: number; phase: number }[] = [];
  public stuntRamps: {
    x: number;
    z: number;
    halfW: number;
    halfL: number;
    height: number;
    baseY: number;
    dirX: number;
    dirZ: number;
  }[] = [];

  // O(1) High-Precision Static Ground Surface Heightmap (1m resolution, 1mm vertical precision)
  private readonly groundMinX = -740;
  private readonly groundMinZ = -700;
  private readonly groundW = 1480;
  private readonly groundH = 1280;
  private groundGrid: Uint16Array = new Uint16Array(1480 * 1280);
  private portalRings: { ring: THREE.Mesh; beacon: THREE.Mesh }[] = [];
  public briefcaseMeshes: Map<number, THREE.Group> = new Map();

  // Living World Ambience (Helicopter, Neon Blimp, Banner Plane, Sky Jet, Fountains, Seagulls, Sailing Boats, Traffic Lights, Beach Volleyball)
  private patrolHeli?: { group: THREE.Group; rotor: THREE.Group; strobe: THREE.Mesh; beam: THREE.Mesh };
  private blimpGroup?: THREE.Group;
  private bannerPlane?: { group: THREE.Group; prop: THREE.Mesh; banner: THREE.Mesh };
  private skyJet?: { group: THREE.Group; strobeL: THREE.Mesh; strobeR: THREE.Mesh };
  private fountainJets: { mesh: THREE.Mesh; baseY: number; phase: number }[] = [];
  private seagulls: { group: THREE.Group; wingL: THREE.Mesh; wingR: THREE.Mesh; cx: number; cz: number; r: number; h: number; speed: number; phase: number }[] = [];
  private sailingBoats: { group: THREE.Group; baseX: number; minZ: number; maxZ: number; speed: number; dir: 1 | -1; phase: number }[] = [];
  private trafficLightMatsX: { red: THREE.MeshBasicMaterial; yellow: THREE.MeshBasicMaterial; green: THREE.MeshBasicMaterial }[] = [];
  private trafficLightMatsZ: { red: THREE.MeshBasicMaterial; yellow: THREE.MeshBasicMaterial; green: THREE.MeshBasicMaterial }[] = [];
  private trafficCycle = 0;
  private beachVolleyball?: THREE.Mesh;

  // Dynamic Weather System (RAGE 9-inspired)
  private rainLines!: THREE.LineSegments;
  private rainPositions!: Float32Array;
  private rainCount = 620;
  private lightningTimer = 4.0;
  private lightningFlash = 0;

  // True continuous 24h Day/Night cycle by default!
  public timeOfDay = 8.8;
  public timePreset: TimePreset = 'dynamic';
  public weather: WeatherType = 'clear';

  // Reusable color & vector helpers to avoid GC allocations per frame
  private cZenith = new THREE.Color();
  private cHorizon = new THREE.Color();
  private cFog = new THREE.Color();
  private cSun = new THREE.Color();
  private cHemiSky = new THREE.Color();
  private cHemiGnd = new THREE.Color();
  private cTmp = new THREE.Color();
  private tmpSunDir = new THREE.Vector3();
  private tmpMoonDir = new THREE.Vector3();
  private tmpRayOrigin = new THREE.Vector3();
  private tmpRayDir = new THREE.Vector3();
  private colliderGrid!: SpatialColliderGrid;
  private queryBuf: BoxCollider[] = [];
  private lightingAccum = 0;
  private liveWindowAccum = 0.2;
  private weatherSurfAccum = 0.2;
  private worldFrameTick = 0;
  private lastWeatherSig = '';
  private lastTrafficPhase = -1;
  public optimizationStats!: SceneOptimizationStats;

  constructor(scene: THREE.Scene, private textures: TextureLibrary) {
    this.scene = scene;
    this.stormBeaconMat = new THREE.MeshStandardMaterial({
      color: 0xff2a4b,
      emissive: 0xff1e42,
      emissiveIntensity: 0.9,
      roughness: 0.25,
    });
    this.initArchitecturalMaterials();
    this.setupLightingAndSky();
    this.buildBaseTerrain();
    this.buildRoadNetwork();
    this.buildCityBlocks();
    this.buildBeachAndOcean();
    this.buildSouthDocks();
    this.buildExpandedWorld();
    this.buildInteractivePortals();
    this.buildStreetProps();
    this.buildLivingAmbience();
    this.buildRainSystem();
    this.buildRainPuddles();
    this.applyTimeLighting();
    this.buildOptimizationCaches();
  }

  private initArchitecturalMaterials(): void {
    // 6 Live Dynamic 3D Window Materials (warm apartments, cozy amber lamps, TV cyan glow, sunset coral, bright studio)
    const palette: [number, number, number][] = [
      [0xffe8a3, 0.0, 0.19],
      [0xffd07a, 1.3, 0.14],
      [0xfff4d6, 2.7, 0.23],
      [0xa5e4ff, 3.8, 0.27],
      [0xffc6d9, 4.9, 0.17],
      [0xfde68a, 5.8, 0.21],
    ];
    for (const [hex, phase, speed] of palette) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x243b55,
        emissive: hex,
        emissiveIntensity: 0.65,
        roughness: 0.12,
        metalness: 0.72,
      });
      this.liveWindowMats.push({ mat, phase, speed, warmColor: new THREE.Color(hex) });
    }

    this.darkGlass3DMat = new THREE.MeshStandardMaterial({
      color: 0x1a3048,
      emissive: 0x0d1b2a,
      emissiveIntensity: 0.18,
      roughness: 0.08,
      metalness: 0.88,
    });

    this.storefrontMat = new THREE.MeshStandardMaterial({
      map: this.textures.storefront.map,
      emissiveMap: this.textures.storefront.emissive,
      emissive: new THREE.Color(0xfff1cc),
      emissiveIntensity: 0.75,
      roughness: 0.16,
      metalness: 0.55,
    });
    this.windowMaterials.push(this.storefrontMat);
  }

  private buildOptimizationCaches(): void {
    // 1. O(1) Spatial Hash Grid over all static AABB colliders
    this.colliderGrid = new SpatialColliderGrid(this.colliders, 72);

    // 2. Protect ALL animated / interactive roots from static geometry merging
    const protectedRoots = new Set<THREE.Object3D>();
    const addRoot = (o?: THREE.Object3D) => {
      if (o) protectedRoots.add(o);
    };
    addRoot(this.skyGroup);
    addRoot(this.waterMesh);
    addRoot(this.chopperGroup);
    addRoot(this.chopperRotor);
    addRoot(this.payNSprayRing);
    addRoot(this.ferrisWheel);
    addRoot(this.lighthouseBeam);
    addRoot(this.veritasCrownRing);
    addRoot(this.atcRadar);
    addRoot(this.patrolHeli?.group);
    addRoot(this.blimpGroup);
    addRoot(this.bannerPlane?.group);
    addRoot(this.skyJet?.group);
    addRoot(this.beachVolleyball);
    addRoot(this.rainLines);
    addRoot(this.wetPuddlesGroup);
    for (const fj of this.fountainJets) addRoot(fj.mesh);
    for (const y of this.yachts) addRoot(y.group);
    for (const p of this.portalRings) {
      addRoot(p.ring);
      addRoot(p.beacon);
    }
    for (const bc of this.briefcaseMeshes.values()) addRoot(bc);
    for (const d of this.destructibles) addRoot(d.mesh);
    for (const g of this.seagulls) addRoot(g.group);
    for (const b of this.sailingBoats) addRoot(b.group);

    // Preserve exact Material instances that mutate at runtime (day/night glow, live 3D windows, weather PBR & traffic lights)
    const dynamicMaterials = new Set<THREE.Material>();
    for (const m of this.windowMaterials) dynamicMaterials.add(m);
    for (const lw of this.liveWindowMats) dynamicMaterials.add(lw.mat);
    if (this.storefrontMat) dynamicMaterials.add(this.storefrontMat);
    for (const rm of this.wetRoadMats) dynamicMaterials.add(rm);

    // Filter enterable building doorways to guarantee every single doorway stands on clear dry sidewalk!
    this.enterableBuildings = this.enterableBuildings.filter((b) => {
      if (this.isInWater(b.x, b.z)) return false;
      for (const c of this.colliders) {
        if (b.x > c.minX + 0.15 && b.x < c.maxX - 0.15 && b.z > c.minZ + 0.15 && b.z < c.maxZ - 0.15) {
          return false;
        }
      }
      return true;
    });
    for (const nt of this.neonTrimMats) dynamicMaterials.add(nt.mat);
    if (this.stormBeaconMat) dynamicMaterials.add(this.stormBeaconMat);
    if (this.wetPuddleMat) dynamicMaterials.add(this.wetPuddleMat);
    if (this.lampBulbMat) dynamicMaterials.add(this.lampBulbMat);
    if (this.lampHaloMat) dynamicMaterials.add(this.lampHaloMat);
    if (this.waterMat) dynamicMaterials.add(this.waterMat);
    for (const mx of this.trafficLightMatsX) {
      dynamicMaterials.add(mx.red);
      dynamicMaterials.add(mx.yellow);
      dynamicMaterials.add(mx.green);
    }
    for (const mz of this.trafficLightMatsZ) {
      dynamicMaterials.add(mz.red);
      dynamicMaterials.add(mz.yellow);
      dynamicMaterials.add(mz.green);
    }

    // Merge multi-mesh animated props internally so each yacht/boat/destructible/ferris wheel is 1-2 draw calls!
    for (const y of this.yachts) mergeGroupMeshesByMaterial(y.group, undefined, dynamicMaterials);
    for (const b of this.sailingBoats) mergeGroupMeshesByMaterial(b.group, undefined, dynamicMaterials);
    for (const d of this.destructibles) {
      if (d.mesh instanceof THREE.Group) mergeGroupMeshesByMaterial(d.mesh, undefined, dynamicMaterials);
    }
    if (this.ferrisWheel) mergeGroupMeshesByMaterial(this.ferrisWheel, undefined, dynamicMaterials);
    if (this.blimpGroup) mergeGroupMeshesByMaterial(this.blimpGroup, undefined, dynamicMaterials);
    if (this.wetPuddlesGroup) mergeGroupMeshesByMaterial(this.wetPuddlesGroup, undefined, dynamicMaterials);

    // Build O(1) surface ground heightmap BEFORE static chunk merging so each sidewalk/road/pier/bridge/plaza has exact bounds!
    this.buildGroundHeightMap(protectedRoots);

    // Spatial 460m x 460m static geometry batching + multi-material splitting + vertex-color deduplication!
    this.optimizationStats = optimizeStaticScene(this.scene, protectedRoots, dynamicMaterials, 460);
  }

  /**
   * Rasterizes every static walkable/drivable ground surface (roads, sidewalks, plazas, piers, bridges,
   * runways, beaches, island lawns, harbor decks) into a 1m x 1m millimeter-precision heightmap.
   * Runs once at startup (~20ms) and powers O(1) ground collision for all vehicles, pedestrians & player!
   */
  private buildGroundHeightMap(protectedRoots: Set<THREE.Object3D>): void {
    this.scene.updateMatrixWorld(true);
    this.groundGrid.fill(0);

    const grid = this.groundGrid;
    const minX = this.groundMinX;
    const minZ = this.groundMinZ;
    const W = this.groundW;
    const H = this.groundH;

    // Pre-collect tall solid building colliders so interior building plinths never elevate adjacent sidewalk edges
    const buildingColliders = this.colliders.filter((c) => c.height > 1.8 && c.tag !== 'bridge_rail');
    const isContainedInBuilding = (b: THREE.Box3): boolean => {
      const margin = 0.55;
      for (let i = 0; i < buildingColliders.length; i++) {
        const c = buildingColliders[i];
        if (
          b.min.x >= c.minX - margin &&
          b.max.x <= c.maxX + margin &&
          b.min.z >= c.minZ - margin &&
          b.max.z <= c.maxZ + margin
        ) {
          return true;
        }
      }
      return false;
    };

    const isProtected = (obj: THREE.Object3D): boolean => {
      let cur: THREE.Object3D | null = obj;
      while (cur) {
        if (protectedRoots.has(cur) || cur.userData?.noGroundSurface) return true;
        cur = cur.parent;
      }
      return false;
    };

    const box = new THREE.Box3();
    const v0 = new THREE.Vector3();
    const v1 = new THREE.Vector3();
    const v2 = new THREE.Vector3();
    const e1 = new THREE.Vector3();
    const e2 = new THREE.Vector3();
    const norm = new THREE.Vector3();

    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || !o.geometry || !o.visible) return;
      if (isProtected(o)) return;

      box.setFromObject(o);
      const sx = box.max.x - box.min.x;
      const sz = box.max.z - box.min.z;

      // Ground-level surfaces (roads, sidewalks, plazas, bridges, piers, aprons, courts) up to 0.92m,
      // PLUS broad natural terrain hills/island mounds (min span >= 12m, grounded at base) for walkable slopes up to 2.2m!
      const isBroadTerrain = Math.min(sx, sz) >= 12.0 && box.min.y <= 0.35;
      if (box.max.y < 0.005 || box.min.y > 0.60) return;
      if (!isBroadTerrain && box.max.y > 0.92) return;

      // Exclude thin railings, benches, lampposts, hydrants, narrow flower-bed rims
      if (Math.min(sx, sz) < 1.8 || Math.max(sx, sz) < 2.6) return;

      // Exclude raised foundation slabs & buildings that live strictly inside solid building footprints
      if (box.max.y > 0.24 && isContainedInBuilding(box)) return;

      const geo = o.geometry;
      const pos = geo.attributes.position;
      if (!pos) return;
      const idx = geo.index;
      const triCount = idx ? idx.count / 3 : pos.count / 3;
      const mw = o.matrixWorld;
      const maxTriY = isBroadTerrain ? 2.2 : 0.92;

      for (let t = 0; t < triCount; t++) {
        const a = idx ? idx.getX(t * 3) : t * 3;
        const b = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
        const c = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
        v0.fromBufferAttribute(pos, a).applyMatrix4(mw);
        v1.fromBufferAttribute(pos, b).applyMatrix4(mw);
        v2.fromBufferAttribute(pos, c).applyMatrix4(mw);

        const triMaxY = Math.max(v0.y, v1.y, v2.y);
        if (triMaxY < 0.005 || Math.min(v0.y, v1.y, v2.y) > maxTriY) continue;

        e1.subVectors(v1, v0);
        e2.subVectors(v2, v0);
        norm.crossVectors(e1, e2);
        const area2 = norm.length();
        if (area2 < 2.0) continue; // skip tiny bevels (< 1 m^2)
        if (norm.y / area2 < 0.68) continue; // only top-facing surfaces & gentle ramps

        const xMin = Math.max(0, Math.floor(Math.min(v0.x, v1.x, v2.x) - minX));
        const xMax = Math.min(W - 1, Math.ceil(Math.max(v0.x, v1.x, v2.x) - minX));
        const zMin = Math.max(0, Math.floor(Math.min(v0.z, v1.z, v2.z) - minZ));
        const zMax = Math.min(H - 1, Math.ceil(Math.max(v0.z, v1.z, v2.z) - minZ));

        const denom = (v1.z - v2.z) * (v0.x - v2.x) + (v2.x - v1.x) * (v0.z - v2.z);
        if (Math.abs(denom) < 1e-6) continue;
        const invD = 1 / denom;

        for (let gz = zMin; gz <= zMax; gz++) {
          const pz = gz + minZ + 0.5;
          const row = gz * W;
          for (let gx = xMin; gx <= xMax; gx++) {
            const px = gx + minX + 0.5;
            const w0 = ((v1.z - v2.z) * (px - v2.x) + (v2.x - v1.x) * (pz - v2.z)) * invD;
            if (w0 < -0.0005) continue;
            const w1 = ((v2.z - v0.z) * (px - v2.x) + (v0.x - v2.x) * (pz - v2.z)) * invD;
            if (w1 < -0.0005) continue;
            const w2 = 1 - w0 - w1;
            if (w2 < -0.0005) continue;
            const y = w0 * v0.y + w1 * v1.y + w2 * v2.y;
            if (y < 0.005 || y > maxTriY) continue;
            const mm = Math.max(0, Math.min(65535, Math.round(y * 1000)));
            if (mm > grid[row + gx]) {
              grid[row + gx] = mm;
            }
          }
        }
      }
    });
  }

  /**
   * O(1) exact ground elevation lookup (meters) including sidewalks, plazas, bridges, piers,
   * runways, islands, beaches & stunt ramps. Preserves crisp pier/bridge edges over water.
   */
  public getGroundHeight(x: number, z: number): number {
    const fx = x - this.groundMinX - 0.5;
    const fz = z - this.groundMinZ - 0.5;
    let baseH = 0;

    if (fx >= 0 && fx <= this.groundW - 1 && fz >= 0 && fz <= this.groundH - 1) {
      const x0 = Math.max(0, Math.min(this.groundW - 2, Math.floor(fx)));
      const z0 = Math.max(0, Math.min(this.groundH - 2, Math.floor(fz)));
      const tx = Math.max(0, Math.min(1, fx - x0));
      const tz = Math.max(0, Math.min(1, fz - z0));

      const row0 = z0 * this.groundW;
      const row1 = (z0 + 1) * this.groundW;
      const h00 = this.groundGrid[row0 + x0];
      const h10 = this.groundGrid[row0 + x0 + 1];
      const h01 = this.groundGrid[row1 + x0];
      const h11 = this.groundGrid[row1 + x0 + 1];

      const maxH = Math.max(h00, h10, h01, h11);
      const minH = Math.min(h00, h10, h01, h11);

      if (maxH - minH > 125 && minH < 60) {
        // Sharp step/curb (road 28mm <-> sidewalk 190mm) or pier/bridge drop-off over water (0mm <-> 715mm):
        // use nearest cell so feet/wheels at curbs & railings never sink, while keeping smooth hills & ramps bilinear!
        const nx = tx <= 0.5 ? x0 : x0 + 1;
        const nz = tz <= 0.5 ? z0 : z0 + 1;
        let nearest = this.groundGrid[nz * this.groundW + nx];
        if (nearest === 0 && maxH > 350 && !this.isInWater(x, z)) {
          nearest = maxH;
        }
        baseH = nearest * 0.001;
      } else {
        // Smooth bilinear interpolation across gentle slopes, beaches & pier entry ramps
        const top = h00 * (1 - tx) + h10 * tx;
        const bot = h01 * (1 - tx) + h11 * tx;
        baseH = (top * (1 - tz) + bot * tz) * 0.001;
      }
    }

    const ramp = this.getRampInfo(x, z);
    if (ramp.onRamp && ramp.height > baseH) {
      return ramp.height;
    }
    return baseH;
  }

  /**
   * 4-wheel + center terrain sampling for vehicles: guarantees zero tire clipping on curbs,
   * pier ramps, bridges & stunt ramps, and returns physical chassis pitch/roll angles.
   */
  public sampleVehicleGround(
    x: number,
    z: number,
    yaw: number,
    halfW: number,
    halfL: number
  ): {
    groundY: number;
    pitch: number;
    roll: number;
    onRamp: boolean;
    nearLip: boolean;
    dirX: number;
    dirZ: number;
  } {
    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);

    // Exact wheel hub offsets matching models.ts (±w*0.455 = ±halfW*0.91, ±l*0.31 = ±halfL*0.62)
    const wX = halfW * 0.91;
    const wZ = halfL * 0.62;

    const hCenter = this.getGroundHeight(x, z);
    const hFL = this.getGroundHeight(x + fwdX * wZ + rightX * wX, z + fwdZ * wZ + rightZ * wX);
    const hFR = this.getGroundHeight(x + fwdX * wZ - rightX * wX, z + fwdZ * wZ - rightZ * wX);
    const hRL = this.getGroundHeight(x - fwdX * wZ + rightX * wX, z - fwdZ * wZ + rightZ * wX);
    const hRR = this.getGroundHeight(x - fwdX * wZ - rightX * wX, z - fwdZ * wZ - rightZ * wX);

    const hFront = (hFL + hFR) * 0.5;
    const hRear = (hRL + hRR) * 0.5;
    const hPosX = (hFL + hRL) * 0.5;
    const hNegX = (hFR + hRR) * 0.5;

    const wheelBase = Math.max(0.8, wZ * 2);
    const wheelTrack = Math.max(0.6, wX * 2);

    // Three.js YXZ order: local +Z = forward (pitch < 0 raises nose), local +X = (rightX, rightZ) (roll > 0 raises +X side)
    const pitch = THREE.MathUtils.clamp(-Math.atan2(hFront - hRear, wheelBase), -0.44, 0.44);
    const roll = THREE.MathUtils.clamp(Math.atan2(hPosX - hNegX, wheelTrack), -0.18, 0.18);

    const avg4 = (hFL + hFR + hRL + hRR) * 0.25;
    const sp = Math.sin(pitch);
    const sr = Math.sin(roll);
    const cp = Math.cos(pitch);
    const cr = Math.cos(roll);

    // Ensure none of the 4 tires sink below ground at convex crests, sharp curbs, or steep ramp transitions
    const liftFL = hFL - (avg4 - wZ * sp + wX * sr);
    const liftFR = hFR - (avg4 - wZ * sp - wX * sr);
    const liftRL = hRL - (avg4 + wZ * sp + wX * sr);
    const liftRR = hRR - (avg4 + wZ * sp - wX * sr);
    const liftCenter = hCenter - avg4;
    // Wheel radius vertical compensation when chassis tilts on steep ramps/curbs (R ≈ 0.40m)
    const tiltWheelLift = 0.4 * (1 - Math.min(cp, cr));
    const extraLift = Math.max(0, liftFL, liftFR, liftRL, liftRR, liftCenter) + tiltWheelLift;

    const ramp = this.getRampInfo(x, z);
    const groundY = avg4 + extraLift;

    return {
      groundY,
      pitch,
      roll,
      onRamp: ramp.onRamp,
      nearLip: ramp.nearLip,
      dirX: ramp.dirX,
      dirZ: ramp.dirZ,
    };
  }

  public setGraphicsProfile(quality: GraphicsQuality): void {
    const shadowsEnabled = quality === 'medium' || quality === 'high';
    this.sunLight.castShadow = shadowsEnabled;
    const shadowExtent = quality === 'high' ? 108 : 86;
    this.sunLight.shadow.camera.left = -shadowExtent;
    this.sunLight.shadow.camera.right = shadowExtent;
    this.sunLight.shadow.camera.top = shadowExtent;
    this.sunLight.shadow.camera.bottom = -shadowExtent;
    this.sunLight.shadow.camera.updateProjectionMatrix();

    const targetSize = quality === 'high' ? 1536 : 1024;
    if (this.sunLight.shadow.mapSize.width !== targetSize) {
      this.sunLight.shadow.mapSize.width = targetSize;
      this.sunLight.shadow.mapSize.height = targetSize;
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        (this.sunLight.shadow as unknown as { map: THREE.WebGLRenderTarget | null }).map = null;
      }
    }
  }

  private setupLightingAndSky(): void {
    this.scene.background = new THREE.Color(0x1a82e6);
    this.scene.fog = new THREE.FogExp2(0x90d9f5, 0.00068);

    this.hemiLight = new THREE.HemisphereLight(0xd4f4ff, 0x525260, 0.96);
    this.scene.add(this.hemiLight);

    this.ambientLight = new THREE.AmbientLight(0x4b5a76, 0.26);
    this.scene.add(this.ambientLight);

    this.sunLight = new THREE.DirectionalLight(0xfff5dc, 2.35);
    this.sunLight.position.set(140, 140, 80);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 420;
    const d = 128;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.00035;
    this.sunLight.shadow.normalBias = 0.04;
    this.sunLight.shadow.radius = 2.2;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Sky group follows player focus so sky dome, sun, moon & stars always feel infinitely distant
    this.skyGroup = new THREE.Group();
    this.scene.add(this.skyGroup);

    // Vice City GLSL Procedural Sky Dome: Zenith->Horizon tropical gradient + drifting sunlit FBM clouds + Sunset glow!
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uZenith: { value: new THREE.Color(0x1a82e6) },
        uHorizon: { value: new THREE.Color(0xa8e8ff) },
        uSunDir: { value: new THREE.Vector3(0.4, 0.6, 0.2).normalize() },
        uSunColor: { value: new THREE.Color(0xfff3d1) },
        uSunGlow: { value: 0.7 },
        uTime: { value: 0.0 },
        uNight: { value: 0.0 },
      },
      vertexShader: `
        varying vec3 vLocalPos;
        void main() {
          vLocalPos = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uSunGlow;
        uniform float uTime;
        uniform float uNight;
        varying vec3 vLocalPos;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }
        float fbm(vec2 p) {
          float v = 0.0;
          v += 0.52 * vnoise(p); p *= 2.05;
          v += 0.28 * vnoise(p + vec2(4.2, 1.7)); p *= 2.08;
          v += 0.14 * vnoise(p + vec2(1.9, 6.4));
          return v;
        }

        void main() {
          vec3 dir = normalize(vLocalPos);
          float h = clamp(dir.y, 0.0, 1.0);
          float grad = pow(h, 0.52);
          vec3 col = mix(uHorizon, uZenith, grad);

          // Warm horizon Vice City neon haze band
          float band = exp(-abs(dir.y - 0.04) * 7.5);
          col = mix(col, uHorizon * 1.12, band * 0.35);

          // Procedural drifting tropical clouds lit by sun/sunset
          if (dir.y > 0.03) {
            vec2 cloudUV = dir.xz / (dir.y + 0.24) * 1.35;
            cloudUV += vec2(uTime * 0.011, uTime * 0.005);
            float n = fbm(cloudUV);
            float cloudMask = smoothstep(0.49, 0.78, n) * smoothstep(0.03, 0.22, dir.y) * (1.0 - smoothstep(0.75, 0.98, dir.y));
            float sunSide = max(dot(dir, normalize(uSunDir)), 0.0);
            vec3 cloudBase = mix(mix(vec3(0.95, 0.96, 1.0), uHorizon * 1.25, 0.42), vec3(0.18, 0.16, 0.34), uNight);
            vec3 cloudRim = uSunColor * (0.45 + 0.55 * pow(sunSide, 3.0)) * (1.0 - uNight * 0.7);
            vec3 cloudCol = cloudBase + cloudRim * 0.45;
            col = mix(col, cloudCol, cloudMask * 0.62);
          }

          float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
          col += uSunColor * pow(sunAmt, 10.0) * (0.52 * uSunGlow);
          col += uSunColor * pow(sunAmt, 96.0) * (1.05 * uSunGlow);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(720, 32, 20), this.skyMat);
    this.skyGroup.add(skyDome);

    // Visible 3D Sun & Moon discs
    this.sunMesh = new THREE.Mesh(
      new THREE.SphereGeometry(20, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xfff3c4, fog: false })
    );
    this.moonMesh = new THREE.Mesh(
      new THREE.SphereGeometry(14, 14, 14),
      new THREE.MeshBasicMaterial({ color: 0xdbeafe, fog: false })
    );
    this.skyGroup.add(this.sunMesh, this.moonMesh);

    // 700-star night celestial dome
    const starCount = 700;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(0.08 + Math.random() * 0.92); // upper hemisphere
      const r = 560;
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.starMat = new THREE.PointsMaterial({
      color: 0xf8fafc,
      size: 2.6,
      transparent: true,
      opacity: 0,
      fog: false,
      depthWrite: false,
    });
    this.starField = new THREE.Points(starGeo, this.starMat);
    this.skyGroup.add(this.starField);
  }

  private buildBaseTerrain(): void {
    // Huge 535x535 urban ground slab covering full 7x7 city blocks & 8x8 avenues
    const cityGeo = new THREE.PlaneGeometry(536, 536);
    cityGeo.rotateX(-Math.PI / 2);
    const cityMat = new THREE.MeshStandardMaterial({
      map: this.textures.sidewalk,
      roughness: 0.9,
      metalness: 0.05,
    });
    const cityGround = new THREE.Mesh(cityGeo, cityMat);
    cityGround.position.set(0, 0, 0);
    cityGround.receiveShadow = true;
    this.scene.add(cityGround);

    // Expanded West & North playable terrain greenery (strictly non-overlapping subdivided tiles -> zero Z-fighting!)
    const grassTerrainMat = new THREE.MeshStandardMaterial({
      map: this.textures.grass,
      roughness: 0.94,
    });
    // North valley greenery: X [-724..342], Z [-702..-268] (clean seam with cityGround & Vice Point North!)
    const northStrip = new THREE.Mesh(
      tileHorizontalUV(new THREE.PlaneGeometry(1066, 434, 16, 8), 1066, 434, 18),
      grassTerrainMat
    );
    northStrip.rotation.x = -Math.PI / 2;
    northStrip.position.set(-191, -0.025, -485);
    northStrip.receiveShadow = true;
    this.scene.add(northStrip);

    // West coastal greenery: X [-724..-268], Z [-268..390] (zero overlap with northStrip or cityGround!)
    const westStrip = new THREE.Mesh(
      tileHorizontalUV(new THREE.PlaneGeometry(456, 658, 8, 12), 456, 658, 18),
      grassTerrainMat
    );
    westStrip.rotation.x = -Math.PI / 2;
    westStrip.position.set(-496, -0.025, 61);
    westStrip.receiveShadow = true;
    this.scene.add(westStrip);

    // Far northeast strip behind Vice Point North toward mountain ridge: X [342..420], Z [-702..-585]
    const neNorthStrip = new THREE.Mesh(
      tileHorizontalUV(new THREE.PlaneGeometry(78, 117, 2, 3), 78, 117, 18),
      grassTerrainMat
    );
    neNorthStrip.rotation.x = -Math.PI / 2;
    neNorthStrip.position.set(381, -0.025, -643.5);
    neNorthStrip.receiveShadow = true;
    this.scene.add(neNorthStrip);

    // Towering Scenic Serra-Alta & Western Coastal Mountain Range framing the mega-map (ALL with exact 3D collision!)
    const hillMat = new THREE.MeshStandardMaterial({ color: 0x264148, roughness: 0.94 });
    const hillPositions: [number, number, number, number][] = [
      [-792, -480, 148, 118],
      [-795, -200, 152, 128],
      [-792, 90, 146, 116],
      [-782, 320, 134, 96],
      [-510, -756, 152, 124],
      [-210, -766, 165, 138],
      [110, -760, 158, 128],
      [390, -736, 138, 106],
    ];
    for (const [hx, hz, hr, hh] of hillPositions) {
      const hill = new THREE.Mesh(new THREE.ConeGeometry(hr, hh, 7), hillMat);
      hill.position.set(hx, hh * 0.42, hz);
      hill.userData.noGroundSurface = true;
      this.scene.add(hill);
      this.mountainColliders.push({
        x: hx,
        z: hz,
        baseRadius: hr,
        baseY: hh * 0.42 - hh * 0.5,
        height: hh,
        sides: 7,
        rotY: 0,
      });
    }

    // Mountain ridge supporting the iconic "SANTA VERA" Hollywood-style sign + full 3D Highway-66 Tunnel Pass!
    this.buildSanValleyMountainTunnel(hillMat);

    // Rio-style tiered hillside favelas perched along the dramatic far-west ridge behind Steel City!
    const favelaColors = [0xd97706, 0xe11d48, 0x0284c7, 0xdc2626, 0xea580c, 0x16a34a, 0xf59e0b, 0x9333ea];
    const favelaMats = favelaColors.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 }));
    for (let tier = 0; tier < 3; tier++) {
      for (let i = 0; i < 16; i++) {
        const fx = -690 - tier * 12 - ((i * 7) % 5);
        const fz = -240 + i * 32 + (tier % 2) * 8;
        const fy = 4.5 + tier * 8.2;
        const fw = 7.2 + ((i + tier) % 4) * 1.4;
        const fh = 5.2 + ((i * 3 + tier) % 3) * 1.9;
        const house = new THREE.Mesh(
          new THREE.BoxGeometry(fw, fh, 8.0),
          favelaMats[(i + tier * 3) % favelaMats.length]
        );
        house.position.set(fx, fy, fz);
        this.scene.add(house);
      }
    }
  }

  /**
   * Sculpted Mount Santa Vera ridge (supporting the iconic "SANTA VERA" sign) with a
   * full 94m illuminated 3D Highway-66 Tunnel Pass carved cleanly through the rock at z = -545!
   */
  private buildSanValleyMountainTunnel(hillMat: THREE.MeshStandardMaterial): void {
    const txMin = -72;
    const txMax = 22;
    const tLen = txMax - txMin; // 94m through-tunnel
    const tCx = (txMin + txMax) * 0.5; // -25
    const tCz = -545; // Highway-66 centerline

    const tunnelCutout: MountainTunnelCutout = {
      axis: 'x',
      centerX: tCx,
      centerZ: tCz,
      halfLength: tLen * 0.5 + 3.0,
      halfWidth: 9.4,
      clearHeight: 10.8,
      ceilingTopY: 42.0,
    };
    this.tunnels.push(tunnelCutout);

    const rockDarkMat = new THREE.MeshStandardMaterial({ color: 0x1e353b, roughness: 0.96 });
    const concreteMat = new THREE.MeshStandardMaterial({
      map: this.textures.concrete,
      color: 0xb8c2cc,
      roughness: 0.84,
      metalness: 0.08,
    });
    const darkConcreteMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.88, metalness: 0.1 });
    const wallTileMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.72, metalness: 0.05 });
    const ceilingMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.88 });
    const barrierMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85 });
    const hazardYellowMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    const hazardBlackMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 });
    const amberStripMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
    const lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    const laneGreenMat = new THREE.MeshBasicMaterial({ color: 0x4ade80 });
    const beaconOrangeMat = new THREE.MeshBasicMaterial({ color: 0xfb923c });
    const reflectorWhiteMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });

    const markNoGround = (obj: THREE.Object3D): void => {
      obj.userData.noGroundSurface = true;
    };

    // 1. Main Southern Peak ("Mount Santa Vera") supporting the Hollywood-style landmark sign!
    // Positioned south of tunnel (z = -476, rGround = 52 -> north skirt ends at z = -528, 7m clear of tunnel bore!)
    const mainPeak = new THREE.Mesh(new THREE.ConeGeometry(56, 56, 8), hillMat);
    mainPeak.position.set(tCx, 24, -476);
    markNoGround(mainPeak);
    this.scene.add(mainPeak);
    this.mountainColliders.push({
      x: tCx,
      z: -476,
      baseRadius: 56,
      baseY: -4,
      height: 56,
      sides: 8,
      rotY: 0,
      tunnels: [tunnelCutout],
    });

    // Steel struts & Giant Illuminated "SANTA VERA" Hollywood-style sign perched squarely on Mount Santa Vera!
    const signStrutMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.7 });
    for (const sx of [-34, -12, 12, 34]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(1.4, 34, 1.4), signStrutMat);
      strut.position.set(tCx + sx, 27, -464.6);
      markNoGround(strut);
      this.scene.add(strut);
    }
    this.addSignBoard(
      tCx,
      46,
      -464,
      92,
      17,
      0,
      'SANTA VERA',
      'ГОРОД МЕЧТЫ И ТЕНЕЙ',
      '#0f172a',
      '#f8fafc',
      '#05d9e8'
    );

    // 2. Natural Multi-Tiered Sculpted Rock Ridge spanning OVER & AROUND the Highway-66 Tunnel!
    // Cutout is strictly OUTSIDE the concrete tunnel liner (±11.4m walls, y=12.4m crown, bevel=false)
    // so rock NEVER intrudes on the illuminated concrete walls, ribs, amber stripes, or ceiling lamps!
    const makeRockArchSection = (
      xStart: number,
      xEnd: number,
      crestY: number,
      saddleY: number,
      northFoot: number,
      southFoot: number,
      mat: THREE.Material
    ): void => {
      const s = new THREE.Shape();
      s.moveTo(-southFoot, -2);
      s.lineTo(-11.4, -2);
      s.lineTo(-11.4, 8.2);
      s.lineTo(-7.6, 12.4);
      s.lineTo(7.6, 12.4);
      s.lineTo(11.4, 8.2);
      s.lineTo(11.4, -2);
      s.lineTo(northFoot, -2);
      s.lineTo(northFoot * 0.74, crestY * 0.42);
      s.lineTo(northFoot * 0.34, crestY * 0.82);
      s.lineTo(0.0, crestY);
      s.lineTo(-southFoot * 0.32, saddleY);
      s.lineTo(-southFoot * 0.74, saddleY * 0.65);
      s.closePath();

      const geo = new THREE.ExtrudeGeometry(s, { depth: xEnd - xStart, bevelEnabled: false });
      geo.rotateY(Math.PI / 2);
      geo.translate(xStart, 0, tCz);
      const mesh = new THREE.Mesh(geo, mat);
      markNoGround(mesh);
      this.scene.add(mesh);
    };

    // 3 stepped natural mountain tiers (lower at portals -> towering rocky crest in the middle!)
    makeRockArchSection(txMin + 0.8, txMin + 24, 28.5, 31.0, 21.0, 32.0, hillMat);
    makeRockArchSection(txMin + 22, txMax - 22, 41.0, 44.0, 25.5, 48.0, hillMat);
    makeRockArchSection(txMax - 24, txMax - 0.8, 27.5, 30.0, 21.0, 31.0, hillMat);

    // Sculpted jagged summit peaks sitting strictly ABOVE the tunnel ceiling (base y >= 15.5m) for an organic mountain silhouette!
    const summitPeaks: [number, number, number, number, number, THREE.Material][] = [
      [tCx - 6, 33, tCz + 5, 34, 34, rockDarkMat],
      [tCx + 15, 29, tCz - 1, 24, 26, hillMat],
      [tCx - 24, 29.5, tCz + 1, 25, 27, hillMat],
      [tCx + 2, 34.5, tCz + 15, 30, 36, rockDarkMat],
    ];
    for (const [px, py, pz, pr, ph, mat] of summitPeaks) {
      const peak = new THREE.Mesh(new THREE.ConeGeometry(pr, ph, 7), mat);
      peak.position.set(px, py, pz);
      markNoGround(peak);
      this.scene.add(peak);
    }

    // Rocky flank buttresses framing both tunnel portals naturally without entering the bore or Pass x=35
    const rockFlanks: [number, number, number, number][] = [
      [10, -514, 17, 32],  // SE flank (east edge ~25.5 -> clear of x=35 pass, north edge -531 -> clear of bore!)
      [-60, -514, 19, 34], // SW flank
      [11, -567, 11.5, 22], // NE flank (south edge -555.5 -> clear of bore, north edge -578.5!)
      [-60, -567, 11.5, 22], // NW flank
      [-25, -567, 12.5, 26], // North central crag
    ];
    for (const [fx, fz, fr, fh] of rockFlanks) {
      const flank = new THREE.Mesh(new THREE.ConeGeometry(fr, fh, 6), rockDarkMat);
      flank.position.set(fx, fh * 0.42, fz);
      markNoGround(flank);
      this.scene.add(flank);
      this.mountainColliders.push({
        x: fx,
        z: fz,
        baseRadius: fr,
        baseY: fh * 0.42 - fh * 0.5,
        height: fh,
        sides: 6,
        rotY: 0,
        tunnels: [tunnelCutout],
      });
    }

    // 3. Detailed Reinforced-Concrete Tunnel Liner (walls, chamfered arch vault, Jersey barriers, ribs & lights)
    const linerLen = tLen + 0.8;
    for (const side of [-1, 1] as const) {
      const wallZ = tCz + side * 10.35; // -555.35 (north) & -534.65 (south)

      // Dark granite lower dado + light concrete tiled upper wall
      const dado = new THREE.Mesh(new THREE.BoxGeometry(linerLen, 1.7, 0.7), darkConcreteMat);
      dado.position.set(tCx, 0.85, wallZ);
      markNoGround(dado);

      const upperWall = new THREE.Mesh(new THREE.BoxGeometry(linerLen, 5.7, 0.7), wallTileMat);
      upperWall.position.set(tCx, 4.55, wallZ);
      markNoGround(upperWall);

      // Luminous amber safety stripe running the entire tunnel length
      const safetyStripe = new THREE.Mesh(new THREE.BoxGeometry(linerLen - 0.6, 0.24, 0.08), amberStripMat);
      safetyStripe.position.set(tCx, 1.72, wallZ - side * 0.37);
      markNoGround(safetyStripe);

      // Chamfered concrete arch ceiling haunch
      const haunch = new THREE.Mesh(new THREE.BoxGeometry(linerLen, 0.6, 5.7), ceilingMat);
      haunch.position.set(tCx, 9.25, tCz + side * 8.45);
      haunch.rotation.x = side * 0.82;
      markNoGround(haunch);

      // Side concrete Jersey guardrails with bright reflector posts
      const jerseyZ = tCz + side * 9.55;
      const jersey = new THREE.Mesh(new THREE.BoxGeometry(linerLen, 0.92, 0.95), barrierMat);
      jersey.position.set(tCx, 0.46, jerseyZ);
      markNoGround(jersey);

      for (let rx = txMin + 5; rx <= txMax - 5; rx += 10) {
        const refl = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.35, 0.14), reflectorWhiteMat);
        refl.position.set(rx, 0.95, jerseyZ - side * 0.45);
        markNoGround(refl);
        this.scene.add(refl);
      }

      this.scene.add(dado, upperWall, safetyStripe, haunch, jersey);
    }

    // Top ceiling slab closing the tunnel roof completely (y = 11.45)
    const topCeiling = new THREE.Mesh(new THREE.BoxGeometry(linerLen, 0.7, 13.8), ceilingMat);
    topCeiling.position.set(tCx, 11.55, tCz);
    markNoGround(topCeiling);
    this.scene.add(topCeiling);

    // 9 Structural Concrete Arch Ribs + Warm Sodium-Amber Tunnel Lighting Rows!
    for (let i = 0; i < 9; i++) {
      const rx = txMin + 3.5 + i * ((tLen - 7) / 8);
      for (const side of [-1, 1] as const) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.85, 7.2, 0.45), darkConcreteMat);
        pillar.position.set(rx, 3.6, tCz + side * 9.9);
        markNoGround(pillar);
        this.scene.add(pillar);
      }
      const roofBeam = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.55, 13.6), darkConcreteMat);
      roofBeam.position.set(rx, 11.15, tCz);
      markNoGround(roofBeam);
      this.scene.add(roofBeam);

      // Twin warm luminous tunnel lamp fixtures between ribs
      if (i < 8) {
        const lx = rx + (tLen - 7) / 16;
        for (const lzOff of [-4.6, 4.6]) {
          const housing = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.24, 0.75), darkConcreteMat);
          housing.position.set(lx, 11.12, tCz + lzOff);
          const bulb = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.14, 0.52), lampGlowMat);
          bulb.position.set(lx, 10.97, tCz + lzOff);
          markNoGround(housing);
          markNoGround(bulb);
          this.scene.add(housing, bulb);
        }
      }
    }

    // Three warm amber interior PointLights illuminating cars, walls & asphalt inside the 94m tunnel!
    for (const lxOff of [-30, 0, 30]) {
      const tunLight = new THREE.PointLight(0xffca6b, 3.6, 62, 1.35);
      tunLight.position.set(tCx + lxOff, 9.0, tCz);
      this.scene.add(tunLight);
    }

    // 4. Twin Monumental Reinforced-Concrete Portals (East x=+22.2 & West x=-72.2)
    for (const dir of [1, -1] as const) {
      const px = dir === 1 ? txMax + 0.2 : txMin - 0.2;

      // Left & Right Portal Pylons + Flared Wing Walls gripping the mountain slopes
      for (const side of [-1, 1] as const) {
        const pylon = new THREE.Mesh(new THREE.BoxGeometry(3.4, 14.0, 3.8), concreteMat);
        pylon.position.set(px, 7.0, tCz + side * 11.7);
        markNoGround(pylon);

        const wing = new THREE.Mesh(new THREE.BoxGeometry(6.8, 7.4, 1.8), darkConcreteMat);
        wing.position.set(px + dir * 3.8, 3.7, tCz + side * 12.6);
        wing.rotation.y = -dir * side * 0.28;
        markNoGround(wing);

        // Amber portal corner warning beacons
        const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 8), beaconOrangeMat);
        beacon.position.set(px + dir * 1.75, 11.4, tCz + side * 10.4);
        markNoGround(beacon);

        this.scene.add(pylon, wing, beacon);
      }

      // Massive Overhead Portal Lintel Beam + Dark Concrete Coping
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(3.6, 3.4, 27.2), concreteMat);
      lintel.position.set(px, 12.6, tCz);
      markNoGround(lintel);

      const coping = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.55, 27.8), darkConcreteMat);
      coping.position.set(px, 14.45, tCz);
      markNoGround(coping);
      this.scene.add(lintel, coping);

      // Yellow-Black Clearance Hazard Chevron Bar along lower portal edge (y = 11.05)
      const segs = 10;
      const segW = 20.0 / segs;
      for (let s = 0; s < segs; s++) {
        const stripe = new THREE.Mesh(
          new THREE.BoxGeometry(0.16, 0.42, segW),
          s % 2 === 0 ? hazardYellowMat : hazardBlackMat
        );
        stripe.position.set(px + dir * 1.82, 11.1, tCz - 10 + (s + 0.5) * segW);
        markNoGround(stripe);
        this.scene.add(stripe);
      }

      // Green Overhead Lane Open Arrows above both driving lanes
      for (const lzOff of [-4.5, 4.5]) {
        const laneInd = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.55, 1.45), laneGreenMat);
        laneInd.position.set(px + dir * 1.85, 10.45, tCz + lzOff);
        markNoGround(laneInd);
        this.scene.add(laneInd);
      }

      // Illuminated Highway Tunnel Signboard facing oncoming traffic!
      this.addSignBoard(
        px + dir * 2.02,
        12.95,
        tCz,
        18.2,
        2.5,
        dir === 1 ? Math.PI / 2 : -Math.PI / 2,
        'ТУННЕЛЬ САН-ВАЛЛИ',
        dir === 1 ? 'ШОССЕ-66 • ГАБАРИТ 10 М' : 'ШОССЕ-66 • ЦЕНТР И СЕРРА-АЛЬТА',
        '#052e16',
        '#f8fafc',
        '#4ade80'
      );
    }

    // 5. Exact Solid Colliders for Tunnel Walls & Flanking Mountain Rock (leaving the 18.8m bore 100% open!)
    // North tunnel wall + north rock massif (z: -571..-554.4)
    this.colliders.push({
      minX: txMin - 1.4,
      maxX: txMax + 1.4,
      minZ: tCz - 25.0,
      maxZ: tCz - 9.4,
      height: 36,
      tag: 'tunnel_wall',
    });
    // South tunnel wall + south rock shoulder (z: -535.6..-520)
    this.colliders.push({
      minX: txMin - 1.4,
      maxX: txMax + 1.4,
      minZ: tCz + 9.4,
      maxZ: tCz + 24.0,
      height: 38,
      tag: 'tunnel_wall',
    });
  }

  private buildRoadNetwork(): void {
    const minCoord = ROAD_COORDS[0];
    const maxCoord = ROAD_COORDS[ROAD_COORDS.length - 1];
    const segLen = BLOCK_SIZE;

    const roadNSMat = new THREE.MeshStandardMaterial({
      map: this.textures.roadNS,
      bumpMap: this.textures.surfaceBump,
      bumpScale: 0.045,
      roughness: 0.84,
      metalness: 0.1,
    });
    const roadEWMat = new THREE.MeshStandardMaterial({
      map: this.textures.roadEW,
      bumpMap: this.textures.surfaceBump,
      bumpScale: 0.045,
      roughness: 0.84,
      metalness: 0.1,
    });
    const interMat = new THREE.MeshStandardMaterial({
      map: this.textures.intersection,
      bumpMap: this.textures.surfaceBump,
      bumpScale: 0.045,
      roughness: 0.85,
      metalness: 0.1,
    });
    this.wetRoadMats.push(roadNSMat, roadEWMat, interMat);

    const segNSGeo = new THREE.PlaneGeometry(ROAD_WIDTH, segLen);
    segNSGeo.rotateX(-Math.PI / 2);
    const segEWGeo = new THREE.PlaneGeometry(segLen, ROAD_WIDTH);
    segEWGeo.rotateX(-Math.PI / 2);
    const interGeo = new THREE.PlaneGeometry(ROAD_WIDTH, ROAD_WIDTH);
    interGeo.rotateX(-Math.PI / 2);

    for (const rx of ROAD_COORDS) {
      for (const rz of ROAD_COORDS) {
        const m = new THREE.Mesh(interGeo, interMat);
        m.position.set(rx, 0.03, rz);
        m.receiveShadow = true;
        this.scene.add(m);
      }
    }

    for (const rx of ROAD_COORDS) {
      for (const bz of BLOCK_COORDS) {
        const m = new THREE.Mesh(segNSGeo, roadNSMat);
        m.position.set(rx, 0.028, bz);
        m.receiveShadow = true;
        this.scene.add(m);
      }
    }

    for (const rz of ROAD_COORDS) {
      for (const bx of BLOCK_COORDS) {
        const m = new THREE.Mesh(segEWGeo, roadEWMat);
        m.position.set(bx, 0.028, rz);
        m.receiveShadow = true;
        this.scene.add(m);
      }
    }
  }

  private getPooledFacadeMaterial(
    style: FacadeStyle,
    repX: number,
    repY: number,
    tintHex: number
  ): THREE.MeshStandardMaterial {
    const key = `${style}_${repX}_${repY}_${tintHex}`;
    const existing = this.facadeMaterialPool.get(key);
    if (existing) return existing;

    const pair = this.textures.facades[style];
    const map = pair.map.clone();
    map.needsUpdate = true;
    map.repeat.set(repX, repY);
    const emissiveMap = pair.emissive.clone();
    emissiveMap.needsUpdate = true;
    emissiveMap.repeat.set(repX, repY);

    const isReflective = style === 'glass' || style === 'glassGold';
    const baseRoughness = isReflective ? 0.16 : style === 'modern' ? 0.48 : 0.7;
    const baseMetalness = isReflective ? 0.68 : style === 'industrial' ? 0.48 : 0.16;
    const wallMat = new THREE.MeshStandardMaterial({
      color: tintHex,
      map,
      bumpMap: isReflective ? null : this.textures.surfaceBump,
      bumpScale: isReflective ? 0 : 0.035,
      emissive: new THREE.Color(0xffffff),
      emissiveMap,
      emissiveIntensity: 0.55,
      roughness: baseRoughness,
      metalness: baseMetalness,
      envMapIntensity: isReflective ? 1.55 : 0.75,
    });
    this.facadeMaterialPool.set(key, wallMat);
    this.windowMaterials.push(wallMat);
    this.facadeWeatherMeta.push({
      mat: wallMat,
      baseColor: new THREE.Color(tintHex),
      baseRoughness,
      baseMetalness,
      isReflective,
    });
    return wallMat;
  }

  private getNeonTrimMaterial(hex: number): THREE.MeshStandardMaterial {
    const existing = this.neonTrimMats.find((n) => n.baseColor.getHex() === hex);
    if (existing) return existing.mat;
    const mat = new THREE.MeshStandardMaterial({
      color: hex,
      emissive: new THREE.Color(hex),
      emissiveIntensity: 1.5,
      roughness: 0.2,
      metalness: 0.1,
    });
    this.neonTrimMats.push({
      mat,
      baseColor: new THREE.Color(hex),
      phase: this.neonTrimMats.length * 1.73,
    });
    return mat;
  }

  private addBuilding(
    x: number,
    z: number,
    w: number,
    d: number,
    h: number,
    style: FacadeStyle,
    tintHex: number,
    landmark?: string,
    neonTrimHex?: number,
    opts?: {
      stepped?: boolean;
      cylindrical?: boolean;
      pitchedRoof?: boolean;
      balconies?: boolean;
      billboardIndex?: number;
      awningColor?: number;
      waterTower?: boolean;
      castShadow?: boolean;
      archShape?:
        | 'box'
        | 'cylindrical'
        | 'l_wing'
        | 'tapered_prism'
        | 'cantilever'
        | 'pagoda'
        | 'sawtooth'
        | 'twin_tower'
        | 'art_deco_spire';
    }
  ): THREE.Group {
    const group = new THREE.Group();
    const repX = Math.max(1, Math.min(3, Math.round(w / 14)));
    const repY = Math.max(1, Math.min(4, Math.round(h / 18)));
    const wallMat = this.getPooledFacadeMaterial(style, repX, repY, tintHex);
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x262c38, roughness: 0.85 });
    const trimStoneMat = new THREE.MeshStandardMaterial({ color: 0xdbe2ea, roughness: 0.65 });
    const shape = opts?.archShape ?? (opts?.cylindrical ? 'cylindrical' : 'box');

    let topH = h;

    if (shape === 'cylindrical') {
      // Iconic curved cylindrical / octagonal skyscraper or Art-Deco drum tower!
      const rad = Math.min(w, d) * 0.48;
      const cylMat = this.getPooledFacadeMaterial(style, Math.max(2, repX + 1), repY, tintHex);
      const bodyCyl = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 1.03, h, 14), [cylMat, roofMat, roofMat]);
      bodyCyl.position.set(x, h * 0.5, z);
      bodyCyl.castShadow = true;
      bodyCyl.receiveShadow = true;
      group.add(bodyCyl);

      const podium = new THREE.Mesh(new THREE.CylinderGeometry(rad * 1.12, rad * 1.14, 4.2, 14), roofMat);
      podium.position.set(x, 2.1, z);
      group.add(podium);

      const crownH = Math.max(6, h * 0.22);
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.72, rad * 0.78, crownH, 14), [cylMat, roofMat, roofMat]);
      crown.position.set(x, h + crownH * 0.5, z);
      group.add(crown);
      topH = h + crownH;

      if (neonTrimHex !== undefined) {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(rad * 1.02, 0.32, 8, 24),
          this.getNeonTrimMaterial(neonTrimHex)
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.set(x, h - 0.5, z);
        group.add(ring);
      }
    } else if (shape === 'tapered_prism') {
      // GTA VI Futuristic Sleek Tapered Faceted Glass Skyscraper!
      const radBot = Math.min(w, d) * 0.56;
      const radTop = radBot * 0.52;
      const prismMat = this.getPooledFacadeMaterial(style, Math.max(2, repX + 1), repY, tintHex);
      const prism = new THREE.Mesh(
        new THREE.CylinderGeometry(radTop, radBot, h, 6),
        [prismMat, roofMat, roofMat]
      );
      prism.rotation.y = Math.PI / 6;
      prism.position.set(x, h * 0.5, z);
      prism.castShadow = h > 16;
      prism.receiveShadow = true;
      const basePodium = new THREE.Mesh(new THREE.CylinderGeometry(radBot * 1.08, radBot * 1.1, 4.0, 6), roofMat);
      basePodium.rotation.y = Math.PI / 6;
      basePodium.position.set(x, 2.0, z);
      const crystalTip = new THREE.Mesh(
        new THREE.ConeGeometry(radTop * 0.95, Math.max(6, h * 0.2), 6),
        prismMat
      );
      crystalTip.rotation.y = Math.PI / 6;
      crystalTip.position.set(x, h + Math.max(6, h * 0.2) * 0.5, z);
      group.add(prism, basePodium, crystalTip);
      topH = h + Math.max(6, h * 0.2);
      if (neonTrimHex !== undefined) {
        const halo = new THREE.Mesh(
          new THREE.TorusGeometry(radTop * 1.04, 0.28, 6, 6),
          this.getNeonTrimMaterial(neonTrimHex)
        );
        halo.rotation.x = Math.PI / 2;
        halo.position.set(x, h - 0.3, z);
        group.add(halo);
      }
    } else if (shape === 'cantilever') {
      // Modern Vice-City Cantilever Overhang Tower with Sky-Terrace Deck!
      const baseH = h * 0.48;
      const topPartH = h * 0.52;
      const baseMesh = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.64, baseH, d * 0.68),
        [wallMat, wallMat, roofMat, roofMat, wallMat, wallMat]
      );
      baseMesh.position.set(x - w * 0.14, baseH * 0.5, z);
      baseMesh.castShadow = true;
      baseMesh.receiveShadow = true;

      const upperMesh = new THREE.Mesh(
        new THREE.BoxGeometry(w * 1.02, topPartH, d * 0.96),
        [wallMat, wallMat, roofMat, roofMat, wallMat, wallMat]
      );
      upperMesh.position.set(x + w * 0.04, baseH + topPartH * 0.5, z);
      upperMesh.castShadow = true;
      upperMesh.receiveShadow = true;

      const colMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45, metalness: 0.35 });
      const col1 = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, baseH, 8), colMat);
      col1.position.set(x + w * 0.38, baseH * 0.5, z - d * 0.32);
      const col2 = col1.clone();
      col2.position.z = z + d * 0.32;
      const deckSlab = new THREE.Mesh(new THREE.BoxGeometry(w * 1.08, 0.45, d * 1.02), trimStoneMat);
      deckSlab.position.set(x + w * 0.04, baseH + 0.1, z);
      group.add(baseMesh, upperMesh, col1, col2, deckSlab);
      if (neonTrimHex !== undefined) {
        const edge = new THREE.Mesh(
          new THREE.BoxGeometry(w * 1.1, 0.36, d * 1.04),
          this.getNeonTrimMaterial(neonTrimHex)
        );
        edge.position.set(x + w * 0.04, h - 0.4, z);
        group.add(edge);
      }
    } else if (shape === 'l_wing') {
      // Asymmetric L-Wing Urban Complex with Courtyard Terrace!
      const wingAH = h;
      const wingBH = Math.max(8, h * 0.58);
      const wingA = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.54, wingAH, d),
        [wallMat, wallMat, roofMat, roofMat, wallMat, wallMat]
      );
      wingA.position.set(x - w * 0.23, wingAH * 0.5, z);
      wingA.castShadow = h > 14;
      wingA.receiveShadow = true;
      const wingB = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.52, wingBH, d * 0.54),
        [wallMat, wallMat, roofMat, roofMat, wallMat, wallMat]
      );
      wingB.position.set(x + w * 0.24, wingBH * 0.5, z + d * 0.22);
      wingB.castShadow = true;
      wingB.receiveShadow = true;
      const roofGarden = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.46, 0.45, d * 0.48),
        new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.9 })
      );
      roofGarden.position.set(x + w * 0.24, wingBH + 0.24, z + d * 0.22);
      const parapetA = new THREE.Mesh(new THREE.BoxGeometry(w * 0.58, 0.7, d + 0.4), trimStoneMat);
      parapetA.position.set(x - w * 0.23, wingAH + 0.3, z);
      group.add(wingA, wingB, roofGarden, parapetA);
      if (neonTrimHex !== undefined) {
        const trim = new THREE.Mesh(
          new THREE.BoxGeometry(w * 0.6, 0.45, d + 0.5),
          this.getNeonTrimMaterial(neonTrimHex)
        );
        trim.position.set(x - w * 0.23, wingAH - 0.5, z);
        group.add(trim);
      }
    } else if (shape === 'pagoda') {
      // Neon-Chinatown Multi-Tier Pagoda Roof & Crimson Eaves!
      const baseH = h * 0.62;
      const upperH = h * 0.38;
      const eaveMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.48, metalness: 0.25 });
      const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35, metalness: 0.72 });
      const lowerBox = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.92, baseH, d * 0.92),
        [wallMat, wallMat, roofMat, roofMat, wallMat, wallMat]
      );
      lowerBox.position.set(x, baseH * 0.5, z);
      lowerBox.castShadow = true;
      lowerBox.receiveShadow = true;

      const eave1 = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.86, 2.2, 4), eaveMat);
      eave1.rotation.y = Math.PI / 4;
      eave1.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d));
      eave1.position.set(x, baseH + 0.9, z);

      const upperBox = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.68, upperH, d * 0.68),
        [wallMat, wallMat, roofMat, roofMat, wallMat, wallMat]
      );
      upperBox.position.set(x, baseH + upperH * 0.5, z);

      const eave2 = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.68, 3.4, 4), eaveMat);
      eave2.rotation.y = Math.PI / 4;
      eave2.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d));
      eave2.position.set(x, h + 1.5, z);

      const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.34, 2.8, 8), goldMat);
      finial.position.set(x, h + 4.0, z);
      group.add(lowerBox, eave1, upperBox, eave2, finial);
      topH = h + 4.4;
      if (neonTrimHex !== undefined) {
        const trim = new THREE.Mesh(
          new THREE.BoxGeometry(w * 0.98, 0.36, d * 0.98),
          this.getNeonTrimMaterial(neonTrimHex)
        );
        trim.position.set(x, baseH - 0.25, z);
        group.add(trim);
      }
    } else if (shape === 'sawtooth') {
      // Industrial / Creative Loft Sawtooth Skylight Factory!
      const baseMesh = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        [wallMat, wallMat, roofMat, roofMat, wallMat, wallMat]
      );
      baseMesh.position.set(x, h * 0.5, z);
      baseMesh.castShadow = true;
      baseMesh.receiveShadow = true;
      group.add(baseMesh);
      const ridgeCount = Math.max(2, Math.min(4, Math.floor(d / 5.5)));
      const ridgeStep = d / ridgeCount;
      const skylightMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0c4a6e,
        emissiveIntensity: 0.65,
        roughness: 0.18,
        metalness: 0.72,
      });
      for (let i = 0; i < ridgeCount; i++) {
        const rz = z - d * 0.5 + ridgeStep * (i + 0.5);
        const tooth = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, 2.5, ridgeStep * 0.72), roofMat);
        tooth.position.set(x, h + 1.0, rz);
        tooth.rotation.x = 0.38;
        const pane = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, 1.9, 0.16), skylightMat);
        pane.position.set(x, h + 1.1, rz + ridgeStep * 0.32);
        group.add(tooth, pane);
      }
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.9, 6.5, 10), roofMat);
      stack.position.set(x + w * 0.36, h + 3.2, z - d * 0.32);
      group.add(stack);
      topH = h + 3.2;
    } else if (shape === 'twin_tower') {
      // Dramatic Twin Glass Skyscrapers Linked by a High-Altitude Illuminated Skybridge!
      const gap = Math.max(3.6, w * 0.22);
      const tw = (w - gap) * 0.5;
      const hA = h;
      const hB = h * 0.86;
      const towerA = new THREE.Mesh(
        new THREE.BoxGeometry(tw, hA, d * 0.92),
        [wallMat, wallMat, roofMat, roofMat, wallMat, wallMat]
      );
      towerA.position.set(x - (gap + tw) * 0.5, hA * 0.5, z);
      towerA.castShadow = true;
      towerA.receiveShadow = true;
      const towerB = new THREE.Mesh(
        new THREE.BoxGeometry(tw, hB, d * 0.92),
        [wallMat, wallMat, roofMat, roofMat, wallMat, wallMat]
      );
      towerB.position.set(x + (gap + tw) * 0.5, hB * 0.5, z);
      towerB.castShadow = true;
      towerB.receiveShadow = true;
      const bridgeY = hB * 0.68;
      const bridgeMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.75,
        roughness: 0.15,
        metalness: 0.78,
      });
      const skyBridge = new THREE.Mesh(new THREE.BoxGeometry(gap + 2.4, 3.2, d * 0.42), bridgeMat);
      skyBridge.position.set(x, bridgeY, z);
      const podium = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 4.2, d + 0.4), roofMat);
      podium.position.set(x, 2.1, z);
      group.add(towerA, towerB, skyBridge, podium);
      if (neonTrimHex !== undefined) {
        const trimMat = this.getNeonTrimMaterial(neonTrimHex);
        const crownA = new THREE.Mesh(new THREE.BoxGeometry(tw + 0.6, 0.48, d * 0.96), trimMat);
        crownA.position.set(x - (gap + tw) * 0.5, hA - 0.35, z);
        const crownB = new THREE.Mesh(new THREE.BoxGeometry(tw + 0.6, 0.48, d * 0.96), trimMat);
        crownB.position.set(x + (gap + tw) * 0.5, hB - 0.35, z);
        group.add(crownA, crownB);
      }
    } else if (shape === 'art_deco_spire') {
      // Iconic 3-Step Terraced Art-Deco Cathedral Skyscraper with Vertical Fins & Illuminated Spire!
      const h1 = h * 0.56;
      const h2 = h * 0.28;
      const h3 = h * 0.16;
      const tier1 = new THREE.Mesh(
        new THREE.BoxGeometry(w, h1, d),
        [wallMat, wallMat, roofMat, roofMat, wallMat, wallMat]
      );
      tier1.position.set(x, h1 * 0.5, z);
      tier1.castShadow = true;
      tier1.receiveShadow = true;
      const tier2 = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.74, h2, d * 0.74),
        [wallMat, wallMat, roofMat, roofMat, wallMat, wallMat]
      );
      tier2.position.set(x, h1 + h2 * 0.5, z);
      const tier3 = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.48, h3, d * 0.48),
        [wallMat, wallMat, roofMat, roofMat, wallMat, wallMat]
      );
      tier3.position.set(x, h1 + h2 + h3 * 0.5, z);
      const spireH = Math.max(8, h * 0.24);
      const spire = new THREE.Mesh(new THREE.ConeGeometry(Math.min(w, d) * 0.16, spireH, 4), trimStoneMat);
      spire.rotation.y = Math.PI / 4;
      spire.position.set(x, h + spireH * 0.5, z);
      group.add(tier1, tier2, tier3, spire);
      topH = h + spireH;
      if (neonTrimHex !== undefined) {
        const trimMat = this.getNeonTrimMaterial(neonTrimHex);
        const fin1 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, 0.45, d * 0.78), trimMat);
        fin1.position.set(x, h1 + h2 - 0.3, z);
        const fin2 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.52, 0.42, d * 0.52), trimMat);
        fin2.position.set(x, h - 0.3, z);
        group.add(fin1, fin2);
      }
    } else {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [
        wallMat,
        wallMat,
        roofMat,
        roofMat,
        wallMat,
        wallMat,
      ]);
      mesh.position.set(x, h * 0.5, z);
      mesh.castShadow = opts?.castShadow ?? h > 16;
      mesh.receiveShadow = true;
      group.add(mesh);

      const parapet = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.65, 0.85, d + 0.65),
        style === 'deco' || style === 'mediterranean' || style === 'modern' ? trimStoneMat : roofMat
      );
      parapet.position.set(x, h + 0.35, z);
      group.add(parapet);

      // Architectural Ground-Floor Storefront Podium: Bright Illuminated Interior Shopfronts + Stone Columns (NO flat black slab!)
      if (h >= 8 && w >= 8 && d >= 8) {
        const plinthMat =
          style === 'deco' || style === 'mediterranean' || style === 'modern'
            ? trimStoneMat
            : new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.58, metalness: 0.25 });
        const plinthBase = new THREE.Mesh(new THREE.BoxGeometry(w + 0.45, 0.55, d + 0.45), plinthMat);
        plinthBase.position.set(x, 0.275, z);
        const lobbyStorefront = new THREE.Mesh(
          new THREE.BoxGeometry(w + 0.34, 3.05, d + 0.34),
          [
            this.storefrontMat,
            this.storefrontMat,
            plinthMat,
            plinthMat,
            this.storefrontMat,
            this.storefrontMat,
          ]
        );
        lobbyStorefront.position.set(x, 2.02, z);
        const beltCornice = new THREE.Mesh(new THREE.BoxGeometry(w + 0.92, 0.44, d + 0.92), plinthMat);
        beltCornice.position.set(x, 3.74, z);
        group.add(plinthBase, lobbyStorefront, beltCornice);

        // Sculpted Ground-Floor Storefront Columns along front & side bays
        const colSpanX = Math.max(2, Math.min(4, Math.floor(w / 7)));
        const colSpanZ = Math.max(2, Math.min(4, Math.floor(d / 7)));
        const colGeo = new THREE.BoxGeometry(0.46, 3.55, 0.46);
        for (let ci = 0; ci <= colSpanX; ci++) {
          const cx = x - w * 0.5 + (w * ci) / colSpanX;
          const cFront = new THREE.Mesh(colGeo, plinthMat);
          cFront.position.set(cx, 1.85, z + d * 0.5 + 0.16);
          const cBack = new THREE.Mesh(colGeo, plinthMat);
          cBack.position.set(cx, 1.85, z - d * 0.5 - 0.16);
          group.add(cFront, cBack);
        }
        for (let ci = 1; ci < colSpanZ; ci++) {
          const cz = z - d * 0.5 + (d * ci) / colSpanZ;
          const cLeft = new THREE.Mesh(colGeo, plinthMat);
          cLeft.position.set(x - w * 0.5 - 0.16, 1.85, cz);
          const cRight = new THREE.Mesh(colGeo, plinthMat);
          cRight.position.set(x + w * 0.5 + 0.16, 1.85, cz);
          group.add(cLeft, cRight);
        }
      }

      // Real 3D Architectural Windows (recessed frames, projecting sills, mullions & live glowing interior glass!)
      if (h >= 7 && w >= 8 && d >= 8) {
        this.addArchitectural3DWindows(group, x, z, w, d, h, style, trimStoneMat, this.buildingSeedCounter);
      }

      // Sculpted Corner Pilasters & Mid-Tower Cornice Ledges for rich 3D architectural depth!
      if (h >= 15 && w >= 12 && d >= 12) {
        const pierMat =
          style === 'glass' || style === 'glassGold'
            ? new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.38, metalness: 0.65 })
            : trimStoneMat;
        const pierGeo = new THREE.BoxGeometry(0.72, h, 0.72);
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            const pier = new THREE.Mesh(pierGeo, pierMat);
            pier.position.set(x + sx * (w * 0.5 + 0.08), h * 0.5, z + sz * (d * 0.5 + 0.08));
            group.add(pier);
          }
        }
        if (h >= 24) {
          const midCornice = new THREE.Mesh(new THREE.BoxGeometry(w + 0.85, 0.48, d + 0.85), pierMat);
          midCornice.position.set(x, h * 0.52, z);
          group.add(midCornice);
        }
      }

      // Mediterranean Terracotta Sloped Hip Roof + Chimney + Front Entry Portico!
      if (opts?.pitchedRoof) {
        const roofH = Math.min(6.5, Math.min(w, d) * 0.28);
        const tileMat = new THREE.MeshStandardMaterial({ map: this.textures.roofTile, roughness: 0.75 });
        const hip = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.73, roofH, 4), tileMat);
        hip.rotation.y = Math.PI / 4;
        hip.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d));
        hip.position.set(x, h + 0.6 + roofH * 0.5, z);
        hip.castShadow = true;
        const chimney = new THREE.Mesh(new THREE.BoxGeometry(1.15, roofH * 0.85, 1.15), trimStoneMat);
        chimney.position.set(x + w * 0.22, h + roofH * 0.62, z - d * 0.18);
        group.add(hip, chimney);
        topH = h + roofH;
      }

      // Real 3D Projecting Balcony Slabs on Modern / Resort Condos!
      if (opts?.balconies && h >= 14) {
        const slabMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.55 });
        const railMat = new THREE.MeshStandardMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.55,
          metalness: 0.7,
          roughness: 0.15,
        });
        const levels = Math.min(5, Math.floor((h - 5) / 5.5));
        for (let lv = 0; lv < levels; lv++) {
          const by = 6.2 + lv * 5.2;
          if (by > h - 2.2) break;
          const slab = new THREE.Mesh(new THREE.BoxGeometry(w + 1.5, 0.26, d + 1.5), slabMat);
          slab.position.set(x, by, z);
          const glassRail = new THREE.Mesh(new THREE.BoxGeometry(w + 1.4, 0.75, d + 1.4), railMat);
          glassRail.position.set(x, by + 0.52, z);
          group.add(slab, glassRail);
        }
      }

      // Stepped Art-Deco / skyscraper crown tier
      if (opts?.stepped && h > 20 && !opts?.pitchedRoof) {
        const tierH = Math.max(8, h * 0.3);
        const tier = new THREE.Mesh(
          new THREE.BoxGeometry(w * 0.66, tierH, d * 0.66),
          [wallMat, wallMat, roofMat, roofMat, wallMat, wallMat]
        );
        tier.position.set(x, h + tierH * 0.5, z);
        group.add(tier);
        topH = h + tierH;

        if (h > 46) {
          const crownH = 9;
          const crownBox = new THREE.Mesh(
            new THREE.BoxGeometry(w * 0.38, crownH, d * 0.38),
            [wallMat, wallMat, roofMat, roofMat, wallMat, wallMat]
          );
          crownBox.position.set(x, topH + crownH * 0.5, z);
          group.add(crownBox);
          topH += crownH;
        }
      }

      if (neonTrimHex !== undefined) {
        const trimMat = this.getNeonTrimMaterial(neonTrimHex);
        const trim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 0.55, d + 0.8), trimMat);
        trim.position.set(x, h - 0.55, z);
        group.add(trim);
      }
    }

    // Rooftop details: Custom Graphic Billboards, Spires, Water Towers or HVAC Units
    if (opts?.billboardIndex !== undefined && !opts?.pitchedRoof) {
      const tex = this.textures.billboards[opts.billboardIndex % this.textures.billboards.length];
      const bw = Math.min(w * 0.92, 18);
      const bh = bw * 0.48;
      const steelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.4 });
      const legL = new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.2, 0.45), steelMat);
      legL.position.set(x - bw * 0.32, topH + 1.6, z + d * 0.32);
      const legR = legL.clone();
      legR.position.x = x + bw * 0.32;
      const board = new THREE.Mesh(
        new THREE.BoxGeometry(bw, bh, 0.5),
        [
          steelMat,
          steelMat,
          steelMat,
          steelMat,
          new THREE.MeshBasicMaterial({ map: tex }),
          new THREE.MeshBasicMaterial({ map: tex }),
        ]
      );
      board.position.set(x, topH + 2.5 + bh * 0.5, z + d * 0.32);
      group.add(legL, legR, board);
    } else if (topH > 28 && !opts?.pitchedRoof) {
      // Sculpted Rooftop Glass Penthouse Pavilion + Spire Antenna + Weather-Reactive Aviation Storm Beacon
      if (shape === 'box' && w >= 16 && d >= 16) {
        const pent = new THREE.Mesh(
          new THREE.BoxGeometry(w * 0.42, 3.2, d * 0.42),
          new THREE.MeshStandardMaterial({
            color: 0x0f2744,
            emissive: 0x1e3a5f,
            emissiveIntensity: 0.45,
            roughness: 0.18,
            metalness: 0.8,
          })
        );
        pent.position.set(x, topH + 1.6, z);
        const pentRoof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.46, 0.45, d * 0.46), trimStoneMat);
        pentRoof.position.set(x, topH + 3.35, z);
        group.add(pent, pentRoof);
      }
      const spire = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.42, 11, 6),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.75, roughness: 0.25 })
      );
      spire.position.set(x, topH + 7.2, z);
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.54, 8, 8), this.stormBeaconMat);
      beacon.position.set(x, topH + 12.8, z);
      group.add(spire, beacon);
    } else if (opts?.waterTower && !opts?.pitchedRoof) {
      const wtMat = new THREE.MeshStandardMaterial({ color: 0x7c5438, roughness: 0.85 });
      const legMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7, metalness: 0.5 });
      const wx = x + w * 0.22;
      const wz = z - d * 0.2;
      for (const [lx, lz] of [
        [-0.95, -0.95],
        [0.95, -0.95],
        [-0.95, 0.95],
        [0.95, 0.95],
      ]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 1.8, 6), legMat);
        leg.position.set(wx + lx, topH + 0.9, wz + lz);
        group.add(leg);
      }
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.55, 2.8, 10), wtMat);
      tank.position.set(wx, topH + 2.9, wz);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(1.75, 1.2, 10), roofMat);
      cap.position.set(wx, topH + 4.85, wz);
      group.add(tank, cap);
    } else if (!opts?.pitchedRoof && !opts?.cylindrical && h >= 12) {
      const hvacMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.6, metalness: 0.45 });
      const fanMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 });
      const hvac = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.45, 2.4), hvacMat);
      hvac.position.set(x - w * 0.2, topH + 0.72, z + d * 0.15);
      const fan1 = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.18, 10), fanMat);
      fan1.position.set(x - w * 0.2 - 0.85, topH + 1.48, z + d * 0.15);
      const fan2 = fan1.clone();
      fan2.position.x = x - w * 0.2 + 0.85;
      group.add(hvac, fan1, fan2);
    }

    if (opts?.awningColor !== undefined && !opts?.cylindrical) {
      const awning = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.84, 0.42, 2.2),
        new THREE.MeshStandardMaterial({ color: opts.awningColor, roughness: 0.55 })
      );
      awning.position.set(x, 3.6, z + d * 0.5 + 0.95);
      awning.rotation.x = 0.24;
      group.add(awning);
    }

    // Real 3D Street-Facing Entrance Portal + Register EVERY building as enterable with a rich 3D interior!
    this.addBuildingEntranceAndRegister(
      group,
      x,
      z,
      w,
      d,
      h,
      style,
      landmark,
      neonTrimHex,
      shape,
      this.buildingSeedCounter++
    );

    this.scene.add(group);
    const colTag = landmark ?? 'building';
    if (shape === 'l_wing') {
      // Two exact wing colliders so the open L-courtyard has ZERO invisible wall!
      const wA = w * 0.54;
      const wB = w * 0.52;
      const dB = d * 0.54;
      this.colliders.push({
        minX: x - w * 0.23 - wA * 0.5,
        maxX: x - w * 0.23 + wA * 0.5,
        minZ: z - d * 0.5,
        maxZ: z + d * 0.5,
        height: topH,
        tag: colTag,
      });
      this.colliders.push({
        minX: x + w * 0.24 - wB * 0.5,
        maxX: x + w * 0.24 + wB * 0.5,
        minZ: z + d * 0.22 - dB * 0.5,
        maxZ: z + d * 0.22 + dB * 0.5,
        height: Math.max(8, h * 0.58),
        tag: colTag,
      });
    } else if (shape === 'cylindrical' || shape === 'tapered_prism') {
      // Inscribed collider matching circular/hexagonal base (no invisible square corners!)
      const rad = Math.min(w, d) * 0.46;
      this.colliders.push({
        minX: x - rad,
        maxX: x + rad,
        minZ: z - rad,
        maxZ: z + rad,
        height: topH,
        tag: colTag,
      });
    } else {
      this.colliders.push({
        minX: x - w * 0.5,
        maxX: x + w * 0.5,
        minZ: z - d * 0.5,
        maxZ: z + d * 0.5,
        height: topH,
        tag: colTag,
      });
    }

    const colorStr =
      landmark === 'garage'
        ? '#f59e0b'
        : landmark === 'police'
        ? '#3b82f6'
        : landmark === 'club'
        ? '#ec4899'
        : landmark === 'hospital'
        ? '#ef4444'
        : landmark === 'casino'
        ? '#eab308'
        : landmark === 'bank'
        ? '#84cc16'
        : landmark === 'shop'
        ? '#10b981'
        : landmark === 'safehouse'
        ? '#22c55e'
        : style === 'glass' || style === 'glassGold'
        ? '#334155'
        : style === 'neon'
        ? '#4c1d95'
        : style === 'deco' || style === 'mediterranean'
        ? '#9a6b56'
        : style === 'modern'
        ? '#64748b'
        : '#475569';

    this.footprints.push({ x, z, w, d, color: colorStr, landmark });
    return group;
  }

  /**
   * Builds real projecting 3D architectural windows (sills, lintels, mullions, live glowing interior panes,
   * floor belt cornices & AC boxes) on every facade so buildings feel like real 3D structures, not flat wallpaper!
   */
  private addArchitectural3DWindows(
    group: THREE.Group,
    x: number,
    z: number,
    w: number,
    d: number,
    h: number,
    style: FacadeStyle,
    trimStoneMat: THREE.MeshStandardMaterial,
    seed: number
  ): void {
    const frameHex =
      style === 'glass' || style === 'glassGold'
        ? 0x1e293b
        : style === 'mediterranean'
        ? 0x6b3a24
        : style === 'brick'
        ? 0x26201e
        : 0x334155;
    const frameMat = new THREE.MeshStandardMaterial({ color: frameHex, roughness: 0.46, metalness: 0.35 });
    const acMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.65, metalness: 0.25 });

    const floorStart = h >= 8 ? 4.4 : 2.1;
    const floorStep = 4.2;
    const maxFloors = Math.min(6, Math.floor((h - floorStart - 0.6) / floorStep));
    if (maxFloors <= 0) return;

    const colsX = Math.max(2, Math.min(5, Math.floor((w - 2.4) / 4.2)));
    const colsZ = Math.max(2, Math.min(5, Math.floor((d - 2.4) / 4.2)));
    const winW = 2.05;
    const winH = 2.35;

    const paneGeoNS = new THREE.BoxGeometry(winW, winH, 0.14);
    const paneGeoEW = new THREE.BoxGeometry(0.14, winH, winW);
    const sillGeoNS = new THREE.BoxGeometry(winW + 0.46, 0.22, 0.44);
    const sillGeoEW = new THREE.BoxGeometry(0.44, 0.22, winW + 0.46);
    const lintelGeoNS = new THREE.BoxGeometry(winW + 0.38, 0.22, 0.34);
    const lintelGeoEW = new THREE.BoxGeometry(0.34, 0.22, winW + 0.38);
    const mullionVGeoNS = new THREE.BoxGeometry(0.12, winH, 0.24);
    const mullionHGeoNS = new THREE.BoxGeometry(winW + 0.1, 0.12, 0.24);
    const mullionVGeoEW = new THREE.BoxGeometry(0.24, winH, 0.12);
    const mullionHGeoEW = new THREE.BoxGeometry(0.24, 0.12, winW + 0.1);
    const sideJambNS = new THREE.BoxGeometry(0.16, winH + 0.18, 0.28);
    const sideJambEW = new THREE.BoxGeometry(0.28, winH + 0.18, 0.16);
    const acGeo = new THREE.BoxGeometry(0.82, 0.52, 0.42);

    let hash = seed * 131 + 17;
    const nextHash = () => {
      hash = (hash * 1103515245 + 12345) & 0x7fffffff;
      return hash;
    };

    for (let fl = 0; fl < maxFloors; fl++) {
      const wy = floorStart + fl * floorStep + winH * 0.5;
      if (wy + winH * 0.55 > h - 0.5) break;

      // Projecting floor belt ledge between stories
      if (fl > 0) {
        const ledge = new THREE.Mesh(new THREE.BoxGeometry(w + 0.54, 0.26, d + 0.54), trimStoneMat);
        ledge.position.set(x, floorStart + fl * floorStep - 0.16, z);
        group.add(ledge);
      }

      // North & South facades (+Z / -Z)
      const spanX = w - 2.8;
      for (const sz of [-1, 1]) {
        const fz = z + sz * (d * 0.5 + 0.05);
        const outZ = sz * 0.12;
        for (let c = 0; c < colsX; c++) {
          const frac = colsX === 1 ? 0.5 : c / (colsX - 1);
          const wx = x - spanX * 0.5 + frac * spanX;
          const hVal = nextHash();
          const isLive = hVal % 10 < 6;
          const pMat = isLive
            ? this.liveWindowMats[hVal % this.liveWindowMats.length].mat
            : this.darkGlass3DMat;

          const pane = new THREE.Mesh(paneGeoNS, pMat);
          pane.position.set(wx, wy, fz);
          const sill = new THREE.Mesh(sillGeoNS, trimStoneMat);
          sill.position.set(wx, wy - winH * 0.5 - 0.08, fz + outZ);
          const lintel = new THREE.Mesh(lintelGeoNS, trimStoneMat);
          lintel.position.set(wx, wy + winH * 0.5 + 0.08, fz + outZ * 0.75);
          const jambL = new THREE.Mesh(sideJambNS, frameMat);
          jambL.position.set(wx - winW * 0.5 - 0.06, wy, fz + outZ * 0.5);
          const jambR = new THREE.Mesh(sideJambNS, frameMat);
          jambR.position.set(wx + winW * 0.5 + 0.06, wy, fz + outZ * 0.5);
          const mulV = new THREE.Mesh(mullionVGeoNS, frameMat);
          mulV.position.set(wx, wy, fz + outZ * 0.45);
          const mulH = new THREE.Mesh(mullionHGeoNS, frameMat);
          mulH.position.set(wx, wy + 0.08, fz + outZ * 0.45);
          group.add(pane, sill, lintel, jambL, jambR, mulV, mulH);

          if (hVal % 9 === 0 && style !== 'glass' && style !== 'glassGold') {
            const ac = new THREE.Mesh(acGeo, acMat);
            ac.position.set(wx + 0.55, wy - winH * 0.5 - 0.36, fz + sz * 0.24);
            group.add(ac);
          }
        }
      }

      // East & West facades (+X / -X)
      const spanZ = d - 2.8;
      for (const sx of [-1, 1]) {
        const fx = x + sx * (w * 0.5 + 0.05);
        const outX = sx * 0.12;
        for (let c = 0; c < colsZ; c++) {
          const frac = colsZ === 1 ? 0.5 : c / (colsZ - 1);
          const wz = z - spanZ * 0.5 + frac * spanZ;
          const hVal = nextHash();
          const isLive = hVal % 10 < 6;
          const pMat = isLive
            ? this.liveWindowMats[hVal % this.liveWindowMats.length].mat
            : this.darkGlass3DMat;

          const pane = new THREE.Mesh(paneGeoEW, pMat);
          pane.position.set(fx, wy, wz);
          const sill = new THREE.Mesh(sillGeoEW, trimStoneMat);
          sill.position.set(fx + outX, wy - winH * 0.5 - 0.08, wz);
          const lintel = new THREE.Mesh(lintelGeoEW, trimStoneMat);
          lintel.position.set(fx + outX * 0.75, wy + winH * 0.5 + 0.08, wz);
          const jambL = new THREE.Mesh(sideJambEW, frameMat);
          jambL.position.set(fx + outX * 0.5, wy, wz - winW * 0.5 - 0.06);
          const jambR = new THREE.Mesh(sideJambEW, frameMat);
          jambR.position.set(fx + outX * 0.5, wy, wz + winW * 0.5 + 0.06);
          const mulV = new THREE.Mesh(mullionVGeoEW, frameMat);
          mulV.position.set(fx + outX * 0.45, wy, wz);
          const mulH = new THREE.Mesh(mullionHGeoEW, frameMat);
          mulH.position.set(fx + outX * 0.45, wy + 0.08, wz);
          group.add(pane, sill, lintel, jambL, jambR, mulV, mulH);
        }
      }
    }
  }

  /**
   * Builds a sculpted 3D street-facing doorway with glass doors, canopy & warm entry lamp,
   * and registers EVERY building in `this.enterableBuildings` so players can walk inside ANY building!
   */
  private addBuildingEntranceAndRegister(
    group: THREE.Group,
    x: number,
    z: number,
    w: number,
    d: number,
    h: number,
    style: FacadeStyle,
    landmark: string | undefined,
    neonTrimHex: number | undefined,
    shape: string,
    seed: number
  ): void {
    if (w < 6 || d < 6 || h < 5) return;

    const distToNearestRoad = (px: number, pz: number): number => {
      let best = 9999;
      for (const rc of ROAD_COORDS) {
        best = Math.min(best, Math.abs(px - rc), Math.abs(pz - rc));
      }
      return best;
    };

    const radOffX = shape === 'cylindrical' || shape === 'tapered_prism' ? Math.min(w, d) * 0.52 : w * 0.5;
    const radOffZ = shape === 'cylindrical' || shape === 'tapered_prism' ? Math.min(w, d) * 0.52 : d * 0.5;
    const candidates = [
      { wallX: x, wallZ: z + radOffZ, nx: 0, nz: 1, yaw: 0 },
      { wallX: x, wallZ: z - radOffZ, nx: 0, nz: -1, yaw: Math.PI },
      { wallX: x + radOffX, wallZ: z, nx: 1, nz: 0, yaw: Math.PI / 2 },
      { wallX: x - radOffX, wallZ: z, nx: -1, nz: 0, yaw: -Math.PI / 2 },
    ];
    let bestSide = candidates[0];
    let bestScore = 99999;
    for (const c of candidates) {
      const tx = c.wallX + c.nx * 2.4;
      const tz = c.wallZ + c.nz * 2.4;
      if (this.isInWater(tx, tz)) continue;
      const sc = distToNearestRoad(tx, tz);
      if (sc < bestScore) {
        bestScore = sc;
        bestSide = c;
      }
    }

    const portalX = bestSide.wallX + bestSide.nx * 0.16;
    const portalZ = bestSide.wallZ + bestSide.nz * 0.16;
    const triggerX = bestSide.wallX + bestSide.nx * 2.25;
    const triggerZ = bestSide.wallZ + bestSide.nz * 2.25;

    // 3D Sculpted Entry Portal (Stone Surround, Illuminated Glass Double Doors, Gold Handles, Canopy & Entry Lamp!)
    const entryGroup = new THREE.Group();
    entryGroup.position.set(portalX, 0, portalZ);
    entryGroup.rotation.y = bestSide.yaw;

    const stoneFrameMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5, metalness: 0.18 });
    const doorGlassMat = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xffd27d,
      emissiveIntensity: 0.85,
      roughness: 0.12,
      metalness: 0.45,
    });
    const doorMetalMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.72 });
    const handleMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.25, metalness: 0.9 });
    const canopyMat = new THREE.MeshStandardMaterial({
      color: neonTrimHex ?? (style === 'mediterranean' ? 0xb45309 : 0x1e293b),
      roughness: 0.45,
      metalness: 0.4,
    });

    const frameL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 3.15, 0.48), stoneFrameMat);
    frameL.position.set(-1.36, 1.575, 0.08);
    const frameR = frameL.clone();
    frameR.position.x = 1.36;
    const frameTop = new THREE.Mesh(new THREE.BoxGeometry(3.15, 0.38, 0.54), stoneFrameMat);
    frameTop.position.set(0, 3.2, 0.1);

    const doorL = new THREE.Mesh(new THREE.BoxGeometry(1.12, 2.86, 0.14), doorGlassMat);
    doorL.position.set(-0.6, 1.43, 0.06);
    const doorR = doorL.clone();
    doorR.position.x = 0.6;
    const centerBar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.88, 0.2), doorMetalMat);
    centerBar.position.set(0, 1.44, 0.08);
    const hL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 0.12), handleMat);
    hL.position.set(-0.14, 1.32, 0.16);
    const hR = hL.clone();
    hR.position.x = 0.14;

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.22, 1.55), canopyMat);
    canopy.position.set(0, 3.45, 0.72);
    const lamp = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 0.1, 0.32),
      new THREE.MeshBasicMaterial({ color: 0xfff5d6 })
    );
    lamp.position.set(0, 3.31, 0.92);
    const mat = new THREE.Mesh(
      new THREE.BoxGeometry(2.3, 0.04, 1.15),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9 })
    );
    mat.position.set(0, 0.03, 0.85);

    entryGroup.add(frameL, frameR, frameTop, doorL, doorR, centerBar, hL, hR, canopy, lamp, mat);
    group.add(entryGroup);

    // Avoid overlapping existing named INTERACTIVE_BUILDINGS portals
    for (const ib of INTERACTIVE_BUILDINGS) {
      if (Math.hypot(ib.x - triggerX, ib.z - triggerZ) < 13.5) return;
    }

    const distInfo = getDistrictAt(x, z);
    let bType: InteractiveBuildingType = 'apartment';
    let icon = '🏠';
    let color = '#4ade80';
    let colorHex = 0x4ade80;
    let title = 'Апартаменты';
    let subtitle = 'Жилой дом с уютным интерьером';

    const aptNames = ['Резиденция «Сол»', 'Апартаменты «Бэйсайд»', 'ЖК «Пальма-Виста»', 'Лофт «Вера-Парк»', 'Пентхаус «Лазурный»', 'Дом «Закат 86»'];
    const hotelNames = ['Гранд-Отель «Санта-Вера»', 'Отель «Пальма-Роял»', 'Отель «Океан-Бриз»', 'Курорт «Солнечный»', 'Отель «Эль-Дорадо»'];
    const officeNames = ['Бизнес-Центр «Веритас»', 'Башня «Горизонт»', 'Офисы «Метрополис»', 'Финансовый Центр «Атлант»', 'Техно-Плаза «Неон»'];
    const cafeNames = ['Кофейня «Арома»', 'Пекарня «Сол-Бич»', 'Бистро «Кафе-дель-Мар»', 'Эспрессо-Бар «Вера»'];
    const barNames = ['Лаунж-Бар «Неон-86»', 'Коктейль-Бар «Закат»', 'Джаз-Бар «Полуночный»', 'Паб «Гавань»'];
    const shopNames = ['Бутик «Сол-Стайл»', 'Галерея «Версаль»', 'Магазин «Тропикана»', 'Салон «Мираж»'];
    const wareNames = ['Портовый Склад-Лофт', 'Ангар-Мастерская', 'Логистический Хаб', 'Студийный Павильон'];

    if (landmark === 'police') {
      bType = 'police';
      icon = '🚓';
      color = '#3b82f6';
      colorHex = 0x3b82f6;
      title = 'Полицейский Участок SVPD';
      subtitle = 'Дежурная часть, сводки и оплата штрафов';
    } else if (landmark === 'hotel' || landmark === 'resort' || landmark === 'starfish_mansion' || (style === 'deco' && h >= 18)) {
      bType = 'hotel';
      icon = '🏨';
      color = '#fbbf24';
      colorHex = 0xfbbf24;
      title = hotelNames[seed % hotelNames.length];
      subtitle = 'Роскошный холл отеля, ресепшн и отдых';
    } else if (landmark === 'veritas' || landmark === 'airport' || style === 'glass' || style === 'glassGold') {
      bType = 'office';
      icon = '🏛';
      color = '#06b6d4';
      colorHex = 0x06b6d4;
      title = landmark === 'veritas' ? 'Штаб «Торре-Веритас»' : officeNames[seed % officeNames.length];
      subtitle = 'Современный бизнес-центр, кабинеты и офисный сейф';
    } else if (landmark === 'docks' || landmark === 'refinery' || landmark === 'studio' || landmark === 'smugglers' || style === 'industrial') {
      bType = 'warehouse';
      icon = '📦';
      color = '#f97316';
      colorHex = 0xf97316;
      title = landmark === 'studio' ? 'Кинопавильон «Вера-Студиос»' : wareNames[seed % wareNames.length];
      subtitle = 'Промышленный лофт, стеллажи и тайник';
    } else if (landmark === 'club' || style === 'neon') {
      bType = 'bar';
      icon = '🍸';
      color = '#ec4899';
      colorHex = 0xec4899;
      title = barNames[seed % barNames.length];
      subtitle = 'Атмосферный лаунж-бар, бильярд и джукбокс';
    } else if (landmark === 'cafe') {
      bType = 'cafe';
      icon = '☕';
      color = '#f59e0b';
      colorHex = 0xf59e0b;
      title = cafeNames[seed % cafeNames.length];
      subtitle = 'Свежий эспрессо, выпечка и уютные столики';
    } else if (landmark === 'shop' || landmark === 'mall') {
      const mPick = seed % 3;
      if (mPick === 0) {
        bType = 'boutique';
        icon = '🛍';
        color = '#e879f9';
        colorHex = 0xe879f9;
        title = landmark === 'mall' ? 'ТЦ «Норт-Пойнт Молл»' : shopNames[seed % shopNames.length];
        subtitle = 'Стильный бутик одежды и аксессуаров';
      } else if (mPick === 1) {
        bType = 'cafe';
        icon = '☕';
        color = '#f59e0b';
        colorHex = 0xf59e0b;
        title = cafeNames[seed % cafeNames.length];
        subtitle = 'Кофейня, десерты и бодрящий кофе';
      } else {
        bType = 'supermarket';
        icon = '🛒';
        color = '#22c55e';
        colorHex = 0x22c55e;
        title = 'Минимаркет 24/7';
        subtitle = 'Напитки, перекусы и аптечки';
      }
    } else {
      const roll = seed % 10;
      if (h >= 24 && roll < 4) {
        bType = 'office';
        icon = '🏛';
        color = '#06b6d4';
        colorHex = 0x06b6d4;
        title = officeNames[seed % officeNames.length];
        subtitle = 'Бизнес-этаж, кабинеты и офисный сейф';
      } else if (h >= 16 && roll === 4) {
        bType = 'hotel';
        icon = '🏨';
        color = '#fbbf24';
        colorHex = 0xfbbf24;
        title = hotelNames[seed % hotelNames.length];
        subtitle = 'Лобби отеля, ресепшн и зона отдыха';
      } else if (roll === 5) {
        bType = 'cafe';
        icon = '☕';
        color = '#f59e0b';
        colorHex = 0xf59e0b;
        title = cafeNames[seed % cafeNames.length];
        subtitle = 'Уютная кофейня и свежий эспрессо';
      } else if (roll === 6) {
        bType = 'bar';
        icon = '🍸';
        color = '#ec4899';
        colorHex = 0xec4899;
        title = barNames[seed % barNames.length];
        subtitle = 'Вечерний бар, музыка и коктейли';
      } else if (roll === 7) {
        bType = 'boutique';
        icon = '🛍';
        color = '#e879f9';
        colorHex = 0xe879f9;
        title = shopNames[seed % shopNames.length];
        subtitle = 'Городской бутик и примерка образов';
      } else {
        bType = 'apartment';
        icon = '🏠';
        color = '#4ade80';
        colorHex = 0x4ade80;
        title = aptNames[seed % aptNames.length];
        subtitle = 'Уютные жилые апартаменты с панорамными окнами';
      }
    }

    this.enterableBuildings.push({
      id: `bldg_${seed}_${bType}`,
      type: bType,
      name: title,
      subtitle,
      district: distInfo.name,
      x: triggerX,
      z: triggerZ,
      radius: 3.8,
      color,
      colorHex,
      icon,
      seed,
    });
  }

  private addSignBoard(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    rotY: number,
    text: string,
    sub: string,
    bg: string,
    fg: string,
    border: string
  ): void {
    const tex = this.textures.createSignTexture(text, sub, bg, fg, border);
    const mat = new THREE.MeshBasicMaterial({ map: tex });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.45), mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotY;
    this.scene.add(mesh);
  }

  private buildCityBlocks(): void {
    let seed = 77421;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const padMat = new THREE.MeshStandardMaterial({ map: this.textures.sidewalk, roughness: 0.88, metalness: 0.06 });
    this.wetRoadMats.push(padMat);
    const padGeo = new THREE.BoxGeometry(BLOCK_SIZE, 0.22, BLOCK_SIZE);

    for (let ix = 0; ix < BLOCK_COORDS.length; ix++) {
      for (let iz = 0; iz < BLOCK_COORDS.length; iz++) {
        const gx = ix - 3; // -3..3
        const gz = iz - 3; // -3..3
        const bx = BLOCK_COORDS[ix];
        const bz = BLOCK_COORDS[iz];

        const pad = new THREE.Mesh(padGeo, padMat);
        pad.position.set(bx, 0.08, bz);
        pad.receiveShadow = true;
        this.scene.add(pad);

        // === 16 BESPOKE LANDMARK & INTERACTIVE BLOCKS ===
        if (gx === 0 && gz === 0) {
          this.buildCentralPlaza(bx, bz);
          continue;
        }
        if (gx === 0 && gz === -1) {
          this.buildTorreVeritas(bx, bz);
          continue;
        }
        if (gx === -1 && gz === 1) {
          this.buildDimaGarage(bx, bz);
          continue;
        }
        if (gx === -2 && gz === 2) {
          this.buildSafehouseBlock(bx, bz);
          continue;
        }
        if (gx === -1 && gz === 2) {
          this.buildGunShop(bx, bz, 'АРСЕНАЛ-7', 'ОРУЖИЕ • БРОНЯ • ТИР');
          continue;
        }
        if (gx === -2 && gz === -3) {
          this.buildGunShop(bx, bz, 'АРСЕНАЛ-7 СЕВЕР', 'ТАКТИКА • ПАТРОНЫ');
          continue;
        }
        if (gx === 1 && gz === 1) {
          this.buildSupermarket(bx, bz, 'ВЕРА-МАРТ 24/7', 'ПРОДУКТЫ • НАПИТКИ');
          continue;
        }
        if (gx === -2 && gz === -2) {
          this.buildSupermarket(bx, bz, 'ВЕРА-МАРТ СЕВЕР', 'МАГАЗИН 24 ЧАСА');
          continue;
        }
        if (gx === 2 && gz === -1) {
          this.buildBoutique(bx, bz);
          continue;
        }
        if (gx === 2 && gz === 1) {
          this.buildDealership(bx, bz);
          continue;
        }
        if (gx === 3 && gz === 0) {
          this.buildCasinoPalace(bx, bz);
          continue;
        }
        if (gx === 3 && gz === 2) {
          this.buildBeachTuning(bx, bz);
          continue;
        }
        if (gx === 1 && gz === -1) {
          this.buildClubMirage(bx, bz);
          continue;
        }
        if (gx === -1 && gz === -2) {
          this.buildFederalBank(bx, bz);
          continue;
        }
        if (gx === -2 && gz === -1) {
          this.buildHospital(bx, bz);
          continue;
        }
        if (gx === -1 && gz === 0) {
          this.buildPoliceHQ(bx, bz);
          continue;
        }

        // === PROCEDURAL DISTRICT BLOCKS ===
        const isChinatown = gx <= -2 && gz <= -2;
        const isDowntown = gx >= -1 && gx <= 1 && gz >= -2 && gz <= 0;
        const isNeon = gx >= 1 && gz <= -1;
        const isResort = gx >= 2 && gz >= -2;
        const isMorro = gx <= -1 && gz >= 1;
        const isNorthPark = gx === 0 && gz === -3;

        if (isNorthPark) {
          this.buildMiniPark(bx, bz);
          continue;
        }

        const isIndustrial = gx <= -2 && gz >= 1;
        const decoTints = [0xffedd5, 0xfce7f3, 0xe0f2fe, 0xfef3c7];
        const neonTrims = [0xff2a6d, 0x05d9e8, 0xc084fc, 0xfbbf24];
        const awningPalette = [0xe11d48, 0x0284c7, 0x16a34a, 0xd97706, 0x9333ea];

        const singleTower = (isDowntown || (isResort && gz < 2)) && rand() > 0.36;
        if (singleTower) {
          const w = 28 + rand() * 10;
          const d = 28 + rand() * 10;
          const h = isDowntown ? 40 + rand() * 38 : 24 + rand() * 24;
          const towerStyle: FacadeStyle = isResort
            ? rand() > 0.45
              ? 'modern'
              : 'deco'
            : rand() > 0.45
            ? 'glass'
            : 'glassGold';
          const tint = towerStyle === 'deco' ? 0xffedd5 : 0xffffff;
          const trim =
            towerStyle === 'deco'
              ? 0x2dd4bf
              : towerStyle === 'glassGold'
              ? 0xfbbf24
              : rand() > 0.5
              ? 0x38bdf8
              : 0xff2a6d;
          const shapeRoll = rand();
          const archShape:
            | 'cylindrical'
            | 'tapered_prism'
            | 'twin_tower'
            | 'art_deco_spire'
            | 'cantilever'
            | 'box' = isDowntown
            ? shapeRoll < 0.22
              ? 'tapered_prism'
              : shapeRoll < 0.42
              ? 'twin_tower'
              : shapeRoll < 0.62
              ? 'art_deco_spire'
              : shapeRoll < 0.8
              ? 'cylindrical'
              : 'cantilever'
            : shapeRoll < 0.42
            ? 'cantilever'
            : shapeRoll < 0.72
            ? 'art_deco_spire'
            : 'box';
          this.addBuilding(bx, bz, w, d, h, towerStyle, tint, undefined, trim, {
            archShape,
            stepped: archShape === 'box',
            balconies: archShape === 'box' && towerStyle === 'modern',
            billboardIndex: archShape === 'box' && rand() > 0.55 ? Math.floor(rand() * 4) : undefined,
          });
          this.addLeafyTree(bx - 21, bz + 21);
          this.addPalmTree(bx + 21, bz - 21);
        } else {
          // Mix of 4-quadrant, L-bar, and twin-slab block layouts so blocks don't all look like identical 4-squares!
          const layoutRoll = rand();
          const slots: [number, number, number, number][] =
            layoutRoll < 0.52
              ? [
                  [-12.5, -12.5, 17 + rand() * 4.5, 17 + rand() * 4.5],
                  [12.5, -12.5, 17 + rand() * 4.5, 17 + rand() * 4.5],
                  [-12.5, 12.5, 17 + rand() * 4.5, 17 + rand() * 4.5],
                  [12.5, 12.5, 17 + rand() * 4.5, 17 + rand() * 4.5],
                ]
              : layoutRoll < 0.78
              ? [
                  [-12, 0, 21, 42],
                  [13, -12.5, 19, 19],
                  [13, 12.5, 19, 19],
                ]
              : [
                  [0, -12, 42, 20],
                  [-12.5, 12.5, 19, 19],
                  [12.5, 12.5, 19, 19],
                ];

          let slotIdx = 0;
          for (const [ox, oz, w, d] of slots) {
            slotIdx++;
            if (slots.length === 4 && rand() < 0.14) {
              if (isResort || isNeon) this.addPalmTree(bx + ox, bz + oz);
              else this.addLeafyTree(bx + ox, bz + oz);
              continue;
            }

            const r = rand();
            let bStyle: FacadeStyle;
            let h = 11 + rand() * 14;
            let tint = 0xffffff;
            let trim: number | undefined;
            let stepped = false;
            let pitchedRoof = false;
            let balconies = false;
            let billboardIndex: number | undefined;
            let archShape:
              | 'box'
              | 'cylindrical'
              | 'l_wing'
              | 'tapered_prism'
              | 'cantilever'
              | 'pagoda'
              | 'sawtooth'
              | 'twin_tower'
              | 'art_deco_spire' = 'box';

            if (isChinatown) {
              bStyle = r > 0.35 ? 'neon' : 'brick';
              h = 13 + rand() * 14;
              tint = r > 0.45 ? 0xfee2e2 : 0xfef3c7;
              trim = r > 0.45 ? 0xf43f5e : 0xfacc15;
              archShape = r > 0.25 ? 'pagoda' : 'l_wing';
            } else if (isDowntown) {
              bStyle = r > 0.52 ? 'glass' : r > 0.22 ? 'glassGold' : 'modern';
              h = 24 + rand() * 32;
              if (r > 0.78) archShape = 'tapered_prism';
              else if (r > 0.58) archShape = 'art_deco_spire';
              else if (r > 0.42) archShape = 'cantilever';
              else if (Math.abs(w - d) < 2 && r > 0.28) archShape = 'cylindrical';
              else if (r > 0.14) archShape = 'l_wing';
              stepped = archShape === 'box' && h > 26 && rand() > 0.42;
              trim = rand() > 0.45 ? neonTrims[Math.floor(rand() * neonTrims.length)] : undefined;
              billboardIndex = slotIdx === 1 && archShape === 'box' && rand() > 0.6 ? Math.floor(rand() * 4) : undefined;
            } else if (isNeon) {
              bStyle = r > 0.32 ? 'neon' : 'glass';
              h = 16 + rand() * 24;
              tint = bStyle === 'neon' ? 0xf3e8ff : 0xe0f2fe;
              trim = neonTrims[Math.floor(rand() * neonTrims.length)];
              archShape = r > 0.65 ? 'cantilever' : r > 0.38 ? 'l_wing' : r > 0.2 ? 'tapered_prism' : 'box';
              stepped = archShape === 'box' && h > 24 && rand() > 0.5;
              billboardIndex = slotIdx === 1 && archShape === 'box' && rand() > 0.35 ? Math.floor(rand() * 4) : undefined;
            } else if (isResort) {
              bStyle = r > 0.62 ? 'modern' : r > 0.32 ? 'deco' : 'mediterranean';
              h = bStyle === 'mediterranean' ? 10 + rand() * 8 : 15 + rand() * 18;
              tint = bStyle === 'deco' ? decoTints[Math.floor(rand() * decoTints.length)] : 0xffffff;
              trim = bStyle === 'deco' && rand() > 0.35 ? 0x2dd4bf : undefined;
              if (bStyle === 'modern' && r > 0.78) archShape = 'cantilever';
              else if (bStyle === 'deco' && r > 0.46) archShape = 'art_deco_spire';
              else if (r > 0.2 && bStyle !== 'mediterranean') archShape = 'l_wing';
              balconies = archShape === 'box' && bStyle === 'modern';
              pitchedRoof = archShape === 'box' && bStyle === 'mediterranean';
            } else if (isIndustrial) {
              bStyle = r > 0.35 ? 'industrial' : 'brick';
              h = 10 + rand() * 9;
              tint = 0xe2e8f0;
              archShape = r > 0.35 ? 'sawtooth' : 'l_wing';
            } else if (isMorro) {
              bStyle = r > 0.48 ? 'mediterranean' : 'brick';
              h = 10 + rand() * 12;
              tint = bStyle === 'brick' ? 0xfde68a : 0xffffff;
              archShape = r > 0.65 ? 'l_wing' : 'box';
              pitchedRoof = archShape === 'box' && bStyle === 'mediterranean' && h < 17;
            } else {
              bStyle = r > 0.7 ? 'modern' : r > 0.45 ? 'brick' : r > 0.22 ? 'glassGold' : 'mediterranean';
              h = bStyle === 'glassGold' ? 20 + rand() * 18 : 11 + rand() * 15;
              if (bStyle === 'modern' && r > 0.82) archShape = 'cantilever';
              else if (bStyle === 'glassGold' && r > 0.32) archShape = 'art_deco_spire';
              else if (r > 0.52) archShape = 'l_wing';
              balconies = archShape === 'box' && bStyle === 'modern';
              pitchedRoof = archShape === 'box' && bStyle === 'mediterranean' && h < 17;
              stepped = archShape === 'box' && bStyle === 'glassGold' && rand() > 0.45;
            }

            this.addBuilding(bx + ox, bz + oz, w, d, h, bStyle, tint, undefined, trim, {
              archShape,
              stepped,
              pitchedRoof,
              balconies,
              billboardIndex,
              awningColor:
                oz > 0 && archShape === 'box' && !balconies && rand() > 0.52
                  ? awningPalette[Math.floor(rand() * awningPalette.length)]
                  : undefined,
              waterTower:
                archShape === 'box' && (bStyle === 'brick' || bStyle === 'industrial') && rand() > 0.5,
            });
          }
        }
      }
    }
  }

  private buildMiniPark(bx: number, bz: number): void {
    const lawn = new THREE.Mesh(
      tileHorizontalUV(new THREE.BoxGeometry(BLOCK_SIZE - 4, 0.28, BLOCK_SIZE - 4), BLOCK_SIZE - 4, BLOCK_SIZE - 4, 18),
      new THREE.MeshStandardMaterial({ map: this.textures.grass, roughness: 0.92 })
    );
    lawn.position.set(bx, 0.14, bz);
    this.scene.add(lawn);
    for (const [ox, oz] of [
      [-16, -16],
      [16, -16],
      [-16, 16],
      [16, 16],
      [0, 0],
    ]) {
      this.addPalmTree(bx + ox, bz + oz);
    }
  }

  private buildSafehouseBlock(bx: number, bz: number): void {
    // Cozy Morro-Sol residential apartment + warm veranda courtyard at south (bx, bz + 18)
    this.addBuilding(bx, bz - 10, 38, 22, 16, 'deco', 0xfef3c7, 'safehouse', 0x4ade80, {
      awningColor: 0x16a34a,
      waterTower: true,
    });
    this.addSignBoard(
      bx,
      10.8,
      bz + 1.5,
      19,
      4.2,
      0,
      'УБЕЖИЩЕ',
      'КВАРТИРА • СОН И СОХРАНЕНИЕ',
      '#052e16',
      '#4ade80',
      '#22c55e'
    );
    this.addPalmTree(bx - 18, bz + 16);
    this.addPalmTree(bx + 18, bz + 16);
  }

  private buildGunShop(bx: number, bz: number, title: string, sub: string): void {
    this.addBuilding(bx, bz - 11, 36, 20, 12, 'brick', 0x64748b, 'shop', 0xef4444, {
      awningColor: 0xb91c1c,
    });
    this.addSignBoard(bx, 9.6, bz - 0.6, 20, 4.4, 0, title, sub, '#270909', '#f87171', '#ef4444');
  }

  private buildSupermarket(bx: number, bz: number, title: string, sub: string): void {
    this.addBuilding(bx, bz - 11, 40, 20, 11, 'deco', 0xecfdf5, 'shop', 0x22c55e, {
      awningColor: 0x16a34a,
    });
    this.addSignBoard(bx, 9.2, bz - 0.6, 21, 4.4, 0, title, sub, '#052e16', '#4ade80', '#22c55e');
  }

  private buildBoutique(bx: number, bz: number): void {
    this.addBuilding(bx, bz - 11, 36, 20, 15, 'neon', 0xf5d0fe, 'shop', 0xe879f9, {
      awningColor: 0xc026d3,
    });
    this.addSignBoard(
      bx,
      11.0,
      bz - 0.6,
      20,
      4.6,
      0,
      'НЕОН-МОДА',
      'БУТИК • 3D КОСТЮМЫ',
      '#2e073f',
      '#f0abfc',
      '#e879f9'
    );
  }

  private buildDealership(bx: number, bz: number): void {
    this.addBuilding(bx, bz - 12, 42, 20, 13, 'glass', 0xe0f2fe, 'shop', 0x38bdf8, {
      awningColor: 0x0284c7,
    });
    this.addSignBoard(
      bx,
      10.6,
      bz - 1.5,
      22,
      4.5,
      0,
      'ЛЮКС-МОТОРС',
      'АВТОСАЛОН • ГИПЕРКАРЫ',
      '#082f49',
      '#38bdf8',
      '#0ea5e9'
    );
    // Decorative rotating showroom display pedestal
    const ped = new THREE.Mesh(
      new THREE.CylinderGeometry(3.8, 4.2, 0.4, 18),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, emissive: 0x0284c7, emissiveIntensity: 0.45 })
    );
    ped.position.set(bx - 13, 0.3, bz + 12);
    this.scene.add(ped);
  }

  private buildCasinoPalace(bx: number, bz: number): void {
    // Grand Art-Deco Beachfront Casino Palace!
    this.addBuilding(bx, bz - 10, 44, 24, 24, 'deco', 0xfef3c7, 'casino', 0xfbbf24, {
      stepped: true,
      awningColor: 0xd97706,
    });
    this.addSignBoard(
      bx,
      16.5,
      bz + 2.4,
      26,
      5.6,
      0,
      'СОЛ-БИЧ ПАЛАС',
      'КАЗИНО • РУЛЕТКА • VIP 777',
      '#422006',
      '#fde047',
      '#fbbf24'
    );
    // Golden fountain in front of the casino (offset left so center entrance stays open!)
    const fRim = new THREE.Mesh(
      new THREE.CylinderGeometry(3.6, 4.0, 0.9, 16),
      new THREE.MeshStandardMaterial({ color: 0xfde68a, metalness: 0.5, roughness: 0.3 })
    );
    fRim.position.set(bx - 16, 0.55, bz + 14);
    const fWater = new THREE.Mesh(
      new THREE.CylinderGeometry(3.1, 3.1, 0.95, 16),
      new THREE.MeshStandardMaterial({ color: 0x06b6d4, emissive: 0x0891b2, emissiveIntensity: 0.8 })
    );
    fWater.position.set(bx - 16, 0.58, bz + 14);
    this.scene.add(fRim, fWater);
    this.addPalmTree(bx + 17, bz + 15);
    this.addPalmTree(bx - 17, bz + 22);
  }

  private buildBeachTuning(bx: number, bz: number): void {
    this.addBuilding(bx, bz - 12, 40, 18, 11, 'brick', 0x334155, 'garage', 0x06b6d4);
    this.addSignBoard(
      bx,
      9.4,
      bz - 2.6,
      21,
      4.4,
      0,
      'ТУРБО-БИЧ',
      'ТЮНИНГ • ПОКРАСКА • РЕМОНТ',
      '#082f49',
      '#22d3ee',
      '#06b6d4'
    );
  }

  private buildFederalBank(bx: number, bz: number): void {
    // Grand neoclassical Bank building with 6 white columns!
    this.addBuilding(bx, bz - 12, 42, 22, 20, 'deco', 0xf1f5f9, 'bank', 0xa3e635);
    const colMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });
    for (let i = -2.5; i <= 2.5; i += 1) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.75, 14, 10), colMat);
      col.position.set(bx + i * 6.4, 7, bz + 0.5);
      col.castShadow = true;
      this.scene.add(col);
    }
    this.addSignBoard(
      bx,
      16.2,
      bz + 0.8,
      25,
      4.8,
      0,
      'САНТА-ВЕРА БАНК',
      'ФЕДЕРАЛЬНОЕ ХРАНИЛИЩЕ',
      '#14532d',
      '#d9f99d',
      '#84cc16'
    );
  }

  private buildCentralPlaza(bx: number, bz: number): void {
    const lawn = new THREE.Mesh(
      tileHorizontalUV(new THREE.BoxGeometry(BLOCK_SIZE - 4, 0.28, BLOCK_SIZE - 4), BLOCK_SIZE - 4, BLOCK_SIZE - 4, 18),
      new THREE.MeshStandardMaterial({ map: this.textures.grass, roughness: 0.92 })
    );
    lawn.position.set(bx, 0.14, bz);
    lawn.receiveShadow = true;
    this.scene.add(lawn);

    const pathMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.8 });
    const p1 = new THREE.Mesh(new THREE.BoxGeometry(7, 0.3, BLOCK_SIZE - 2), pathMat);
    p1.position.set(bx, 0.16, bz);
    const p2 = new THREE.Mesh(new THREE.BoxGeometry(BLOCK_SIZE - 2, 0.3, 7), pathMat);
    p2.position.set(bx, 0.16, bz);
    this.scene.add(p1, p2);

    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(6.2, 6.8, 1.1, 20),
      new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.6 })
    );
    rim.position.set(bx, 0.65, bz);
    rim.castShadow = true;
    const pool = new THREE.Mesh(
      new THREE.CylinderGeometry(5.5, 5.5, 0.9, 20),
      new THREE.MeshStandardMaterial({ color: 0x06b6d4, emissive: 0x0891b2, emissiveIntensity: 0.7, roughness: 0.15 })
    );
    pool.position.set(bx, 0.75, bz);
    const obelisk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.7, 1.4, 7.5, 8),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.5, roughness: 0.25 })
    );
    obelisk.position.set(bx, 4.1, bz);
    const orb = new THREE.Mesh(
      new THREE.SphereGeometry(1.1, 14, 14),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    orb.position.set(bx, 8.6, bz);
    this.scene.add(rim, pool, obelisk, orb);

    this.colliders.push({
      minX: bx - 6.2,
      maxX: bx + 6.2,
      minZ: bz - 6.2,
      maxZ: bz + 6.2,
      height: 8,
      tag: 'fountain',
    });

    for (const [ox, oz] of [
      [-18, -18],
      [18, -18],
      [-18, 18],
      [18, 18],
      [-18, 0],
      [18, 0],
    ]) {
      this.addPalmTree(bx + ox, bz + oz);
    }
  }

  private buildDimaGarage(bx: number, bz: number): void {
    const apron = new THREE.Mesh(
      new THREE.BoxGeometry(BLOCK_SIZE - 2, 0.26, BLOCK_SIZE - 2),
      new THREE.MeshStandardMaterial({ map: this.textures.concrete, roughness: 0.9 })
    );
    apron.position.set(bx, 0.13, bz);
    apron.receiveShadow = true;
    this.scene.add(apron);

    this.addBuilding(bx + 2, bz - 14, 38, 16, 10, 'brick', 0x9ca3af, 'garage', 0xf59e0b);
    this.addSignBoard(
      bx + 2,
      11.6,
      bz - 5.5,
      18,
      4.5,
      0,
      'ГАРАЖ ДИМЫ',
      'АВТОСЕРВИС • ШТАБ',
      '#1e1b2e',
      '#fbbf24',
      '#f59e0b'
    );

    const canopyRoof = new THREE.Mesh(
      new THREE.BoxGeometry(11, 0.8, 11),
      new THREE.MeshStandardMaterial({ color: 0x0e7490, roughness: 0.4, metalness: 0.5 })
    );
    canopyRoof.position.set(LANDMARKS.payNSpray.x, 5.2, LANDMARKS.payNSpray.z);
    canopyRoof.castShadow = true;
    this.scene.add(canopyRoof);

    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 0.6 });
    for (const [px, pz] of [
      [-4.8, -4.8],
      [4.8, -4.8],
      [-4.8, 4.8],
      [4.8, 4.8],
    ]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.55, 5.2, 0.55), pillarMat);
      p.position.set(LANDMARKS.payNSpray.x + px, 2.6, LANDMARKS.payNSpray.z + pz);
      this.scene.add(p);
    }

    this.addSignBoard(
      LANDMARKS.payNSpray.x,
      6.6,
      LANDMARKS.payNSpray.z + 5.6,
      10.5,
      2.6,
      0,
      'ПЕРЕКРАСКА',
      'РЕМОНТ + СБРОС РОЗЫСКА $300',
      '#082f49',
      '#22d3ee',
      '#06b6d4'
    );

    const ringGeo = new THREE.RingGeometry(3.2, 4.0, 28);
    ringGeo.rotateX(-Math.PI / 2);
    this.payNSprayRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: 0x22d3ee, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
    );
    this.payNSprayRing.position.set(LANDMARKS.payNSpray.x, 0.3, LANDMARKS.payNSpray.z);
    this.scene.add(this.payNSprayRing);
  }

  private buildHospital(bx: number, bz: number): void {
    this.addBuilding(bx - 6, bz, 28, 38, 22, 'deco', 0xf8fafc, 'hospital', 0xef4444);
    this.addSignBoard(
      bx + 8.4,
      13,
      bz,
      16,
      4.5,
      Math.PI / 2,
      'БОЛЬНИЦА +',
      'КЛИНИКА СВ. ЛАЗАРЯ 24/7',
      '#ffffff',
      '#dc2626',
      '#ef4444'
    );
    const crossMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const cV = new THREE.Mesh(new THREE.BoxGeometry(0.5, 5.5, 1.6), crossMat);
    cV.position.set(bx + 8.3, 19, bz);
    const cH = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.6, 5.5), crossMat);
    cH.position.set(bx + 8.3, 19, bz);
    this.scene.add(cV, cH);
  }

  private buildPoliceHQ(bx: number, bz: number): void {
    this.addBuilding(bx, bz - 14, 42, 18, 20, 'glass', 0x93c5fd, 'police', 0x3b82f6);
    this.addSignBoard(
      bx,
      14,
      bz - 4.7,
      19,
      4.5,
      0,
      'ПОЛИЦИЯ ДПС',
      'ЦЕНТУРИОН • ШТРАФСТОЯНКА',
      '#0f172a',
      '#38bdf8',
      '#2563eb'
    );

    const yard = new THREE.Mesh(
      new THREE.BoxGeometry(46, 0.25, 28),
      new THREE.MeshStandardMaterial({ map: this.textures.concrete, roughness: 0.9 })
    );
    yard.position.set(bx, 0.13, bz + 10);
    yard.receiveShadow = true;
    this.scene.add(yard);

    const wallMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.8 });
    const wL = new THREE.Mesh(new THREE.BoxGeometry(1.2, 3.2, 26), wallMat);
    wL.position.set(bx - 22.5, 1.6, bz + 10);
    const wR = new THREE.Mesh(new THREE.BoxGeometry(1.2, 3.2, 26), wallMat);
    wR.position.set(bx + 22.5, 1.6, bz + 10);
    const wSL = new THREE.Mesh(new THREE.BoxGeometry(14, 3.2, 1.2), wallMat);
    wSL.position.set(bx - 16, 1.6, bz + 23);
    const wSR = new THREE.Mesh(new THREE.BoxGeometry(14, 3.2, 1.2), wallMat);
    wSR.position.set(bx + 16, 1.6, bz + 23);
    this.scene.add(wL, wR, wSL, wSR);

    this.colliders.push(
      { minX: bx - 23.2, maxX: bx - 21.8, minZ: bz - 3, maxZ: bz + 23.6, height: 3.5, tag: 'fence' },
      { minX: bx + 21.8, maxX: bx + 23.2, minZ: bz - 3, maxZ: bz + 23.6, height: 3.5, tag: 'fence' },
      { minX: bx - 23, maxX: bx - 9, minZ: bz + 22.4, maxZ: bz + 23.6, height: 3.5, tag: 'fence' },
      { minX: bx + 9, maxX: bx + 23, minZ: bz + 22.4, maxZ: bz + 23.6, height: 3.5, tag: 'fence' }
    );
  }

  private buildClubMirage(bx: number, bz: number): void {
    this.addBuilding(bx, bz - 10, 40, 22, 18, 'neon', 0xf0abfc, 'club', 0xff2a6d);
    this.addSignBoard(
      bx,
      12.5,
      bz + 1.4,
      20,
      5.0,
      0,
      'КЛУБ МИРАЖ',
      'VIP • NEON LOUNGE',
      '#1e0936',
      '#ff2a6d',
      '#05d9e8'
    );
    const carpet = new THREE.Mesh(
      new THREE.BoxGeometry(8, 0.27, 16),
      new THREE.MeshStandardMaterial({ color: 0xbe185d, emissive: 0x831843, emissiveIntensity: 0.45 })
    );
    carpet.position.set(bx, 0.14, bz + 12);
    this.scene.add(carpet);
    this.addPalmTree(bx - 16, bz + 18);
    this.addPalmTree(bx + 16, bz + 18);
  }

  private buildTorreVeritas(bx: number, bz: number): void {
    this.addBuilding(bx, bz, 36, 36, 52, 'glass', 0xbae6fd, 'veritas', 0x05d9e8);
    this.addBuilding(bx, bz, 24, 24, 92, 'glass', 0x7dd3fc, 'veritas', 0xff2a6d);
    const crown = new THREE.Mesh(
      new THREE.BoxGeometry(14, 24, 14),
      new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        emissive: 0x06b6d4,
        emissiveIntensity: 0.9,
        metalness: 0.85,
        roughness: 0.15,
      })
    );
    crown.position.set(bx, 102, bz);
    const megaSpire = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.75, 28, 8),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee })
    );
    megaSpire.position.set(bx, 128, bz);

    // Animated rotating holographic halo crown
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(13.5, 0.42, 8, 32),
      new THREE.MeshBasicMaterial({ color: 0x05d9e8 })
    );
    halo.rotation.x = Math.PI / 2;
    halo.position.set(bx, 106, bz);
    this.veritasCrownRing = halo;
    this.scene.add(crown, megaSpire, halo);

    this.addSignBoard(
      bx,
      46,
      bz + 18.4,
      25,
      5.4,
      0,
      'TORRE VERITAS',
      'OMNIVERITAS • VERA-ID HQ',
      '#082f49',
      '#22d3ee',
      '#05d9e8'
    );
  }

  private buildBeachAndOcean(): void {
    // 1) Wide Palm Promenade Boardwalk (x: 253..277, z: -260..260)
    const prom = new THREE.Mesh(
      new THREE.BoxGeometry(24, 0.34, 524),
      new THREE.MeshStandardMaterial({ map: this.textures.sidewalk, roughness: 0.85 })
    );
    prom.position.set(265, 0.11, 0);
    prom.receiveShadow = true;
    this.scene.add(prom);

    // Beachfront Cafe "Tropicana" right on the boardwalk (building at x=259, entrance open at 270,-70)
    this.addBuilding(259, -70, 9, 16, 6.2, 'deco', 0xffedd5, 'shop', 0xfb923c, {
      awningColor: 0xf97316,
    });
    this.addSignBoard(
      263.9,
      5.8,
      -70,
      12,
      2.6,
      Math.PI / 2,
      'КАФЕ ТРОПИКАНА',
      'КОФЕ • ТАКО • ПЛЯЖ',
      '#431407',
      '#fdba74',
      '#f97316'
    );

    // 2) Wide Golden Sandy Sol-Beach (x: 272..346, z: -268..156) — stops cleanly north of Bayside Marina water bay!
    const sand = new THREE.Mesh(
      new THREE.PlaneGeometry(74, 424),
      new THREE.MeshStandardMaterial({ map: this.textures.sand, roughness: 0.95 })
    );
    sand.rotation.x = -Math.PI / 2;
    sand.position.set(309, -0.02, -56);
    sand.receiveShadow = true;
    this.scene.add(sand);

    // Shoreline white surf foam strip along east & south beach edges
    const foamMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.38 });
    const foam = new THREE.Mesh(new THREE.PlaneGeometry(5.0, 420), foamMat);
    foam.rotation.x = -Math.PI / 2;
    foam.position.set(345, -0.01, -56);
    const southFoam = new THREE.Mesh(new THREE.PlaneGeometry(74, 4.5), foamMat);
    southFoam.rotation.x = -Math.PI / 2;
    southFoam.position.set(309, -0.01, 155.5);
    this.scene.add(foam, southFoam);

    // 3) Vast Sparkling Turquoise Vice-City GLSL Shader Ocean (animated ripples, Fresnel sky reflection & sun glint!)
    const waterGeo = new THREE.PlaneGeometry(6400, 6400, 64, 64);
    waterGeo.rotateX(-Math.PI / 2);
    this.waterMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: new THREE.Vector3(0.4, 0.5, 0.2).normalize() },
        uSunColor: { value: new THREE.Color(0xfff3d1) },
        uSkyHorizon: { value: new THREE.Color(0xa8e8ff) },
        uSkyZenith: { value: new THREE.Color(0x1a82e6) },
        uFogColor: { value: new THREE.Color(0x90d9f5) },
        uFogDensity: { value: 0.00125 },
        uNight: { value: 0.0 },
        uStorm: { value: 0.0 },
      },
      vertexShader: `
        uniform float uTime;
        uniform float uStorm;
        varying vec3 vWorldPos;
        varying float vWave;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float amp = mix(0.10, 0.24, uStorm);
          float w1 = sin(wp.x * 0.055 + uTime * 1.45) * cos(wp.z * 0.045 + uTime * 1.1);
          float w2 = sin((wp.x - wp.z) * 0.09 - uTime * 2.1) * 0.5;
          float wave = (w1 + w2) * amp;
          // Suppress ocean mesh deep beneath solid mainland & valleys so storm waves or grazing angles never bleed through grass!
          float underMain = step(-732.0, wp.x) * step(wp.x, 266.0) * step(-708.0, wp.z) * step(wp.z, 330.0);
          float underNorthValley = step(264.0, wp.x) * step(wp.x, 344.0) * step(-708.0, wp.z) * step(wp.z, -266.0);
          float underVPNorth = step(340.0, wp.x) * step(wp.x, 622.0) * step(-588.0, wp.z) * step(wp.z, -268.0);
          float underNEStrip = step(340.0, wp.x) * step(wp.x, 422.0) * step(-708.0, wp.z) * step(wp.z, -582.0);
          float dryMask = clamp(underMain + underNorthValley + underVPNorth + underNEStrip, 0.0, 1.0);
          wp.y += mix(wave, -5.0, dryMask);
          vWave = wave * (1.0 - dryMask);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uSkyHorizon;
        uniform vec3 uSkyZenith;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform float uNight;
        uniform float uStorm;
        varying vec3 vWorldPos;
        varying float vWave;

        void main() {
          vec3 viewVec = cameraPosition - vWorldPos;
          float dist = length(viewVec);
          vec3 V = viewVec / max(dist, 0.001);

          // Procedural multi-scale ocean normal ripples (crisp tropical Vice City sparkle!)
          float nx = cos(vWorldPos.x * 0.26 + uTime * 1.8) * 0.075
                   + cos(vWorldPos.x * 0.62 - vWorldPos.z * 0.44 + uTime * 2.7) * 0.045
                   + sin((vWorldPos.x + vWorldPos.z) * 1.15 - uTime * 3.4) * 0.025;
          float nz = sin(vWorldPos.z * 0.24 + uTime * 1.5) * 0.075
                   + sin(vWorldPos.z * 0.58 + vWorldPos.x * 0.36 - uTime * 2.4) * 0.045
                   + cos((vWorldPos.x - vWorldPos.z) * 1.08 + uTime * 3.1) * 0.025;
          float chop = mix(1.0, 2.2, uStorm);
          vec3 N = normalize(vec3(nx * chop, 1.0, nz * chop));

          // Vice City turquoise shallow-to-deep water palette
          vec3 shallowCol = mix(vec3(0.03, 0.58, 0.68), vec3(0.02, 0.14, 0.28), uNight);
          vec3 deepCol = mix(vec3(0.01, 0.24, 0.46), vec3(0.01, 0.06, 0.18), uNight);
          float depthBlend = clamp(smoothstep(260.0, 740.0, vWorldPos.x) * 0.55 + smoothstep(0.0, 500.0, dist) * 0.45, 0.0, 1.0);
          vec3 waterBase = mix(shallowCol, deepCol, depthBlend);

          // Fresnel reflection of tropical sky & pink sunset
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.4);
          vec3 reflCol = mix(uSkyZenith, uSkyHorizon, 0.65);
          vec3 col = mix(waterBase, reflCol, clamp(0.18 + fresnel * 0.72, 0.0, 0.88));

          // Sparkling sun/moon glitter path across ripples
          vec3 L = normalize(uSunDir);
          vec3 H = normalize(L + V);
          float specBroad = pow(max(dot(N, H), 0.0), 28.0) * 0.32;
          float specSharp = pow(max(dot(N, H), 0.0), 220.0) * 1.45;
          col += uSunColor * (specBroad + specSharp) * (1.0 - uStorm * 0.65);

          // Subtle sunlit sea-foam shimmer on wave crests
          float crest = smoothstep(0.09, 0.24, vWave + (nx + nz) * 0.45);
          col = mix(col, mix(vec3(0.86, 0.96, 1.0), uSkyHorizon, 0.35), crest * (0.14 + uStorm * 0.22));

          // Match scene FogExp2 seamlessly
          float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
          col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.waterMesh = new THREE.Mesh(waterGeo, this.waterMat);
    this.waterMesh.position.set(0, -0.56, 0);
    this.scene.add(this.waterMesh);

    // 4) Grand Wooden Sunset Pier extending flush from Boardwalk out into Ocean at z = 0 (x: 271..406)
    const pierWoodMat = new THREE.MeshStandardMaterial({ color: 0x7c5333, roughness: 0.85 });
    const pierDeck = new THREE.Mesh(new THREE.BoxGeometry(135, 0.55, 13), pierWoodMat);
    pierDeck.position.set(338.5, 0.44, 0);
    pierDeck.receiveShadow = true;
    this.scene.add(pierDeck);

    // Smooth entry ramp connecting boardwalk asphalt (0.28m) flush onto wooden pier deck (0.715m)
    const pierRamp = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.28, 13), pierWoodMat);
    pierRamp.position.set(269.0, 0.36, 0);
    pierRamp.rotation.z = 0.086;
    this.scene.add(pierRamp);

    // Wooden platform deck supporting the Ferris Wheel over the ocean
    const wheelDeck = new THREE.Mesh(new THREE.BoxGeometry(22, 0.55, 18), pierWoodMat);
    wheelDeck.position.set(384, 0.42, -14.5);
    wheelDeck.receiveShadow = true;
    this.scene.add(wheelDeck);

    // Pier wooden support pilings & railing posts
    const pilingMat = new THREE.MeshStandardMaterial({ color: 0x452b18, roughness: 0.9 });
    for (let px = 276; px <= 402; px += 14) {
      for (const pz of [-5.8, 5.8]) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 3.6, 6), pilingMat);
        p.position.set(px, -0.8, pz);
        this.scene.add(p);
      }
    }
    for (const wx of [375, 393]) {
      for (const wz of [-22, -7]) {
        const wp = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.38, 3.6, 6), pilingMat);
        wp.position.set(wx, -0.8, wz);
        this.scene.add(wp);
      }
    }

    // Grounded Illuminated Entrance Archway Pillars supporting the "ПИРС СОЛ-БИЧ" Sign! (Zero floating!)
    const archSteelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.65 });
    const archNeonMat = this.getNeonTrimMaterial(0xff2a6d);
    for (const az of [-6.1, 6.1]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.95, 7.2, 0.95), archSteelMat);
      col.position.set(282, 3.9, az);
      const colTrim = new THREE.Mesh(new THREE.BoxGeometry(1.05, 6.2, 0.2), archNeonMat);
      colTrim.position.set(282, 3.9, az);
      this.scene.add(col, colTrim);
    }
    const archBeam = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.75, 13.2), archSteelMat);
    archBeam.position.set(282, 5.8, 0);
    this.scene.add(archBeam);
    this.addSignBoard(
      282.3,
      5.8,
      0,
      12.4,
      2.8,
      Math.PI / 2,
      'ПИРС СОЛ-БИЧ',
      'SUNSET PIER • FERRIS WHEEL',
      '#172554',
      '#38bdf8',
      '#ff2a6d'
    );

    // 5) Animated 3D Illuminated Ferris Wheel on its Pier Deck!
    this.buildFerrisWheel(384, -14.5);

    // 6) Lifeguard Towers cleanly on dry Sol-Beach sand (well away from Bridge, Pier & Marina)
    const towerZs = [-198, -76, 42, 128];
    for (const tz of towerZs) {
      this.buildLifeguardTower(318, tz);
    }

    // 7) Beach Volleyball Courts cleanly on dry sand (far away from Golden Bridge at z = -140!)
    for (const vz of [-38, 72]) {
      this.buildVolleyballCourt(306, vz);
    }

    // 8) Beach Palms, Colorful Umbrellas & Towels — strictly on dry sand (z: -236..140), keeping Bridge/Pier/Courts clear!
    const umbColors = [0xff2a6d, 0x05d9e8, 0xfbbf24, 0x10b981, 0xf97316, 0xa855f7];
    for (let z = -236; z <= 140; z += 22) {
      // Never place palms or umbrellas on or right beside Golden Bridge (z = -140) or Sunset Pier (z = 0)!
      if (Math.abs(z - -140) < 26 || Math.abs(z) < 16) continue;
      this.addPalmTree(274, z);
      const nearVolleyball = Math.abs(z - -38) < 15 || Math.abs(z - 72) < 15;
      const nearTower = towerZs.some((tz) => Math.abs(z - tz) < 11);
      if (!nearVolleyball && !nearTower) {
        const ux = 294 + (Math.abs(z * 11) % 30);
        const pole = new THREE.Mesh(
          new THREE.CylinderGeometry(0.08, 0.08, 2.8, 6),
          new THREE.MeshStandardMaterial({ color: 0xf8fafc })
        );
        pole.position.set(ux, 1.4, z);
        const top = new THREE.Mesh(
          new THREE.ConeGeometry(2.5, 0.95, 8),
          new THREE.MeshStandardMaterial({ color: umbColors[Math.abs(z) % umbColors.length], roughness: 0.7 })
        );
        top.position.set(ux, 2.85, z);
        const towel = new THREE.Mesh(
          new THREE.BoxGeometry(2.2, 0.06, 1.1),
          new THREE.MeshStandardMaterial({ color: umbColors[(Math.abs(z) + 2) % umbColors.length] })
        );
        towel.position.set(ux + 1.2, 0.04, z + 1.1);
        this.scene.add(pole, top, towel);
      }
    }

    // 9) Sol-Beach East Marina Pier & Floating Yachts (strictly in deep water x >= 364!)
    const marinaDeck = new THREE.Mesh(new THREE.BoxGeometry(44, 0.45, 7), pierWoodMat);
    marinaDeck.position.set(364, 0.35, 108);
    marinaDeck.receiveShadow = true;
    this.scene.add(marinaDeck);
    for (const mxp of [348, 364, 382]) {
      for (const mzp of [105.2, 110.8]) {
        const mp = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 3.0, 6), pilingMat);
        mp.position.set(mxp, -0.8, mzp);
        this.scene.add(mp);
      }
    }
    this.buildYacht(372, 94, Math.PI / 2, 0xf8fafc, 0x0284c7, 0);
    this.buildYacht(376, 122, Math.PI / 2, 0xf8fafc, 0xff2a6d, 2.1);
    this.buildYacht(398, 108, Math.PI * 0.15, 0xfef3c7, 0xf59e0b, 4.3);

    // 10) Tropical Lighthouse Island out in the Ocean (x=435, z=-85)
    this.buildLighthouseIsland(LANDMARKS.lighthouseIsland.x, LANDMARKS.lighthouseIsland.z);
  }

  private buildFerrisWheel(x: number, z: number): void {
    const base = new THREE.Group();
    base.position.set(x, 0.4, z);

    const legMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.6, roughness: 0.35 });
    const legL = new THREE.Mesh(new THREE.BoxGeometry(1.1, 20, 1.1), legMat);
    legL.position.set(0, 9.5, -5.2);
    legL.rotation.x = 0.25;
    const legR = new THREE.Mesh(new THREE.BoxGeometry(1.1, 20, 1.1), legMat);
    legR.position.set(0, 9.5, 5.2);
    legR.rotation.x = -0.25;
    base.add(legL, legR);

    const wheel = new THREE.Group();
    wheel.position.set(0, 18.5, 0);
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(13.5, 0.45, 10, 28),
      new THREE.MeshBasicMaterial({ color: 0xff2a6d })
    );
    const innerRim = new THREE.Mesh(
      new THREE.TorusGeometry(8.5, 0.28, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0x05d9e8 })
    );
    wheel.add(rim, innerRim);

    const gondColors = [0xff2a6d, 0x05d9e8, 0xfbbf24, 0x4ade80, 0xa855f7, 0xf97316];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.18, 27, 0.18), legMat);
      spoke.rotation.z = a;
      wheel.add(spoke);

      const pod = new THREE.Mesh(
        new THREE.BoxGeometry(1.6, 1.8, 1.8),
        new THREE.MeshBasicMaterial({ color: gondColors[i % gondColors.length] })
      );
      pod.position.set(Math.cos(a) * 13.5, Math.sin(a) * 13.5, 0);
      wheel.add(pod);
    }

    base.add(wheel);
    this.scene.add(base);
    this.ferrisWheel = wheel;
  }

  private buildLifeguardTower(x: number, z: number): void {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const wood = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 });
    const red = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.6 });
    for (const [lx, lz] of [
      [-1.4, -1.4],
      [1.4, -1.4],
      [-1.4, 1.4],
      [1.4, 1.4],
    ]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3.6, 0.25), wood);
      post.position.set(lx, 1.8, lz);
      g.add(post);
    }
    const deck = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.3, 3.8), wood);
    deck.position.y = 3.5;
    const hut = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.2, 2.6), red);
    hut.position.y = 4.7;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.4, 1.1, 4), wood);
    roof.position.y = 6.35;
    roof.rotation.y = Math.PI / 4;
    g.add(deck, hut, roof);
    this.scene.add(g);
  }

  private buildVolleyballCourt(x: number, z: number): void {
    const lineMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    const postMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0 });
    const netMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, side: THREE.DoubleSide });

    const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 3.2, 6), postMat);
    p1.position.set(x - 4.5, 1.6, z);
    const p2 = p1.clone();
    p2.position.set(x + 4.5, 1.6, z);
    const net = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.1), netMat);
    net.position.set(x, 2.35, z);
    const border = new THREE.Mesh(new THREE.RingGeometry(6.8, 7.0, 4), lineMat);
    border.rotation.x = -Math.PI / 2;
    border.rotation.z = Math.PI / 4;
    border.position.set(x, 0.04, z);
    this.scene.add(p1, p2, net, border);
  }

  private buildYacht(x: number, z: number, yaw: number, hullCol: number, stripeCol: number, phase: number): void {
    const g = new THREE.Group();
    g.position.set(x, 0.15, z);
    g.rotation.y = yaw;
    const white = new THREE.MeshStandardMaterial({ color: hullCol, roughness: 0.25, metalness: 0.35 });
    const accent = new THREE.MeshStandardMaterial({ color: stripeCol, roughness: 0.3 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.1, metalness: 0.85 });

    const hull = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.8, 15.5), white);
    hull.position.y = 0.6;
    const bow = new THREE.Mesh(new THREE.ConeGeometry(3.4, 4.5, 4), white);
    bow.rotation.x = Math.PI / 2;
    bow.rotation.y = Math.PI / 4;
    bow.position.set(0, 0.7, 9.6);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(5.35, 0.35, 15.2), accent);
    stripe.position.y = 1.05;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(3.8, 2.0, 7.6), white);
    cabin.position.set(0, 2.3, -0.8);
    const win = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.85, 6.2), glass);
    win.position.set(0, 2.45, -0.4);
    const flybridge = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.0, 3.6), accent);
    flybridge.position.set(0, 3.7, -1.6);

    g.add(hull, bow, stripe, cabin, win, flybridge);
    this.scene.add(g);
    this.yachts.push({ group: g, baseY: 0.15, phase });
  }

  private buildLighthouseIsland(x: number, z: number): void {
    const island = new THREE.Mesh(
      new THREE.CylinderGeometry(20, 27, 2.2, 14),
      new THREE.MeshStandardMaterial({ map: this.textures.sand, roughness: 0.92 })
    );
    island.position.set(x, 0.2, z);
    this.scene.add(island);

    // Striped Lighthouse tower
    const white = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 });
    const red = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.6 });
    for (let i = 0; i < 5; i++) {
      const seg = new THREE.Mesh(
        new THREE.CylinderGeometry(2.7 - i * 0.25, 2.95 - i * 0.25, 4.4, 12),
        i % 2 === 0 ? white : red
      );
      seg.position.set(x, 3.2 + i * 4.4, z);
      this.scene.add(seg);
    }
    const lantern = new THREE.Mesh(
      new THREE.CylinderGeometry(1.6, 1.6, 2.5, 10),
      new THREE.MeshBasicMaterial({ color: 0xfef08a })
    );
    lantern.position.set(x, 24.4, z);
    const dome = new THREE.Mesh(new THREE.ConeGeometry(2.1, 2.2, 10), red);
    dome.position.set(x, 26.8, z);
    this.scene.add(lantern, dome);

    // Rotating volumetric light beam!
    const beamGroup = new THREE.Group();
    beamGroup.position.set(x, 24.4, z);
    const beamGeo = new THREE.ConeGeometry(9, 85, 12, 1, true);
    beamGeo.rotateX(Math.PI / 2);
    beamGeo.translate(0, 0, 42.5);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const beam1 = new THREE.Mesh(beamGeo, beamMat);
    const beam2 = beam1.clone();
    beam2.rotation.y = Math.PI;
    beamGroup.add(beam1, beam2);
    this.scene.add(beamGroup);
    this.lighthouseBeam = beamGroup;

    this.addPalmTree(x - 10, z + 8);
    this.addPalmTree(x + 11, z - 6);
    this.addPalmTree(x - 6, z - 11);
  }

  private buildSouthDocks(): void {
    // Huge Expanded Port San Lazaro apron (x: -255..275, z: 254..332)
    const portDeck = new THREE.Mesh(
      new THREE.BoxGeometry(536, 0.45, 78),
      new THREE.MeshStandardMaterial({ map: this.textures.concrete, roughness: 0.92 })
    );
    portDeck.position.set(8, -0.05, 293);
    portDeck.receiveShadow = true;
    this.scene.add(portDeck);

    // Helipad at LANDMARKS.docksHelipad (95, 295)
    const helipad = new THREE.Mesh(
      new THREE.PlaneGeometry(26, 26),
      new THREE.MeshStandardMaterial({ map: this.textures.helipad, roughness: 0.85 })
    );
    helipad.rotation.x = -Math.PI / 2;
    helipad.position.set(LANDMARKS.docksHelipad.x, 0.21, LANDMARKS.docksHelipad.z);
    helipad.receiveShadow = true;
    this.scene.add(helipad);

    this.buildHelicopter(LANDMARKS.docksHelipad.x, LANDMARKS.docksHelipad.z);

    // Port Warehouses (Industrial Steel Facades)
    this.addBuilding(-150, 294, 48, 26, 15, 'industrial', 0xdbeafe, 'docks', 0xf97316);
    this.addSignBoard(-150, 12.2, 280.6, 22, 4.5, 0, 'ПОРТ САН-ЛАЗАРО', 'ГРУЗОВОЙ ТЕРМИНАЛ 7', '#1c1917', '#fb923c', '#ea580c');

    this.addBuilding(188, 294, 44, 24, 14, 'industrial', 0xcbd5e1, 'docks', 0x38bdf8);

    // Shipping containers (tactical cover for Mission 9 & 10)
    const containers: [number, number, number, number, number, number][] = [
      [-86, 282, 13, 4.2, 4.2, 0xdc2626],
      [-86, 304, 13, 4.2, 4.2, 0x2563eb],
      [-32, 308, 14, 4.2, 4.2, 0xea580c],
      [26, 280, 13, 4.2, 4.2, 0x059669],
      [142, 284, 13, 4.2, 4.2, 0x4f46e5],
      [142, 304, 13, 4.2, 4.2, 0xd97706],
    ];
    for (const [cx, cz, cw, cd, ch, col] of containers) {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(cw, ch, cd),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.65, metalness: 0.35 })
      );
      m.position.set(cx, ch * 0.5 + 0.15, cz);
      m.castShadow = true;
      m.receiveShadow = true;
      this.scene.add(m);
      this.colliders.push({
        minX: cx - cw * 0.5,
        maxX: cx + cw * 0.5,
        minZ: cz - cd * 0.5,
        maxZ: cz + cd * 0.5,
        height: ch,
        tag: 'container',
      });
      this.footprints.push({ x: cx, z: cz, w: cw, d: cd, color: '#9a3412' });
    }

    // Twin Giant Port Gantry Cranes
    const craneMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.45, metalness: 0.5 });
    for (const cx of [-18, 46]) {
      const leg1 = new THREE.Mesh(new THREE.BoxGeometry(2.2, 26, 2.2), craneMat);
      leg1.position.set(cx - 10, 13, 322);
      const leg2 = new THREE.Mesh(new THREE.BoxGeometry(2.2, 26, 2.2), craneMat);
      leg2.position.set(cx + 10, 13, 322);
      const boom = new THREE.Mesh(new THREE.BoxGeometry(36, 2.6, 4), craneMat);
      boom.position.set(cx, 26, 322);
      this.scene.add(leg1, leg2, boom);
    }
  }

  private buildExpandedWorld(): void {
    const asphaltMat = new THREE.MeshStandardMaterial({ color: 0x262c38, roughness: 0.88, metalness: 0.08 });
    const concreteMat = new THREE.MeshStandardMaterial({ map: this.textures.concrete, roughness: 0.9 });
    const whiteStripeMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    const yellowStripeMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    const blueEdgeMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const redCurbMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.65 });
    const whiteCurbMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.65 });

    // =========================================================================
    // 1. МЕЖДУНАРОДНЫЙ АЭРОПОРТ САНТА-ВЕРА (SVX) — WEST EXPANSION (-475..-270)
    // =========================================================================
    const apron = new THREE.Mesh(new THREE.BoxGeometry(204, 0.2, 430), concreteMat);
    apron.position.set(-374, 0.08, -42);
    apron.receiveShadow = true;
    this.scene.add(apron);

    // Connecting access avenues from Western City (-245) into Airport & Raceway
    for (const az of [-105, -35, 35, 105, 245]) {
      const conn = new THREE.Mesh(new THREE.BoxGeometry(44, 0.22, 16), asphaltMat);
      conn.position.set(-268, 0.1, az);
      conn.receiveShadow = true;
      this.scene.add(conn);
    }

    // 370m Main Asphalt Runway (X = -424, Z = -225..145)
    const runway = new THREE.Mesh(new THREE.BoxGeometry(32, 0.24, 376), asphaltMat);
    runway.position.set(-424, 0.11, -40);
    runway.receiveShadow = true;
    this.scene.add(runway);

    // Runway threshold bars, centerlines & glowing taxiway edge lights
    for (const tz of [-216, 136]) {
      for (let k = -3; k <= 3; k++) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.012, 12), whiteStripeMat);
        bar.position.set(-424 + k * 3.8, 0.233, tz);
        this.scene.add(bar);
      }
    }
    for (let rz = -196; rz <= 118; rz += 22) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.012, 11), whiteStripeMat);
      dash.position.set(-424, 0.233, rz);
      this.scene.add(dash);
    }
    const edgeLightGeo = new THREE.SphereGeometry(0.32, 6, 6);
    for (let rz = -220; rz <= 140; rz += 24) {
      const lL = new THREE.Mesh(edgeLightGeo, blueEdgeMat);
      lL.position.set(-441, 0.45, rz);
      const lR = new THREE.Mesh(edgeLightGeo, blueEdgeMat);
      lR.position.set(-407, 0.45, rz);
      this.scene.add(lL, lR);
    }

    // Airport Glass Passenger Terminal
    this.addBuilding(-316, -12, 34, 64, 14, 'glass', 0xdbeafe, 'airport', 0x38bdf8, { stepped: false });
    this.addSignBoard(-334, 11.2, -12, 26, 4.8, -Math.PI / 2, 'АЭРОПОРТ SVX', 'МЕЖДУНАРОДНЫЙ ТЕРМИНАЛ', '#0c192c', '#38bdf8', '#0284c7');

    // Tall ATC Control Tower with rotating 3D radar dish!
    this.addBuilding(-318, 72, 14, 14, 34, 'modern', 0xf8fafc, 'airport', 0x05d9e8);
    const towerCab = new THREE.Mesh(
      new THREE.CylinderGeometry(7.2, 5.2, 5.2, 10),
      new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.15, metalness: 0.85 })
    );
    towerCab.position.set(-318, 36.8, 72);
    const towerRoof = new THREE.Mesh(
      new THREE.CylinderGeometry(7.6, 7.6, 0.9, 10),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 })
    );
    towerRoof.position.set(-318, 39.8, 72);
    const radarGroup = new THREE.Group();
    radarGroup.position.set(-318, 42.2, 72);
    const radarMast = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.45, 3.2, 6), new THREE.MeshStandardMaterial({ color: 0x94a3b8 }));
    radarMast.position.y = -0.8;
    const radarBar = new THREE.Mesh(new THREE.BoxGeometry(6.4, 1.3, 0.45), new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0x38bdf8, emissiveIntensity: 0.4 }));
    radarBar.position.y = 0.8;
    radarGroup.add(radarMast, radarBar);
    this.scene.add(towerCab, towerRoof, radarGroup);
    this.atcRadar = radarGroup;

    // Aircraft Hangars (Hangar 1 at (-348, -124) hosts the interactive 'Ангар SVX Экзотик' portal at (-348, -102)!)
    this.addBuilding(-348, -126, 36, 26, 13, 'industrial', 0xdbeafe, 'shop', 0x38bdf8);
    this.addSignBoard(-348, 11.4, -112.4, 24, 4.2, 0, 'АНГАР SVX ЭКЗОТИК', 'СУПЕРКАРЫ И АЭРОМОБИЛИ', '#0f172a', '#38bdf8', '#0ea5e9');
    this.addBuilding(-348, -184, 38, 28, 14, 'industrial', 0xcbd5e1, 'airport', 0xf59e0b);

    // 3 Parked 3D Commercial Jetliners & Private Business Jet on the Airport Apron!
    this.addParkedAirliner(-374, 28, Math.PI * 0.5, 1.15, 0xf8fafc, 0x0284c7);
    this.addParkedAirliner(-374, -48, Math.PI * 0.5, 1.0, 0xf8fafc, 0xe11d48);
    this.addParkedAirliner(-382, -160, Math.PI * 0.35, 0.65, 0x1e293b, 0xfbbf24);

    // Stunt Jump Ramps on the Airport Runway & Apron!
    this.addStuntRamp(-424, -145, 11, 16, 4.4, 0, -1); // Launch North off runway!
    this.addStuntRamp(-424, 55, 11, 16, 4.4, 0, 1);    // Launch South off runway!

    // =========================================================================
    // 2. ГОНОЧНЫЙ ТРЕК «ВЕРА-РИНГ» — SOUTHWEST EXPANSION (-468..-282, 184..332)
    // =========================================================================
    const trackInfield = new THREE.Mesh(
      tileHorizontalUV(new THREE.BoxGeometry(192, 0.18, 152), 192, 152, 18),
      new THREE.MeshStandardMaterial({ map: this.textures.grass, roughness: 0.95 })
    );
    trackInfield.position.set(-374, 0.04, 258);
    this.scene.add(trackInfield);

    // Wide paved circuit straights (North, South, West, East)
    const trkN = new THREE.Mesh(new THREE.BoxGeometry(162, 0.22, 22), asphaltMat);
    trkN.position.set(-374, 0.11, 202);
    const trkS = new THREE.Mesh(new THREE.BoxGeometry(162, 0.22, 22), asphaltMat);
    trkS.position.set(-374, 0.11, 314);
    const trkW = new THREE.Mesh(new THREE.BoxGeometry(22, 0.22, 134), asphaltMat);
    trkW.position.set(-444, 0.11, 258);
    const trkE = new THREE.Mesh(new THREE.BoxGeometry(22, 0.22, 134), asphaltMat);
    trkE.position.set(-304, 0.11, 258);
    this.scene.add(trkN, trkS, trkW, trkE);

    // Red-white FIA racing curbs along corners
    for (let ci = 0; ci < 12; ci++) {
      const cm = ci % 2 === 0 ? redCurbMat : whiteCurbMat;
      const curbN = new THREE.Mesh(new THREE.BoxGeometry(9, 0.26, 2.2), cm);
      curbN.position.set(-428 + ci * 10, 0.14, 214);
      const curbS = curbN.clone();
      curbS.position.z = 302;
      this.scene.add(curbN, curbS);
    }

    // Start/Finish Neon Arch Gantry on the North Straight!
    const archMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.35 });
    const legA = new THREE.Mesh(new THREE.BoxGeometry(1.4, 9.5, 1.4), archMat);
    legA.position.set(-374, 4.75, 190);
    const legB = legA.clone();
    legB.position.z = 214;
    const beam = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.8, 26), archMat);
    beam.position.set(-374, 9.4, 202);
    this.scene.add(legA, legB, beam);
    this.addSignBoard(-372.6, 9.4, 202, 22, 2.6, Math.PI / 2, 'ВЕРА-РИНГ GP', 'ДРИФТ И ДРАГ-АРЕНА', '#111827', '#ef4444', '#facc15');

    // Race Spectator Grandstand & Pit Box (in the safe center infield)
    this.addBuilding(-374, 258, 52, 20, 9, 'modern', 0xf8fafc, 'raceway', 0xef4444);
    this.addStuntRamp(-374, 314, 10, 14, 3.8, -1, 0); // Drift-circuit launch ramp!

    // =========================================================================
    // 3. ХОЛМЫ СЕРРА-АЛЬТА, КОЛЬЦЕВОЕ ШОССЕ И ОБСЕРВАТОРИЯ — NORTH (-460..310, -455..-270)
    // =========================================================================
    // Grand Northern Ring Highway (Z = -305) from Airport (-424) to North Sol-Beach (+255)
    const northHwy = new THREE.Mesh(new THREE.BoxGeometry(690, 0.22, 18), asphaltMat);
    northHwy.position.set(-84, 0.1, -305);
    northHwy.receiveShadow = true;
    this.scene.add(northHwy);

    for (let hx = -415; hx <= 245; hx += 20) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(10, 0.04, 0.45), yellowStripeMat);
      dash.position.set(hx, 0.23, -305);
      this.scene.add(dash);
    }

    // 5 North-South feeder roads linking the 7x7 city avenues & airport straight to the Northern Highway
    for (const fx of [-424, -245, -105, 35, 175]) {
      const feeder = new THREE.Mesh(new THREE.BoxGeometry(16, 0.22, 64), asphaltMat);
      feeder.position.set(fx, 0.1, -274);
      feeder.receiveShadow = true;
      this.scene.add(feeder);
    }

    // Observatory Access Road & Scenic Geodesic Observatory at (-95, -412)!
    const obsRoad = new THREE.Mesh(new THREE.BoxGeometry(16, 0.22, 86), asphaltMat);
    obsRoad.position.set(-95, 0.1, -352);
    this.scene.add(obsRoad);

    const obsPlaza = new THREE.Mesh(new THREE.CylinderGeometry(28, 30, 0.3, 20), concreteMat);
    obsPlaza.position.set(-95, 0.12, -395);
    this.scene.add(obsPlaza);

    this.addBuilding(-95, -414, 34, 22, 12, 'modern', 0xf8fafc, 'observatory', 0x38bdf8);
    const obsDome = new THREE.Mesh(
      new THREE.SphereGeometry(11.5, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.3, metalness: 0.25 })
    );
    obsDome.position.set(-95, 12.2, -414);
    const obsSlit = new THREE.Mesh(new THREE.BoxGeometry(2.4, 9, 12), new THREE.MeshStandardMaterial({ color: 0x0f172a }));
    obsSlit.position.set(-95, 17.5, -409);
    this.scene.add(obsDome, obsSlit);
    this.addSignBoard(-95, 10.2, -402.5, 22, 3.8, 0, 'ОБСЕРВАТОРИЯ', 'СЕРРА-АЛЬТА • ПАНОРАМА', '#0f172a', '#e0f2fe', '#38bdf8');

    // === SECRET PROTOTYPE HANGAR PAD («ПРОЕКТ X-86» — Secret Flying Aerocar Cove behind Observatory!) ===
    const sx = LANDMARKS.secretAerocar.x;
    const sz = LANDMARKS.secretAerocar.z;
    const secretPad = new THREE.Mesh(
      new THREE.CylinderGeometry(11.5, 12.6, 0.32, 18),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.45 })
    );
    secretPad.position.set(sx, 0.16, sz);
    secretPad.receiveShadow = true;
    const padGlowOuter = new THREE.Mesh(
      new THREE.TorusGeometry(9.6, 0.22, 8, 32),
      this.getNeonTrimMaterial(0x05d9e8)
    );
    padGlowOuter.rotation.x = Math.PI / 2;
    padGlowOuter.position.set(sx, 0.36, sz);
    const padGlowInner = new THREE.Mesh(
      new THREE.TorusGeometry(5.8, 0.14, 8, 28),
      this.getNeonTrimMaterial(0xff2a6d)
    );
    padGlowInner.rotation.x = Math.PI / 2;
    padGlowInner.position.set(sx, 0.36, sz);
    // Secret hidden dirt/concrete access path connecting Observatory (-95, -385) -> Secret Cove (-162, -424)
    const secretRoad = new THREE.Mesh(
      new THREE.BoxGeometry(78, 0.14, 8.2),
      concreteMat
    );
    secretRoad.position.set(-128, 0.07, -405);
    secretRoad.rotation.y = Math.atan2(39, 67);
    secretRoad.receiveShadow = true;
    // Open steel arch gantry framing the secret prototype (high clearance 9m, open roof for vertical takeoff!)
    const gantryMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.72 });
    for (const ax of [-10.5, 10.5]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 8.5, 1.1), gantryMat);
      pillar.position.set(sx + ax, 4.25, sz - 7.5);
      this.scene.add(pillar);
    }
    const archBeam = new THREE.Mesh(new THREE.BoxGeometry(22.2, 1.1, 1.2), gantryMat);
    archBeam.position.set(sx, 8.6, sz - 7.5);
    // Top-secret equipment crates flanking the pad (outside flight zone)
    const crateMat = new THREE.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.8 });
    for (const [cxOff, czOff] of [[-12.8, 2.5], [12.8, -2.0], [13.2, 3.2]]) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.6, 2.2), crateMat);
      crate.position.set(sx + cxOff, 0.8, sz + czOff);
      this.scene.add(crate);
    }
    this.scene.add(secretPad, padGlowOuter, padGlowInner, secretRoad, archBeam);
    this.addSignBoard(sx, 7.6, sz - 6.8, 16, 2.6, 0, 'ПРОЕКТ X-86', 'СЕКРЕТНЫЙ ПРОТОТИП • 1986', '#020617', '#22d3ee', '#ff2a6d');
    // Concealing grove of pines & palms shielding the secret cove from the main highway
    for (const [tx, tz] of [
      [sx - 18, sz + 11],
      [sx - 8, sz + 16],
      [sx + 8, sz + 16],
      [sx + 19, sz + 8],
      [sx - 19, sz - 9],
      [sx + 18, sz - 12],
    ]) {
      this.addLeafyTree(tx, tz);
    }

    // 3 Luxury Mediterranean Cliffside Mansions with Turquoise Pools!
    // Positioned cleanly north of Vista Blvd (z=-352) so ZERO walls intrude on the road!
    const poolMat = new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x0891b2,
      emissiveIntensity: 0.45,
      roughness: 0.12,
      metalness: 0.4,
    });
    const villas: [number, number, string?][] = [
      [115, -376, 'safehouse'],
      [18, -376, undefined],
      [212, -376, undefined],
    ];
    for (const [vx, vz, tag] of villas) {
      const drive = new THREE.Mesh(new THREE.BoxGeometry(12, 0.2, 46), concreteMat);
      drive.position.set(vx, 0.1, vz + 32);
      this.scene.add(drive);

      this.addBuilding(vx, vz, 34, 24, 11, 'mediterranean', 0xffffff, tag, tag ? 0x4ade80 : undefined, {
        pitchedRoof: true,
      });
      // Backyard turquoise swimming pool
      const pool = new THREE.Mesh(new THREE.BoxGeometry(16, 0.25, 9), poolMat);
      pool.position.set(vx, 0.18, vz - 18);
      this.scene.add(pool);

      this.addPalmTree(vx - 20, vz + 12);
      this.addPalmTree(vx + 20, vz + 12);
      this.addLeafyTree(vx - 19, vz - 16);
      this.addLeafyTree(vx + 19, vz - 16);
    }
    this.addSignBoard(115, 9.2, -363.4, 20, 3.4, 0, 'ВИЛЛА СЕРРА-АЛЬТА', 'УБЕЖИЩЕ НА ХОЛМАХ', '#052e16', '#86efac', '#4ade80');

    // Lush hillside cypress/boulevard groves along the Northern Highway
    for (let gx = -260; gx <= 260; gx += 46) {
      if (Math.abs(gx - 115) < 28 || Math.abs(gx + 95) < 28) continue;
      this.addLeafyTree(gx, -326);
      this.addPalmTree(gx + 16, -286);
    }

    // Scenic Stunt Ramp overlooking the city from Serra-Alta!
    this.addStuntRamp(-38, -338, 10, 14, 4.0, 0, 1);

    // =========================================================================
    // 4. ОСТРОВ КОНТРАБАНДИСТОВ — EAST-SOUTH OCEAN ISLAND (485, 175)
    // =========================================================================
    const smgX = LANDMARKS.smugglersIsland.x;
    const smgZ = LANDMARKS.smugglersIsland.z;
    const islandMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(28, 36, 2.2, 18),
      new THREE.MeshStandardMaterial({ map: this.textures.sand, roughness: 0.92 })
    );
    islandMesh.position.set(smgX, -0.6, smgZ);
    islandMesh.receiveShadow = true;
    this.scene.add(islandMesh);

    // Wooden Smuggler's Dock facing west toward Sol-Beach Marina
    const smgDock = new THREE.Mesh(
      new THREE.BoxGeometry(22, 0.5, 6.2),
      new THREE.MeshStandardMaterial({ color: 0x7c5438, roughness: 0.88 })
    );
    smgDock.position.set(smgX - 31, 0.28, smgZ);
    this.scene.add(smgDock);

    // Corrugated Smuggler Warehouse + Helipad + Campfire + Palms
    this.addBuilding(smgX + 8, smgZ - 7, 14, 11, 6.5, 'industrial', 0x94a3b8, 'smugglers', 0xf59e0b);
    const smgHeli = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 14),
      new THREE.MeshStandardMaterial({ map: this.textures.helipad, roughness: 0.85 })
    );
    smgHeli.rotation.x = -Math.PI / 2;
    smgHeli.position.set(smgX - 8, 0.56, smgZ + 10);
    this.scene.add(smgHeli);

    const campfire = new THREE.Mesh(
      new THREE.ConeGeometry(1.1, 2.0, 6),
      new THREE.MeshBasicMaterial({ color: 0xf97316 })
    );
    campfire.position.set(smgX - 4, 1.35, smgZ - 11);
    this.scene.add(campfire);
    for (const [px, pz] of [
      [-18, -12],
      [18, 12],
      [6, 18],
      [-15, 16],
      [20, -4],
    ]) {
      this.addPalmTree(smgX + px, smgZ + pz);
    }

    // === 4 NEW MEGA-MAP DISTRICTS ===
    this.buildSteelCityDistrict();
    this.buildPalmaKeysAndGoldenBridge();
    this.buildSanValleySuburbs();
    this.buildFortVeraHarbor();
    // === 4 BRAND-NEW GTA-VI EXPANSION DISTRICTS ===
    this.buildNeonChinatownLandmarks();
    this.buildBaysideMarinaDistrict();
    this.buildVistaHeightsDistrict();
    this.buildCanyonSpeedwayDistrict();
    // === 4 VICE CITY GRAND EXPANSION DISTRICTS (25 DISTRICTS TOTAL!) ===
    this.buildStarfishIslandDistrict();
    this.buildLittleHavanaDistrict();
    this.buildVicePointNorthDistrict();
    this.buildVeraStudiosDistrict();
    this.buildHighwayDirectionGantries();
    this.buildOuterArchipelago();
    this.buildRailwayAndTrain();
    this.buildWildlifeAnimals();
  }

  /** Helper: Decorative animated water fountain with turquoise basin & pulsing water jet */
  private buildAnimatedFountain(x: number, z: number, radius = 5.4, accentHex = 0x38bdf8): void {
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.55 });
    const waterM = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x0891b2,
      emissiveIntensity: 0.45,
      roughness: 0.12,
      metalness: 0.65,
    });
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius + 0.5, 0.9, 16), stoneMat);
    basin.position.set(x, 0.45, z);
    const pool = new THREE.Mesh(new THREE.CylinderGeometry(radius - 0.5, radius - 0.5, 0.25, 16), waterM);
    pool.position.set(x, 0.85, z);
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 1.25, 2.8, 10), stoneMat);
    spire.position.set(x, 1.8, z);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 0.9, 0.6, 12), stoneMat);
    bowl.position.set(x, 2.9, z);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(radius - 0.2, 0.12, 8, 24),
      this.getNeonTrimMaterial(accentHex)
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.set(x, 0.92, z);

    const jet = new THREE.Mesh(
      new THREE.ConeGeometry(1.15, 2.6, 10, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.68,
        side: THREE.DoubleSide,
      })
    );
    jet.rotation.x = Math.PI;
    jet.position.set(x, 4.4, z);
    this.scene.add(basin, pool, spire, bowl, ring, jet);
    this.fountainJets.push({ mesh: jet, baseY: 4.4, phase: (x + z) * 0.05 });
    this.colliders.push({
      minX: x - radius * 0.85,
      maxX: x + radius * 0.85,
      minZ: z - radius * 0.85,
      maxZ: z + radius * 0.85,
      height: 2.5,
    });
  }

  /**
   * VICE CITY EXPANSION #1: ОСТРОВ ЗВЁЗД (Starfish Island — Vercetti-style Estate, 2 Bridges, Villas & Yacht Pier!)
   */
  private buildStarfishIslandDistrict(): void {
    const sandMat = new THREE.MeshStandardMaterial({ map: this.textures.sand, roughness: 0.92 });
    const grassMat = new THREE.MeshStandardMaterial({ map: this.textures.grass, roughness: 0.9 });
    const asphaltMat = new THREE.MeshStandardMaterial({
      color: 0x2a3140,
      bumpMap: this.textures.surfaceBump,
      bumpScale: 0.04,
      roughness: 0.82,
      metalness: 0.1,
    });
    this.wetRoadMats.push(asphaltMat);
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.55 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45, metalness: 0.4 });
    const pinkNeon = this.getNeonTrimMaterial(0xf472b6);
    const cyanNeon = this.getNeonTrimMaterial(0x2dd4bf);
    const poolMat = new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x0891b2,
      emissiveIntensity: 0.55,
      roughness: 0.12,
      metalness: 0.55,
    });

    // 1. Island golden beach shelf (x: 420..668, z: 286..482) + lush manicured garden lawn
    const islandSand = new THREE.Mesh(new THREE.BoxGeometry(248, 0.72, 196), sandMat);
    islandSand.position.set(544, -0.2, 384);
    islandSand.receiveShadow = true;
    const islandLawn = new THREE.Mesh(
      tileHorizontalUV(new THREE.BoxGeometry(224, 0.24, 172), 224, 172, 18),
      grassMat
    );
    islandLawn.position.set(544, 0.14, 384);
    islandLawn.receiveShadow = true;
    this.scene.add(islandSand, islandLawn);

    // 2. West Starfish Bridge connecting Fort Vera (x=264) -> Starfish Island (x=428) along z=415!
    const wBridge = new THREE.Mesh(new THREE.BoxGeometry(168, 0.45, 18), asphaltMat);
    wBridge.position.set(346, 0.36, 415);
    wBridge.receiveShadow = true;
    this.scene.add(wBridge);
    for (const rz of [406.4, 423.6]) {
      const guard = new THREE.Mesh(new THREE.BoxGeometry(166, 1.0, 0.65), railMat);
      guard.position.set(346, 0.95, rz);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(166, 0.18, 0.18), pinkNeon);
      trim.position.set(346, 1.5, rz);
      this.scene.add(guard, trim);
    }
    for (let px = 290; px <= 406; px += 29) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(2.6, 5.0, 17), stoneMat);
      pier.position.set(px, -2.1, 415);
      this.scene.add(pier);
    }

    // 3. North Palma-Starfish Causeway Bridge connecting Palma Keys (z=78) -> Starfish Island (z=292) along x=612!
    const nBridge = new THREE.Mesh(new THREE.BoxGeometry(18, 0.45, 218), asphaltMat);
    nBridge.position.set(612, 0.36, 185);
    nBridge.receiveShadow = true;
    this.scene.add(nBridge);
    for (const rx of [603.4, 620.6]) {
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.0, 216), railMat);
      guard.position.set(rx, 0.95, 185);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 216), cyanNeon);
      trim.position.set(rx, 1.5, 185);
      this.scene.add(guard, trim);
    }
    for (let pz = 104; pz <= 264; pz += 32) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(17, 5.0, 2.6), stoneMat);
      pier.position.set(612, -2.1, pz);
      this.scene.add(pier);
    }

    // 4. Island Grand Boulevard (E-W at z=415, N-S at x=612 & loop around Mansion at z=384)
    const mainBlvd = new THREE.Mesh(new THREE.BoxGeometry(212, 0.24, 16), asphaltMat);
    mainBlvd.position.set(532, 0.24, 415);
    const eastBlvd = new THREE.Mesh(new THREE.BoxGeometry(16, 0.24, 162), asphaltMat);
    eastBlvd.position.set(612, 0.24, 370);
    const northLoop = new THREE.Mesh(new THREE.BoxGeometry(148, 0.24, 14), asphaltMat);
    northLoop.position.set(540, 0.24, 312);
    const westLoop = new THREE.Mesh(new THREE.BoxGeometry(14, 0.24, 114), asphaltMat);
    westLoop.position.set(464, 0.24, 366);
    const pierRoad = new THREE.Mesh(new THREE.BoxGeometry(12, 0.24, 68), asphaltMat);
    pierRoad.position.set(544, 0.24, 450);
    this.scene.add(mainBlvd, eastBlvd, northLoop, westLoop, pierRoad);

    // 5. Central Palm Fountain Plaza at (544, 415) — shifted slightly north to (544, 396) to keep z=415 traffic clear!
    this.buildAnimatedFountain(544, 394, 5.2, 0xf472b6);

    // 6. LEGENDARY STARFISH-PALACE MANSION (Vercetti Estate tribute!) at (508, 344)
    this.addBuilding(508, 344, 34, 22, 13, 'deco', 0xffe8e4, 'starfish_mansion', 0xf472b6, {
      pitchedRoof: true,
      balconies: true,
    });
    // Twin stately marble wings flanking the courtyard
    this.addBuilding(484, 354, 14, 20, 9.5, 'mediterranean', 0xfef3c7, 'villa', 0x2dd4bf, { pitchedRoof: true });
    this.addBuilding(532, 354, 14, 20, 9.5, 'mediterranean', 0xfef3c7, 'villa', 0x2dd4bf, { pitchedRoof: true });
    // Grand marble entrance columns & portico roof
    for (const cx of [499, 504, 512, 517]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 7.6, 10), stoneMat);
      col.position.set(cx, 3.8, 358);
      this.scene.add(col);
    }
    const porticoRoof = new THREE.Mesh(new THREE.BoxGeometry(22, 1.1, 6.5), stoneMat);
    porticoRoof.position.set(508, 8.0, 357);
    this.scene.add(porticoRoof);
    this.addSignBoard(508, 8.1, 360.5, 16, 2.6, 0, 'СТАРФИШ-ПЭЛАС', 'ОСОБНЯК • ОСТРОВ ЗВЁЗД', '#3b0764', '#f472b6', '#fde047');

    // Mansion rooftop Helipad
    const mansionPad = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 14),
      new THREE.MeshStandardMaterial({ map: this.textures.helipad, roughness: 0.7 })
    );
    mansionPad.rotation.x = -Math.PI / 2;
    mansionPad.position.set(508, 13.6, 344);
    this.scene.add(mansionPad);

    // Mansion backyard turquoise swimming pool
    const mPool = new THREE.Mesh(new THREE.BoxGeometry(18, 0.25, 10), poolMat);
    mPool.position.set(508, 0.28, 325);
    this.scene.add(mPool);

    // 7. Three Pastel Luxury Millionaire Villas with pools!
    this.addBuilding(576, 348, 22, 18, 10, 'deco', 0xd1fae5, 'villa', 0x2dd4bf, { pitchedRoof: true, balconies: true });
    this.addBuilding(486, 448, 26, 20, 11, 'deco', 0xfce7f3, 'villa', 0xf472b6, { pitchedRoof: true, balconies: true });
    this.addBuilding(592, 448, 24, 20, 10.5, 'mediterranean', 0xfef3c7, 'villa', 0xfacc15, { pitchedRoof: true, balconies: true });
    const vPool1 = new THREE.Mesh(new THREE.BoxGeometry(11, 0.25, 7), poolMat);
    vPool1.position.set(486, 0.28, 466);
    const vPool2 = vPool1.clone();
    vPool2.position.set(592, 0.28, 466);
    this.scene.add(vPool1, vPool2);

    // 8. Private South Yacht Pier extending cleanly into deep ocean water (x: 538..550, z: 480..514) + 2 Moored Yachts!
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c5333, roughness: 0.85 });
    const sPier = new THREE.Mesh(new THREE.BoxGeometry(12, 0.55, 36), woodMat);
    sPier.position.set(544, 0.44, 496);
    sPier.receiveShadow = true;
    this.scene.add(sPier);
    const pilingMat = new THREE.MeshStandardMaterial({ color: 0x452b18, roughness: 0.9 });
    for (let pz = 484; pz <= 512; pz += 9) {
      for (const px of [538.5, 549.5]) {
        const pile = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 3.6, 6), pilingMat);
        pile.position.set(px, -0.8, pz);
        this.scene.add(pile);
      }
    }
    this.buildYacht(524, 508, 0.15, 0xf8fafc, 0xf472b6, 1.3);
    this.buildYacht(566, 508, -0.18, 0xfef3c7, 0x06b6d4, 2.7);

    // Lush Starfish palm avenues
    for (let px = 442; px <= 646; px += 28) {
      this.addPalmTree(px, 403);
      this.addPalmTree(px, 427);
    }
    for (const [px, pz] of [
      [445, 305], [445, 365], [642, 315], [642, 380], [642, 455], [442, 455],
    ]) {
      this.addPalmTree(px, pz);
    }
  }

  /**
   * VICE CITY EXPANSION #2: МАЛЕНЬКАЯ ГАВАНА И ПЛАЗА ТРОПИКАНА (Southwest Cuban Art-Deco Quarter!)
   */
  private buildLittleHavanaDistrict(): void {
    const concreteMat = new THREE.MeshStandardMaterial({ map: this.textures.sidewalk, roughness: 0.88 });
    const asphaltMat = new THREE.MeshStandardMaterial({
      color: 0x282f3c,
      bumpMap: this.textures.surfaceBump,
      bumpScale: 0.04,
      roughness: 0.84,
      metalness: 0.1,
    });
    this.wetRoadMats.push(asphaltMat);

    // 1. Solid urban ground slab (x: -668..-355, z: 342..512)
    const ground = new THREE.Mesh(new THREE.BoxGeometry(314, 0.45, 170), concreteMat);
    ground.position.set(-511, -0.05, 427);
    ground.receiveShadow = true;
    this.scene.add(ground);

    // 2. Main Avenues connecting seamlessly to Fort Vera (east), Vera-Ring (north) & Steel City (northwest)!
    const mainAve = new THREE.Mesh(new THREE.BoxGeometry(300, 0.22, 16), asphaltMat);
    mainAve.position.set(-490, 0.14, 415);
    const southProm = new THREE.Mesh(new THREE.BoxGeometry(270, 0.22, 14), asphaltMat);
    southProm.position.set(-505, 0.14, 488);
    const linkVeraRing = new THREE.Mesh(new THREE.BoxGeometry(16, 0.22, 174), asphaltMat);
    linkVeraRing.position.set(-444, 0.14, 404);
    const linkSteel = new THREE.Mesh(new THREE.BoxGeometry(16, 0.22, 198), asphaltMat);
    linkSteel.position.set(-574, 0.14, 392);
    this.scene.add(mainAve, southProm, linkVeraRing, linkSteel);

    // 3. Vibrant Little Havana Architecture: Club Tropicana, Cafe Havana Espresso, Havana Customs & Colorful Rowhouses!
    this.addBuilding(-414, 376, 26, 20, 12, 'neon', 0xfce7f3, 'club', 0xec4899, { balconies: true });
    this.addSignBoard(-414, 10.6, 386.6, 18, 3.2, 0, 'КЛУБ «ТРОПИКАНА»', 'МАЛЕНЬКАЯ ГАВАНА • МУЗЫКА', '#500724', '#f472b6', '#facc15');

    this.addBuilding(-520, 452, 24, 18, 9.5, 'mediterranean', 0xfed7aa, 'cafe', 0xf97316, { pitchedRoof: true, awningColor: 0xea580c });
    this.addSignBoard(-520, 8.4, 442.4, 17, 2.8, Math.PI, 'ГАВАНА ЭСПРЕССО', 'КУБИНСКИЙ КОФЕ И КУХНЯ', '#431407', '#fb923c', '#fde047');

    this.addBuilding(-618, 452, 28, 22, 10.5, 'industrial', 0xbae6fd, 'shop', 0x06b6d4, { stepped: false });
    this.addSignBoard(-618, 9.0, 440.4, 19, 3.0, Math.PI, 'ГАВАНА КАСТОМС', 'ТЮНИНГ • ПОКРАСКА', '#083344', '#22d3ee', '#facc15');

    // Colorful pastel & terracotta Havana blocks
    const havanaBlocks: [number, number, number, number, number, number, number][] = [
      [-618, 374, 28, 20, 11, 0xfecaca, 0xfb7185],
      [-554, 374, 20, 18, 9.5, 0xfef08a, 0xfacc15],
      [-478, 374, 22, 18, 10.5, 0xa7f3d0, 0x2dd4bf],
      [-392, 452, 26, 20, 11.5, 0xfde68a, 0xf97316],
      [-468, 452, 22, 18, 10, 0xfbcfe8, 0xec4899],
      [-652, 374, 16, 20, 9, 0xbfdbfe, 0x38bdf8],
    ];
    for (const [bx, bz, bw, bd, bh, tint, neon] of havanaBlocks) {
      this.addBuilding(bx, bz, bw, bd, bh, 'mediterranean', tint, 'havana', neon, { pitchedRoof: true, balconies: true });
    }

    // 4. Central Plaza Tropicana Fountain & Colorful Street Market Canopies at (-515, 378)!
    this.buildAnimatedFountain(-515, 378, 4.6, 0xfb923c);
    const stallColors = [0xf43f5e, 0xfacc15, 0x06b6d4, 0x22c55e];
    for (let i = 0; i < 4; i++) {
      const sx = -533 + i * 12;
      const sz = 357;
      const canopy = new THREE.Mesh(
        new THREE.BoxGeometry(5.6, 0.3, 4.0),
        new THREE.MeshStandardMaterial({ color: stallColors[i], roughness: 0.7 })
      );
      canopy.position.set(sx, 3.1, sz);
      const counter = new THREE.Mesh(
        new THREE.BoxGeometry(5.0, 1.1, 1.6),
        new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 })
      );
      counter.position.set(sx, 0.55, sz);
      this.scene.add(canopy, counter);
      for (const ox of [-2.4, 2.4]) {
        const post = new THREE.Mesh(
          new THREE.CylinderGeometry(0.1, 0.1, 3.1, 6),
          new THREE.MeshStandardMaterial({ color: 0x1e293b })
        );
        post.position.set(sx + ox, 1.55, sz);
        this.scene.add(post);
      }
    }

    // Palm trees along Havana Promenade
    for (let px = -640; px <= -380; px += 32) {
      this.addPalmTree(px, 498);
      if (Math.abs(px - -574) > 16 && Math.abs(px - -444) > 16) this.addPalmTree(px, 403);
    }
  }

  /**
   * VICE CITY EXPANSION #3: СЕВЕРНАЯ РИВЬЕРА «ВАЙС-ПОЙНТ» (North Point Mall, Ocean View Hotel, Sunset Drive-In & Beach!)
   */
  private buildVicePointNorthDistrict(): void {
    const grassMat = new THREE.MeshStandardMaterial({ map: this.textures.grass, roughness: 0.92 });
    const sandMat = new THREE.MeshStandardMaterial({ map: this.textures.sand, roughness: 0.92 });
    const asphaltMat = new THREE.MeshStandardMaterial({
      color: 0x272e3b,
      bumpMap: this.textures.surfaceBump,
      bumpScale: 0.04,
      roughness: 0.84,
      metalness: 0.1,
    });
    this.wetRoadMats.push(asphaltMat);
    const pinkNeon = this.getNeonTrimMaterial(0xff2a6d);
    const tealNeon = this.getNeonTrimMaterial(0x2dd4bf);

    // 1. Northeast Riviera landmass (x: 342..623, z: -585..-270) + golden northern beach strip (x: 623..669)!
    const land = new THREE.Mesh(
      tileHorizontalUV(new THREE.BoxGeometry(281, 0.45, 315), 281, 315, 18),
      grassMat
    );
    land.position.set(482.5, -0.1, -427.5);
    land.receiveShadow = true;
    const northBeach = new THREE.Mesh(new THREE.BoxGeometry(46, 0.42, 310), sandMat);
    northBeach.position.set(646, -0.08, -427.5);
    northBeach.receiveShadow = true;
    this.scene.add(land, northBeach);

    // 2. Coastal Highways: Highway-66 East Extension (z=-545), Vice Point Blvd (x=565 -> bridge to Palma Keys!), Vista Link (z=-352)
    const hwy66Ext = new THREE.Mesh(new THREE.BoxGeometry(295, 0.22, 18), asphaltMat);
    hwy66Ext.position.set(485, 0.14, -545);
    const vpBlvd = new THREE.Mesh(new THREE.BoxGeometry(18, 0.22, 310), asphaltMat);
    vpBlvd.position.set(565, 0.16, -402);
    const vistaExt = new THREE.Mesh(new THREE.BoxGeometry(295, 0.22, 16), asphaltMat);
    vistaExt.position.set(485, 0.14, -352);
    this.scene.add(hwy66Ext, vpBlvd, vistaExt);

    // Short arched causeway bridge connecting Vice Point North (z=-272) directly to Palma Keys North (z=-248) at x=565!
    const linkBridge = new THREE.Mesh(new THREE.BoxGeometry(18, 0.42, 32), asphaltMat);
    linkBridge.position.set(565, 0.34, -260);
    this.scene.add(linkBridge);
    for (const rx of [556.5, 573.5]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.0, 30), new THREE.MeshStandardMaterial({ color: 0xf8fafc }));
      rail.position.set(rx, 0.9, -260);
      const glow = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 30), tealNeon);
      glow.position.set(rx, 1.45, -260);
      this.scene.add(rail, glow);
    }

    // 3. VICE POINT PLAZA MEGA-MALL (North Point Mall tribute!) at (454, -456)
    this.addBuilding(454, -456, 84, 52, 18, 'deco', 0xe0f2fe, 'mall', 0x2dd4bf, { stepped: true });
    // Translucent glass skylight atrium arch on top of the mall
    const atrium = new THREE.Mesh(
      new THREE.CylinderGeometry(16, 16, 62, 14, 1, false, 0, Math.PI),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.35,
        roughness: 0.12,
        metalness: 0.8,
        transparent: true,
        opacity: 0.78,
      })
    );
    atrium.rotation.z = Math.PI / 2;
    atrium.position.set(454, 18.2, -456);
    this.scene.add(atrium);
    this.addSignBoard(454, 14.5, -429.2, 34, 4.8, 0, 'ВАЙС-ПОЙНТ ПЛАЗА', 'МЕГА-МОЛЛ • БУТИКИ И КИНО', '#134e4a', '#2dd4bf', '#ff2a6d');

    // 4. ICONIC ART-DECO OCEAN VIEW PALACE HOTEL at (602, -455) facing the Boulevard & Ocean!
    this.addBuilding(602, -455, 28, 46, 28, 'deco', 0xfce7f3, 'hotel', 0xff2a6d, { balconies: true, stepped: true });
    this.addSignBoard(587.4, 18.0, -455, 24, 4.4, -Math.PI / 2, 'ОУШЕН-ВЬЮ ПАЛАС', 'КУРОРТНЫЙ ОТЕЛЬ 1986', '#3b0764', '#ff2a6d', '#2dd4bf');

    // Additional pastel Miami Art-Deco Resort Towers along Vice Point Blvd!
    this.addBuilding(602, -390, 24, 24, 22, 'deco', 0xd1fae5, 'resort', 0x2dd4bf, { balconies: true });
    this.addBuilding(602, -512, 26, 26, 24, 'deco', 0xfef3c7, 'resort', 0xfacc15, { balconies: true });
    this.addBuilding(518, -504, 28, 22, 16, 'modern', 0xf8fafc, 'resort', 0x38bdf8, { balconies: true });
    this.addBuilding(380, -482, 26, 26, 15, 'mediterranean', 0xfed7aa, 'resort', 0xf97316, { pitchedRoof: true });

    // 5. NEON SUNSET DRIVE-IN CINEMA at (448, -310) with Giant Grounded Steel Retro Screen!
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.7 });
    for (const sx of [428, 448, 468]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(1.4, 24, 1.4), steelMat);
      leg.position.set(sx, 12, -292);
      const brace = new THREE.Mesh(new THREE.BoxGeometry(1.0, 14, 1.0), steelMat);
      brace.position.set(sx, 6.5, -287);
      brace.rotation.x = 0.52;
      this.scene.add(leg, brace);
    }
    const screenFrame = new THREE.Mesh(new THREE.BoxGeometry(46, 18, 1.2), steelMat);
    screenFrame.position.set(448, 16.5, -292);
    const screenGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(43, 15.5),
      new THREE.MeshBasicMaterial({ map: this.textures.billboards[0] })
    );
    screenGlow.position.set(448, 16.5, -292.7);
    screenGlow.rotation.y = Math.PI;
    const screenTrim = new THREE.Mesh(new THREE.BoxGeometry(46.5, 0.4, 1.4), pinkNeon);
    screenTrim.position.set(448, 25.6, -292);
    this.scene.add(screenFrame, screenGlow, screenTrim);
    this.colliders.push({ minX: 424, maxX: 472, minZ: -295, maxZ: -285, height: 26 });

    // Drive-in paved viewing lot
    const driveLot = new THREE.Mesh(new THREE.BoxGeometry(68, 0.2, 46), asphaltMat);
    driveLot.position.set(448, 0.12, -322);
    this.scene.add(driveLot);

    // Lifeguard tower & lush palms along North Riviera Beach
    this.buildLifeguardTower(644, -445);
    for (let pz = -530; pz <= -290; pz += 32) {
      this.addPalmTree(551, pz);
      this.addPalmTree(579, pz);
      this.addPalmTree(634, pz);
    }
  }

  /**
   * VICE CITY EXPANSION #4: КИНОСТУДИЯ «ВЕРА ИНТЕРГЛОБАЛ» (Northwest Movie Lot: Soundstages 1-3 & Water Tower!)
   */
  private buildVeraStudiosDistrict(): void {
    const concreteMat = new THREE.MeshStandardMaterial({ map: this.textures.concrete, roughness: 0.88 });
    const asphaltMat = new THREE.MeshStandardMaterial({
      color: 0x262c38,
      bumpMap: this.textures.surfaceBump,
      bumpScale: 0.04,
      roughness: 0.85,
      metalness: 0.08,
    });
    this.wetRoadMats.push(asphaltMat);
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.72 });

    // 1. Studio Lot Concrete Slab (x: -668..-438, z: -610..-470)
    const lot = new THREE.Mesh(new THREE.BoxGeometry(230, 0.4, 140), concreteMat);
    lot.position.set(-553, -0.05, -540);
    lot.receiveShadow = true;
    this.scene.add(lot);

    // 2. Highway-66 West Extension (z=-545) + South Link to Canyon Speedway (x=-575)
    const hwy66W = new THREE.Mesh(new THREE.BoxGeometry(220, 0.22, 18), asphaltMat);
    hwy66W.position.set(-542, 0.14, -545);
    const canyonLink = new THREE.Mesh(new THREE.BoxGeometry(16, 0.22, 130), asphaltMat);
    canyonLink.position.set(-575, 0.148, -490);
    this.scene.add(hwy66W, canyonLink);

    // 3. Three Huge Film Soundstages (ПАВИЛЬОН 1, 2, 3) with Grounded Wall Signs!
    this.addBuilding(-624, -580, 38, 28, 15, 'industrial', 0xe2e8f0, 'studio', 0xe879f9);
    this.addSignBoard(-624, 11.5, -565.4, 22, 3.6, 0, 'ПАВИЛЬОН 1', 'VERA INTERGLOBAL STUDIOS', '#2e1065', '#e879f9', '#facc15');

    this.addBuilding(-566, -580, 38, 28, 15, 'industrial', 0xe2e8f0, 'studio', 0x38bdf8);
    this.addSignBoard(-566, 11.5, -565.4, 22, 3.6, 0, 'ПАВИЛЬОН 2', 'СЪЁМКИ «ВАЙС 1986»', '#0f172a', '#38bdf8', '#f472b6');

    this.addBuilding(-508, -580, 38, 28, 15, 'industrial', 0xe2e8f0, 'studio', 0xfacc15);
    this.addSignBoard(-508, 11.5, -565.4, 22, 3.6, 0, 'ПАВИЛЬОН 3', 'СПЕЦЭФФЕКТЫ И ТРЮКИ', '#1e1b4b', '#facc15', '#38bdf8');

    // 4. Iconic Studio Water Tower on 4 Grounded Steel Legs at (-462, -506)!
    const wtx = -462;
    const wtz = -506;
    for (const [lx, lz] of [[-2.6, -2.6], [2.6, -2.6], [-2.6, 2.6], [2.6, 2.6]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 18, 6), steelMat);
      leg.position.set(wtx + lx, 9, wtz + lz);
      this.scene.add(leg);
    }
    const tank = new THREE.Mesh(
      new THREE.CylinderGeometry(4.6, 4.6, 7.2, 16),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45, metalness: 0.25 })
    );
    tank.position.set(wtx, 21, wtz);
    const tankRoof = new THREE.Mesh(
      new THREE.ConeGeometry(4.9, 3.2, 16),
      new THREE.MeshStandardMaterial({ color: 0xe879f9, roughness: 0.4 })
    );
    tankRoof.position.set(wtx, 26.2, wtz);
    const tankBand = new THREE.Mesh(
      new THREE.TorusGeometry(4.65, 0.22, 8, 24),
      this.getNeonTrimMaterial(0xe879f9)
    );
    tankBand.rotation.x = Math.PI / 2;
    tankBand.position.set(wtx, 21, wtz);
    this.scene.add(tank, tankRoof, tankBand);
    this.colliders.push({ minX: wtx - 3.8, maxX: wtx + 3.8, minZ: wtz - 3.8, maxZ: wtz + 3.8, height: 28 });

    // Studio Star Trailers & Outdoor Movie Set Backlot South of Highway-66
    this.addBuilding(-516, -504, 24, 16, 9, 'deco', 0xfce7f3, 'studio', 0xf472b6);
    for (let i = 0; i < 3; i++) {
      const tr = new THREE.Mesh(
        new THREE.BoxGeometry(11, 3.2, 3.4),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.45 })
      );
      tr.position.set(-625 + i * 16, 1.9, -504);
      this.scene.add(tr);
      this.colliders.push({
        minX: -625 + i * 16 - 5.6,
        maxX: -625 + i * 16 + 5.6,
        minZ: -506,
        maxZ: -502,
        height: 3.6,
      });
    }
    for (let px = -645; px <= -455; px += 32) {
      this.addPalmTree(px, -530);
    }
  }

  /**
   * GTA-VI EXPANSION DISTRICT 1: НЕОН-ЧАЙНАТАУН (Crimson Paifang Arch, Lantern Canopies & Viki's Hacker Loft)
   */
  private buildNeonChinatownLandmarks(): void {
    const redMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.42, metalness: 0.28 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3, metalness: 0.72 });
    const lanternMat = this.getNeonTrimMaterial(0xf43f5e);
    const goldNeon = this.getNeonTrimMaterial(0xfacc15);

    // Ceremonial Paifang Gate spanning the Chinatown avenue north of the z=-175 intersection!
    const gx = LANDMARKS.chinatownArch.x;
    const gz = LANDMARKS.chinatownArch.z - 19;
    for (const sx of [-9.5, 9.5]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.8, 12.5, 10), redMat);
      col.position.set(gx + sx, 6.25, gz);
      const base = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.8, 2.1), goldMat);
      base.position.set(gx + sx, 0.9, gz);
      this.scene.add(col, base);
      this.colliders.push({
        minX: gx + sx - 1.1,
        maxX: gx + sx + 1.1,
        minZ: gz - 1.1,
        maxZ: gz + 1.1,
        height: 12.5,
      });
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(22.5, 1.5, 2.0), redMat);
    lintel.position.set(gx, 11.4, gz);
    const eave = new THREE.Mesh(new THREE.BoxGeometry(24.8, 1.2, 3.6), redMat);
    eave.position.set(gx, 12.8, gz);
    const neonStrip = new THREE.Mesh(new THREE.BoxGeometry(20.5, 0.45, 2.2), goldNeon);
    neonStrip.position.set(gx, 10.6, gz);
    this.scene.add(lintel, eave, neonStrip);
    this.addSignBoard(
      gx,
      10.9,
      gz + 1.15,
      11.5,
      2.3,
      0,
      'НЕОН-ЧАЙНАТАУН',
      'КИБЕР-КВАРТАЛ • НОЧНОЙ РЫНОК',
      '#450a0a',
      '#facc15',
      '#f43f5e'
    );

    // Suspended glowing crimson lantern garlands over the street!
    for (let i = -3; i <= 3; i++) {
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.65, 8, 8), lanternMat);
      l.scale.set(1, 1.25, 1);
      l.position.set(gx + i * 2.8, 9.3 - Math.abs(i) * 0.12, gz - 14);
      const l2 = l.clone();
      l2.position.z = gz + 14;
      this.scene.add(l, l2);
    }

    // Viki's Cyber Hideout marker roof dish at (-210, -210)
    const vx = LANDMARKS.vikiHideout.x;
    const vz = LANDMARKS.vikiHideout.z;
    const dishMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.72, roughness: 0.28 });
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.4, 4.2, 8), dishMat);
    hub.position.set(vx, 2.1, vz - 6);
    this.addSignBoard(vx, 5.2, vz - 6, 7.6, 2.0, 0, 'ШТАБ ВИКИ', 'СЕТЬ «НЕОН» • ЧАЙНАТАУН', '#0b1120', '#05d9e8', '#f43f5e');
    this.scene.add(hub);
  }

  /**
   * GTA-VI EXPANSION DISTRICT 2: БЭЙСАЙД-МАРИНА (Yacht Promenade, Cantilever Club & Turquoise Pier — 100% Over Water!)
   */
  private buildBaysideMarinaDistrict(): void {
    const deckMat = new THREE.MeshStandardMaterial({ color: 0x7c5c3b, roughness: 0.78 });
    const pilingMat = new THREE.MeshStandardMaterial({ color: 0x452b18, roughness: 0.9 });
    const cyanNeon = this.getNeonTrimMaterial(0x06b6d4);

    // Wide waterfront boardwalk pier extending cleanly from boardwalk curb (x=271) into open Bayside water (x=343, z=197)!
    const promenade = new THREE.Mesh(new THREE.BoxGeometry(72, 0.55, 18), deckMat);
    promenade.position.set(307, 0.38, 197);
    promenade.receiveShadow = true;
    this.scene.add(promenade);

    // Smooth entry ramp from waterfront curb onto wooden promenade
    const entryRamp = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.25, 18), deckMat);
    entryRamp.position.set(270, 0.2, 197);
    entryRamp.rotation.z = 0.08;
    this.scene.add(entryRamp);

    // Secondary floating finger pier + connecting bridge in deep Bayside bay water!
    const fingerBridge = new THREE.Mesh(new THREE.BoxGeometry(10, 0.48, 12), deckMat);
    fingerBridge.position.set(315, 0.35, 211);
    const fingerPier = new THREE.Mesh(new THREE.BoxGeometry(64, 0.48, 8.0), deckMat);
    fingerPier.position.set(337, 0.34, 220);
    fingerPier.receiveShadow = true;
    this.scene.add(fingerBridge, fingerPier);

    // Wooden pilings beneath the marina piers into the ocean
    for (let px = 278; px <= 340; px += 15) {
      for (const pz of [189, 205]) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 3.4, 6), pilingMat);
        p.position.set(px, -0.85, pz);
        this.scene.add(p);
      }
    }
    for (let px = 310; px <= 366; px += 14) {
      for (const pz of [217, 223]) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 3.2, 6), pilingMat);
        p.position.set(px, -0.85, pz);
        this.scene.add(p);
      }
    }

    // Cantilever Glass Bayside Yacht Club cleanly on the waterfront strip (x: 255..271, z: 204..224 — zero road overlap!)
    this.addBuilding(263, 214, 16, 20, 17, 'modern', 0xf0fdfa, undefined, 0x06b6d4, {
      archShape: 'cantilever',
    });
    // Mounted flush on the Yacht Club's ocean-facing & street-facing facade (never floating above roof!)
    this.addSignBoard(
      271.3,
      13.6,
      214,
      14,
      2.6,
      Math.PI / 2,
      'БЭЙСАЙД-МАРИНА',
      'ЯХТ-КЛУБ • ЛАУНЖ • ПРИЧАЛ',
      '#083344',
      '#22d3ee',
      '#facc15'
    );
    this.addSignBoard(
      254.7,
      13.6,
      214,
      14,
      2.6,
      -Math.PI / 2,
      'БЭЙСАЙД-МАРИНА',
      'ЯХТ-КЛУБ • ЛАУНЖ • ПРИЧАЛ',
      '#083344',
      '#22d3ee',
      '#facc15'
    );

    // Turquoise glowing pier bollards along the wooden promenade & palm trees strictly on dry boardwalk!
    for (let bx = 278; bx <= 338; bx += 15) {
      const postN = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 2.2, 8), cyanNeon);
      postN.position.set(bx, 1.5, 188.8);
      const postS = postN.clone();
      postS.position.z = 205.2;
      this.scene.add(postN, postS);
    }
    for (const pz of [164, 184, 232, 250]) {
      this.addPalmTree(270, pz);
    }

    // Moored luxury yachts bobbing 100% in deep Bayside Marina bay water (south of beach sand z=156!)
    this.buildYacht(314, 174, Math.PI * 0.5, 0xf8fafc, 0x06b6d4, 0.4);
    this.buildYacht(358, 197, Math.PI * 0.05, 0x1e293b, 0xf59e0b, 1.9);
    this.buildYacht(336, 236, Math.PI * 0.5, 0xf8fafc, 0x38bdf8, 3.4);
  }

  /**
   * GTA-VI EXPANSION DISTRICT 3: ВИСТА-ХАЙТС (Hillside Millionaire Villas, Infinity Pools & Panoramic Lookout!)
   */
  private buildVistaHeightsDistrict(): void {
    const roadMat = new THREE.MeshStandardMaterial({ map: this.textures.roadEW, roughness: 0.84, metalness: 0.08 });
    this.wetRoadMats.push(roadMat);
    const terraceMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.72 });
    const poolMat = new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x0891b2,
      emissiveIntensity: 0.6,
      roughness: 0.12,
      metalness: 0.45,
    });
    const purpleNeon = this.getNeonTrimMaterial(0xa855f7);

    // Scenic North Vista Boulevard linking Downtown North to Vista Heights!
    const mainRoad = new THREE.Mesh(new THREE.PlaneGeometry(240, 14), roadMat);
    mainRoad.rotation.x = -Math.PI / 2;
    mainRoad.position.set(225, 0.04, -345);
    const connector = new THREE.Mesh(new THREE.PlaneGeometry(14, 115), roadMat);
    connector.rotation.x = -Math.PI / 2;
    connector.position.set(175, 0.04, -295);
    this.scene.add(mainRoad, connector);

    // Panoramic Vista Lookout Observatory Deck (x = 220, z = -360)
    const lx = LANDMARKS.vistaLookout.x;
    const lz = LANDMARKS.vistaLookout.z;
    const plaza = new THREE.Mesh(new THREE.CylinderGeometry(16, 17, 0.65, 24), terraceMat);
    plaza.position.set(lx, 0.32, lz);
    const haloRing = new THREE.Mesh(new THREE.TorusGeometry(15.6, 0.35, 8, 28), purpleNeon);
    haloRing.rotation.x = Math.PI / 2;
    haloRing.position.set(lx, 0.75, lz);
    this.scene.add(plaza, haloRing);
    // Grounded Twin Support Columns for the Vista Heights Lookout Sign!
    const vistaPostMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.65 });
    for (const vxOff of [-4.6, 4.6]) {
      const vPost = new THREE.Mesh(new THREE.BoxGeometry(0.45, 5.4, 0.45), vistaPostMat);
      vPost.position.set(lx + vxOff, 2.9, lz - 15.1);
      this.scene.add(vPost);
    }
    this.addSignBoard(
      lx,
      5.2,
      lz - 15,
      11.5,
      2.3,
      0,
      'ВИСТА-ХАЙТС',
      'ОБЗОРНАЯ ПЛОЩАДКА • ВИЛЛЫ',
      '#1e1b4b',
      '#e9d5ff',
      '#a855f7'
    );

    // Luxury Cantilever & L-Wing Millionaire Villas + Glowing Infinity Pools!
    const villas: [number, number, number, number, number, 'cantilever' | 'l_wing'][] = [
      [148, -395, 26, 20, 13, 'cantilever'],
      [265, -395, 32, 22, 16, 'l_wing'], // Krass Financier Villa (M11 target!)
      [325, -335, 24, 22, 14, 'cantilever'],
      [148, -329, 22, 18, 12, 'l_wing'],
    ];
    for (const [vx, vz, vw, vd, vh, shape] of villas) {
      this.addBuilding(vx, vz, vw, vd, vh, 'modern', 0xf8fafc, undefined, 0xa855f7, { archShape: shape });
      const pool = new THREE.Mesh(new THREE.BoxGeometry(11, 0.35, 5.5), poolMat);
      pool.position.set(vx, 0.25, vz + vd * 0.5 + 5.5);
      this.scene.add(pool);
      this.addPalmTree(vx - vw * 0.52, vz + vd * 0.45);
      this.addPalmTree(vx + vw * 0.52, vz + vd * 0.45);
    }
  }

  /**
   * GTA-VI EXPANSION DISTRICT 4: КАНЬОН-СПИДВЕЙ И СКЛАД-13 (Race Oval, Stunt Ramps, Floodlights & Danny's Bunker!)
   */
  private buildCanyonSpeedwayDistrict(): void {
    const cx = LANDMARKS.canyonSpeedway.x;
    const cz = LANDMARKS.canyonSpeedway.z;
    const dirtMat = new THREE.MeshStandardMaterial({ color: 0x78553a, roughness: 0.92 });
    const trackMat = new THREE.MeshStandardMaterial({ map: this.textures.roadEW, roughness: 0.82, metalness: 0.08 });
    this.wetRoadMats.push(trackMat);
    const goldNeon = this.getNeonTrimMaterial(0xfacc15);

    // Canyon Speedway dusty infield + paved racing ring!
    const infield = new THREE.Mesh(new THREE.CircleGeometry(72, 28), dirtMat);
    infield.rotation.x = -Math.PI / 2;
    infield.position.set(cx, 0.025, cz);
    const ovalTrack = new THREE.Mesh(new THREE.RingGeometry(46, 68, 32), trackMat);
    ovalTrack.rotation.x = -Math.PI / 2;
    ovalTrack.position.set(cx, 0.045, cz);
    this.scene.add(infield, ovalTrack);

    // Connector road south to Steel-City & Airport SVX!
    const accessRoad = new THREE.Mesh(new THREE.PlaneGeometry(14, 120), trackMat);
    accessRoad.rotation.x = -Math.PI / 2;
    accessRoad.position.set(cx + 35, 0.04, cz + 78);
    this.scene.add(accessRoad);

    // Grandstand + Giant Speedway Arch Sign!
    const standMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.72, metalness: 0.35 });
    const stand = new THREE.Mesh(new THREE.BoxGeometry(44, 9.5, 11), standMat);
    stand.position.set(cx, 4.75, cz - 78);
    this.scene.add(stand);
    this.colliders.push({
      minX: cx - 22,
      maxX: cx + 22,
      minZ: cz - 83.5,
      maxZ: cz - 72.5,
      height: 9.5,
    });
    // Steel rooftop stanchions anchoring the Canyon Speedway sign cleanly onto the grandstand!
    for (const sx of [-5.8, 5.8]) {
      const stanchion = new THREE.Mesh(new THREE.BoxGeometry(0.6, 3.2, 0.6), standMat);
      stanchion.position.set(cx + sx, 10.6, cz - 73.1);
      this.scene.add(stanchion);
    }
    this.addSignBoard(
      cx,
      12.0,
      cz - 73,
      15,
      2.8,
      0,
      'КАНЬОН-СПИДВЕЙ',
      'ТРЕК • ТРАМПЛИНЫ • СКЛАД-13',
      '#1c1917',
      '#facc15',
      '#ef4444'
    );

    // Sawtooth Warehouse «Склад-13» & Danny's Bunker!
    this.addBuilding(cx - 58, cz + 48, 28, 22, 12, 'industrial', 0xd6d3d1, undefined, 0xf97316, {
      archShape: 'sawtooth',
    });
    const bx = LANDMARKS.dannyBunker.x;
    const bz = LANDMARKS.dannyBunker.z;
    this.addBuilding(bx, bz, 20, 16, 9, 'industrial', 0xcbd5e1, undefined, 0xfacc15, { archShape: 'l_wing' });
    this.addSignBoard(
      bx,
      7.4,
      bz + 8.2,
      9.5,
      2.1,
      0,
      'БУНКЕР ДЭННИ',
      'СКЛАД-13 • ЗАЩИЩЁННАЯ БАЗА',
      '#0f172a',
      '#facc15',
      '#38bdf8'
    );

    // Stunt Launch Ramp right on the Speedway straight!
    const rampMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45, metalness: 0.35 });
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(9.5, 2.2, 14), rampMat);
    ramp.position.set(cx, 1.0, cz + 56);
    ramp.rotation.x = -0.22;
    ramp.userData.noGroundSurface = true;
    const rampLight = new THREE.Mesh(new THREE.BoxGeometry(9.8, 0.35, 0.45), goldNeon);
    rampLight.position.set(cx, 2.35, cz + 49);
    rampLight.userData.noGroundSurface = true;
    this.scene.add(ramp, rampLight);
    this.stuntRamps.push({
      x: cx,
      z: cz + 56,
      halfW: 5.0,
      halfL: 7.2,
      height: 3.05,
      baseY: 0.52,
      dirX: 0,
      dirZ: -1,
    });
  }

  /**
   * GTA-VI WEATHER-REACTIVE RAIN PUDDLES: Shimmering reflective street pools that emerge in Rain & Storm!
   */
  private buildRainPuddles(): void {
    this.wetPuddleMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0c4a6e,
      emissiveIntensity: 0.35,
      roughness: 0.04,
      metalness: 0.92,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const group = new THREE.Group();
    const puddleGeo = new THREE.CircleGeometry(1, 14);
    puddleGeo.rotateX(-Math.PI / 2);

    let seed = 91823;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    // Scatter glossy street puddles along intersections & main boulevards
    for (const rx of ROAD_COORDS) {
      for (const rz of ROAD_COORDS) {
        if (rand() < 0.32) continue;
        const m = new THREE.Mesh(puddleGeo, this.wetPuddleMat);
        const sx = 2.6 + rand() * 3.4;
        const sz = 2.2 + rand() * 3.2;
        m.scale.set(sx, 1, sz);
        m.position.set(rx + (rand() - 0.5) * 9, 0.048, rz + (rand() - 0.5) * 9);
        group.add(m);
      }
    }
    group.visible = false;
    this.wetPuddlesGroup = group;
    this.scene.add(group);
  }

  /**
   * NEW DISTRICT 1: ПРОМЗОНА «СТАЛЬ-СИТИ» (West Industrial, Oil Refinery & Freight Rail Yard)
   * x: -662..-488, z: -255..310 — seamlessly linked to Airport SVX, Vera-Ring & Serra-Alta!
   */
  private buildSteelCityDistrict(): void {
    const asphaltMat = new THREE.MeshStandardMaterial({ map: this.textures.roadNS, roughness: 0.88 });
    const asphaltEWMat = new THREE.MeshStandardMaterial({ map: this.textures.roadEW, roughness: 0.88 });
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0x333c4a, roughness: 0.92 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.42, metalness: 0.68 });
    const rustMat = new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.72, metalness: 0.35 });
    const hazardMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5, metalness: 0.3 });

    // Concrete industrial deck spanning Steel City
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(176, 560), concreteMat);
    apron.rotation.x = -Math.PI / 2;
    apron.position.set(-576, 0.015, 22);
    apron.receiveShadow = true;
    this.scene.add(apron);

    // Main Industrial Boulevard N-S at x = -565 & 3 E-W connectors into Airport & Vera-Ring
    const mainBlvd = new THREE.Mesh(new THREE.PlaneGeometry(18, 555), asphaltMat);
    mainBlvd.rotation.x = -Math.PI / 2;
    mainBlvd.position.set(-565, 0.052, 24);
    mainBlvd.receiveShadow = true;
    this.scene.add(mainBlvd);

    for (const cz of [-175, 165, 248]) {
      const conn = new THREE.Mesh(new THREE.PlaneGeometry(165, 16), asphaltEWMat);
      conn.rotation.x = -Math.PI / 2;
      conn.position.set(-512, 0.036, cz);
      conn.receiveShadow = true;
      this.scene.add(conn);
    }

    // 1. Oil Refinery Complex (-618, -115): 4 Metallic Storage Silos + Pipe Bridge + Twin 38m Smokestacks!
    const siloPositions: [number, number][] = [
      [-618, -145],
      [-618, -112],
      [-646, -145],
      [-646, -112],
    ];
    const tankMat = new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.35, metalness: 0.65 });
    for (const [sx, sz] of siloPositions) {
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(10.5, 10.5, 14, 16), tankMat);
      tank.position.set(sx, 7, sz);
      tank.castShadow = true;
      tank.receiveShadow = true;
      const dome = new THREE.Mesh(new THREE.SphereGeometry(10.5, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.38), steelMat);
      dome.position.set(sx, 13.8, sz);
      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(10.7, 10.7, 1.4, 16), hazardMat);
      stripe.position.set(sx, 10.5, sz);
      this.scene.add(tank, dome, stripe);
      this.colliders.push({ minX: sx - 10.8, maxX: sx + 10.8, minZ: sz - 10.8, maxZ: sz + 10.8, height: 18, tag: 'refinery' });
      this.footprints.push({ x: sx, z: sz, w: 21, d: 21, color: '#64748b' });
    }

    // Overhead steel pipe bridge spanning across the refinery & boulevard
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 76, 10), steelMat);
    pipe.rotation.z = Math.PI / 2;
    pipe.position.set(-600, 12.5, -128);
    this.scene.add(pipe);

    // Twin 38m Refinery Smokestacks with red/white warning bands & glowing aviation beacons!
    for (const sz of [-66, -42]) {
      const sx = -626;
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 4.4, 38, 12), steelMat);
      stack.position.set(sx, 19, sz);
      stack.castShadow = true;
      const redBand = new THREE.Mesh(
        new THREE.CylinderGeometry(3.0, 3.3, 4.5, 12),
        new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 })
      );
      redBand.position.set(sx, 31, sz);
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.75, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff2a6d }));
      beacon.position.set(sx, 38.8, sz);
      this.scene.add(stack, redBand, beacon);
      this.colliders.push({ minX: sx - 4.5, maxX: sx + 4.5, minZ: sz - 4.5, maxZ: sz + 4.5, height: 39, tag: 'smokestack' });
      this.footprints.push({ x: sx, z: sz, w: 9, d: 9, color: '#94a3b8' });
    }

    // Refinery Foundry Hall & Logistics Depot
    this.addBuilding(-520, -95, 34, 48, 14, 'industrial', 0xcbd5e1, 'refinery', 0xf97316);
    this.addBuilding(-520, 22, 34, 42, 13, 'industrial', 0x94a3b8, 'refinery', 0xf59e0b);
    this.addSignBoard(-502.6, 11.5, -95, 22, 4.2, Math.PI / 2, 'СТАЛЬ-СИТИ', 'НЕФТЕПЕРЕРАБОТКА И ДЕПО', '#1c1917', '#fdba74', '#f97316');

    // 2. Interactive «Сталь-Моторс» Industrial Tuning Garage (-535, 132)
    this.addBuilding(-515, 122, 28, 22, 10.5, 'industrial', 0x334155, 'garage', 0xf97316);
    this.addSignBoard(-529.4, 9.2, 122, 16, 3.2, -Math.PI / 2, 'СТАЛЬ-МОТОРС', 'ТЮНИНГ • ПОКРАСКА • СЕРВИС', '#1e293b', '#facc15', '#f97316');

    // 3. Freight Rail Yard (-622, 25..195): Steel Tracks + Detailed 3D Diesel Locomotive + 3 Boxcars + Gantry Crane!
    const railMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.3 });
    for (const rx of [-624.2, -621.8, -608.2, -605.8]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 210), railMat);
      rail.position.set(rx, 0.09, 110);
      this.scene.add(rail);
    }
    // Diesel Locomotive at (-623, 52)
    const locoG = new THREE.Group();
    locoG.position.set(-623, 0.16, 52);
    const locoBody = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.6, 16), hazardMat);
    locoBody.position.y = 2.4;
    locoBody.castShadow = true;
    const locoCab = new THREE.Mesh(new THREE.BoxGeometry(3.5, 1.4, 4.8), rustMat);
    locoCab.position.set(0, 4.5, 4.5);
    const locoWin = new THREE.Mesh(new THREE.BoxGeometry(3.56, 0.9, 1.8), new THREE.MeshStandardMaterial({ color: 0x0ea5e9, metalness: 0.9, roughness: 0.15 }));
    locoWin.position.set(0, 4.5, 6.2);
    const locoChassis = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.9, 17.2), steelMat);
    locoChassis.position.y = 0.65;
    locoG.add(locoBody, locoCab, locoWin, locoChassis);
    this.scene.add(locoG);
    this.colliders.push({ minX: -625.1, maxX: -620.9, minZ: 43, maxZ: 61, height: 5.5, tag: 'train' });
    this.footprints.push({ x: -623, z: 52, w: 4, d: 17, color: '#f59e0b' });

    // 3 Freight Boxcars coupled behind the locomotive
    const carColors = [0xb91c1c, 0x1d4ed8, 0x15803d];
    carColors.forEach((col, idx) => {
      const bz = 74 + idx * 19;
      const box = new THREE.Mesh(new THREE.BoxGeometry(3.3, 3.8, 15.5), new THREE.MeshStandardMaterial({ color: col, roughness: 0.68 }));
      box.position.set(-623, 2.5, bz);
      box.castShadow = true;
      this.scene.add(box);
      this.colliders.push({ minX: -624.9, maxX: -621.1, minZ: bz - 8, maxZ: bz + 8, height: 4.5, tag: 'train' });
      this.footprints.push({ x: -623, z: bz, w: 4, d: 16, color: '#64748b' });
    });

    // Towering Yellow Rail Gantry Crane spanning the yard at (-615, 118)
    for (const lx of [-632, -598]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(1.4, 18, 2.2), hazardMat);
      leg.position.set(lx, 9, 118);
      this.scene.add(leg);
      this.colliders.push({ minX: lx - 1, maxX: lx + 1, minZ: 116.8, maxZ: 119.2, height: 18, tag: 'crane' });
    }
    const gantryBeam = new THREE.Mesh(new THREE.BoxGeometry(38, 2.2, 2.6), hazardMat);
    gantryBeam.position.set(-615, 18.4, 118);
    this.scene.add(gantryBeam);

    // Industrial Stunt Ramp #5 launching northbound on Steel City Boulevard!
    this.addStuntRamp(-565, 224, 10, 15, 4.2, 0, -1);
  }

  /**
   * NEW DISTRICT 2: МОСТ ЗОЛОТОЙ ЗАРИ + КУРОРТНЫЙ ОСТРОВ «ПАЛЬМА-КИС»
   * Cable-Stayed Golden Suspension Bridge (x: 274..468, z = -140) -> Luxury Island (x: 465..668, z: -252..78)!
   */
  private buildPalmaKeysAndGoldenBridge(): void {
    const asphaltEWMat = new THREE.MeshStandardMaterial({ map: this.textures.roadEW, roughness: 0.84 });
    const asphaltNSMat = new THREE.MeshStandardMaterial({ map: this.textures.roadNS, roughness: 0.84 });
    const towerRedMat = new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.42, metalness: 0.48 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.28, metalness: 0.8 });
    const cableMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45, metalness: 0.6 });

    // === 1. МОСТ ЗОЛОТОЙ ЗАРИ (DRIVEABLE 4-LANE CABLE-STAYED SUSPENSION BRIDGE, x: 252..475, z = -140) ===
    const bridgeDeck = new THREE.Mesh(new THREE.BoxGeometry(223, 0.72, 20), asphaltEWMat);
    bridgeDeck.position.set(363.5, 0.04, -140);
    bridgeDeck.receiveShadow = true;
    this.scene.add(bridgeDeck);

    // Concrete bridge piers supporting the span cleanly above beach sand & ocean water
    const bridgePierMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.75 });
    for (const bpx of [295, 338, 375, 412, 450]) {
      for (const bpz of [-147.5, -132.5]) {
        const bp = new THREE.Mesh(new THREE.BoxGeometry(3.2, 4.0, 2.6), bridgePierMat);
        bp.position.set(bpx, -1.8, bpz);
        this.scene.add(bp);
      }
    }

    // Bridge side guardrails strictly over the ocean water span (x: 346..462) so Sol-Beach sand is 100% open!
    for (const rz of [-150.2, -129.8]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(118, 1.35, 0.85), railMat);
      curb.position.set(404, 0.9, rz);
      this.scene.add(curb);
      this.colliders.push({ minX: 346, maxX: 462, minZ: rz - 0.5, maxZ: rz + 0.5, height: 2.2, tag: 'bridge_rail' });
    }

    // Two Iconic 42m Golden-Gate / Cable-Stayed Towers at x = 338 & x = 412 with fanned diagonal cables!
    for (const tx of [338, 412]) {
      for (const tz of [-151.2, -128.8]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(3.2, 42, 3.2), towerRedMat);
        leg.position.set(tx, 19.5, tz);
        leg.castShadow = true;
        const spire = new THREE.Mesh(new THREE.SphereGeometry(0.95, 8, 8), new THREE.MeshBasicMaterial({ color: 0xfbbf24 }));
        spire.position.set(tx, 41.2, tz);
        this.scene.add(leg, spire);
      }
      // Upper & mid tower cross-braces
      const crossTop = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.8, 25.5), towerRedMat);
      crossTop.position.set(tx, 36.5, -140);
      const crossMid = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.2, 25.5), goldMat);
      crossMid.position.set(tx, 21, -140);
      this.scene.add(crossTop, crossMid);

      // Fanned diagonal steel suspension cables from tower peak down to deck
      for (const side of [-1, 1]) {
        for (let k = 1; k <= 4; k++) {
          const spanX = side * (k * 12.5);
          const dy = 36 - k * 2.2;
          const len = Math.hypot(spanX, dy);
          for (const tz of [-150.4, -129.6]) {
            const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, len, 5), cableMat);
            cable.position.set(tx + spanX * 0.5, 1.0 + dy * 0.5, tz);
            cable.rotation.z = Math.atan2(spanX, dy);
            this.scene.add(cable);
          }
        }
      }
    }

    // === 2. ОСТРОВ «ПАЛЬМА-КИС» (LUXURY RESORT ISLAND, x: 465..668, z: -252..78) ===
    const sandMat = new THREE.MeshStandardMaterial({ map: this.textures.sand, roughness: 0.92 });
    const islandBeach = new THREE.Mesh(new THREE.BoxGeometry(212, 1.4, 336), sandMat);
    islandBeach.position.set(568, -0.66, -86);
    islandBeach.receiveShadow = true;
    this.scene.add(islandBeach);

    const grassMat = new THREE.MeshStandardMaterial({ map: this.textures.grass, roughness: 0.9 });
    const islandGreen = new THREE.Mesh(
      tileHorizontalUV(new THREE.BoxGeometry(182, 0.2, 298), 182, 298, 18),
      grassMat
    );
    islandGreen.position.set(566, 0.0, -86);
    islandGreen.receiveShadow = true;
    this.scene.add(islandGreen);

    // Resort Palma Boulevard Loop (N-S at x=505 & x=632, E-W at z=-215, z=-140 & z=25)
    for (const rx of [505, 632]) {
      const roadNS = new THREE.Mesh(new THREE.PlaneGeometry(16, 256), asphaltNSMat);
      roadNS.rotation.x = -Math.PI / 2;
      roadNS.position.set(rx, 0.135, -95);
      roadNS.receiveShadow = true;
      this.scene.add(roadNS);
    }
    for (const rz of [-215, -140, 25]) {
      const roadEW = new THREE.Mesh(new THREE.PlaneGeometry(142, 16), asphaltEWMat);
      roadEW.rotation.x = -Math.PI / 2;
      roadEW.position.set(568, 0.15, rz);
      roadEW.receiveShadow = true;
      this.scene.add(roadEW);
    }
    // Connector strip from Golden Bridge onto Palma Boulevard West
    const bridgeLanding = new THREE.Mesh(new THREE.PlaneGeometry(46, 18), asphaltEWMat);
    bridgeLanding.rotation.x = -Math.PI / 2;
    bridgeLanding.position.set(486, 0.165, -140);
    this.scene.add(bridgeLanding);

    // Central Palma Fountain Plaza (565, -105)
    const plazaPad = new THREE.Mesh(
      new THREE.CylinderGeometry(24, 25, 0.25, 24),
      new THREE.MeshStandardMaterial({ map: this.textures.sidewalk, roughness: 0.78 })
    );
    plazaPad.position.set(568, 0.14, -82);
    const fountainBasin = new THREE.Mesh(
      new THREE.CylinderGeometry(8.5, 9.5, 1.2, 18),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 })
    );
    fountainBasin.position.set(568, 0.72, -82);
    const fountainWater = new THREE.Mesh(
      new THREE.CylinderGeometry(7.6, 7.6, 0.9, 18),
      new THREE.MeshStandardMaterial({ color: 0x06b6d4, emissive: 0x0891b2, emissiveIntensity: 0.55, roughness: 0.12 })
    );
    fountainWater.position.set(568, 0.95, -82);
    const fountainSpire = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 2.2, 6.5, 12), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 }));
    fountainSpire.position.set(568, 3.4, -82);
    this.scene.add(plazaPad, fountainBasin, fountainWater, fountainSpire);
    this.colliders.push({ minX: 559.5, maxX: 576.5, minZ: -90.5, maxZ: -73.5, height: 6, tag: 'fountain' });

    // Гранд-Отель «Пальма-Кис» (Twin White Luxury Resort Towers + Grounded Lobby Podium — clear of East Ave x=632!)
    this.addBuilding(568, -196, 22, 22, 38, 'modern', 0xffffff, 'safehouse', 0x2dd4bf, { balconies: true, stepped: true });
    this.addBuilding(604, -196, 22, 22, 34, 'modern', 0xffffff, 'safehouse', 0x38bdf8, { balconies: true, stepped: true });
    // Luxury Grand Lobby Podium uniting both hotel towers (so the Grand Hotel sign is solidly mounted!)
    const lobbyPodium = new THREE.Mesh(
      new THREE.BoxGeometry(36, 13.2, 20),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35, metalness: 0.25 })
    );
    lobbyPodium.position.set(586, 6.6, -196);
    lobbyPodium.castShadow = true;
    lobbyPodium.receiveShadow = true;
    const lobbyGlass = new THREE.Mesh(
      new THREE.BoxGeometry(26, 7.2, 20.3),
      new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.14, metalness: 0.85 })
    );
    lobbyGlass.position.set(586, 4.2, -196);
    this.scene.add(lobbyPodium, lobbyGlass);
    this.colliders.push({ minX: 568, maxX: 604, minZ: -206, maxZ: -186, height: 13.2, tag: 'palma_lobby' });

    const skybridge = new THREE.Mesh(
      new THREE.BoxGeometry(20, 4.2, 9),
      new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.18, metalness: 0.82 })
    );
    skybridge.position.set(586, 24, -196);
    this.scene.add(skybridge);
    this.addSignBoard(586, 10.8, -185.7, 24, 4.0, 0, 'ГРАНД-ОТЕЛЬ ПАЛЬМА-КИС', 'ЛЮКСЫ • ПЛЯЖ • УБЕЖИЩЕ', '#0f172a', '#5eead4', '#2dd4bf');

    // Бутик «Пальма-Люкс» (entrance at 520, -38)
    this.addBuilding(534, -54, 24, 18, 12, 'deco', 0xfce7f3, 'shop', 0xf472b6, { awningColor: 0xf472b6 });
    this.addSignBoard(534, 9.5, -44.6, 16, 3.2, 0, 'БУТИК ПАЛЬМА-ЛЮКС', 'КУРОРТНАЯ МОДА', '#500724', '#fbcfe8', '#f472b6');

    // Oceanfront Luxury Condos & Resort Villas lining Palma Keys
    this.addBuilding(534, -186, 26, 22, 26, 'modern', 0xf8fafc, 'resort', 0x38bdf8, { balconies: true });
    this.addBuilding(602, -32, 26, 24, 22, 'deco', 0xffedd5, 'resort', 0xfbbf24, { balconies: true });
    this.addBuilding(534, -12, 22, 20, 14, 'mediterranean', 0xffffff, 'resort', undefined, { pitchedRoof: true });

    // Luxury Resort Pool Deck overlooking the eastern bay
    const pool = new THREE.Mesh(
      new THREE.BoxGeometry(22, 0.25, 14),
      new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 0.55, roughness: 0.12 })
    );
    pool.position.set(576, 0.2, -166);
    this.scene.add(pool);

    // Palm groves framing Palma Keys shores
    for (let pz = -235; pz <= 55; pz += 36) {
      this.addPalmTree(480, pz);
      this.addPalmTree(658, pz);
    }

    // Coastal Stunt Ramp #6 on Palma Keys South Promenade!
    this.addStuntRamp(575, 44, 10, 14, 4.2, -1, 0);
  }

  /**
   * NEW DISTRICT 3: ПРИГОРОД «САН-ВАЛЛИ» И ШОССЕ-66 (Far-North Suburbs, Diner, Gas Station & Ranch)
   * x: -440..360, z: -632..-460 — linked via 3 scenic passes north of Serra-Alta!
   */
  private buildSanValleySuburbs(): void {
    const asphaltEWMat = new THREE.MeshStandardMaterial({ map: this.textures.roadEW, roughness: 0.86 });
    const asphaltNSMat = new THREE.MeshStandardMaterial({ map: this.textures.roadNS, roughness: 0.86 });

    // Wide Suburban Highway-66 running E-W at z = -545 (x: -435..345) — passes cleanly through San Valley Tunnel!
    const hwy66 = new THREE.Mesh(new THREE.PlaneGeometry(785, 18), asphaltEWMat);
    hwy66.rotation.x = -Math.PI / 2;
    hwy66.position.set(-45, 0.06, -545);
    hwy66.receiveShadow = true;
    this.scene.add(hwy66);

    // 3 North-South mountain pass avenues linking Serra-Alta Highway (z=-305) -> Highway-66 (z=-545)
    for (const px of [-245, 35, 245]) {
      const pass = new THREE.Mesh(new THREE.PlaneGeometry(16, 250), asphaltNSMat);
      pass.rotation.x = -Math.PI / 2;
      pass.position.set(px, 0.044, -425);
      pass.receiveShadow = true;
      this.scene.add(pass);
    }

    // Cozy Suburban Houses with pitched terracotta roofs & driveways (100% clear of mountains & tunnel slopes!)
    const houseCoords: [number, number, number][] = [
      [-375, -586, 0xfef3c7],
      [-320, -586, 0xe0f2fe],
      [-270, -586, 0xfce7f3],
      [-190, -586, 0xdcfce7],
      [-128, -586, 0xffedd5],
      [-86, -586, 0xfef3c7],
      [92, -586, 0xe0f2fe],
      [152, -586, 0xfce7f3],
      [-355, -504, 0xffedd5],
      [-295, -504, 0xdcfce7],
      [-200, -504, 0xfef3c7],
    ];
    for (const [hx, hz, tint] of houseCoords) {
      this.addBuilding(hx, hz, 22, 16, 8.2, 'mediterranean', tint, 'suburbs', undefined, { pitchedRoof: true });
      // Driveway pad
      const drive = new THREE.Mesh(
        new THREE.PlaneGeometry(6.5, 22),
        new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.9 })
      );
      drive.rotation.x = -Math.PI / 2;
      drive.position.set(hx + 7, 0.032, hz > -545 ? hz - 18 : hz + 18);
      this.scene.add(drive);
    }

    // Interactive Roadside Diner «Кафе Шоссе-66» (-140, -504, entrance -140, -522)
    this.addBuilding(-140, -502, 26, 15, 7.2, 'deco', 0xfef2f2, 'shop', 0xf97316, { awningColor: 0xdc2626 });
    this.addSignBoard(-140, 6.2, -509.7, 18, 3.2, Math.PI, 'КАФЕ ШОССЕ-66', 'БУРГЕРЫ • КОФЕ • 24 ЧАСА', '#450a0a', '#fde047', '#f97316');

    // Classic Illuminated Roadside Gas Station «Вера-Ойл 24» (115, -505)
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
    const canopyTrim = new THREE.MeshBasicMaterial({ color: 0x22c55e });
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(28, 1.3, 14), canopyMat);
    canopy.position.set(115, 6.2, -512);
    const canopyGlow = new THREE.Mesh(new THREE.BoxGeometry(28.4, 0.45, 14.4), canopyTrim);
    canopyGlow.position.set(115, 6.75, -512);
    this.scene.add(canopy, canopyGlow);
    for (const gx of [105, 115, 125]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 6.2, 8), canopyMat);
      col.position.set(gx, 3.1, -512);
      const pump = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.9, 0.7), new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.4 }));
      pump.position.set(gx, 0.95, -509.6);
      this.scene.add(col, pump);
    }
    this.addBuilding(115, -492, 22, 11, 5.8, 'modern', 0xf8fafc, 'shop', 0x22c55e);
    this.addSignBoard(115, 6.8, -519.1, 18, 2.6, Math.PI, 'ВЕРА-ОЙЛ 24', 'ТОПЛИВО • МИНИ-МАРКЕТ', '#052e16', '#86efac', '#22c55e');

    // Rustic Red Timber Ranch Barn + Cylindrical Grain Silo (275, -592)
    this.addBuilding(275, -592, 28, 20, 11, 'brick', 0xb91c1c, 'ranch', undefined, { pitchedRoof: true });
    const grainSilo = new THREE.Mesh(
      new THREE.CylinderGeometry(4.8, 4.8, 19, 14),
      new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.45, metalness: 0.65 })
    );
    grainSilo.position.set(296, 9.5, -592);
    const siloCap = new THREE.Mesh(
      new THREE.SphereGeometry(4.8, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
      new THREE.MeshStandardMaterial({ color: 0x9ca3af, metalness: 0.7, roughness: 0.35 })
    );
    siloCap.position.set(296, 19, -592);
    this.scene.add(grainSilo, siloCap);
    this.colliders.push({ minX: 291, maxX: 301, minZ: -597, maxZ: -587, height: 23, tag: 'silo' });

    // Suburban Pine & Leafy Trees framing Highway-66 (kept strictly clear of mountains & tunnel portals!)
    for (let tx = -420; tx <= 330; tx += 44) {
      this.addLeafyTree(tx, -608);
      const southX = tx + 15;
      if (
        Math.abs(tx + 245) > 22 &&
        Math.abs(tx - 35) > 22 &&
        Math.abs(tx - 245) > 22 &&
        (southX < -88 || southX > 32)
      ) {
        this.addLeafyTree(southX, -478);
      }
    }
  }

  /**
   * NEW DISTRICT 4: ВОЕННО-МОРСКОЙ ПРИЧАЛ «ФОРТ-ВЕРА» И ГЛУБОКОВОДНАЯ ГАВАНЬ
   * x: -350..270, z: 370..515 — linked south from Port San Lazaro via twin harbor causeways!
   */
  private buildFortVeraHarbor(): void {
    const asphaltNSMat = new THREE.MeshStandardMaterial({ map: this.textures.roadNS, roughness: 0.88 });
    const asphaltEWMat = new THREE.MeshStandardMaterial({ map: this.textures.roadEW, roughness: 0.88 });
    const pierMat = new THREE.MeshStandardMaterial({ color: 0x3b4454, roughness: 0.88 });

    // Twin Harbor Causeways connecting Port San Lazaro (z=332) -> Fort Vera Peninsula (z=372)
    for (const cx of [-140, 120]) {
      const causeway = new THREE.Mesh(new THREE.BoxGeometry(20, 0.65, 52), asphaltNSMat);
      causeway.position.set(cx, 0.0, 352);
      causeway.receiveShadow = true;
      this.scene.add(causeway);
    }

    // Massive Deep-Water Concrete Harbor Peninsula (x: -350..270, z: 372..486 — clean quay wall at z = 486!)
    const harborDeck = new THREE.Mesh(new THREE.BoxGeometry(620, 1.6, 114), pierMat);
    harborDeck.position.set(-40, -0.68, 429);
    harborDeck.receiveShadow = true;
    this.scene.add(harborDeck);

    // Harbor Boulevard E-W along the pier at z = 415
    const harborRoad = new THREE.Mesh(new THREE.PlaneGeometry(580, 18), asphaltEWMat);
    harborRoad.rotation.x = -Math.PI / 2;
    harborRoad.position.set(-40, 0.14, 415);
    harborRoad.receiveShadow = true;
    this.scene.add(harborRoad);

    // === 1. DOCKED 88m 3D CARGO CONTAINER SHIP MOORED IN DEEP OCEAN WATER AT (-165, 498) ===
    const shipG = new THREE.Group();
    shipG.position.set(-165, -0.35, 498);
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.55, metalness: 0.35 });
    const hullTopMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.45 });
    const bridgeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
    const hullLow = new THREE.Mesh(new THREE.BoxGeometry(84, 5.5, 19), hullMat);
    hullLow.position.y = 2.0;
    const hullUp = new THREE.Mesh(new THREE.BoxGeometry(88, 4.2, 20), hullTopMat);
    hullUp.position.y = 6.2;
    const bow = new THREE.Mesh(new THREE.ConeGeometry(10.5, 16, 4), hullTopMat);
    bow.rotation.z = -Math.PI / 2;
    bow.rotation.y = Math.PI / 4;
    bow.position.set(51, 5.2, 0);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(13, 16, 17), bridgeMat);
    bridge.position.set(-30, 16, 0);
    bridge.castShadow = true;
    const bridgeWin = new THREE.Mesh(
      new THREE.BoxGeometry(13.4, 2.4, 15.5),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.12, metalness: 0.9 })
    );
    bridgeWin.position.set(-30, 21.5, 0);
    shipG.add(hullLow, hullUp, bow, bridge, bridgeWin);

    // Colorful cargo containers stacked right on the ship's deck!
    const boxPalette = [0xe11d48, 0x0284c7, 0xd97706, 0x15803d, 0x7c3aed];
    for (let cx = -14; cx <= 30; cx += 11) {
      for (let cz of [-4.8, 4.8]) {
        for (let tier = 0; tier < 2; tier++) {
          const cont = new THREE.Mesh(
            new THREE.BoxGeometry(9.6, 3.0, 4.2),
            new THREE.MeshStandardMaterial({ color: boxPalette[Math.abs(cx + tier * 3) % boxPalette.length], roughness: 0.72 })
          );
          cont.position.set(cx, 9.8 + tier * 3.1, cz);
          shipG.add(cont);
        }
      }
    }
    this.scene.add(shipG);
    this.colliders.push({ minX: -210, maxX: -120, minZ: 489, maxZ: 507, height: 25, tag: 'cargo_ship' });
    this.footprints.push({ x: -165, z: 498, w: 92, d: 18, color: '#991b1b' });

    // === 2. NAVAL RADAR DOME, COMMAND WAREHOUSE & GANTRY CRANES (150, 445) ===
    const baseBunker = new THREE.Mesh(
      new THREE.CylinderGeometry(14, 16, 7.5, 8),
      new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.78 })
    );
    baseBunker.position.set(150, 3.8, 466);
    const radome = new THREE.Mesh(
      new THREE.SphereGeometry(11.5, 16, 12),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.32, metalness: 0.2 })
    );
    radome.position.set(150, 14.5, 466);
    radome.castShadow = true;
    this.scene.add(baseBunker, radome);
    this.colliders.push({ minX: 135, maxX: 165, minZ: 451, maxZ: 481, height: 26, tag: 'radar' });
    this.footprints.push({ x: 150, z: 466, w: 28, d: 28, color: '#cbd5e1' });

    this.addBuilding(222, 462, 42, 26, 14, 'industrial', 0x94a3b8, 'docks', 0x38bdf8);
    this.addBuilding(-280, 456, 46, 28, 15, 'industrial', 0xcbd5e1, 'docks', 0xf97316);
    this.addSignBoard(222, 11.5, 448.6, 24, 4.0, Math.PI, 'ФОРТ-ВЕРА', 'ГЛУБОКОВОДНЫЙ ТЕРМИНАЛ', '#0f172a', '#7dd3fc', '#38bdf8');

    // Harbor Helipad at (72, 466)
    const fHeli = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 18),
      new THREE.MeshStandardMaterial({ map: this.textures.helipad, roughness: 0.85 })
    );
    fHeli.rotation.x = -Math.PI / 2;
    fHeli.position.set(72, 0.16, 466);
    this.scene.add(fHeli);

    // Harbor Pier Stunt Ramp #7 at (10, 466) launching west along the waterfront!
    this.addStuntRamp(10, 466, 11, 15, 4.4, -1, 0);
  }

  /**
   * Illuminated Overhead Highway Direction Gantries guiding drivers to the new districts!
   */
  private buildHighwayDirectionGantries(): void {
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.7 });
    const gantries: { x: number; z: number; rotY: number; title: string; sub: string; border: string }[] = [
      { x: 268, z: -140, rotY: Math.PI / 2, title: 'МОСТ ЗОЛОТОЙ ЗАРИ →', sub: 'ОСТРОВ ПАЛЬМА-КИС • ОТЕЛЬ', border: '#2dd4bf' },
      { x: -482, z: 165, rotY: Math.PI / 2, title: '← СТАЛЬ-СИТИ', sub: 'ПРОМЗОНА • ТЮНИНГ • ДЕПО', border: '#f97316' },
      { x: 35, z: -458, rotY: 0, title: '↑ САН-ВАЛЛИ • ШОССЕ-66', sub: 'ПРИГОРОД • КАФЕ • ЗАПРАВКА', border: '#84cc16' },
      { x: -140, z: 332, rotY: Math.PI, title: '↓ ФОРТ-ВЕРА', sub: 'ГЛУБОКОВОДНАЯ ГАВАНЬ', border: '#38bdf8' },
    ];
    for (const g of gantries) {
      const grp = new THREE.Group();
      grp.position.set(g.x, 0, g.z);
      grp.rotation.y = g.rotY;
      const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 9.5, 8), steelMat);
      postL.position.set(-10.2, 4.75, 0);
      const postR = postL.clone();
      postR.position.x = 10.2;
      const beam = new THREE.Mesh(new THREE.BoxGeometry(21.4, 0.55, 0.55), steelMat);
      beam.position.set(0, 9.2, 0);
      grp.add(postL, postR, beam);
      this.scene.add(grp);
      this.addSignBoard(g.x, 9.2, g.z, 17, 3.4, g.rotY, g.title, g.sub, '#064e3b', '#ecfdf5', g.border);
    }
  }

  private addParkedAirliner(
    x: number,
    z: number,
    yaw: number,
    scale: number,
    bodyHex: number,
    accentHex: number
  ): void {
    const g = new THREE.Group();
    g.position.set(x, 0.25, z);
    g.rotation.y = yaw;
    g.scale.setScalar(scale);

    const hullMat = new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.28, metalness: 0.55 });
    const accentMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.35, metalness: 0.45 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.7 });

    const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 1.85, 22, 12), hullMat);
    fuselage.rotation.x = Math.PI / 2;
    fuselage.position.y = 3.2;
    fuselage.castShadow = true;

    const nose = new THREE.Mesh(new THREE.ConeGeometry(1.85, 4.5, 12), hullMat);
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, 3.2, 13.2);

    const cockpit = new THREE.Mesh(
      new THREE.BoxGeometry(2.1, 0.75, 1.8),
      new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.1, metalness: 0.9 })
    );
    cockpit.position.set(0, 3.7, 11.4);

    const wings = new THREE.Mesh(new THREE.BoxGeometry(24, 0.45, 4.6), hullMat);
    wings.position.set(0, 2.75, 0.8);
    wings.castShadow = true;

    const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.45, 6.2, 4.2), accentMat);
    tailFin.position.set(0, 6.2, -9.2);

    const hStab = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.32, 2.2), hullMat);
    hStab.position.set(0, 3.5, -10.2);

    const engGeo = new THREE.CylinderGeometry(0.85, 0.78, 3.2, 10);
    engGeo.rotateX(Math.PI / 2);
    const engL = new THREE.Mesh(engGeo, darkMat);
    engL.position.set(-5.8, 2.0, 1.8);
    const engR = engL.clone();
    engR.position.x = 5.8;

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.75, 0.42, 21), accentMat);
    stripe.position.y = 3.1;

    // Landing gear struts
    for (const [gx, gz] of [
      [0, 9.2],
      [-2.8, 0.2],
      [2.8, 0.2],
    ]) {
      const gear = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 2.6, 6), darkMat);
      gear.position.set(gx, 1.3, gz);
      g.add(gear);
    }

    g.add(fuselage, nose, cockpit, wings, tailFin, hStab, engL, engR, stripe);
    this.scene.add(g);

    // Compact fuselage collider so cars don't clip through the jet's center hull
    const r = 6.2 * scale;
    this.colliders.push({
      minX: x - r,
      maxX: x + r,
      minZ: z - r,
      maxZ: z + r,
      height: 7 * scale,
      tag: 'aircraft',
    });
    this.footprints.push({ x, z, w: 12 * scale, d: 18 * scale, color: '#64748b' });
  }

  private addStuntRamp(
    x: number,
    z: number,
    width: number,
    length: number,
    height: number,
    dirX: number,
    dirZ: number
  ): void {
    const g = new THREE.Group();
    g.position.set(x, 0.12, z);
    g.rotation.y = Math.atan2(dirX, dirZ);

    const slopeLen = Math.hypot(length, height);
    const slopeAngle = Math.atan2(height, length);
    const deckMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.55, metalness: 0.35 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x991b1b, emissiveIntensity: 0.5 });

    const deck = new THREE.Mesh(new THREE.BoxGeometry(width, 0.35, slopeLen), deckMat);
    deck.position.set(0, height * 0.5, 0);
    deck.rotation.x = -slopeAngle;
    deck.receiveShadow = true;

    const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.75, slopeLen), railMat);
    sideL.position.set(-width * 0.48, height * 0.5 + 0.32, 0);
    sideL.rotation.x = -slopeAngle;
    const sideR = sideL.clone();
    sideR.position.x = width * 0.48;

    const backWall = new THREE.Mesh(
      new THREE.BoxGeometry(width, height, 0.5),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 })
    );
    backWall.position.set(0, height * 0.5, length * 0.5);

    g.add(deck, sideL, sideR, backWall);
    g.userData.noGroundSurface = true;
    this.scene.add(g);

    const deckTopOffset = 0.12 + 0.175 / Math.cos(slopeAngle);
    this.stuntRamps.push({
      x,
      z,
      halfW: width * 0.5,
      halfL: length * 0.5,
      height,
      baseY: deckTopOffset,
      dirX,
      dirZ,
    });
  }

  public getRampInfo(x: number, z: number): { height: number; onRamp: boolean; nearLip: boolean; dirX: number; dirZ: number } {
    for (const r of this.stuntRamps) {
      const dx = x - r.x;
      const dz = z - r.z;
      // Project onto ramp forward (dirX, dirZ) and right (-dirZ, dirX)
      const fwd = dx * r.dirX + dz * r.dirZ;
      const side = dx * -r.dirZ + dz * r.dirX;
      if (Math.abs(side) <= r.halfW + 0.45 && Math.abs(fwd) <= r.halfL + 0.5) {
        const t = THREE.MathUtils.clamp((fwd + r.halfL) / (r.halfL * 2), 0, 1);
        return {
          height: r.baseY + t * r.height,
          onRamp: true,
          nearLip: t > 0.76,
          dirX: r.dirX,
          dirZ: r.dirZ,
        };
      }
    }
    return { height: 0, onRamp: false, nearLip: false, dirX: 0, dirZ: 1 };
  }

  private buildInteractivePortals(): void {
    const ringGeo = new THREE.RingGeometry(1.7, 2.35, 24);
    ringGeo.rotateX(-Math.PI / 2);
    const diamondGeo = new THREE.OctahedronGeometry(0.55, 0);

    for (const b of INTERACTIVE_BUILDINGS) {
      const ringMat = new THREE.MeshBasicMaterial({
        color: b.colorHex,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.78,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.set(b.x, 0.28, b.z);

      const beaconMat = new THREE.MeshBasicMaterial({
        color: b.colorHex,
        transparent: true,
        opacity: 0.9,
      });
      const beacon = new THREE.Mesh(diamondGeo, beaconMat);
      beacon.position.set(b.x, 2.3, b.z);

      this.scene.add(ring, beacon);
      this.portalRings.push({ ring, beacon });

      // Eye-catching 3D street rooftop signs for Fast-Food (giant 3D Burger!) & Gym (giant 3D Barbell!)
      if (b.type === 'fastfood') {
        const signG = new THREE.Group();
        signG.position.set(b.x, 3.85, b.z);
        const bunB = new THREE.Mesh(
          new THREE.CylinderGeometry(0.92, 0.88, 0.32, 16),
          new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.65 })
        );
        bunB.position.y = -0.32;
        const patty = new THREE.Mesh(
          new THREE.CylinderGeometry(0.96, 0.96, 0.24, 16),
          new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.8 })
        );
        const lettuce = new THREE.Mesh(
          new THREE.CylinderGeometry(1.02, 1.02, 0.1, 14),
          new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x15803d, emissiveIntensity: 0.35 })
        );
        lettuce.position.y = 0.16;
        const bunT = new THREE.Mesh(
          new THREE.SphereGeometry(0.94, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52),
          new THREE.MeshStandardMaterial({ color: 0xea580c, emissive: 0x9a3412, emissiveIntensity: 0.35 })
        );
        bunT.position.y = 0.2;
        signG.add(bunB, patty, lettuce, bunT);
        this.scene.add(signG);
      } else if (b.type === 'gym') {
        const signG = new THREE.Group();
        signG.position.set(b.x, 3.9, b.z);
        const bar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.08, 0.08, 2.7, 10),
          new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.2 })
        );
        bar.rotation.z = Math.PI / 2;
        const plateMat = new THREE.MeshStandardMaterial({
          color: 0x10b981,
          emissive: 0x059669,
          emissiveIntensity: 0.55,
          roughness: 0.35,
        });
        for (const sx of [-1.05, -0.82, 0.82, 1.05]) {
          const p = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.16, 14), plateMat);
          p.rotation.z = Math.PI / 2;
          p.position.x = sx;
          signG.add(p);
        }
        signG.add(bar);
        this.scene.add(signG);
      }
    }

    // === 22 PHYSICAL 3D STREET INTERACTABLES (ATMs, Vending Machines, Benches, Red Payphones & Fuel Pads!) ===
    const metalDark = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.65 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x854d27, roughness: 0.8 });
    const redBoothMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35, metalness: 0.35 });
    const screenCyan = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const screenRed = new THREE.MeshBasicMaterial({ color: 0xff2a6d });

    for (const s of STREET_INTERACTABLES) {
      const g = new THREE.Group();
      g.position.set(s.x, 0.14, s.z);
      g.rotation.y = s.yaw;

      if (s.kind === 'atm') {
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.05, 0.78), metalDark);
        body.position.y = 1.02;
        body.castShadow = true;
        const header = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.3, 0.84), new THREE.MeshBasicMaterial({ color: 0x0284c7 }));
        header.position.y = 2.05;
        const scr = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.48, 0.08), screenCyan);
        scr.position.set(0, 1.4, 0.38);
        const pad = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.14, 0.24), new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7 }));
        pad.position.set(0, 1.0, 0.44);
        g.add(body, header, scr, pad);
      } else if (s.kind === 'vending') {
        const body = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.15, 0.85), redBoothMat);
        body.position.y = 1.08;
        body.castShadow = true;
        const front = new THREE.Mesh(new THREE.BoxGeometry(0.86, 1.25, 0.08), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
        front.position.set(0, 1.32, 0.41);
        const slot = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.3, 0.12), metalDark);
        slot.position.set(0, 0.42, 0.4);
        g.add(body, front, slot);
      } else if (s.kind === 'bench') {
        const seat = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.12, 0.62), woodMat);
        seat.position.y = 0.52;
        const back = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.48, 0.1), woodMat);
        back.position.set(0, 0.86, -0.26);
        back.rotation.x = -0.14;
        const legL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.52, 0.58), metalDark);
        legL.position.set(-0.85, 0.26, 0);
        const legR = legL.clone();
        legR.position.x = 0.85;
        g.add(seat, back, legL, legR);
      } else if (s.kind === 'payphone') {
        const booth = new THREE.Mesh(new THREE.BoxGeometry(1.05, 2.35, 1.05), redBoothMat);
        booth.position.y = 1.18;
        booth.castShadow = true;
        const glass = new THREE.Mesh(
          new THREE.BoxGeometry(1.1, 1.45, 0.72),
          new THREE.MeshStandardMaterial({ color: 0x0ea5e9, transparent: true, opacity: 0.42, roughness: 0.15 })
        );
        glass.position.y = 1.35;
        const topGlow = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.26, 1.12), screenRed);
        topGlow.position.y = 2.42;
        g.add(booth, glass, topGlow);
      } else if (s.kind === 'gas_pump') {
        const padRing = new THREE.Mesh(
          new THREE.RingGeometry(2.8, 3.4, 24),
          new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide, transparent: true, opacity: 0.65 })
        );
        padRing.rotation.x = -Math.PI / 2;
        padRing.position.y = 0.14;
        g.add(padRing);
      }

      this.scene.add(g);
    }

    // === 12 GLOWING ROTATING GOLDEN COLLECTIBLE BRIEFCASES ACROSS ALL 17 DISTRICTS ===
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xd97706,
      emissiveIntensity: 0.65,
      metalness: 0.88,
      roughness: 0.2,
    });
    const haloGeo = new THREE.RingGeometry(0.9, 1.3, 20);
    haloGeo.rotateX(-Math.PI / 2);

    for (const bc of HIDDEN_BRIEFCASES) {
      const grp = new THREE.Group();
      grp.position.set(bc.x, 0.95, bc.z);

      const caseBox = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.5, 0.24), goldMat);
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.032, 6, 12, Math.PI), metalDark);
      handle.position.y = 0.25;
      const claspL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.27), metalDark);
      claspL.position.set(-0.2, 0.2, 0);
      const claspR = claspL.clone();
      claspR.position.x = 0.2;
      const halo = new THREE.Mesh(
        haloGeo,
        new THREE.MeshBasicMaterial({ color: 0xfde047, side: THREE.DoubleSide, transparent: true, opacity: 0.6 })
      );
      halo.position.y = -0.68;

      grp.add(caseBox, handle, claspL, claspR, halo);
      this.scene.add(grp);
      this.briefcaseMeshes.set(bc.id, grp);
    }
  }

  private buildHelicopter(x: number, z: number): void {
    const g = new THREE.Group();
    g.position.set(x, 0.25, z);
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.3, metalness: 0.7 });
    const accentMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, emissive: 0xbe123c, emissiveIntensity: 0.5 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.1, metalness: 0.9 });

    const hull = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.2, 6.2), bodyMat);
    hull.position.set(0, 1.9, 0);
    hull.castShadow = true;
    const nose = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.5, 2.2), glassMat);
    nose.position.set(0, 1.9, 3.4);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 6.5), bodyMat);
    tail.position.set(0, 2.2, -5.8);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2.2, 1.5), accentMat);
    fin.position.set(0, 2.9, -8.7);
    const skidL = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.25, 5.5), bodyMat);
    skidL.position.set(-1.5, 0.2, 0.2);
    const skidR = skidL.clone();
    skidR.position.x = 1.5;

    const rotor = new THREE.Group();
    rotor.position.set(0, 3.35, 0);
    const blade1 = new THREE.Mesh(new THREE.BoxGeometry(11.5, 0.1, 0.45), bodyMat);
    const blade2 = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.1, 11.5), bodyMat);
    rotor.add(blade1, blade2);

    g.add(hull, nose, tail, fin, skidL, skidR, rotor);
    g.rotation.y = -Math.PI * 0.25;
    this.scene.add(g);
    this.chopperGroup = g;
    this.chopperRotor = rotor;
  }

  private addPalmTree(x: number, z: number): void {
    const group = new THREE.Group();
    group.position.set(x, 0.15, z);

    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x825a3c, roughness: 0.9 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x1e8f4b, roughness: 0.72 });
    const leafLightMat = new THREE.MeshStandardMaterial({ color: 0x2eb85c, roughness: 0.68 });
    const cocoMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.8 });

    const h = 6.4 + ((Math.abs(x * 13 + z * 7) % 10) * 0.28);
    // Natural curved 2-segment tropical palm trunk
    const lean = ((Math.abs(x + z) % 7) - 3) * 0.035;
    const seg1 = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, h * 0.52, 7), trunkMat);
    seg1.position.set(0, h * 0.26, 0);
    seg1.rotation.z = lean;
    const seg2 = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, h * 0.52, 7), trunkMat);
    seg2.position.set(-Math.sin(lean) * h * 0.46, h * 0.74, 0);
    seg2.rotation.z = lean * 1.9;
    group.add(seg1, seg2);

    const topX = -Math.sin(lean) * h * 0.9;
    const crown = new THREE.Group();
    crown.position.set(topX, h * 0.98, 0);

    // 3 coconuts clustered under crown
    for (let c = 0; c < 3; c++) {
      const ang = (c / 3) * Math.PI * 2;
      const nut = new THREE.Mesh(new THREE.SphereGeometry(0.22, 6, 6), cocoMat);
      nut.position.set(Math.sin(ang) * 0.28, -0.35, Math.cos(ang) * 0.28);
      crown.add(nut);
    }

    // 7 two-segment arching fronds for lush tropical silhouette!
    for (let i = 0; i < 7; i++) {
      const ang = (i / 7) * Math.PI * 2 + (x % 3) * 0.2;
      const mat = i % 2 === 0 ? leafMat : leafLightMat;
      const frondGroup = new THREE.Group();
      frondGroup.rotation.y = ang;
      const baseF = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.12, 2.2), mat);
      baseF.position.set(0, 0.25, 1.05);
      baseF.rotation.x = -0.22;
      const tipF = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.1, 1.9), mat);
      tipF.position.set(0, -0.18, 2.8);
      tipF.rotation.x = 0.58;
      frondGroup.add(baseF, tipF);
      crown.add(frondGroup);
    }
    group.add(crown);
    this.scene.add(group);
  }

  private addLeafyTree(x: number, z: number): void {
    const group = new THREE.Group();
    group.position.set(x, 0.15, z);

    // Concrete planter curb
    const planter = new THREE.Mesh(
      new THREE.BoxGeometry(2.1, 0.42, 2.1),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85 })
    );
    planter.position.y = 0.21;
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.34, 3.6, 7),
      new THREE.MeshStandardMaterial({ color: 0x6b4a30, roughness: 0.9 })
    );
    trunk.position.y = 2.0;

    const foliageMat = new THREE.MeshStandardMaterial({
      color: Math.abs(x + z) % 2 === 0 ? 0x2d7a46 : 0x3b8c4e,
      roughness: 0.8,
    });
    const canopy1 = new THREE.Mesh(new THREE.DodecahedronGeometry(2.05, 1), foliageMat);
    canopy1.position.set(0, 4.4, 0);
    canopy1.scale.set(1.1, 0.85, 1.1);
    const canopy2 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.45, 1), foliageMat);
    canopy2.position.set(0.85, 5.1, 0.45);
    const canopy3 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.3, 1), foliageMat);
    canopy3.position.set(-0.75, 4.9, -0.5);

    group.add(planter, trunk, canopy1, canopy2, canopy3);
    this.scene.add(group);
  }

  private buildStreetProps(): void {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.4 });
    this.lampBulbMat = new THREE.MeshStandardMaterial({
      color: 0xffe8a3,
      emissive: 0xffc864,
      emissiveIntensity: 1.5,
    });
    this.lampHaloMat = new THREE.SpriteMaterial({
      map: this.textures.lampHalo,
      color: 0xffd6a5,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const hydrantMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.42, metalness: 0.35 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.38,
      metalness: 0.5,
      roughness: 0.12,
    });
    const poleGeo = new THREE.CylinderGeometry(0.12, 0.16, 7.2, 6);
    const armGeo = new THREE.BoxGeometry(2.2, 0.16, 0.16);
    const bulbGeo = new THREE.BoxGeometry(0.75, 0.22, 0.45);
    const hydBodyGeo = new THREE.CylinderGeometry(0.18, 0.22, 0.85, 8);
    const hydCapGeo = new THREE.SphereGeometry(0.18, 6, 6);

    for (let i = 0; i < ROAD_COORDS.length; i++) {
      for (let j = 0; j < ROAD_COORDS.length; j++) {
        if ((i + j) % 2 !== 0) continue;
        const rx = ROAD_COORDS[i];
        const rz = ROAD_COORDS[j];
        const lx = rx + 9.4;
        const lz = rz + 9.4;
        if (lx > 256 || lz > 256) continue;

        const g = new THREE.Group();
        g.position.set(lx, 0, lz);
        const pole = new THREE.Mesh(poleGeo, poleMat);
        pole.position.y = 3.6;
        const arm = new THREE.Mesh(armGeo, poleMat);
        arm.position.set(-0.9, 7.1, 0);
        const bulb = new THREE.Mesh(bulbGeo, this.lampBulbMat);
        bulb.position.set(-1.7, 6.95, 0);
        const halo = new THREE.Sprite(this.lampHaloMat!);
        halo.position.set(-1.7, 6.85, 0);
        halo.scale.set(5.4, 5.4, 1);
        g.add(pole, arm, bulb, halo);
        this.scene.add(g);
        this.destructibles.push({
          mesh: g,
          x: lx,
          z: lz,
          knocked: false,
          fallTimer: 0,
          fallDirX: 0,
          fallDirZ: 1,
        });

        // Knockable Red Fire Hydrant across the street corner!
        if ((i + j) % 4 === 0 && rx - 9.2 > -255 && rz - 9.2 > -255) {
          const hg = new THREE.Group();
          hg.position.set(rx - 9.2, 0.12, rz - 9.2);
          const hb = new THREE.Mesh(hydBodyGeo, hydrantMat);
          hb.position.y = 0.42;
          const hc = new THREE.Mesh(hydCapGeo, hydrantMat);
          hc.position.y = 0.88;
          hg.add(hb, hc);
          this.scene.add(hg);
          this.destructibles.push({
            mesh: hg,
            x: rx - 9.2,
            z: rz - 9.2,
            knocked: false,
            fallTimer: 0,
            fallDirX: 0,
            fallDirZ: 1,
          });
        }

        // Sleek Illuminated Glass Bus Stop Shelter on major avenues
        if (i >= 1 && i <= 5 && j >= 1 && j <= 5 && (i * 3 + j) % 5 === 0) {
          const bsg = new THREE.Group();
          bsg.position.set(rx + 10.6, 0.18, rz + 22);
          const roof = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.16, 5.2), poleMat);
          roof.position.y = 2.75;
          const backGlass = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.4, 4.8), glassMat);
          backGlass.position.set(0.75, 1.35, 0);
          const bench = new THREE.Mesh(
            new THREE.BoxGeometry(0.55, 0.14, 3.2),
            new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.7 })
          );
          bench.position.set(0.32, 0.56, 0);
          const adTex = this.textures.billboards[(i + j) % this.textures.billboards.length];
          const adPanel = new THREE.Mesh(
            new THREE.BoxGeometry(1.5, 2.2, 0.18),
            new THREE.MeshBasicMaterial({ map: adTex })
          );
          adPanel.position.set(0, 1.4, -2.5);
          bsg.add(roof, backGlass, bench, adPanel);
          this.scene.add(bsg);
        }
      }
    }
  }

  private buildLivingAmbience(): void {
    // 1. Working 3D Traffic Lights at busy Downtown & Resort intersections
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.6 });
    const housingMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6 });
    const signalRoads = [-105, -35, 35, 105, 175];

    const sharedX = {
      red: new THREE.MeshBasicMaterial({ color: 0x331111 }),
      yellow: new THREE.MeshBasicMaterial({ color: 0x332800 }),
      green: new THREE.MeshBasicMaterial({ color: 0x22c55e }),
    };
    const sharedZ = {
      red: new THREE.MeshBasicMaterial({ color: 0xef4444 }),
      yellow: new THREE.MeshBasicMaterial({ color: 0x332800 }),
      green: new THREE.MeshBasicMaterial({ color: 0x0b3319 }),
    };
    this.trafficLightMatsX.push(sharedX);
    this.trafficLightMatsZ.push(sharedZ);

    const poleGeo = new THREE.CylinderGeometry(0.11, 0.14, 6.2, 6);
    const armGeo = new THREE.BoxGeometry(3.4, 0.14, 0.14);
    const boxGeo = new THREE.BoxGeometry(0.45, 1.25, 0.36);
    const bulbGeo = new THREE.SphereGeometry(0.13, 6, 6);

    for (const rx of signalRoads) {
      for (const rz of signalRoads) {
        // Place two diagonal corner traffic light poles per intersection (facing X and Z traffic)
        for (let k = 0; k < 2; k++) {
          const isX = k === 0;
          const mats = isX ? sharedX : sharedZ;
          const g = new THREE.Group();
          const cx = rx + (isX ? 9.2 : -9.2);
          const cz = rz + (isX ? -9.2 : 9.2);
          g.position.set(cx, 0, cz);
          g.rotation.y = isX ? Math.PI * 0.5 : 0;

          const pole = new THREE.Mesh(poleGeo, poleMat);
          pole.position.y = 3.1;
          const arm = new THREE.Mesh(armGeo, poleMat);
          arm.position.set(1.5, 5.9, 0);
          const box = new THREE.Mesh(boxGeo, housingMat);
          box.position.set(2.6, 5.35, 0);

          const rBulb = new THREE.Mesh(bulbGeo, mats.red);
          rBulb.position.set(2.6, 5.7, 0.19);
          const yBulb = new THREE.Mesh(bulbGeo, mats.yellow);
          yBulb.position.set(2.6, 5.35, 0.19);
          const gBulb = new THREE.Mesh(bulbGeo, mats.green);
          gBulb.position.set(2.6, 5.0, 0.19);

          g.add(pole, arm, box, rBulb, yBulb, gBulb);
          this.scene.add(g);
        }
      }
    }

    // 2. Patrolling City Helicopter flying above Santa Vera with searchlight!
    const heli = new THREE.Group();
    const hBody = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 1.8, 5.2),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.6 })
    );
    const hStripe = new THREE.Mesh(
      new THREE.BoxGeometry(2.48, 0.4, 4.2),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.9 })
    );
    const hTail = new THREE.Mesh(
      new THREE.BoxGeometry(0.6, 0.65, 4.4),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4 })
    );
    hTail.position.set(0, 0.3, -4.4);
    const hRotor = new THREE.Group();
    hRotor.position.set(0, 1.2, 0.2);
    const blade1 = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.08, 0.35), new THREE.MeshBasicMaterial({ color: 0x94a3b8 }));
    const blade2 = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.08, 9.6), new THREE.MeshBasicMaterial({ color: 0x94a3b8 }));
    hRotor.add(blade1, blade2);

    const strobe = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xef4444 })
    );
    strobe.position.set(0, -1.0, -1.5);

    const beam = new THREE.Mesh(
      new THREE.ConeGeometry(8.5, 46, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.12,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    beam.position.set(0, -23, 7);
    beam.rotation.x = 0.28;

    heli.add(hBody, hStripe, hTail, hRotor, strobe, beam);
    heli.position.set(0, 62, 0);
    this.scene.add(heli);
    this.patrolHeli = { group: heli, rotor: hRotor, strobe, beam };

    // 3. Drifting Neon Advertising Blimp «SANTA VERA» over Downtown & Sol-Beach!
    const blimp = new THREE.Group();
    const hull = new THREE.Mesh(
      new THREE.SphereGeometry(8.5, 18, 14),
      new THREE.MeshStandardMaterial({ color: 0x1e1b4b, roughness: 0.4, metalness: 0.35 })
    );
    hull.scale.set(1.0, 0.85, 2.55);
    const neonBand1 = new THREE.Mesh(
      new THREE.TorusGeometry(8.4, 0.45, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0x05d9e8 })
    );
    neonBand1.position.z = 5;
    const neonBand2 = new THREE.Mesh(
      new THREE.TorusGeometry(8.4, 0.45, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0xff2a6d })
    );
    neonBand2.position.z = -5;
    const gondola = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 2.2, 7.5),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, emissive: 0x38bdf8, emissiveIntensity: 0.6 })
    );
    gondola.position.y = -8.2;
    blimp.add(hull, neonBand1, neonBand2, gondola);
    blimp.position.set(60, 108, -40);
    this.scene.add(blimp);
    this.blimpGroup = blimp;

    // 4. Flock of 28 Gliding Seagulls circling above Sol-Beach, Pier, Lighthouse, Starfish Island & Vice Point!
    const gullMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.DoubleSide });
    const wingGeo = new THREE.BoxGeometry(0.95, 0.06, 0.36);
    const bodyGeo = new THREE.BoxGeometry(0.24, 0.16, 0.72);
    const gullHubs: [number, number][] = [
      [320, -60], [375, 18], [435, -85], [544, 384], [635, -420], [330, 185], [565, -90],
    ];
    for (let i = 0; i < 28; i++) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(bodyGeo, gullMat);
      const wingL = new THREE.Mesh(wingGeo, gullMat);
      wingL.position.x = -0.48;
      const wingR = new THREE.Mesh(wingGeo, gullMat);
      wingR.position.x = 0.48;
      g.add(body, wingL, wingR);
      this.scene.add(g);
      const hub = gullHubs[i % gullHubs.length];
      this.seagulls.push({
        group: g,
        wingL,
        wingR,
        cx: hub[0] + ((i % 3) - 1) * 24,
        cz: hub[1] + (((i >> 1) % 3) - 1) * 28,
        r: 18 + (i % 5) * 9,
        h: 15 + (i % 6) * 4.2,
        speed: 0.34 + (i % 4) * 0.11,
        phase: i * 1.15,
      });
    }

    // 4b. Iconic Vice-City Coastal Banner Biplane («VICE VERA • SUNSET 86») circling Sol-Beach & Islands!
    const planeG = new THREE.Group();
    const pFuselage = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.62, 6.2, 8),
      new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.35, metalness: 0.35 })
    );
    pFuselage.rotation.x = Math.PI / 2;
    const pWings = new THREE.Mesh(
      new THREE.BoxGeometry(9.6, 0.16, 1.5),
      new THREE.MeshStandardMaterial({ color: 0xff2a6d, roughness: 0.35 })
    );
    pWings.position.set(0, 0.35, 0.4);
    const pTail = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 0.14, 0.9),
      new THREE.MeshStandardMaterial({ color: 0xff2a6d, roughness: 0.35 })
    );
    pTail.position.set(0, 0.25, -2.9);
    const pFin = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 1.35, 1.1),
      new THREE.MeshStandardMaterial({ color: 0x05d9e8, roughness: 0.35 })
    );
    pFin.position.set(0, 0.85, -2.9);
    const pProp = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.18, 0.08),
      new THREE.MeshBasicMaterial({ color: 0x1e293b })
    );
    pProp.position.set(0, 0, 3.25);
    const towLine = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.06, 9.0),
      new THREE.MeshBasicMaterial({ color: 0xe2e8f0 })
    );
    towLine.position.set(0, 0, -7.6);
    const bannerTex = this.textures.createSignTexture('VICE VERA • 1986', 'SUNSET BEACH & STARFISH', '#3b0764', '#ff2a6d', '#05d9e8');
    const bannerMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 3.4),
      new THREE.MeshBasicMaterial({ map: bannerTex, side: THREE.DoubleSide })
    );
    bannerMesh.rotation.y = Math.PI / 2;
    bannerMesh.position.set(0, 0, -21.0);
    planeG.add(pFuselage, pWings, pTail, pFin, pProp, towLine, bannerMesh);
    planeG.position.set(360, 74, 0);
    this.scene.add(planeG);
    this.bannerPlane = { group: planeG, prop: pProp, banner: bannerMesh };

    // 4c. High-Altitude Commercial Airliner cruising over Airport SVX & Santa Vera Bay!
    const jetG = new THREE.Group();
    const jWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25, metalness: 0.55 });
    const jBlue = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.3, metalness: 0.5 });
    const jBody = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 24, 10), jWhite);
    jBody.rotation.x = Math.PI / 2;
    const jWing = new THREE.Mesh(new THREE.BoxGeometry(22, 0.35, 4.2), jWhite);
    jWing.position.set(0, -0.2, 1.0);
    const jFin = new THREE.Mesh(new THREE.BoxGeometry(0.35, 4.8, 3.8), jBlue);
    jFin.position.set(0, 2.8, -9.8);
    const jStrobeL = new THREE.Mesh(new THREE.SphereGeometry(0.45, 6, 6), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    jStrobeL.position.set(-11, -0.2, 0.4);
    const jStrobeR = new THREE.Mesh(new THREE.SphereGeometry(0.45, 6, 6), new THREE.MeshBasicMaterial({ color: 0x22c55e }));
    jStrobeR.position.set(11, -0.2, 0.4);
    jetG.add(jBody, jWing, jFin, jStrobeL, jStrobeR);
    jetG.position.set(-340, 148, -200);
    this.scene.add(jetG);
    this.skyJet = { group: jetG, strobeL: jStrobeL, strobeR: jStrobeR };

    // 5. Sailing Speedboats & Coastal Sailboats gliding strictly along 100% verified open ocean corridors!
    const sailColors = [0xfef08a, 0x38bdf8, 0xff2a6d, 0x4ade80, 0xf97316, 0xe879f9];
    const sailLanes: { bx: number; minZ: number; maxZ: number; startZ: number }[] = [
      { bx: 414, minZ: 28, maxZ: 378, startZ: 95 },
      { bx: 548, minZ: 112, maxZ: 252, startZ: 175 },
      { bx: 716, minZ: -510, maxZ: 485, startZ: -80 },
      { bx: 758, minZ: -380, maxZ: 440, startZ: 160 },
      { bx: 342, minZ: 455, maxZ: 620, startZ: 510 },
      { bx: 120, minZ: 525, maxZ: 620, startZ: 560 },
    ];
    for (let i = 0; i < sailLanes.length; i++) {
      const lane = sailLanes[i];
      const boat = new THREE.Group();
      const hullM = new THREE.Mesh(
        new THREE.BoxGeometry(3.2, 1.1, 8.2),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 })
      );
      hullM.position.y = 0.45;
      const stripeM = new THREE.Mesh(
        new THREE.BoxGeometry(3.3, 0.28, 7.6),
        new THREE.MeshStandardMaterial({ color: sailColors[i], roughness: 0.3 })
      );
      stripeM.position.y = 0.72;
      const mast = new THREE.Mesh(
        new THREE.CylinderGeometry(0.1, 0.1, 7.5, 6),
        new THREE.MeshStandardMaterial({ color: 0xcbd5e1 })
      );
      mast.position.set(0, 4.2, 0.4);
      const sail = new THREE.Mesh(
        new THREE.ConeGeometry(2.6, 6.2, 3),
        new THREE.MeshStandardMaterial({ color: sailColors[i], roughness: 0.6, side: THREE.DoubleSide })
      );
      sail.position.set(0, 4.4, -0.5);
      boat.add(hullM, stripeM, mast, sail);
      boat.position.set(lane.bx, -0.35, lane.startZ);
      this.scene.add(boat);
      this.sailingBoats.push({
        group: boat,
        baseX: lane.bx,
        minZ: lane.minZ,
        maxZ: lane.maxZ,
        speed: 6.5 + (i % 3) * 2.4,
        dir: i % 2 === 0 ? 1 : -1,
        phase: i * 1.4,
      });
    }

    // 6. Animated Bouncing Beach Volleyball directly over the main Sol-Beach Court at (306, -38) — completely off the Bridge!
    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.4 })
    );
    ball.position.set(306, 2.8, -38);
    this.scene.add(ball);
    this.beachVolleyball = ball;

    // Colorful Street Benches & Neon Coffee/Taco Kiosks along Sol-Beach Promenade & Central Plaza
    const benchWood = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.8 });
    const benchLeg = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.6 });
    const benchCoords: [number, number, number][] = [
      [263, -168, Math.PI * 0.5],
      [263, -95, Math.PI * 0.5],
      [263, -28, Math.PI * 0.5],
      [263, 45, Math.PI * 0.5],
      [263, 120, Math.PI * 0.5],
      [-14, 18, 0],
      [14, 18, 0],
      [-14, -18, Math.PI],
      [14, -18, Math.PI],
    ];
    for (const [bx, bz, ry] of benchCoords) {
      const bg = new THREE.Group();
      const seat = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 0.65), benchWood);
      seat.position.y = 0.52;
      const back = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.52, 0.12), benchWood);
      back.position.set(0, 0.82, -0.28);
      const legL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.52, 0.55), benchLeg);
      legL.position.set(-1.0, 0.26, 0);
      const legR = legL.clone();
      legR.position.x = 1.0;
      bg.add(seat, back, legL, legR);
      bg.position.set(bx, 0, bz);
      bg.rotation.y = ry;
      this.scene.add(bg);
    }

    // 7. Sidewalk Bistro Cafe Tables & Pastel Umbrellas along Sol-Beach Boardwalk!
    const umbColors = [0xff2a6d, 0x2dd4bf, 0xfacc15, 0x38bdf8];
    const tableMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });
    const poleM = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.65 });
    const cafeSpots: [number, number][] = [
      [261, -78], [261, -60], [261, -14], [261, 22], [261, 78], [261, 134],
    ];
    for (let i = 0; i < cafeSpots.length; i++) {
      const [cx, cz] = cafeSpots[i];
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.1, 10), tableMat);
      top.position.set(cx, 0.88, cz);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.7, 6), poleM);
      leg.position.set(cx, 1.35, cz);
      const umb = new THREE.Mesh(
        new THREE.ConeGeometry(1.75, 0.72, 8),
        new THREE.MeshStandardMaterial({ color: umbColors[i % umbColors.length], roughness: 0.65 })
      );
      umb.position.set(cx, 2.85, cz);
      this.scene.add(top, leg, umb);
    }
  }

  public isTrafficLightRed(x: number, z: number, axis: 'x' | 'z'): boolean {
    // Only apply to signalized core avenues [-105..175]
    if (x < -125 || x > 195 || z < -125 || z > 195) return false;
    const cycle = this.trafficCycle % 24;
    // 0..10.5 = X green, 10.5..12 = X yellow; 12..22.5 = Z green, 22.5..24 = Z yellow
    if (axis === 'x') return cycle >= 10.5;
    return cycle < 12 || cycle >= 22.5;
  }

  private buildRainSystem(): void {
    this.rainPositions = new Float32Array(this.rainCount * 6);
    for (let i = 0; i < this.rainCount; i++) {
      const rx = (Math.random() - 0.5) * 120;
      const ry = Math.random() * 46;
      const rz = (Math.random() - 0.5) * 120;
      const idx = i * 6;
      this.rainPositions[idx] = rx;
      this.rainPositions[idx + 1] = ry;
      this.rainPositions[idx + 2] = rz;
      this.rainPositions[idx + 3] = rx + 0.35;
      this.rainPositions[idx + 4] = ry - 2.1;
      this.rainPositions[idx + 5] = rz + 0.2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    const mat = new THREE.LineBasicMaterial({
      color: 0xa5d8ff,
      transparent: true,
      opacity: 0.45,
    });
    this.rainLines = new THREE.LineSegments(geo, mat);
    this.rainLines.visible = false;
    this.scene.add(this.rainLines);
  }

  public setWeather(w: WeatherType): void {
    this.weather = w;
    this.rainLines.visible = w === 'rain' || w === 'storm';
    this.applyTimeLighting();
  }

  public getWeatherGripMultiplier(): number {
    if (this.weather === 'storm') return 0.52;
    if (this.weather === 'rain') return 0.68;
    return 1.0;
  }

  public setTimeOfDay(hour: number): void {
    this.timeOfDay = ((hour % 24) + 24) % 24;
    this.applyTimeLighting();
  }

  public advanceTimeHours(hours: number): void {
    this.timeOfDay = (this.timeOfDay + hours) % 24;
    this.applyTimeLighting();
  }

  public setTimePreset(preset: TimePreset): void {
    this.timePreset = preset;
    if (preset === 'dawn') this.timeOfDay = 6.2;
    else if (preset === 'morning') this.timeOfDay = 11.0;
    else if (preset === 'sunset') this.timeOfDay = 19.0;
    else if (preset === 'night') this.timeOfDay = 23.0;
    this.applyTimeLighting();
  }

  public getTimePhaseLabel(): string {
    const t = this.timeOfDay;
    if (t >= 5.2 && t < 8.0) return '🌄 Рассвет';
    if (t >= 8.0 && t < 17.5) return '☀ День';
    if (t >= 17.5 && t < 20.5) return '🌇 Закат';
    return '🌙 Ночь';
  }

  public update(dt: number, elapsed: number, focusX: number, focusZ: number): void {
    if (this.timePreset === 'dynamic') {
      // Smooth continuous 24h cycle (~12 minutes per full Santa Vera day!)
      this.timeOfDay = (this.timeOfDay + dt * 0.034) % 24;
    }
    this.updateTrain(dt);
    this.updateAnimals(dt);
    this.lightingAccum += dt;
    if (this.lightingAccum >= 0.085) {
      this.lightingAccum = 0;
      this.applyTimeLighting();
    }

    // Keep Sky Dome, Sun, Moon & Stars centered around the camera/player
    this.skyGroup.position.set(focusX, 0, focusZ);

    // True solar/lunar celestial arc across the sky (zero per-frame allocations!)
    const solarAngle = ((this.timeOfDay - 6) / 24) * Math.PI * 2;
    const sunDirX = Math.cos(solarAngle);
    const sunDirY = Math.sin(solarAngle);
    const sunDirZ = 0.28;
    this.tmpSunDir.set(sunDirX, sunDirY, sunDirZ).normalize();

    this.sunMesh.position.copy(this.tmpSunDir).multiplyScalar(510);
    this.sunMesh.visible = sunDirY > -0.12 && this.weather !== 'storm';

    this.tmpMoonDir.copy(this.tmpSunDir).negate();
    this.moonMesh.position.copy(this.tmpMoonDir).multiplyScalar(500);
    this.moonMesh.visible = this.tmpMoonDir.y > -0.05;

    this.skyMat.uniforms.uSunDir.value.copy(this.tmpSunDir);
    this.starField.rotation.y = elapsed * 0.004;

    // Living 3D Windows: throttled to ~6 Hz (visually identical slow room-light pulse, 10x less CPU/GPU state churn!)
    this.liveWindowAccum += dt;
    if (this.liveWindowMats.length > 0 && this.liveWindowAccum >= 0.16) {
      this.liveWindowAccum = 0;
      const nightBias = Math.max(this.nightFactor, this.weather === 'storm' ? 0.8 : this.weather === 'rain' ? 0.55 : 0);
      for (let i = 0; i < this.liveWindowMats.length; i++) {
        const lw = this.liveWindowMats[i];
        const wave = 0.5 + 0.5 * Math.sin(elapsed * lw.speed + lw.phase);
        const roomLit = wave > 0.24 ? 1.0 : 0.14;
        const glow = (0.18 + nightBias * 1.12) * roomLit;
        lw.mat.emissiveIntensity = glow;
        // Subtle daylight glass tint vs warm illuminated room interior at night
        const tintMix = Math.min(1, glow * 0.65);
        lw.mat.color.setHex(0x203852).lerp(lw.warmColor, tintMix * 0.72);
      }
    }

    // Directional shadow light follows the Sun by day, Moon by night!
    // Quantize shadow focus to 2m texel grid to eliminate shadow swimming & pair cleanly with 30Hz shadow updates!
    const activeLightDir = sunDirY > 0.05 ? this.tmpSunDir : this.tmpMoonDir;
    const clampedY = Math.max(0.24, activeLightDir.y);
    const snapX = Math.round(focusX * 0.5) * 2;
    const snapZ = Math.round(focusZ * 0.5) * 2;
    this.sunLight.position.set(
      snapX + activeLightDir.x * 160,
      clampedY * 165,
      snapZ + activeLightDir.z * 160
    );
    this.sunLight.target.position.set(snapX, 0, snapZ);
    this.sunLight.target.updateMatrixWorld();

    // Ocean waves & Vice City GLSL Ocean Shader uniforms
    const waveAmp = this.weather === 'storm' ? 0.36 : 0.09;
    this.waterMesh.position.y = -0.45;
    if (this.waterMat) {
      this.waterMat.uniforms.uTime.value = elapsed;
      this.waterMat.uniforms.uSunDir.value.copy(this.tmpSunDir);
      this.waterMat.uniforms.uStorm.value = this.weather === 'storm' ? 1.0 : this.weather === 'rain' ? 0.45 : 0.0;
    }
    this.skyMat.uniforms.uTime.value = elapsed;

    // Animated Landmarks: Helicopter, Ferris Wheel, Lighthouse Beam, Torre Veritas Halo, Yachts, Portals
    if (this.chopperRotor) this.chopperRotor.rotation.y += dt * 11;
    if (this.ferrisWheel) this.ferrisWheel.rotation.z += dt * 0.22;
    if (this.veritasCrownRing) this.veritasCrownRing.rotation.z += dt * 0.45;
    if (this.atcRadar) this.atcRadar.rotation.y += dt * 1.45;
    if (this.lighthouseBeam) {
      this.lighthouseBeam.rotation.y += dt * 0.55;
      this.lighthouseBeam.visible = this.nightFactor > 0.25 || this.weather === 'storm' || this.weather === 'fog';
    }
    for (const y of this.yachts) {
      y.group.position.y = y.baseY + Math.sin(elapsed * 1.5 + y.phase) * (waveAmp * 0.9);
      y.group.rotation.z = Math.sin(elapsed * 1.2 + y.phase) * 0.04;
    }

    if (this.payNSprayRing) {
      const s = 1 + Math.sin(elapsed * 4) * 0.08;
      this.payNSprayRing.scale.set(s, s, s);
    }

    for (const [id, grp] of this.briefcaseMeshes.entries()) {
      if (!grp.visible) continue;
      grp.rotation.y = elapsed * 2.0 + id * 0.7;
      grp.position.y = 0.95 + Math.sin(elapsed * 3.0 + id) * 0.16;
    }

    for (let i = 0; i < this.portalRings.length; i++) {
      const p = this.portalRings[i];
      const s = 1 + Math.sin(elapsed * 3.5 + i) * 0.08;
      p.ring.scale.set(s, s, s);
      p.beacon.rotation.y = elapsed * 2.1 + i;
      p.beacon.position.y = 2.25 + Math.sin(elapsed * 2.8 + i) * 0.28;
    }

    // Living Ambience: Traffic Lights (cached phase — only mutates materials 4x per 24s!)
    this.trafficCycle = (this.trafficCycle + dt) % 24;
    const tc = this.trafficCycle;
    const trafficPhase = tc < 10.5 ? 0 : tc < 12.0 ? 1 : tc < 22.5 ? 2 : 3;
    if (trafficPhase !== this.lastTrafficPhase) {
      this.lastTrafficPhase = trafficPhase;
      const xGreen = trafficPhase === 0;
      const xYellow = trafficPhase === 1;
      const zGreen = trafficPhase === 2;
      const zYellow = trafficPhase === 3;
      for (const mx of this.trafficLightMatsX) {
        mx.green.color.setHex(xGreen ? 0x22c55e : 0x0b2614);
        mx.yellow.color.setHex(xYellow ? 0xfacc15 : 0x2e2505);
        mx.red.color.setHex(!xGreen && !xYellow ? 0xef4444 : 0x2e0b0b);
      }
      for (const mz of this.trafficLightMatsZ) {
        mz.green.color.setHex(zGreen ? 0x22c55e : 0x0b2614);
        mz.yellow.color.setHex(zYellow ? 0xfacc15 : 0x2e2505);
        mz.red.color.setHex(!zGreen && !zYellow ? 0xef4444 : 0x2e0b0b);
      }
    }

    if (this.patrolHeli) {
      const a = elapsed * 0.14;
      const hx = 40 + Math.sin(a) * 190;
      const hz = Math.sin(a * 2) * 145;
      const nextX = 40 + Math.sin(a + 0.05) * 190;
      const nextZ = Math.sin((a + 0.05) * 2) * 145;
      this.patrolHeli.group.position.set(hx, 64 + Math.sin(elapsed * 0.8) * 3.5, hz);
      this.patrolHeli.group.rotation.y = Math.atan2(nextX - hx, nextZ - hz);
      this.patrolHeli.rotor.rotation.y += dt * 22;
      this.patrolHeli.strobe.visible = Math.sin(elapsed * 9) > 0;
      this.patrolHeli.beam.visible = this.nightFactor > 0.3 || this.weather === 'storm';
    }

    if (this.blimpGroup) {
      const ba = elapsed * 0.045;
      const bx = 55 + Math.cos(ba) * 175;
      const bz = -20 + Math.sin(ba) * 165;
      this.blimpGroup.position.set(bx, 112 + Math.sin(elapsed * 0.4) * 3, bz);
      this.blimpGroup.rotation.y = -ba;
    }

    if (this.bannerPlane) {
      const pa = elapsed * 0.095;
      const px = 420 + Math.cos(pa) * 230;
      const pz = 20 + Math.sin(pa) * 340;
      const nx = 420 + Math.cos(pa + 0.03) * 230;
      const nz = 20 + Math.sin(pa + 0.03) * 340;
      this.bannerPlane.group.position.set(px, 74 + Math.sin(elapsed * 0.9) * 2.5, pz);
      this.bannerPlane.group.rotation.y = Math.atan2(nx - px, nz - pz);
      this.bannerPlane.group.rotation.z = -0.14;
      this.bannerPlane.prop.rotation.z += dt * 38;
      this.bannerPlane.banner.rotation.y = Math.PI / 2 + Math.sin(elapsed * 4.5) * 0.07;
    }

    if (this.skyJet) {
      const ja = elapsed * 0.055;
      const jx = -120 + Math.cos(ja) * 440;
      const jz = -80 + Math.sin(ja) * 420;
      const jnx = -120 + Math.cos(ja + 0.025) * 440;
      const jnz = -80 + Math.sin(ja + 0.025) * 420;
      this.skyJet.group.position.set(jx, 152, jz);
      this.skyJet.group.rotation.y = Math.atan2(jnx - jx, jnz - jz);
      const blink = Math.sin(elapsed * 8) > 0.2;
      this.skyJet.strobeL.visible = blink;
      this.skyJet.strobeR.visible = blink;
    }

    this.worldFrameTick++;
    const evenTick = (this.worldFrameTick & 1) === 0;

    if (evenTick) {
      for (let i = 0; i < this.fountainJets.length; i++) {
        const fj = this.fountainJets[i];
        const pulse = 0.85 + Math.sin(elapsed * 5.2 + fj.phase) * 0.22;
        fj.mesh.scale.set(0.9 + pulse * 0.14, pulse, 0.9 + pulse * 0.14);
        fj.mesh.position.y = fj.baseY + (pulse - 1.0) * 0.55;
        fj.mesh.rotation.y = elapsed * 1.4 + fj.phase;
      }

      for (const g of this.seagulls) {
        const ga = elapsed * g.speed + g.phase;
        const gx = g.cx + Math.cos(ga) * g.r;
        const gz = g.cz + Math.sin(ga) * g.r;
        g.group.position.set(gx, g.h + Math.sin(elapsed * 2.0 + g.phase) * 1.4, gz);
        g.group.rotation.y = -ga;
        const flap = Math.sin(elapsed * 8.5 + g.phase) * 0.55;
        g.wingL.rotation.z = flap;
        g.wingR.rotation.z = -flap;
      }
    }

    for (const b of this.sailingBoats) {
      b.group.position.z += b.dir * b.speed * dt;
      if (b.group.position.z > b.maxZ) b.dir = -1;
      if (b.group.position.z < b.minZ) b.dir = 1;
      b.group.rotation.y = b.dir > 0 ? 0 : Math.PI;
      b.group.position.y = -0.35 + Math.sin(elapsed * 1.8 + b.phase) * (waveAmp * 0.85);
      b.group.rotation.z = Math.sin(elapsed * 1.4 + b.phase) * 0.06;
    }

    if (this.beachVolleyball) {
      const vp = elapsed * 2.2;
      this.beachVolleyball.position.x = 306;
      this.beachVolleyball.position.z = -38 + Math.sin(vp) * 4.4;
      this.beachVolleyball.position.y = 2.0 + Math.abs(Math.cos(vp)) * 2.5;
    }

    // 3D Rain & Hurricane Lightning
    if (this.weather === 'rain' || this.weather === 'storm') {
      const isStorm = this.weather === 'storm';
      const fallSpd = isStorm ? 58 : 36;
      const windX = isStorm ? 15 : 3.5;
      this.rainLines.position.set(focusX, 0, focusZ);
      const posAttr = this.rainLines.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < this.rainCount; i++) {
        const idx = i * 6;
        let y = this.rainPositions[idx + 1] - fallSpd * dt;
        let x = this.rainPositions[idx] + windX * dt;
        if (y < 0) {
          y = 42 + Math.random() * 10;
          x = (Math.random() - 0.5) * 120;
          this.rainPositions[idx + 2] = (Math.random() - 0.5) * 120;
        }
        const z = this.rainPositions[idx + 2];
        this.rainPositions[idx] = x;
        this.rainPositions[idx + 1] = y;
        this.rainPositions[idx + 3] = x + (isStorm ? 0.9 : 0.25);
        this.rainPositions[idx + 4] = y - (isStorm ? 2.8 : 1.9);
        this.rainPositions[idx + 5] = z + 0.15;
      }
      posAttr.needsUpdate = true;

      if (isStorm) {
        this.lightningTimer -= dt;
        if (this.lightningTimer <= 0) {
          this.lightningFlash = 1.0;
          this.lightningTimer = 4.2 + Math.random() * 6.5;
        }
        if (this.lightningFlash > 0) {
          this.lightningFlash = Math.max(0, this.lightningFlash - dt * 4.5);
          this.sunLight.intensity = 1.0 + this.lightningFlash * 4.0;
        }
      }
    }

    // === GTA-VI WEATHER-REACTIVE BUILDINGS, ROADS, PUDDLES, NEON & STORM BEACONS ===
    const targetWet =
      this.weather === 'storm' ? 1.0 : this.weather === 'rain' ? 0.85 : this.weather === 'fog' ? 0.3 : 0.0;
    const wetRate = targetWet > this.wetness ? 0.38 : 0.2;
    this.wetness = THREE.MathUtils.lerp(this.wetness, targetWet, Math.min(1, dt * wetRate));
    this.weatherSurfAccum += dt;
    if (this.weatherSurfAccum >= 0.1 || this.lightningFlash > 0.01) {
      this.weatherSurfAccum = 0;
      const sig = `${this.weather}|${Math.round(this.wetness * 40)}|${Math.round(this.nightFactor * 40)}|${this.lightningFlash > 0.01 ? 1 : 0}`;
      if (sig !== this.lastWeatherSig || this.weather === 'storm') {
        this.lastWeatherSig = sig;
        this.updateWeatherReactiveSurfaces(elapsed);
      }
    }

    for (const prop of this.destructibles) {
      if (prop.knocked && prop.fallTimer < 1) {
        prop.fallTimer = Math.min(1, prop.fallTimer + dt * 3.2);
        const angle = prop.fallTimer * (Math.PI * 0.48);
        prop.mesh.rotation.x = prop.fallDirZ * angle;
        prop.mesh.rotation.z = -prop.fallDirX * angle;
      }
    }
  }

  /**
   * GTA-VI Weather-Reactive Architecture & Street Surfaces:
   * - Rain/Storm/Fog smoothly transforms building facades (wet glossy sheen, damp darkening, warm storm interiors),
   *   asphalt roads (mirror-wet specular roughness), shimmering street puddles, neon bloom/storm flicker,
   *   skyscraper aviation beacons, and lightning rim flashes — with ZERO extra draw calls!
   */
  private updateWeatherReactiveSurfaces(elapsed: number): void {
    const w = this.wetness;
    const isStorm = this.weather === 'storm';
    const isFog = this.weather === 'fog';
    const flash = this.lightningFlash;

    // 1. Building facades: damp color absorption + glossy wet specular sheen + lightning bounce!
    const dampMul = 1.0 - w * 0.16 + flash * 0.28;
    for (let i = 0; i < this.facadeWeatherMeta.length; i++) {
      const fm = this.facadeWeatherMeta[i];
      fm.mat.roughness = THREE.MathUtils.lerp(fm.baseRoughness, fm.isReflective ? 0.05 : 0.24, w);
      fm.mat.metalness = Math.min(0.94, fm.baseMetalness + w * (fm.isReflective ? 0.28 : 0.3));
      fm.mat.color.copy(fm.baseColor).multiplyScalar(dampMul);
    }

    // 2. Asphalt roads & sidewalks: turn slick specular mirror-wet in rain/storm!
    const roadRough = THREE.MathUtils.lerp(0.86, 0.14, w);
    const roadMetal = THREE.MathUtils.lerp(0.08, 0.48, w);
    const roadTint = 1.0 - w * 0.24 + flash * 0.22;
    for (let i = 0; i < this.wetRoadMats.length; i++) {
      const rm = this.wetRoadMats[i];
      rm.roughness = roadRough;
      rm.metalness = roadMetal;
      rm.color.setRGB(roadTint, roadTint, Math.min(1, roadTint + w * 0.04));
    }

    // 3. Reflective street rain puddles fade in smoothly & catch sky/neon/lightning!
    if (this.wetPuddlesGroup && this.wetPuddleMat) {
      const showPuddles = w > 0.06;
      this.wetPuddlesGroup.visible = showPuddles;
      if (showPuddles) {
        this.wetPuddleMat.opacity = Math.min(0.64, (w - 0.06) * 0.68);
        this.wetPuddleMat.emissiveIntensity = 0.28 + this.nightFactor * 0.55 + flash * 1.4;
        this.wetPuddleMat.color.copy(this.cHorizon).lerp(this.cTmp.setHex(0x38bdf8), 0.35 + this.nightFactor * 0.35);
      }
    }

    // 4. Neon trims & storefront signs: glow stronger in rain/fog/night + electrical buzz flicker in storms!
    const neonBase = 1.2 + this.nightFactor * 0.95 + w * 0.65 + (isFog ? 0.45 : 0);
    for (let i = 0; i < this.neonTrimMats.length; i++) {
      const nt = this.neonTrimMats[i];
      let flicker = 1.0;
      if (isStorm) {
        const wave = Math.sin(elapsed * 23 + nt.phase * 7) * Math.sin(elapsed * 9.3 + nt.phase);
        flicker = wave > 0.72 ? 0.42 : 1.0 + flash * 0.35;
      }
      nt.mat.emissiveIntensity = neonBase * flicker;
    }

    // 5. Skyscraper aviation & storm beacons pulse dramatically through storm clouds & fog!
    if (this.stormBeaconMat) {
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * (isStorm ? 6.5 : 3.2));
      const beaconBoost = isStorm ? 4.2 : isFog ? 3.2 : 0.7 + this.nightFactor * 2.2;
      this.stormBeaconMat.emissiveIntensity = 0.35 + pulse * beaconBoost;
    }
  }

  private applyTimeLighting(): void {
    const t = this.timeOfDay;
    let a = SKY_KEYFRAMES[0];
    let b = SKY_KEYFRAMES[1];
    for (let i = 0; i < SKY_KEYFRAMES.length - 1; i++) {
      if (t >= SKY_KEYFRAMES[i].hour && t <= SKY_KEYFRAMES[i + 1].hour) {
        a = SKY_KEYFRAMES[i];
        b = SKY_KEYFRAMES[i + 1];
        break;
      }
    }
    const span = Math.max(0.001, b.hour - a.hour);
    const f = THREE.MathUtils.clamp((t - a.hour) / span, 0, 1);
    const smoothF = f * f * (3 - 2 * f);

    this.cZenith.setHex(a.zenith).lerp(this.cTmp.setHex(b.zenith), smoothF);
    this.cHorizon.setHex(a.horizon).lerp(this.cTmp.setHex(b.horizon), smoothF);
    this.cFog.setHex(a.fog).lerp(this.cTmp.setHex(b.fog), smoothF);
    this.cSun.setHex(a.sunColor).lerp(this.cTmp.setHex(b.sunColor), smoothF);
    this.cHemiSky.setHex(a.hemiSky).lerp(this.cTmp.setHex(b.hemiSky), smoothF);
    this.cHemiGnd.setHex(a.hemiGround).lerp(this.cTmp.setHex(b.hemiGround), smoothF);

    let sunInt = THREE.MathUtils.lerp(a.sunInt, b.sunInt, smoothF);
    const hemiInt = THREE.MathUtils.lerp(a.hemiInt, b.hemiInt, smoothF);
    let winEmissive = THREE.MathUtils.lerp(a.winEmissive, b.winEmissive, smoothF);
    let lampEmissive = THREE.MathUtils.lerp(a.lampEmissive, b.lampEmissive, smoothF);
    let starOpacity = THREE.MathUtils.lerp(a.starOpacity, b.starOpacity, smoothF);
    let fogDensity = 0.00068;
    let sunGlow = 1.0 - THREE.MathUtils.lerp(a.nightFactor, b.nightFactor, smoothF) * 0.85;
    this.nightFactor = THREE.MathUtils.lerp(a.nightFactor, b.nightFactor, smoothF);

    // Weather overrides smoothly blended into sky & lighting
    if (this.weather === 'rain') {
      this.cZenith.lerp(this.cTmp.setHex(0x1b2638), 0.65);
      this.cHorizon.lerp(this.cTmp.setHex(0x2b394f), 0.65);
      this.cFog.lerp(this.cTmp.setHex(0x253247), 0.72);
      fogDensity = 0.0026;
      sunInt *= 0.62;
      starOpacity *= 0.15;
      sunGlow *= 0.2;
      winEmissive = Math.max(winEmissive, 0.95);
      lampEmissive = Math.max(lampEmissive, 2.2);
    } else if (this.weather === 'storm') {
      this.cZenith.lerp(this.cTmp.setHex(0x0b1221), 0.85);
      this.cHorizon.lerp(this.cTmp.setHex(0x162036), 0.85);
      this.cFog.lerp(this.cTmp.setHex(0x141d33), 0.88);
      fogDensity = 0.0035;
      sunInt = 0.66;
      starOpacity = 0;
      sunGlow = 0;
      winEmissive = 1.5;
      lampEmissive = 3.1;
      this.nightFactor = Math.max(this.nightFactor, 0.85);
    } else if (this.weather === 'fog') {
      fogDensity = 0.0052;
      sunInt *= 0.78;
      starOpacity *= 0.25;
      sunGlow *= 0.35;
      winEmissive = Math.max(winEmissive, 0.75);
      lampEmissive = Math.max(lampEmissive, 1.85);
    }

    (this.scene.background as THREE.Color).copy(this.cHorizon);
    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.copy(this.cFog);
    fog.density = fogDensity;

    this.skyMat.uniforms.uZenith.value.copy(this.cZenith);
    this.skyMat.uniforms.uHorizon.value.copy(this.cHorizon);
    this.skyMat.uniforms.uSunColor.value.copy(this.cSun);
    this.skyMat.uniforms.uSunGlow.value = sunGlow;
    this.skyMat.uniforms.uNight.value = this.nightFactor;
    this.starMat.opacity = starOpacity;

    if (this.waterMat) {
      this.waterMat.uniforms.uSkyZenith.value.copy(this.cZenith);
      this.waterMat.uniforms.uSkyHorizon.value.copy(this.cHorizon);
      this.waterMat.uniforms.uSunColor.value.copy(this.cSun);
      this.waterMat.uniforms.uFogColor.value.copy(this.cFog);
      this.waterMat.uniforms.uFogDensity.value = fogDensity;
      this.waterMat.uniforms.uNight.value = this.nightFactor;
    }

    this.sunLight.color.copy(this.cSun);
    if (this.lightningFlash <= 0.01) {
      this.sunLight.intensity = sunInt;
    }
    this.hemiLight.color.copy(this.cHemiSky);
    this.hemiLight.groundColor.copy(this.cHemiGnd);
    this.hemiLight.intensity = hemiInt;

    for (const m of this.windowMaterials) {
      m.emissiveIntensity = winEmissive;
    }
    if (this.lampBulbMat) {
      this.lampBulbMat.emissiveIntensity = lampEmissive;
    }
    if (this.lampHaloMat) {
      this.lampHaloMat.opacity = THREE.MathUtils.clamp((this.nightFactor - 0.12) * 0.82, 0, 0.68);
    }
  }

  /**
   * Exact ground/bridge/pier/island footprint check matching every 3D landmass in Santa Vera!
   * Everything outside these solid zones is open Ocean Water.
   */
  public isOnSolidLand(x: number, z: number): boolean {
    // 1. Core City, Port San Lazaro, Airport SVX, Steel City, Vera-Ring & Serra-Alta / San Valley / Vera Studios mainland
    if (x >= -722 && x <= 272 && z >= -700 && z <= 333) return true;
    // 2. Northeast Hills, Vista Heights & Vice Point North Riviera (x: -722..670, z: -700..-268)
    if (x >= -722 && x <= 418 && z >= -700 && z <= -262) return true;
    if (x >= 340 && x <= 670 && z >= -590 && z <= -268) return true;
    // 2b. Vice Point North -> Palma Keys Causeway Bridge (x: 555..575, z: -276..-244)
    if (x >= 555.5 && x <= 574.5 && z >= -276 && z <= -244) return true;
    // 3. Golden Sol-Beach sand (stops at x = 346 and z = 156 north of Bayside Marina water bay!)
    if (x >= 270 && x <= 346 && z >= -268 && z <= 156) return true;
    // 4. Grand Sunset Pier (x: 270..406, z: -7..7) + Ferris Wheel Deck (x: 373..395, z: -24..-6)
    if (x >= 270 && x <= 406.5 && z >= -7.0 && z <= 7.0) return true;
    if (x >= 373 && x <= 395 && z >= -23.5 && z <= -5.5) return true;
    // 5. Sol-Beach East Marina Pier (x: 341..386, z: 104.5..111.5)
    if (x >= 341 && x <= 386.5 && z >= 104.2 && z <= 111.8) return true;
    // 6. Bayside Marina Promenade, Finger Bridge & Finger Pier (strictly over bay water!)
    if (x >= 270 && x <= 343.5 && z >= 187.8 && z <= 206.2) return true;
    if (x >= 310 && x <= 320.5 && z >= 204.5 && z <= 217.5) return true;
    if (x >= 304.5 && x <= 369.5 && z >= 215.8 && z <= 224.2) return true;
    // 7. Golden Dawn Suspension Bridge (x: 252..475, z: -150.5..-129.5)
    if (x >= 252 && x <= 475 && z >= -150.5 && z <= -129.5) return true;
    // 8. Palma Keys Luxury Resort Island (x: 462..674, z: -254..82)
    if (x >= 462 && x <= 674 && z >= -254 && z <= 82) return true;
    // 9. Tropical Lighthouse Island (435, -85, radius ~23.5m)
    const ldx = x - LANDMARKS.lighthouseIsland.x;
    const ldz = z - LANDMARKS.lighthouseIsland.z;
    if (ldx * ldx + ldz * ldz <= 23.5 * 23.5) return true;
    // 10. Smuggler's Island (485, 175, radius ~31m) + its Wooden Dock (x: 443..466, z: 171.5..178.5)
    const sdx = x - LANDMARKS.smugglersIsland.x;
    const sdz = z - LANDMARKS.smugglersIsland.z;
    if (sdx * sdx + sdz * sdz <= 31.5 * 31.5) return true;
    if (x >= 443 && x <= 466 && z >= 171.5 && z <= 178.5) return true;
    // 11. Twin Harbor Causeways -> Fort Vera Deep-Water Harbor Peninsula (z: 372..486)
    if (z >= 325 && z <= 378 && ((x >= -150.5 && x <= -129.5) || (x >= 109.5 && x <= 130.5))) return true;
    if (x >= -356 && x <= 271 && z >= 371.5 && z <= 486.5) return true;
    // 12. Little Havana Southwest Expansion (x: -670..-352, z: 332..514)
    if (x >= -670 && x <= -352 && z >= 332 && z <= 514) return true;
    // 13. Starfish Island (x: 419..669, z: 285..483) + West Bridge + North Bridge + South Yacht Pier!
    if (x >= 419 && x <= 669 && z >= 285 && z <= 483) return true;
    if (x >= 262 && x <= 430 && z >= 405.5 && z <= 424.5) return true;
    if (x >= 602.5 && x <= 621.5 && z >= 76 && z <= 294) return true;
    if (x >= 537.5 && x <= 550.5 && z >= 478 && z <= 514.5) return true;
    // 14. Desert Village Island (-180, 820) — irregular 3-lobe desert landmass + north dock
    if ((x + 180) * (x + 180) + (z - 820) * (z - 820) <= 108 * 108) return true;
    if ((x + 255) * (x + 255) + (z - 800) * (z - 800) <= 62 * 62) return true;
    if ((x + 105) * (x + 105) + (z - 845) * (z - 845) <= 58 * 58) return true;
    if (x >= -186 && x <= -174 && z >= 695 && z <= 720) return true;
    // 15. Crescent Atoll Island (-930, -240) — crescent with inner lagoon
    const cdx = x + 930;
    const cdz = z + 240;
    if (cdx * cdx + cdz * cdz <= 82 * 82 && (cdx - 32) * (cdx - 32) + (cdz + 10) * (cdz + 10) >= 36 * 36) return true;
    // 16. Emerald Pine Island (80, -920) — elongated forest island
    if (((x - 80) / 105) * ((x - 80) / 105) + ((z + 920) / 54) * ((z + 920) / 54) <= 1) return true;
    // 17. Basalt Spire Island (960, -160) — volcanic rock island
    if (((x - 960) / 64) * ((x - 960) / 64) + ((z + 160) / 86) * ((z + 160) / 86) <= 1) return true;
    // 18. Twin Coral Islets (-860, 440) — two sandy islets + sandbar
    if ((x + 895) * (x + 895) + (z - 430) * (z - 430) <= 42 * 42) return true;
    if ((x + 820) * (x + 820) + (z - 455) * (z - 455) <= 36 * 36) return true;
    if (x >= -862 && x <= -846 && z >= 432 && z <= 452) return true;
    // 19. Starlight Cove Island (900, 620) — multi-lobed tropical island
    if ((x - 900) * (x - 900) + (z - 620) * (z - 620) <= 68 * 68) return true;
    if ((x - 955) * (x - 955) + (z - 645) * (z - 645) <= 44 * 44) return true;
    // 20. North Tech Valley District (-1050..-680, -980..-640)
    if (x >= -1050 && x <= -680 && z >= -980 && z <= -640) return true;
    // 21. El Mirador Resort Island (-1150..-780, 680..1020)
    if (x >= -1150 && x <= -780 && z >= 680 && z <= 1020) return true;
    // 22. East Harbor Industrial District (780..1150, 120..480)
    if (x >= 780 && x <= 1150 && z >= 120 && z <= 480) return true;
    // 23. Grand Factory Complex (780..1150, -420..-120)
    if (x >= 780 && x <= 1150 && z >= -420 && z <= -120) return true;
    // 24. Huge District: WHY CITY (-1650..-1120, -480..480)
    if (x >= -1650 && x <= -1120 && z >= -480 && z <= 480) return true;
    // 25. Small District: Lyudin Dvor (-540..-360, -920..-740)
    if (x >= -540 && x <= -360 && z >= -920 && z <= -740) return true;
    // 26. Paris City (1280..1820, -520..420)
    if (x >= 1280 && x <= 1820 && z >= -520 && z <= 420) return true;
    // 27. Big City: Moscow City (-550..550, -1750..-1150)
    if (x >= -550 && x <= 550 && z >= -1750 && z <= -1150) return true;
    // 28. British City (1180..1820, 580..1220)
    if (x >= 1180 && x <= 1820 && z >= 580 && z <= 1220) return true;
    // 29. Old USA San Andreas District (-1750..-1150, -1350..-750)
    if (x >= -1750 && x <= -1150 && z >= -1350 && z <= -750) return true;
    // 30. Secret Zombie Bio-Lab (780..1080, -860..-560)
    if (x >= 780 && x <= 1080 && z >= -860 && z <= -560) return true;
    return false;
  }

  public isInWater(x: number, z: number): boolean {
    return !this.isOnSolidLand(x, z);
  }

  /** True once fully past the shallow shoreline surf (> ~2m into the ocean) */
  public isDeepWater(x: number, z: number): boolean {
    if (!this.isInWater(x, z)) return false;
    return (
      this.isInWater(x + 2.0, z) &&
      this.isInWater(x - 2.0, z) &&
      this.isInWater(x, z + 2.0) &&
      this.isInWater(x, z - 2.0)
    );
  }

  /** Finds the nearest safe dry-land shore/pier point for rescuing players from ocean water */
  public findNearestLand(x: number, z: number): { x: number; z: number } {
    if (this.isOnSolidLand(x, z)) {
      const c = this.resolveCircleCollision(x, z, 0.7);
      return { x: c.x, z: c.z };
    }
    const dirs = 16;
    for (let r = 3; r <= 240; r += 3) {
      for (let i = 0; i < dirs; i++) {
        const a = (i / dirs) * Math.PI * 2;
        const tx = x + Math.cos(a) * r;
        const tz = z + Math.sin(a) * r;
        if (this.isOnSolidLand(tx, tz) && !this.isInWater(tx + 1.2, tz) && !this.isInWater(tx - 1.2, tz)) {
          const c = this.resolveCircleCollision(tx, tz, 0.7);
          if (this.isOnSolidLand(c.x, c.z)) return { x: c.x, z: c.z };
        }
      }
    }
    return { x: 265, z: 0 };
  }

  /**
   * Classifies any world coordinate into its connected drivable landmass region
   * ('mainland', 'fort_vera', 'palma_keys', 'starfish') or 'water' (open ocean / bridge-less tiny islands).
   */
  public getLandRegion(x: number, z: number): 'mainland' | 'fort_vera' | 'palma_keys' | 'starfish' | 'water' {
    if (!this.isOnSolidLand(x, z)) return 'water';

    // Bridge-less small ocean islands -> reachable by police boats & chopper!
    const ldx = x - LANDMARKS.lighthouseIsland.x;
    const ldz = z - LANDMARKS.lighthouseIsland.z;
    if (ldx * ldx + ldz * ldz <= 25 * 25) return 'water';
    const sdx = x - LANDMARKS.smugglersIsland.x;
    const sdz = z - LANDMARKS.smugglersIsland.z;
    if (sdx * sdx + sdz * sdz <= 33 * 33 || (x >= 442 && x <= 467 && z >= 170 && z <= 180)) return 'water';

    // Starfish Island (and its bridge approaches)
    if (x >= 419 && x <= 669 && z >= 285 && z <= 483) return 'starfish';
    // Palma Keys Resort Island
    if (x >= 462 && x <= 674 && z >= -254 && z <= 82) return 'palma_keys';
    // Fort Vera Deep-Water Peninsula
    if (x >= -356 && x <= 271 && z >= 371.5 && z <= 486.5) return 'fort_vera';

    // On one of the 6 inter-island bridges: assign to whichever side is closer
    if (x >= 252 && x <= 475 && z >= -150.5 && z <= -129.5) return x > 364 ? 'palma_keys' : 'mainland';
    if (x >= 555.5 && x <= 574.5 && z >= -276 && z <= -244) return z > -260 ? 'palma_keys' : 'mainland';
    if (x >= 602.5 && x <= 621.5 && z >= 76 && z <= 294) return z > 185 ? 'starfish' : 'palma_keys';
    if (x >= 262 && x <= 430 && z >= 405.5 && z <= 424.5) return x > 346 ? 'starfish' : 'fort_vera';
    if (z >= 325 && z <= 378 && ((x >= -150.5 && x <= -129.5) || (x >= 109.5 && x <= 130.5))) {
      return z > 352 ? 'fort_vera' : 'mainland';
    }

    return 'mainland';
  }

  /** Fast check whether the straight-line segment (x1,z1)->(x2,z2) crosses ocean water. */
  public segmentCrossesWater(x1: number, z1: number, x2: number, z2: number): boolean {
    const dist = Math.hypot(x2 - x1, z2 - z1);
    if (dist < 4) return false;
    const steps = Math.min(28, Math.max(4, Math.ceil(dist / 10)));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (this.isInWater(x1 + (x2 - x1) * t, z1 + (z2 - z1) * t)) return true;
    }
    return false;
  }

  /**
   * Computes an intelligent bridge or bay-bypass waypoint so police & pursuit cars can
   * drive across ANY of the 6 Santa Vera bridges instead of getting stuck against ocean shorelines!
   */
  public getBridgeRouteWaypoint(
    fromX: number,
    fromZ: number,
    toX: number,
    toZ: number
  ): { x: number; z: number; onBridge: boolean } | null {
    type Reg = 'mainland' | 'fort_vera' | 'palma_keys' | 'starfish';
    interface BridgeDef {
      regA: Reg;
      regB: Reg;
      ax: number;
      az: number;
      mx: number;
      mz: number;
      bx: number;
      bz: number;
      axis: 'x' | 'z';
    }

    const bridges: BridgeDef[] = [
      // 1. Golden Dawn Suspension Bridge (Mainland <-> Palma Keys)
      { regA: 'mainland', regB: 'palma_keys', ax: 248, az: -140, mx: 364, mz: -140, bx: 486, bz: -140, axis: 'x' },
      // 2. Vice Point North Link Bridge (Mainland <-> Palma Keys)
      { regA: 'mainland', regB: 'palma_keys', ax: 565, az: -288, mx: 565, mz: -260, bx: 565, bz: -226, axis: 'z' },
      // 3. Palma Keys <-> Starfish North Bridge
      { regA: 'palma_keys', regB: 'starfish', ax: 612, az: 60, mx: 612, mz: 185, bx: 612, bz: 308, axis: 'z' },
      // 4. Fort Vera <-> Starfish West Bridge
      { regA: 'fort_vera', regB: 'starfish', ax: 248, az: 415, mx: 346, mz: 415, bx: 442, bz: 415, axis: 'x' },
      // 5. Port San Lazaro <-> Fort Vera West Causeway
      { regA: 'mainland', regB: 'fort_vera', ax: -140, az: 312, mx: -140, mz: 352, bx: -140, bz: 392, axis: 'z' },
      // 6. Port San Lazaro <-> Fort Vera East Causeway
      { regA: 'mainland', regB: 'fort_vera', ax: 120, az: 312, mx: 120, mz: 352, bx: 120, bz: 392, axis: 'z' },
    ];

    const fromReg = this.getLandRegion(fromX, fromZ);
    const toReg = this.getLandRegion(toX, toZ);
    if (fromReg === 'water') return null;

    // If target is in open ocean or on a bridge-less tiny island, guide ground units cleanly to dry shore
    if (toReg === 'water') {
      const landPt = this.findNearestLand(toX, toZ);
      const landReg = this.getLandRegion(landPt.x, landPt.z);
      if (landReg !== 'water' && landReg !== fromReg) {
        return this.getBridgeRouteWaypoint(fromX, fromZ, landPt.x, landPt.z);
      }
      // Pull 4m inland away from water edge so cruiser parks safely without drowning
      const dx = fromX - landPt.x;
      const dz = fromZ - landPt.z;
      const d = Math.hypot(dx, dz) || 1;
      const safeX = landPt.x + (dx / d) * 4.5;
      const safeZ = landPt.z + (dz / d) * 4.5;
      return {
        x: this.isOnSolidLand(safeX, safeZ) ? safeX : landPt.x,
        z: this.isOnSolidLand(safeX, safeZ) ? safeZ : landPt.z,
        onBridge: false,
      };
    }

    // Same landmass region: check if straight line cuts across an ocean cove/bay (e.g. Vice Point North <-> Sol-Beach or Port <-> Little Havana)
    if (fromReg === toReg) {
      if (!this.segmentCrossesWater(fromX, fromZ, toX, toZ)) return null;

      // Safe inland corner waypoints around mainland coves & bays
      const bayCorners: [number, number][] = [
        [245, -285], // Corner linking Downtown/Sol-Beach <-> Vice Point North
        [345, -352], // Vice Point North inland throat
        [245, 145],  // North of Bayside Marina water cove
        [245, 245],  // Port San Lazaro inland corner
        [-380, 305], // Corner linking Port/Airport <-> Little Havana
      ];
      let bestCorner: { x: number; z: number } | null = null;
      let bestCost = Infinity;
      for (const [cx, cz] of bayCorners) {
        if (!this.segmentCrossesWater(fromX, fromZ, cx, cz)) {
          const cost = Math.hypot(cx - fromX, cz - fromZ) + Math.hypot(toX - cx, toZ - cz);
          if (cost < bestCost) {
            bestCost = cost;
            bestCorner = { x: cx, z: cz };
          }
        }
      }
      return bestCorner ? { x: bestCorner.x, z: bestCorner.z, onBridge: false } : null;
    }

    // Different landmass regions: find shortest 1-bridge or 2-bridge path!
    type DirBridge = {
      b: BridgeDef;
      ex: number;
      ez: number;
      mx: number;
      mz: number;
      ox: number;
      oz: number;
      nextReg: Reg;
    };
    const orient = (b: BridgeDef, from: Reg): DirBridge | null => {
      if (b.regA === from) return { b, ex: b.ax, ez: b.az, mx: b.mx, mz: b.mz, ox: b.bx, oz: b.bz, nextReg: b.regB };
      if (b.regB === from) return { b, ex: b.bx, ez: b.bz, mx: b.mx, mz: b.mz, ox: b.ax, oz: b.az, nextReg: b.regA };
      return null;
    };

    let chosenFirst: DirBridge | null = null;
    let bestTotalDist = Infinity;

    for (const b1 of bridges) {
      const d1 = orient(b1, fromReg);
      if (!d1) continue;
      const leg1 = Math.hypot(d1.ex - fromX, d1.ez - fromZ) + Math.hypot(d1.ox - d1.ex, d1.oz - d1.ez);
      if (d1.nextReg === toReg) {
        const total = leg1 + Math.hypot(toX - d1.ox, toZ - d1.oz);
        if (total < bestTotalDist) {
          bestTotalDist = total;
          chosenFirst = d1;
        }
      } else {
        // 2-hop bridge route (e.g. mainland -> palma_keys -> starfish or mainland -> fort_vera -> starfish)
        for (const b2 of bridges) {
          if (b2 === b1) continue;
          const d2 = orient(b2, d1.nextReg);
          if (!d2 || d2.nextReg !== toReg) continue;
          const total =
            leg1 +
            Math.hypot(d2.ex - d1.ox, d2.ez - d1.oz) +
            Math.hypot(d2.ox - d2.ex, d2.oz - d2.ez) +
            Math.hypot(toX - d2.ox, toZ - d2.oz);
          if (total < bestTotalDist) {
            bestTotalDist = total;
            chosenFirst = d1;
          }
        }
      }
    }

    if (!chosenFirst) return null;

    // Guide smoothly along bridge entry -> center deck -> exit without veering into water!
    const distToEntry = Math.hypot(chosenFirst.ex - fromX, chosenFirst.ez - fromZ);
    const distToExit = Math.hypot(chosenFirst.ox - fromX, chosenFirst.oz - fromZ);
    const bridgeLen = Math.hypot(chosenFirst.ox - chosenFirst.ex, chosenFirst.oz - chosenFirst.ez);

    // Check if vehicle is aligned with bridge corridor and already crossing it
    const lateralErr =
      chosenFirst.b.axis === 'x' ? Math.abs(fromZ - chosenFirst.mz) : Math.abs(fromX - chosenFirst.mx);
    const onDeck = lateralErr < 13 && distToExit < bridgeLen + 14;
    if (onDeck && distToExit < bridgeLen - 8) {
      return { x: chosenFirst.ox, z: chosenFirst.oz, onBridge: true };
    }
    if (distToEntry < 24 && lateralErr < 16) {
      return { x: chosenFirst.mx, z: chosenFirst.mz, onBridge: true };
    }
    // Check if entry itself needs a bay-bypass corner on mainland (e.g. driving from Sol-Beach to Vice Point Link)
    if (fromReg === 'mainland' && this.segmentCrossesWater(fromX, fromZ, chosenFirst.ex, chosenFirst.ez)) {
      const bypass = this.getBridgeRouteWaypoint(fromX, fromZ, chosenFirst.ex, chosenFirst.ez);
      if (bypass) return bypass;
    }
    return { x: chosenFirst.ex, z: chosenFirst.ez, onBridge: false };
  }

  /** Checks that a vehicle footprint at (x,z) sits fully on dry solid land clear of buildings & mountains. */
  public isVehicleSpawnSpotValid(x: number, z: number, radius = 2.5): boolean {
    if (!this.isOnSolidLand(x, z)) return false;
    if (
      !this.isOnSolidLand(x + 2.2, z) ||
      !this.isOnSolidLand(x - 2.2, z) ||
      !this.isOnSolidLand(x, z + 2.2) ||
      !this.isOnSolidLand(x, z - 2.2)
    ) {
      return false;
    }
    const col = this.resolveCircleCollision(x, z, radius, 0.35, false);
    if (col.hit) return false;
    return true;
  }

  /**
   * Finds a guaranteed valid dry-land road spawn point ANYWHERE across the 1460x1255m Santa Vera mega-map
   * (Downtown, San Valley / Highway-66, Airport, Steel City, Vera Studios, Little Havana, Vice Point North,
   * Fort Vera, Palma Keys, Starfish Island) — prioritizing the same landmass region as the anchor!
   */
  public findSafeRoadSpawnNear(
    anchorX: number,
    anchorZ: number,
    minDist = 58,
    maxDist = 132,
    requireSameRegion = true
  ): { x: number; z: number; yaw: number } | null {
    const anchorReg = this.getLandRegion(anchorX, anchorZ);

    type RoadSeg = { axis: 'x' | 'z'; coord: number; min: number; max: number; reg: string };
    const segs: RoadSeg[] = [];
    // Core 8x8 city avenues
    for (const rc of ROAD_COORDS) {
      segs.push({ axis: 'z', coord: rc, min: -245, max: 245, reg: 'mainland' });
      segs.push({ axis: 'x', coord: rc, min: -245, max: 245, reg: 'mainland' });
    }
    // San Valley Highway-66 + Tunnel + Vera Studios + Vice Point North
    segs.push({ axis: 'x', coord: -545, min: -625, max: 605, reg: 'mainland' });
    segs.push({ axis: 'z', coord: -245, min: -545, max: -305, reg: 'mainland' });
    segs.push({ axis: 'z', coord: 35, min: -545, max: -305, reg: 'mainland' });
    segs.push({ axis: 'z', coord: 245, min: -545, max: -305, reg: 'mainland' });
    segs.push({ axis: 'x', coord: -305, min: -424, max: 255, reg: 'mainland' });
    segs.push({ axis: 'x', coord: -352, min: 115, max: 615, reg: 'mainland' });
    segs.push({ axis: 'z', coord: 565, min: -545, max: -282, reg: 'mainland' });
    // Vera Studios, Steel City, Airport SVX & Vera-Ring
    segs.push({ axis: 'z', coord: -575, min: -545, max: -435, reg: 'mainland' });
    segs.push({ axis: 'z', coord: -565, min: -245, max: 285, reg: 'mainland' });
    segs.push({ axis: 'z', coord: -424, min: -305, max: 285, reg: 'mainland' });
    segs.push({ axis: 'x', coord: -175, min: -565, max: -424, reg: 'mainland' });
    segs.push({ axis: 'x', coord: 165, min: -565, max: -424, reg: 'mainland' });
    segs.push({ axis: 'x', coord: 248, min: -565, max: -424, reg: 'mainland' });
    // Little Havana
    segs.push({ axis: 'x', coord: 415, min: -625, max: -370, reg: 'mainland' });
    segs.push({ axis: 'x', coord: 488, min: -625, max: -385, reg: 'mainland' });
    segs.push({ axis: 'z', coord: -444, min: 325, max: 488, reg: 'mainland' });
    segs.push({ axis: 'z', coord: -574, min: 300, max: 488, reg: 'mainland' });
    // Fort Vera Peninsula
    segs.push({ axis: 'x', coord: 415, min: -320, max: 250, reg: 'fort_vera' });
    // Palma Keys Island
    segs.push({ axis: 'z', coord: 505, min: -215, max: 25, reg: 'palma_keys' });
    segs.push({ axis: 'z', coord: 632, min: -215, max: 25, reg: 'palma_keys' });
    segs.push({ axis: 'x', coord: -215, min: 505, max: 632, reg: 'palma_keys' });
    segs.push({ axis: 'x', coord: -140, min: 485, max: 632, reg: 'palma_keys' });
    segs.push({ axis: 'x', coord: 25, min: 505, max: 632, reg: 'palma_keys' });
    // Starfish Island
    segs.push({ axis: 'x', coord: 415, min: 438, max: 625, reg: 'starfish' });
    segs.push({ axis: 'x', coord: 312, min: 466, max: 612, reg: 'starfish' });
    segs.push({ axis: 'z', coord: 612, min: 305, max: 445, reg: 'starfish' });
    segs.push({ axis: 'z', coord: 464, min: 312, max: 415, reg: 'starfish' });

    const candidates: { x: number; z: number; yaw: number; sameReg: boolean }[] = [];
    for (const s of segs) {
      if (requireSameRegion && anchorReg !== 'water' && s.reg !== anchorReg) continue;
      const distPerp = s.axis === 'x' ? Math.abs(anchorZ - s.coord) : Math.abs(anchorX - s.coord);
      if (distPerp > maxDist) continue;
      // Sample 2–3 points along the segment around the closest projection
      const proj = THREE.MathUtils.clamp(s.axis === 'x' ? anchorX : anchorZ, s.min, s.max);
      const offsets = [-95, -68, -42, 0, 42, 68, 95];
      for (const off of offsets) {
        const along = THREE.MathUtils.clamp(proj + off, s.min, s.max);
        const cx = s.axis === 'x' ? along : s.coord;
        const cz = s.axis === 'x' ? s.coord : along;
        const d = Math.hypot(cx - anchorX, cz - anchorZ);
        if (d < minDist || d > maxDist) continue;
        if (!this.isVehicleSpawnSpotValid(cx, cz, 2.5)) continue;
        const yaw =
          s.axis === 'x'
            ? anchorX >= cx
              ? Math.PI / 2
              : -Math.PI / 2
            : anchorZ >= cz
            ? 0
            : Math.PI;
        candidates.push({ x: cx, z: cz, yaw, sameReg: s.reg === anchorReg });
      }
    }

    if (candidates.length > 0) {
      const pick = candidates[Math.floor(Math.random() * candidates.length)];
      return { x: pick.x, z: pick.z, yaw: pick.yaw };
    }

    // Radial dry-land fallback in the same region (covers beaches, countryside, airport aprons, off-road areas!)
    const startAngle = Math.random() * Math.PI * 2;
    for (let r = minDist; r <= maxDist + 35; r += 14) {
      for (let i = 0; i < 20; i++) {
        const a = startAngle + (i / 20) * Math.PI * 2;
        const cx = THREE.MathUtils.clamp(anchorX + Math.cos(a) * r, WORLD_BOUNDS.minX + 18, WORLD_BOUNDS.maxX - 18);
        const cz = THREE.MathUtils.clamp(anchorZ + Math.sin(a) * r, WORLD_BOUNDS.minZ + 18, WORLD_BOUNDS.maxZ - 18);
        if (requireSameRegion && anchorReg !== 'water' && this.getLandRegion(cx, cz) !== anchorReg) continue;
        if (!this.isVehicleSpawnSpotValid(cx, cz, 2.6)) continue;
        return { x: cx, z: cz, yaw: Math.atan2(anchorX - cx, anchorZ - cz) };
      }
    }

    if (requireSameRegion) {
      return this.findSafeRoadSpawnNear(anchorX, anchorZ, minDist, maxDist + 45, false);
    }
    return null;
  }

  /** Finds a clean open-water spawn point for Coast Guard / Police Interceptor Boats! */
  public findSafeWaterSpawnNear(
    anchorX: number,
    anchorZ: number,
    minDist = 56,
    maxDist = 135
  ): { x: number; z: number; yaw: number } | null {
    const startAngle = Math.random() * Math.PI * 2;
    for (let r = minDist; r <= maxDist; r += 14) {
      for (let i = 0; i < 24; i++) {
        const a = startAngle + (i / 24) * Math.PI * 2;
        const wx = THREE.MathUtils.clamp(anchorX + Math.cos(a) * r, OCEAN_BOUNDS.minX + 25, OCEAN_BOUNDS.maxX - 25);
        const wz = THREE.MathUtils.clamp(anchorZ + Math.sin(a) * r, OCEAN_BOUNDS.minZ + 25, OCEAN_BOUNDS.maxZ - 25);
        if (
          this.isDeepWater(wx, wz) &&
          this.isInWater(wx + 5, wz) &&
          this.isInWater(wx - 5, wz) &&
          this.isInWater(wx, wz + 5) &&
          this.isInWater(wx, wz - 5)
        ) {
          return { x: wx, z: wz, yaw: Math.atan2(anchorX - wx, anchorZ - wz) };
        }
      }
    }
    return null;
  }

  private isInsideTunnelCutout(x: number, z: number, altitude: number, t: MountainTunnelCutout): boolean {
    if (altitude >= t.clearHeight) return false;
    if (t.axis === 'x') {
      return Math.abs(x - t.centerX) <= t.halfLength && Math.abs(z - t.centerZ) <= t.halfWidth;
    }
    return Math.abs(z - t.centerZ) <= t.halfLength && Math.abs(x - t.centerX) <= t.halfWidth;
  }

  /** Keeps third-person camera cleanly inside tunnel ceiling & walls while driving through a mountain tunnel. */
  public clampCameraInTunnels(pos: THREE.Vector3, playerX: number, playerY: number, playerZ: number): void {
    for (let i = 0; i < this.tunnels.length; i++) {
      const t = this.tunnels[i];
      if (!this.isInsideTunnelCutout(playerX, playerZ, playerY, t)) continue;
      if (t.axis === 'x') {
        if (Math.abs(pos.x - t.centerX) <= t.halfLength) {
          pos.z = THREE.MathUtils.clamp(pos.z, t.centerZ - t.halfWidth + 0.7, t.centerZ + t.halfWidth - 0.7);
          pos.y = Math.min(pos.y, t.clearHeight - 0.75);
        }
      } else if (Math.abs(pos.z - t.centerZ) <= t.halfLength) {
        pos.x = THREE.MathUtils.clamp(pos.x, t.centerX - t.halfWidth + 0.7, t.centerX + t.halfWidth - 0.7);
        pos.y = Math.min(pos.y, t.clearHeight - 0.75);
      }
    }
  }

  public resolveCircleCollision(
    x: number,
    z: number,
    radius: number,
    altitude = 0,
    allowOcean = false
  ): { x: number; z: number; hit: boolean; normalX: number; normalZ: number } {
    let outX = x;
    let outZ = z;
    let hit = false;
    let normalX = 0;
    let normalZ = 0;

    const bounds = allowOcean ? OCEAN_BOUNDS : WORLD_BOUNDS;
    if (outX < bounds.minX + radius) {
      outX = bounds.minX + radius;
      hit = true;
      normalX = 1;
    } else if (outX > bounds.maxX - radius) {
      outX = bounds.maxX - radius;
      hit = true;
      normalX = -1;
    }
    if (outZ < bounds.minZ + radius) {
      outZ = bounds.minZ + radius;
      hit = true;
      normalZ = 1;
    } else if (outZ > bounds.maxZ - radius) {
      outZ = bounds.maxZ - radius;
      hit = true;
      normalZ = -1;
    }

    const candidates = this.colliderGrid
      ? (this.colliderGrid.queryCircle(outX, outZ, radius + 1.5, this.queryBuf), this.queryBuf)
      : this.colliders;

    for (let i = 0; i < candidates.length; i++) {
      const box = candidates[i];
      if (altitude > box.height + 0.6) continue;

      const closestX = Math.max(box.minX, Math.min(outX, box.maxX));
      const closestZ = Math.max(box.minZ, Math.min(outZ, box.maxZ));
      const dx = outX - closestX;
      const dz = outZ - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        hit = true;
        if (distSq > 0.00001) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          const nx = dx / dist;
          const nz = dz / dist;
          outX += nx * push;
          outZ += nz * push;
          normalX = nx;
          normalZ = nz;
        } else {
          const dLeft = Math.abs(outX - box.minX);
          const dRight = Math.abs(box.maxX - outX);
          const dTop = Math.abs(outZ - box.minZ);
          const dBottom = Math.abs(box.maxZ - outZ);
          const minD = Math.min(dLeft, dRight, dTop, dBottom);
          if (minD === dLeft) {
            outX = box.minX - radius;
            normalX = -1;
          } else if (minD === dRight) {
            outX = box.maxX + radius;
            normalX = 1;
          } else if (minD === dTop) {
            outZ = box.minZ - radius;
            normalZ = -1;
          } else {
            outZ = box.maxZ + radius;
            normalZ = 1;
          }
        }
      }
    }

    // Solid polygonal 3D collision for ALL mountains (height-tapered cone matching visual geometry + tunnel cutouts!)
    const sampleY = Math.max(0, altitude);
    for (let i = 0; i < this.mountainColliders.length; i++) {
      const m = this.mountainColliders[i];
      const topY = m.baseY + m.height;
      if (sampleY >= topY - 0.5) continue;

      const frac = Math.max(0, Math.min(1, (topY - sampleY) / m.height));
      const rAtY = m.baseRadius * frac;
      if (rAtY < 0.5) continue;

      const dx = outX - m.x;
      const dz = outZ - m.z;
      const maxR = rAtY + radius;
      const distSq = dx * dx + dz * dz;
      if (distSq >= maxR * maxR) continue;

      // Skip mountain rock collision inside carved tunnel bores (tunnel walls handle lateral guidance!)
      if (m.tunnels) {
        let inTunnel = false;
        for (let k = 0; k < m.tunnels.length; k++) {
          if (this.isInsideTunnelCutout(outX, outZ, sampleY, m.tunnels[k])) {
            inTunnel = true;
            break;
          }
        }
        if (inTunnel) continue;
      }

      const dist = Math.sqrt(distSq);
      const sector = (Math.PI * 2) / m.sides;
      const rawAngle = Math.atan2(dx, dz) - m.rotY;
      const wrapped = ((rawAngle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      const sectorIdx = Math.floor(wrapped / sector);
      const fromMid = wrapped - (sectorIdx + 0.5) * sector;
      const apothem = rAtY * Math.cos(sector * 0.5);
      const polyR = apothem / Math.max(0.5, Math.cos(fromMid));

      if (dist < polyR + radius) {
        const midAngle = (sectorIdx + 0.5) * sector + m.rotY;
        const fnx = Math.sin(midAngle);
        const fnz = Math.cos(midAngle);
        const proj = dx * fnx + dz * fnz;
        const push = apothem + radius - proj;
        if (push > 0) {
          outX += fnx * push;
          outZ += fnz * push;
          hit = true;
          normalX = fnx;
          normalZ = fnz;
        }
      }
    }

    // Solid rock ridge overhead above tunnels (prevents helicopters/planes flying through rock above tunnel roof!)
    for (let i = 0; i < this.tunnels.length; i++) {
      const t = this.tunnels[i];
      if (sampleY < t.clearHeight || sampleY > t.ceilingTopY) continue;
      const minX = t.axis === 'x' ? t.centerX - t.halfLength + 2.5 : t.centerX - t.halfWidth - 1.5;
      const maxX = t.axis === 'x' ? t.centerX + t.halfLength - 2.5 : t.centerX + t.halfWidth + 1.5;
      const minZ = t.axis === 'x' ? t.centerZ - t.halfWidth - 1.5 : t.centerZ - t.halfLength + 2.5;
      const maxZ = t.axis === 'x' ? t.centerZ + t.halfWidth + 1.5 : t.centerZ + t.halfLength - 2.5;
      const closestX = Math.max(minX, Math.min(outX, maxX));
      const closestZ = Math.max(minZ, Math.min(outZ, maxZ));
      const dx = outX - closestX;
      const dz = outZ - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < radius * radius) {
        hit = true;
        if (distSq > 0.00001) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          const nx = dx / dist;
          const nz = dz / dist;
          outX += nx * push;
          outZ += nz * push;
          normalX = nx;
          normalZ = nz;
        } else {
          const dLeft = Math.abs(outX - minX);
          const dRight = Math.abs(maxX - outX);
          const dTop = Math.abs(outZ - minZ);
          const dBottom = Math.abs(maxZ - outZ);
          const minD = Math.min(dLeft, dRight, dTop, dBottom);
          if (minD === dLeft) {
            outX = minX - radius;
            normalX = -1;
          } else if (minD === dRight) {
            outX = maxX + radius;
            normalX = 1;
          } else if (minD === dTop) {
            outZ = minZ - radius;
            normalZ = -1;
          } else {
            outZ = maxZ + radius;
            normalZ = 1;
          }
        }
      }
    }

    return { x: outX, z: outZ, hit, normalX, normalZ };
  }

  public raycastColliders(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number): number {
    let closest = maxDist;
    const invX = Math.abs(dir.x) > 1e-6 ? 1 / dir.x : 1e9;
    const invY = Math.abs(dir.y) > 1e-6 ? 1 / dir.y : 1e9;
    const invZ = Math.abs(dir.z) > 1e-6 ? 1 / dir.z : 1e9;

    for (const b of this.colliders) {
      const tx1 = (b.minX - origin.x) * invX;
      const tx2 = (b.maxX - origin.x) * invX;
      let tmin = Math.min(tx1, tx2);
      let tmax = Math.max(tx1, tx2);

      const ty1 = (0 - origin.y) * invY;
      const ty2 = (b.height - origin.y) * invY;
      tmin = Math.max(tmin, Math.min(ty1, ty2));
      tmax = Math.min(tmax, Math.max(ty1, ty2));

      const tz1 = (b.minZ - origin.z) * invZ;
      const tz2 = (b.maxZ - origin.z) * invZ;
      tmin = Math.max(tmin, Math.min(tz1, tz2));
      tmax = Math.min(tmax, Math.max(tz1, tz2));

      if (tmax >= Math.max(0, tmin) && tmin < closest && tmin > 0) {
        closest = tmin;
      }
    }

    // Raycast against all solid mountain cones (respecting carved tunnel bores!)
    for (let i = 0; i < this.mountainColliders.length; i++) {
      const m = this.mountainColliders[i];
      const topY = m.baseY + m.height;
      // Fast AABB slab reject around cone bounding cylinder
      const tx1 = (m.x - m.baseRadius - origin.x) * invX;
      const tx2 = (m.x + m.baseRadius - origin.x) * invX;
      let tmin = Math.min(tx1, tx2);
      let tmax = Math.max(tx1, tx2);
      const tz1 = (m.z - m.baseRadius - origin.z) * invZ;
      const tz2 = (m.z + m.baseRadius - origin.z) * invZ;
      tmin = Math.max(tmin, Math.min(tz1, tz2));
      tmax = Math.min(tmax, Math.max(tz1, tz2));
      const ty1 = (m.baseY - origin.y) * invY;
      const ty2 = (topY - origin.y) * invY;
      tmin = Math.max(tmin, Math.min(ty1, ty2));
      tmax = Math.min(tmax, Math.max(ty1, ty2));
      if (tmax < Math.max(0, tmin) || tmin >= closest) continue;

      const tStart = Math.max(0.2, tmin);
      const tEnd = Math.min(closest, tmax);
      const step = 1.6;
      const sector = (Math.PI * 2) / m.sides;
      const cosHalf = Math.cos(sector * 0.5);
      for (let t = tStart; t <= tEnd; t += step) {
        const px = origin.x + dir.x * t;
        const py = origin.y + dir.y * t;
        const pz = origin.z + dir.z * t;
        if (py < m.baseY || py >= topY) continue;
        const rAtY = m.baseRadius * ((topY - py) / m.height);
        const dx = px - m.x;
        const dz = pz - m.z;
        const dist = Math.hypot(dx, dz);
        if (dist > rAtY) continue;
        const rawAngle = Math.atan2(dx, dz) - m.rotY;
        const wrapped = ((rawAngle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        const fromMid = wrapped - (Math.floor(wrapped / sector) + 0.5) * sector;
        const polyR = (rAtY * cosHalf) / Math.max(0.5, Math.cos(fromMid));
        if (dist <= polyR) {
          let inTunnel = false;
          if (m.tunnels) {
            for (let k = 0; k < m.tunnels.length; k++) {
              if (this.isInsideTunnelCutout(px, pz, py, m.tunnels[k])) {
                inTunnel = true;
                break;
              }
            }
          }
          if (!inTunnel) {
            closest = t;
            break;
          }
        }
      }
    }

    return closest;
  }

  /** Real building/container-occluded Line-of-Sight check used by Smart Police AI */
  public hasLineOfSight(
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number
  ): boolean {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dz = z2 - z1;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 1.2) return true;
    this.tmpRayOrigin.set(x1, y1, z1);
    this.tmpRayDir.set(dx / dist, dy / dist, dz / dist);
    const hitDist = this.raycastColliders(this.tmpRayOrigin, this.tmpRayDir, dist);
    return hitDist >= dist - 0.85;
  }

  public getFormattedClock(): string {
    const h = Math.floor(this.timeOfDay) % 24;
    const m = Math.floor((this.timeOfDay - Math.floor(this.timeOfDay)) * 60);
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
  }

  /**
   * Builds 6 diverse outer islands of varying shapes & sizes around Santa Vera,
   * including the quiet Desert Village Island (-180, 820) with ordinary built houses.
   */
  private buildOuterArchipelago(): void {
    const sandMat = new THREE.MeshStandardMaterial({ color: 0xe2c792, roughness: 0.92 });
    const desertSandMat = new THREE.MeshStandardMaterial({ color: 0xd9b382, roughness: 0.94 });
    const desertRockMat = new THREE.MeshStandardMaterial({ color: 0xb07d56, roughness: 0.9 });
    const grassMat = new THREE.MeshStandardMaterial({ color: 0x3f7d3a, roughness: 0.9 });
    const basaltMat = new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.88 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c5333, roughness: 0.85 });
    const adobeMat = new THREE.MeshStandardMaterial({ color: 0xe8d5b7, roughness: 0.86 });
    const timberHouseMat = new THREE.MeshStandardMaterial({ color: 0xc99c6b, roughness: 0.84 });
    const roofTileMat = new THREE.MeshStandardMaterial({ color: 0xa44a32, roughness: 0.78 });
    const roofShingleMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.82 });
    const winLitMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfbbf24,
      emissiveIntensity: 0.35,
      roughness: 0.3,
    });
    const cactusMat = new THREE.MeshStandardMaterial({ color: 0x3b7a3e, roughness: 0.85 });
    const pineMat = new THREE.MeshStandardMaterial({ color: 0x1e5631, roughness: 0.88 });

    const addCylinderIsland = (x: number, z: number, rx: number, rz: number, h: number, mat: THREE.Material) => {
      const geo = new THREE.CylinderGeometry(1, 1.06, h, 28);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.scale.set(rx, 1, rz);
      mesh.position.set(x, h * 0.5 - 0.55, z);
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    };

    const addCactus = (x: number, z: number, scale = 1) => {
      const g = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28 * scale, 0.32 * scale, 3.2 * scale, 8), cactusMat);
      trunk.position.y = 1.6 * scale;
      g.add(trunk);
      const arm1 = new THREE.Mesh(new THREE.CylinderGeometry(0.2 * scale, 0.22 * scale, 1.3 * scale, 7), cactusMat);
      arm1.position.set(0.45 * scale, 2.0 * scale, 0);
      arm1.rotation.z = -0.5;
      g.add(arm1);
      const arm2 = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * scale, 0.2 * scale, 1.1 * scale, 7), cactusMat);
      arm2.position.set(-0.42 * scale, 1.7 * scale, 0);
      arm2.rotation.z = 0.55;
      g.add(arm2);
      g.position.set(x, 0.25, z);
      this.scene.add(g);
    };

    const addPineTree = (x: number, z: number, scale = 1) => {
      const g = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.25 * scale, 0.38 * scale, 2.2 * scale, 7), woodMat);
      trunk.position.y = 1.1 * scale;
      g.add(trunk);
      for (let i = 0; i < 3; i++) {
        const cone = new THREE.Mesh(
          new THREE.ConeGeometry((2.1 - i * 0.45) * scale, (2.8 - i * 0.3) * scale, 8),
          pineMat
        );
        cone.position.y = (2.6 + i * 1.45) * scale;
        cone.castShadow = true;
        g.add(cone);
      }
      g.position.set(x, 0.25, z);
      this.scene.add(g);
    };

    const addOrdinaryHouse = (x: number, z: number, yaw: number, w: number, d: number, h: number, useAdobe: boolean) => {
      const g = new THREE.Group();
      const wallMat = useAdobe ? adobeMat : timberHouseMat;
      const roofMat = useAdobe ? roofTileMat : roofShingleMat;

      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
      body.position.y = h * 0.5;
      body.castShadow = true;
      body.receiveShadow = true;
      g.add(body);

      // Pitched roof
      const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.76, 2.6, 4), roofMat);
      roof.position.y = h + 1.3;
      roof.rotation.y = Math.PI * 0.25;
      roof.castShadow = true;
      g.add(roof);

      // Front porch
      const porch = new THREE.Mesh(new THREE.BoxGeometry(w * 0.65, 0.3, 2.2), woodMat);
      porch.position.set(0, 0.15, d * 0.5 + 1.1);
      g.add(porch);

      // Door & windows
      const door = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.2, 0.15), woodMat);
      door.position.set(0, 1.1, d * 0.5 + 0.05);
      g.add(door);

      const win1 = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.1, 0.15), winLitMat);
      win1.position.set(-w * 0.28, h * 0.55, d * 0.5 + 0.05);
      g.add(win1);

      const win2 = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.1, 0.15), winLitMat);
      win2.position.set(w * 0.28, h * 0.55, d * 0.5 + 0.05);
      g.add(win2);

      g.position.set(x, 0.35, z);
      g.rotation.y = yaw;
      this.scene.add(g);
      const r = Math.max(w, d) * 0.52;
      this.colliders.push({ minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r, height: h + 1.5 });
    };

    // 1. DESERT VILLAGE ISLAND (-180, 820) — quiet desert island with ordinary built houses
    addCylinderIsland(-180, 820, 108, 108, 0.9, desertSandMat);
    addCylinderIsland(-255, 800, 62, 62, 0.85, desertSandMat);
    addCylinderIsland(-105, 845, 58, 58, 0.85, desertSandMat);
    // Gentle desert dunes
    addCylinderIsland(-230, 855, 24, 18, 2.6, desertRockMat);
    addCylinderIsland(-120, 775, 20, 15, 2.2, desertRockMat);
    // Wooden boat dock on north shore
    const desertDock = new THREE.Mesh(new THREE.BoxGeometry(12, 0.45, 25), woodMat);
    desertDock.position.set(-180, 0.42, 707.5);
    desertDock.receiveShadow = true;
    this.scene.add(desertDock);

    // 6 Ordinary 1-2 story houses spaced out naturally (not crowded!)
    addOrdinaryHouse(-215, 780, 0.25, 9.5, 7.5, 4.2, true);
    addOrdinaryHouse(-155, 785, -0.3, 10.5, 8.0, 4.4, false);
    addOrdinaryHouse(-245, 815, 1.1, 8.5, 7.0, 3.8, true);
    addOrdinaryHouse(-175, 845, Math.PI - 0.15, 11.0, 8.2, 4.6, false);
    addOrdinaryHouse(-120, 835, -1.2, 9.0, 7.2, 4.0, true);
    addOrdinaryHouse(-205, 885, 0.4, 8.8, 7.4, 4.0, true);

    // Scattered cacti & desert rocks
    const cactusCoords: [number, number, number][] = [
      [-270, 790, 1.1], [-260, 835, 0.9], [-225, 750, 1.2], [-140, 755, 1.0],
      [-95, 860, 1.15], [-150, 895, 0.95], [-235, 890, 1.05], [-115, 810, 0.85],
    ];
    for (const [cx, cz, cs] of cactusCoords) addCactus(cx, cz, cs);

    // 2. CRESCENT ATOLL ISLAND (-930, -240)
    for (let i = 0; i < 11; i++) {
      const a = Math.PI * 0.35 + (i / 10) * Math.PI * 1.3;
      const ix = -930 + Math.cos(a) * 58;
      const iz = -240 + Math.sin(a) * 58;
      addCylinderIsland(ix, iz, 25, 25, 0.95, sandMat);
      if (i % 2 === 0) addPineTree(ix, iz, 0.9);
    }

    // 3. EMERALD PINE ISLAND (80, -920)
    addCylinderIsland(80, -920, 105, 54, 1.0, grassMat);
    addOrdinaryHouse(80, -920, 0, 9.0, 7.0, 4.0, false);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const px = 80 + Math.cos(a) * (42 + (i % 3) * 18);
      const pz = -920 + Math.sin(a) * (20 + (i % 2) * 12);
      addPineTree(px, pz, 0.9 + (i % 3) * 0.25);
    }

    // 4. BASALT SPIRE ISLAND (960, -160)
    addCylinderIsland(960, -160, 64, 86, 1.2, basaltMat);
    addCylinderIsland(960, -160, 32, 40, 6.5, basaltMat);
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 6.0, 16, 8), basaltMat);
    tower.position.set(960, 11, -160);
    tower.castShadow = true;
    this.scene.add(tower);
    this.colliders.push({ minX: 955, maxX: 965, minZ: -165, maxZ: -155, height: 18 });

    // 5. TWIN CORAL ISLETS (-860, 440)
    addCylinderIsland(-895, 430, 42, 42, 0.85, sandMat);
    addCylinderIsland(-820, 455, 36, 36, 0.85, sandMat);
    const sandbar = new THREE.Mesh(new THREE.BoxGeometry(20, 0.5, 20), sandMat);
    sandbar.position.set(-854, 0.05, 442);
    this.scene.add(sandbar);
    addCactus(-900, 425, 0.9);
    addPineTree(-820, 455, 1.0);

    // 6. STARLIGHT COVE ISLAND (900, 620)
    addCylinderIsland(900, 620, 68, 68, 0.95, sandMat);
    addCylinderIsland(955, 645, 44, 44, 0.9, grassMat);
    addOrdinaryHouse(950, 645, -0.8, 8.5, 7.0, 3.8, true);
    addPineTree(890, 600, 1.1);
    addPineTree(915, 640, 1.0);
  }

  /**
   * Builds 3 large new districts/territories: North Tech Valley, El Mirador Resort Island, and East Harbor Industrial.
   */
  private buildExtraDistricts(): void {
    const grassMat = new THREE.MeshStandardMaterial({ color: 0x2f6b3c, roughness: 0.9 });
    const sandMat = new THREE.MeshStandardMaterial({ color: 0xe2c792, roughness: 0.92 });
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.88 });
    const roadMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.82 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.7, roughness: 0.18 });
    const hotelMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.65 });
    const warehouseMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.78 });
    const accentMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.55 });

    const addGround = (x: number, z: number, w: number, d: number, mat: THREE.Material) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 1.0, d), mat);
      m.position.set(x, -0.1, z);
      m.receiveShadow = true;
      this.scene.add(m);
    };

    const addBuilding = (x: number, z: number, w: number, h: number, d: number, mat: THREE.Material) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      b.position.set(x, h * 0.5 + 0.35, z);
      b.castShadow = true;
      b.receiveShadow = true;
      this.scene.add(b);
      this.colliders.push({ minX: x - w * 0.5, maxX: x + w * 0.5, minZ: z - d * 0.5, maxZ: z + d * 0.5, height: h + 0.5 });
    };

    // 1. North Tech Valley (-1050..-680, -980..-640)
    addGround(-865, -810, 370, 340, grassMat);
    addGround(-865, -810, 340, 18, roadMat);
    addGround(-865, -810, 18, 310, roadMat);
    for (let i = 0; i < 4; i++) {
      addBuilding(-980 + i * 75, -900, 28, 34 + (i % 2) * 18, 28, glassMat);
      addBuilding(-980 + i * 75, -720, 26, 28 + ((i + 1) % 2) * 20, 26, glassMat);
    }

    // 2. El Mirador Resort Island (-1150..-780, 680..1020)
    addGround(-965, 850, 370, 340, sandMat);
    addGround(-965, 850, 330, 16, roadMat);
    for (let i = 0; i < 3; i++) {
      addBuilding(-1070 + i * 105, 760, 34, 24 + i * 6, 26, hotelMat);
      addBuilding(-1070 + i * 105, 940, 28, 16 + i * 4, 24, hotelMat);
    }

    // 3. East Harbor Industrial (780..1150, 120..480)
    addGround(965, 300, 370, 360, concreteMat);
    addGround(965, 300, 340, 18, roadMat);
    for (let i = 0; i < 3; i++) {
      addBuilding(850 + i * 110, 200, 42, 14, 30, warehouseMat);
      addBuilding(850 + i * 110, 400, 36, 12, 26, i === 1 ? accentMat : warehouseMat);
    }

    // 4. Grand Factory Complex (780..1150, -420..-120)
    addGround(965, -270, 370, 300, concreteMat);
    addGround(965, -270, 340, 16, roadMat);
    // Main factory hall + smokestacks + silos
    addBuilding(920, -270, 90, 18, 55, warehouseMat);
    addBuilding(1030, -270, 65, 14, 45, warehouseMat);
    for (const sx of [890, 920, 950]) {
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3.0, 38, 12), warehouseMat);
      stack.position.set(sx, 28, -285);
      stack.castShadow = true;
      this.scene.add(stack);
      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(1.1, 8, 8),
        new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.8 })
      );
      beacon.position.set(sx, 47.5, -285);
      this.scene.add(beacon);
    }
    for (const tx of [1010, 1035, 1060]) {
      const silo = new THREE.Mesh(new THREE.CylinderGeometry(7, 7, 22, 16), hotelMat);
      silo.position.set(tx, 11.5, -210);
      silo.castShadow = true;
      this.scene.add(silo);
      this.colliders.push({ minX: tx - 7, maxX: tx + 7, minZ: -217, maxZ: -203, height: 22 });
    }

    // 5. Huge District: WHY CITY (-1650..-1120, -480..480)
    addGround(-1385, 0, 530, 960, concreteMat);
    for (const rz of [-320, -160, 0, 160, 320]) {
      addGround(-1385, rz, 500, 18, roadMat);
    }
    for (const rx of [-1520, -1385, -1250]) {
      addGround(rx, 0, 18, 920, roadMat);
    }
    const whyNeonMat = new THREE.MeshStandardMaterial({
      color: 0xa855f7,
      emissive: 0x9333ea,
      emissiveIntensity: 0.9,
      roughness: 0.25,
    });
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 3; col++) {
        const bx = -1580 + col * 135;
        const bz = -390 + row * 240;
        const h = 38 + ((row + col) % 3) * 26;
        addBuilding(bx, bz, 44, h, 44, (row + col) % 2 === 0 ? glassMat : hotelMat);
        const crown = new THREE.Mesh(new THREE.BoxGeometry(45, 2.2, 45), whyNeonMat);
        crown.position.set(bx, h + 1.5, bz);
        this.scene.add(crown);
      }
    }

    // 6. Small Cozy District: Lyudin Dvor (-540..-360, -920..-740)
    addGround(-450, -830, 180, 180, grassMat);
    addGround(-450, -830, 150, 12, roadMat);
    addBuilding(-500, -880, 22, 9, 18, hotelMat);
    addBuilding(-400, -880, 22, 10, 18, hotelMat);
    addBuilding(-500, -780, 22, 8, 18, accentMat);
    addBuilding(-400, -780, 22, 9, 18, hotelMat);

    // 7. Paris City (1280..1820, -520..420)
    addGround(1550, -50, 540, 940, concreteMat);
    addGround(1550, -50, 24, 900, roadMat);
    addGround(1550, -50, 500, 20, roadMat);
    addGround(1550, 180, 500, 18, roadMat);
    const parisStoneMat = new THREE.MeshStandardMaterial({ color: 0xf1e7d0, roughness: 0.72 });
    const eiffelMat = new THREE.MeshStandardMaterial({ color: 0x92704e, metalness: 0.65, roughness: 0.35 });
    // Eiffel Tower at (1550, -50)
    const eiffelBase = new THREE.Mesh(new THREE.CylinderGeometry(10, 22, 42, 4), eiffelMat);
    eiffelBase.position.set(1550, 21.5, -50);
    eiffelBase.rotation.y = Math.PI * 0.25;
    eiffelBase.castShadow = true;
    this.scene.add(eiffelBase);
    const eiffelMid = new THREE.Mesh(new THREE.CylinderGeometry(4, 10, 44, 4), eiffelMat);
    eiffelMid.position.set(1550, 64, -50);
    eiffelMid.rotation.y = Math.PI * 0.25;
    this.scene.add(eiffelMid);
    const eiffelSpire = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 3.5, 32, 4), eiffelMat);
    eiffelSpire.position.set(1550, 102, -50);
    eiffelSpire.rotation.y = Math.PI * 0.25;
    this.scene.add(eiffelSpire);
    this.colliders.push({ minX: 1534, maxX: 1566, minZ: -66, maxZ: -34, height: 120 });
    // Arc de Triomphe at (1550, 180)
    addBuilding(1538, 180, 8, 22, 14, parisStoneMat);
    addBuilding(1562, 180, 8, 22, 14, parisStoneMat);
    addBuilding(1550, 180, 32, 8, 14, parisStoneMat);
    // Haussmannian Paris boulevards
    for (const pz of [-380, -220, 80, 310]) {
      addBuilding(1400, pz, 46, 20, 34, parisStoneMat);
      addBuilding(1700, pz, 46, 20, 34, parisStoneMat);
    }

    // 8. Big City: Moscow City (-550..550, -1750..-1150)
    addGround(0, -1450, 1100, 600, concreteMat);
    for (const mz of [-1620, -1450, -1280]) addGround(0, mz, 1060, 22, roadMat);
    for (const mx of [-360, 0, 360]) addGround(mx, -1450, 22, 560, roadMat);
    const moscowHeights = [75, 115, 95, 130, 85, 105];
    for (let i = 0; i < 6; i++) {
      const mx = -420 + i * 168;
      addBuilding(mx, -1540, 48, moscowHeights[i], 48, glassMat);
      addBuilding(mx, -1360, 44, moscowHeights[(i + 2) % 6] * 0.75, 44, i % 2 === 0 ? accentMat : glassMat);
    }

    // 9. British City (1180..1820, 580..1220)
    addGround(1500, 900, 640, 640, concreteMat);
    addGround(1500, 900, 600, 20, roadMat);
    addGround(1500, 900, 20, 600, roadMat);
    const brickMat = new THREE.MeshStandardMaterial({ color: 0x993d2b, roughness: 0.85 });
    // Big Ben Clock Tower at (1500, 900)
    addBuilding(1500, 900, 16, 78, 16, parisStoneMat);
    const clockFace = new THREE.Mesh(
      new THREE.BoxGeometry(16.6, 10, 16.6),
      new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfacc15, emissiveIntensity: 0.8 })
    );
    clockFace.position.set(1500, 64, 900);
    this.scene.add(clockFace);
    for (const bz of [700, 1100]) {
      addBuilding(1320, bz, 48, 22, 36, brickMat);
      addBuilding(1680, bz, 48, 22, 36, brickMat);
    }

    // 10. Old USA San Andreas District (-1750..-1150, -1350..-750)
    addGround(-1450, -1050, 600, 600, grassMat);
    addGround(-1450, -1050, 540, 18, roadMat);
    addGround(-1450, -1050, 18, 540, roadMat);
    const groveGreenMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.78 });
    for (let i = 0; i < 4; i++) {
      addBuilding(-1640 + i * 125, -1180, 26, 8, 20, i % 2 === 0 ? groveGreenMat : hotelMat);
      addBuilding(-1640 + i * 125, -920, 26, 8, 20, i % 2 === 1 ? groveGreenMat : hotelMat);
    }

    // Legendary Carl "CJ" Johnson Easter Egg Statue at Grove Street (-1450, -1050)
    const cjGroup = new THREE.Group();
    const cjPedestal = new THREE.Mesh(new THREE.BoxGeometry(4.5, 1.4, 4.5), concreteMat);
    cjPedestal.position.y = 0.7;
    cjGroup.add(cjPedestal);
    const cjJeans = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 1.6, 0.7),
      new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.8 })
    );
    cjJeans.position.y = 2.2;
    cjGroup.add(cjJeans);
    const cjTank = new THREE.Mesh(
      new THREE.BoxGeometry(1.2, 1.4, 0.75),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 })
    );
    cjTank.position.y = 3.7;
    cjGroup.add(cjTank);
    const cjHead = new THREE.Mesh(
      new THREE.BoxGeometry(0.75, 0.8, 0.75),
      new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.75 })
    );
    cjHead.position.y = 4.85;
    cjGroup.add(cjHead);
    const cjBandana = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.25, 0.8), groveGreenMat);
    cjBandana.position.y = 5.2;
    cjGroup.add(cjBandana);
    cjGroup.position.set(-1450, 0.4, -1050);
    this.scene.add(cjGroup);

    // 11. Secret Zombie Bio-Lab (780..1080, -860..-560)
    addGround(930, -710, 300, 300, concreteMat);
    addGround(930, -710, 260, 14, roadMat);
    addBuilding(930, -740, 75, 18, 48, warehouseMat);
    const bioGlowMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x16a34a,
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });
    for (const bx of [880, 915, 950, 985]) {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 11, 12), bioGlowMat);
      pod.position.set(bx, 6.0, -660);
      this.scene.add(pod);
      this.colliders.push({ minX: bx - 3.2, maxX: bx + 3.2, minZ: -663.2, maxZ: -656.8, height: 12 });
    }
  }

  /**
   * Spawns animated 3D animals (dogs, cats, bears, wolves, deer) across districts & islands.
   */
  private buildWildlifeAnimals(): void {
    const spawnAnimal = (
      kind: 'dog' | 'cat' | 'bear' | 'wolf' | 'deer',
      homeX: number,
      homeZ: number,
      radius: number,
      speed: number
    ) => {
      const g = new THREE.Group();
      const colorMap = {
        dog: 0xb45309,
        cat: 0xf97316,
        bear: 0x451a03,
        wolf: 0x64748b,
        deer: 0x92400e,
      };
      const scaleMap = { dog: 1.0, cat: 0.65, bear: 1.85, wolf: 1.15, deer: 1.35 };
      const s = scaleMap[kind];
      const mat = new THREE.MeshStandardMaterial({ color: colorMap[kind], roughness: 0.85 });

      const body = new THREE.Mesh(new THREE.BoxGeometry(0.55 * s, 0.45 * s, 1.05 * s), mat);
      body.position.y = 0.55 * s;
      body.castShadow = true;
      g.add(body);

      const head = new THREE.Mesh(new THREE.BoxGeometry(0.42 * s, 0.4 * s, 0.45 * s), mat);
      head.position.set(0, 0.78 * s, 0.62 * s);
      g.add(head);

      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.12 * s, 0.12 * s, 0.42 * s), mat);
      tail.position.set(0, 0.65 * s, -0.65 * s);
      tail.rotation.x = 0.45;
      g.add(tail);

      for (const lx of [-0.18 * s, 0.18 * s]) {
        for (const lz of [-0.35 * s, 0.35 * s]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14 * s, 0.42 * s, 0.14 * s), mat);
          leg.position.set(lx, 0.21 * s, lz);
          g.add(leg);
        }
      }

      g.position.set(homeX + radius, 0.35, homeZ);
      this.scene.add(g);
      this.animals.push({ group: g, homeX, homeZ, angle: Math.random() * Math.PI * 2, speed, radius });
    };

    // Dogs in Central Plaza, Grove Street & Lyudin Dvor
    spawnAnimal('dog', 0, 16, 12, 0.45);
    spawnAnimal('dog', -1450, -1050, 18, 0.5);
    spawnAnimal('dog', -450, -830, 14, 0.42);
    // Cats in Paris, Lyudin Dvor & Desert Island
    spawnAnimal('cat', 1550, -30, 10, 0.55);
    spawnAnimal('cat', -440, -820, 8, 0.6);
    spawnAnimal('cat', -180, 820, 14, 0.5);
    // Bears on Emerald Pine Island & North Hills
    spawnAnimal('bear', 80, -920, 22, 0.25);
    spawnAnimal('bear', -300, -450, 18, 0.22);
    // Wolves & Deer
    spawnAnimal('wolf', 90, -900, 26, 0.4);
    spawnAnimal('deer', 900, 620, 20, 0.38);
  }

  private updateAnimals(dt: number): void {
    for (const a of this.animals) {
      a.angle += a.speed * dt;
      const nx = a.homeX + Math.cos(a.angle) * a.radius;
      const nz = a.homeZ + Math.sin(a.angle) * a.radius;
      a.group.position.set(nx, 0.35 + Math.abs(Math.sin(a.angle * 8)) * 0.08, nz);
      a.group.rotation.y = -a.angle;
    }
  }

  /**
   * Builds a closed-loop city railway with 5 passenger stations & an animated 4-car train.
   */
  private buildRailwayAndTrain(): void {
    const R = 264;
    const pts: THREE.Vector3[] = [
      new THREE.Vector3(-R, 0.3, R),
      new THREE.Vector3(R, 0.3, R),
      new THREE.Vector3(R, 0.3, -R),
      new THREE.Vector3(-R, 0.3, -R),
    ];
    this.trainTrackPoints = pts;
    this.trainTrackLengths = [];
    let total = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const len = a.distanceTo(b);
      this.trainTrackLengths.push(len);
      total += len;
    }
    this.trainTotalLength = total;

    const ballastMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.95 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.75, roughness: 0.3 });
    const sleeperMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.9 });
    const platformMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85 });
    const yellowEdgeMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5 });
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.55 });

    // Build straight track segments + sleepers
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const len = this.trainTrackLengths[i];
      const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
      const yaw = Math.atan2(b.x - a.x, b.z - a.z);

      const segGroup = new THREE.Group();
      const bed = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.32, len), ballastMat);
      bed.position.y = 0.16;
      bed.receiveShadow = true;
      segGroup.add(bed);

      const railL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, len), railMat);
      railL.position.set(-0.9, 0.38, 0);
      segGroup.add(railL);

      const railR = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, len), railMat);
      railR.position.set(0.9, 0.38, 0);
      segGroup.add(railR);

      const sleeperCount = Math.floor(len / 4);
      for (let s = 0; s < sleeperCount; s++) {
        const sl = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.12, 0.35), sleeperMat);
        sl.position.set(0, 0.32, -len * 0.5 + s * 4 + 2);
        segGroup.add(sl);
      }

      segGroup.position.copy(mid);
      segGroup.rotation.y = yaw;
      this.scene.add(segGroup);
    }

    // 5 Train Stations along the loop
    const stationDefs = [
      { name: 'Центральный Юг', x: 0, z: R, dist: R, yaw: 0 },
      { name: 'Сол-Бич', x: R, z: 0, dist: R * 3, yaw: Math.PI * 0.5 },
      { name: 'Северный Вокзал', x: 0, z: -R, dist: R * 5, yaw: Math.PI },
      { name: 'Аэропорт SVX', x: -R, z: 0, dist: R * 7, yaw: -Math.PI * 0.5 },
      { name: 'Западный Парк', x: -R, z: 150, dist: R * 7 + 150, yaw: -Math.PI * 0.5 },
    ];
    this.trainStations = stationDefs.map((s) => ({ name: s.name, x: s.x, z: s.z, dist: s.dist }));

    for (const st of stationDefs) {
      const sg = new THREE.Group();
      const plat = new THREE.Mesh(new THREE.BoxGeometry(26, 0.9, 5.2), platformMat);
      plat.position.set(0, 0.45, 5.2);
      plat.receiveShadow = true;
      sg.add(plat);

      const edge = new THREE.Mesh(new THREE.BoxGeometry(26, 0.08, 0.45), yellowEdgeMat);
      edge.position.set(0, 0.92, 2.8);
      sg.add(edge);

      const canopy = new THREE.Mesh(new THREE.BoxGeometry(22, 0.25, 4.4), canopyMat);
      canopy.position.set(0, 4.2, 5.2);
      canopy.castShadow = true;
      sg.add(canopy);

      for (const px of [-8, 0, 8]) {
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 3.4, 8), railMat);
        pillar.position.set(px, 2.5, 5.2);
        sg.add(pillar);
      }

      sg.position.set(st.x, 0, st.z);
      sg.rotation.y = st.yaw;
      this.scene.add(sg);
    }

    // 4-Car Passenger Train (Locomotive + 3 Cars)
    const trainBodyMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, metalness: 0.45, roughness: 0.35 });
    const trainTrimMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.25, roughness: 0.4 });
    const trainWinMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.45,
      roughness: 0.2,
    });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 });

    this.trainCars = [];
    for (let c = 0; c < 4; c++) {
      const car = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(3.1, 3.2, 13.5), c === 0 ? trainBodyMat : trainTrimMat);
      body.position.y = 2.2;
      body.castShadow = true;
      car.add(body);

      const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.16, 0.55, 13.52), trainBodyMat);
      stripe.position.y = 1.65;
      car.add(stripe);

      const win = new THREE.Mesh(new THREE.BoxGeometry(3.18, 1.05, 11.2), trainWinMat);
      win.position.y = 2.65;
      car.add(win);

      const bogie1 = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.55, 2.2), darkMat);
      bogie1.position.set(0, 0.5, 4.2);
      car.add(bogie1);

      const bogie2 = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.55, 2.2), darkMat);
      bogie2.position.set(0, 0.5, -4.2);
      car.add(bogie2);

      if (c === 0) {
        const headlight = new THREE.Mesh(
          new THREE.BoxGeometry(1.8, 0.4, 0.2),
          new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfef08a, emissiveIntensity: 1.5 })
        );
        headlight.position.set(0, 1.4, 6.8);
        car.add(headlight);
      }

      this.scene.add(car);
      this.trainCars.push(car);
    }
    this.trainDist = R;
    this.trainSpeed = 18;
    this.updateTrain(0.016);
  }

  private sampleTrainTrack(dist: number): { x: number; y: number; z: number; yaw: number } {
    if (this.trainTotalLength <= 0 || this.trainTrackPoints.length === 0) {
      return { x: 0, y: 0.3, z: 264, yaw: 0 };
    }
    let d = ((dist % this.trainTotalLength) + this.trainTotalLength) % this.trainTotalLength;
    for (let i = 0; i < this.trainTrackPoints.length; i++) {
      const segLen = this.trainTrackLengths[i];
      if (d <= segLen || i === this.trainTrackPoints.length - 1) {
        const a = this.trainTrackPoints[i];
        const b = this.trainTrackPoints[(i + 1) % this.trainTrackPoints.length];
        const t = segLen > 0 ? d / segLen : 0;
        return {
          x: a.x + (b.x - a.x) * t,
          y: a.y + (b.y - a.y) * t,
          z: a.z + (b.z - a.z) * t,
          yaw: Math.atan2(b.x - a.x, b.z - a.z),
        };
      }
      d -= segLen;
    }
    return { x: 0, y: 0.3, z: 264, yaw: 0 };
  }

  private updateTrain(dt: number): void {
    if (this.trainCars.length === 0 || this.trainTotalLength <= 0) return;

    if (this.trainStopTimer > 0) {
      this.trainStopTimer -= dt;
      this.trainSpeed = 0;
    } else {
      // Check if approaching a station
      let nearStationIdx = -1;
      for (let i = 0; i < this.trainStations.length; i++) {
        const st = this.trainStations[i];
        const diff = Math.abs(
          ((this.trainDist - st.dist + this.trainTotalLength * 1.5) % this.trainTotalLength) -
            this.trainTotalLength * 0.5
        );
        if (diff < 2.2 && i !== this.trainLastStationIdx) {
          nearStationIdx = i;
          break;
        }
      }
      if (nearStationIdx >= 0) {
        this.trainStopTimer = 5.5;
        this.trainLastStationIdx = nearStationIdx;
        this.trainSpeed = 0;
      } else {
        this.trainSpeed = Math.min(32, this.trainSpeed + dt * 12);
        this.trainDist = (this.trainDist + this.trainSpeed * dt) % this.trainTotalLength;
      }
    }

    for (let c = 0; c < this.trainCars.length; c++) {
      const pose = this.sampleTrainTrack(this.trainDist - c * 19.0);
      this.trainCars[c].position.set(pose.x, pose.y, pose.z);
      this.trainCars[c].rotation.y = pose.yaw;
    }
  }

  public getTrainRideInfo(px: number, pz: number): {
    nearTrain: boolean;
    carPos: { x: number; y: number; z: number; yaw: number };
    stationName: string | null;
    isStopped: boolean;
  } {
    if (this.trainCars.length === 0) {
      return { nearTrain: false, carPos: { x: 0, y: 2, z: 264, yaw: 0 }, stationName: null, isStopped: false };
    }
    const car1 = this.trainCars[1] ?? this.trainCars[0];
    const dist = Math.hypot(px - car1.position.x, pz - car1.position.z);
    const stName =
      this.trainLastStationIdx >= 0 && this.trainStopTimer > 0
        ? this.trainStations[this.trainLastStationIdx]?.name ?? null
        : null;
    return {
      nearTrain: dist < 14,
      carPos: { x: car1.position.x, y: car1.position.y + 1.4, z: car1.position.z, yaw: car1.rotation.y },
      stationName: stName,
      isStopped: this.trainStopTimer > 0,
    };
  }
}
