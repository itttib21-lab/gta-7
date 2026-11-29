import * as THREE from 'three';
import {
  BLOCK_COORDS,
  BLOCK_SIZE,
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
  optimizeStaticScene,
  SceneOptimizationStats,
  SpatialColliderGrid,
} from './optimizer';
import { FacadeStyle, TextureLibrary } from './textures';
import { BoxCollider, BuildingFootprint, GraphicsQuality, TimePreset, WeatherType } from './types';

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
    zenith: 0x050918,
    horizon: 0x121c3d,
    fog: 0x0f1733,
    sunColor: 0x7094ff,
    sunInt: 0.68,
    hemiSky: 0x26356b,
    hemiGround: 0x090d1a,
    hemiInt: 0.58,
    winEmissive: 1.5,
    lampEmissive: 3.1,
    starOpacity: 1.0,
    nightFactor: 1.0,
  },
  {
    hour: 4.8,
    zenith: 0x101433,
    horizon: 0x3b2554,
    fog: 0x291d42,
    sunColor: 0x9988e0,
    sunInt: 0.62,
    hemiSky: 0x453b75,
    hemiGround: 0x141326,
    hemiInt: 0.62,
    winEmissive: 1.2,
    lampEmissive: 2.5,
    starOpacity: 0.65,
    nightFactor: 0.8,
  },
  {
    hour: 6.2,
    zenith: 0x2b5c9e,
    horizon: 0xff925c,
    fog: 0xd98772,
    sunColor: 0xffab66,
    sunInt: 1.55,
    hemiSky: 0xffbfa3,
    hemiGround: 0x362d42,
    hemiInt: 0.85,
    winEmissive: 0.45,
    lampEmissive: 0.8,
    starOpacity: 0.08,
    nightFactor: 0.25,
  },
  {
    hour: 8.6,
    zenith: 0x2a86dc,
    horizon: 0xb7e8ff,
    fog: 0x9bd6f2,
    sunColor: 0xfff5db,
    sunInt: 2.1,
    hemiSky: 0xc2ebff,
    hemiGround: 0x4b5563,
    hemiInt: 0.96,
    winEmissive: 0.12,
    lampEmissive: 0.12,
    starOpacity: 0.0,
    nightFactor: 0.0,
  },
  {
    hour: 13.5,
    zenith: 0x1e78d4,
    horizon: 0xa4e2ff,
    fog: 0x95d4f5,
    sunColor: 0xfffaf0,
    sunInt: 2.25,
    hemiSky: 0xd4f0ff,
    hemiGround: 0x525d6b,
    hemiInt: 1.0,
    winEmissive: 0.08,
    lampEmissive: 0.08,
    starOpacity: 0.0,
    nightFactor: 0.0,
  },
  {
    hour: 17.5,
    zenith: 0x3564a6,
    horizon: 0xffb16e,
    fog: 0xd89c78,
    sunColor: 0xffb975,
    sunInt: 1.95,
    hemiSky: 0xffcfa8,
    hemiGround: 0x3f3648,
    hemiInt: 0.92,
    winEmissive: 0.35,
    lampEmissive: 0.65,
    starOpacity: 0.0,
    nightFactor: 0.15,
  },
  {
    hour: 19.2,
    zenith: 0x241740,
    horizon: 0xff5a75,
    fog: 0x5e2859,
    sunColor: 0xff8152,
    sunInt: 1.4,
    hemiSky: 0xff8cb3,
    hemiGround: 0x221936,
    hemiInt: 0.82,
    winEmissive: 1.0,
    lampEmissive: 2.2,
    starOpacity: 0.28,
    nightFactor: 0.58,
  },
  {
    hour: 21.0,
    zenith: 0x0b1129,
    horizon: 0x201d45,
    fog: 0x161b3a,
    sunColor: 0x7094ff,
    sunInt: 0.72,
    hemiSky: 0x2b3a72,
    hemiGround: 0x0c1021,
    hemiInt: 0.62,
    winEmissive: 1.42,
    lampEmissive: 2.9,
    starOpacity: 0.85,
    nightFactor: 0.92,
  },
  {
    hour: 24.0,
    zenith: 0x050918,
    horizon: 0x121c3d,
    fog: 0x0f1733,
    sunColor: 0x7094ff,
    sunInt: 0.68,
    hemiSky: 0x26356b,
    hemiGround: 0x090d1a,
    hemiInt: 0.58,
    winEmissive: 1.5,
    lampEmissive: 3.1,
    starOpacity: 1.0,
    nightFactor: 1.0,
  },
];

export class CityWorld {
  public scene: THREE.Scene;
  public colliders: BoxCollider[] = [];
  public footprints: BuildingFootprint[] = [];
  public destructibles: DestructibleProp[] = [];
  public waterMesh!: THREE.Mesh;
  public chopperRotor?: THREE.Group;
  public chopperGroup?: THREE.Group;
  public payNSprayRing!: THREE.Mesh;
  public nightFactor = 0;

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
    dirX: number;
    dirZ: number;
  }[] = [];
  private portalRings: { ring: THREE.Mesh; beacon: THREE.Mesh }[] = [];
  public briefcaseMeshes: Map<number, THREE.Group> = new Map();

  // Living World Ambience (Helicopter, Neon Blimp, Seagulls, Sailing Boats, Traffic Lights, Beach Volleyball)
  private patrolHeli?: { group: THREE.Group; rotor: THREE.Group; strobe: THREE.Mesh; beam: THREE.Mesh };
  private blimpGroup?: THREE.Group;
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
    addRoot(this.beachVolleyball);
    addRoot(this.rainLines);
    addRoot(this.wetPuddlesGroup);
    for (const y of this.yachts) addRoot(y.group);
    for (const p of this.portalRings) {
      addRoot(p.ring);
      addRoot(p.beacon);
    }
    for (const bc of this.briefcaseMeshes.values()) addRoot(bc);
    for (const d of this.destructibles) addRoot(d.mesh);
    for (const g of this.seagulls) addRoot(g.group);
    for (const b of this.sailingBoats) addRoot(b.group);

    // Preserve exact Material instances that mutate at runtime (day/night glow, weather PBR & traffic lights)
    const dynamicMaterials = new Set<THREE.Material>();
    for (const m of this.windowMaterials) dynamicMaterials.add(m);
    for (const rm of this.wetRoadMats) dynamicMaterials.add(rm);
    for (const nt of this.neonTrimMats) dynamicMaterials.add(nt.mat);
    if (this.stormBeaconMat) dynamicMaterials.add(this.stormBeaconMat);
    if (this.wetPuddleMat) dynamicMaterials.add(this.wetPuddleMat);
    if (this.lampBulbMat) dynamicMaterials.add(this.lampBulbMat);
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

    // Spatial 340m x 340m static geometry batching + material deduplication!
    this.optimizationStats = optimizeStaticScene(this.scene, protectedRoots, dynamicMaterials, 340);
  }

  public setGraphicsProfile(quality: GraphicsQuality): void {
    const shadowsEnabled = quality === 'medium' || quality === 'high';
    this.sunLight.castShadow = shadowsEnabled;
    const shadowExtent = quality === 'high' ? 112 : 84;
    this.sunLight.shadow.camera.left = -shadowExtent;
    this.sunLight.shadow.camera.right = shadowExtent;
    this.sunLight.shadow.camera.top = shadowExtent;
    this.sunLight.shadow.camera.bottom = -shadowExtent;
    this.sunLight.shadow.camera.updateProjectionMatrix();

    const targetSize = quality === 'high' ? 1024 : 512;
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
    this.scene.background = new THREE.Color(0x2a86dc);
    this.scene.fog = new THREE.FogExp2(0x9bd6f2, 0.00145);

    this.hemiLight = new THREE.HemisphereLight(0xc2ebff, 0x4b5563, 0.96);
    this.scene.add(this.hemiLight);

    this.ambientLight = new THREE.AmbientLight(0x52607a, 0.35);
    this.scene.add(this.ambientLight);

    this.sunLight = new THREE.DirectionalLight(0xfff5db, 2.0);
    this.sunLight.position.set(140, 140, 80);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 1024;
    this.sunLight.shadow.mapSize.height = 1024;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 380;
    const d = 112;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0008;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Sky group follows player focus so sky dome, sun, moon & stars always feel infinitely distant
    this.skyGroup = new THREE.Group();
    this.scene.add(this.skyGroup);

    // Custom GLSL Procedural Sky Dome with Zenith->Horizon gradient + Solar halo
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uZenith: { value: new THREE.Color(0x2a86dc) },
        uHorizon: { value: new THREE.Color(0xb7e8ff) },
        uSunDir: { value: new THREE.Vector3(0.4, 0.6, 0.2).normalize() },
        uSunColor: { value: new THREE.Color(0xfff5db) },
        uSunGlow: { value: 0.6 },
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
        varying vec3 vLocalPos;
        void main() {
          float h = clamp(vLocalPos.y, 0.0, 1.0);
          float grad = pow(h, 0.55);
          vec3 col = mix(uHorizon, uZenith, grad);
          float sunAmt = max(dot(normalize(vLocalPos), normalize(uSunDir)), 0.0);
          col += uSunColor * pow(sunAmt, 14.0) * (0.48 * uSunGlow);
          col += uSunColor * pow(sunAmt, 120.0) * (0.9 * uSunGlow);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(620, 28, 18), this.skyMat);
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

    // Expanded West & North playable terrain greenery (Steel City, Airport SVX, Vera-Ring, Serra-Alta & San Valley!)
    const grassMat = new THREE.MeshStandardMaterial({ map: this.textures.grass, roughness: 0.95 });
    const westStrip = new THREE.Mesh(new THREE.PlaneGeometry(460, 1080), grassMat);
    westStrip.rotation.x = -Math.PI / 2;
    westStrip.position.set(-494, -0.04, -150);
    westStrip.receiveShadow = true;
    this.scene.add(westStrip);

    const northStrip = new THREE.Mesh(new THREE.PlaneGeometry(1140, 440), grassMat);
    northStrip.rotation.x = -Math.PI / 2;
    northStrip.position.set(-150, -0.04, -482);
    northStrip.receiveShadow = true;
    this.scene.add(northStrip);

    // Towering Scenic Serra-Alta & Western Coastal Mountain Range framing the mega-map!
    const hillMat = new THREE.MeshStandardMaterial({ color: 0x264148, roughness: 0.94 });
    const hillPositions: [number, number, number, number][] = [
      [-760, -480, 148, 118],
      [-775, -200, 152, 128],
      [-770, 90, 146, 116],
      [-750, 320, 134, 96],
      [-510, -720, 152, 124],
      [-210, -735, 165, 138],
      [110, -730, 158, 128],
      [390, -700, 138, 106],
    ];
    for (const [hx, hz, hr, hh] of hillPositions) {
      const hill = new THREE.Mesh(new THREE.ConeGeometry(hr, hh, 7), hillMat);
      hill.position.set(hx, hh * 0.42, hz);
      this.scene.add(hill);
    }

    // Mountain ridge directly supporting the iconic "SANTA VERA" Hollywood-style landmark sign!
    const signHill = new THREE.Mesh(new THREE.ConeGeometry(108, 54, 8), hillMat);
    signHill.position.set(0, 21, -486);
    this.scene.add(signHill);
    const signStrutMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.7 });
    for (const sx of [-38, -14, 14, 38]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(1.4, 34, 1.4), signStrutMat);
      strut.position.set(sx, 26, -472.6);
      this.scene.add(strut);
    }

    // Giant Illuminated "SANTA VERA" Hollywood-style landmark sign towering over Serra-Alta Hills!
    this.addSignBoard(
      0,
      46,
      -472,
      96,
      18,
      0,
      'SANTA VERA',
      'ГОРОД МЕЧТЫ И ТЕНЕЙ',
      '#0f172a',
      '#f8fafc',
      '#05d9e8'
    );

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

  private buildRoadNetwork(): void {
    const minCoord = ROAD_COORDS[0];
    const maxCoord = ROAD_COORDS[ROAD_COORDS.length - 1];
    const segLen = BLOCK_SIZE;

    const roadNSMat = new THREE.MeshStandardMaterial({
      map: this.textures.roadNS,
      roughness: 0.85,
      metalness: 0.08,
    });
    const roadEWMat = new THREE.MeshStandardMaterial({
      map: this.textures.roadEW,
      roughness: 0.85,
      metalness: 0.08,
    });
    const interMat = new THREE.MeshStandardMaterial({
      map: this.textures.intersection,
      roughness: 0.86,
      metalness: 0.08,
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

    const railMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.5, metalness: 0.6 });
    const span = maxCoord - minCoord + 44;
    const westRail = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.9, span), railMat);
    westRail.position.set(-264, 0.45, 0);
    const northRail = new THREE.Mesh(new THREE.BoxGeometry(span, 0.9, 0.6), railMat);
    northRail.position.set(0, 0.45, -264);
    this.scene.add(westRail, northRail);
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
    const baseRoughness = isReflective ? 0.24 : style === 'modern' ? 0.55 : 0.74;
    const baseMetalness = isReflective ? 0.58 : style === 'industrial' ? 0.45 : 0.14;
    const wallMat = new THREE.MeshStandardMaterial({
      color: tintHex,
      map,
      emissive: new THREE.Color(0xffffff),
      emissiveMap,
      emissiveIntensity: 0.5,
      roughness: baseRoughness,
      metalness: baseMetalness,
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

      // Architectural Ground-Floor Storefront Podium, Lobby Glass & Entrance Canopy!
      if (h >= 9 && w >= 9 && d >= 9) {
        const plinthMat =
          style === 'deco' || style === 'mediterranean' || style === 'modern'
            ? trimStoneMat
            : new THREE.MeshStandardMaterial({ color: 0x1e2532, roughness: 0.72, metalness: 0.22 });
        const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.45, 3.6, d + 0.45), plinthMat);
        plinth.position.set(x, 1.8, z);
        const lobbyGlass = new THREE.Mesh(
          new THREE.BoxGeometry(w + 0.52, 2.35, d + 0.52),
          new THREE.MeshStandardMaterial({
            color: 0x0f1f33,
            emissive: style === 'neon' ? 0x3b0764 : 0x261d12,
            emissiveIntensity: 0.5,
            roughness: 0.16,
            metalness: 0.85,
          })
        );
        lobbyGlass.position.set(x, 1.65, z);
        const beltCornice = new THREE.Mesh(new THREE.BoxGeometry(w + 0.9, 0.42, d + 0.9), plinthMat);
        beltCornice.position.set(x, 3.72, z);
        group.add(plinth, lobbyGlass, beltCornice);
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

    this.scene.add(group);
    this.colliders.push({
      minX: x - w * 0.5,
      maxX: x + w * 0.5,
      minZ: z - d * 0.5,
      maxZ: z + d * 0.5,
      height: topH,
      tag: landmark ?? 'building',
    });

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
      new THREE.BoxGeometry(BLOCK_SIZE - 4, 0.28, BLOCK_SIZE - 4),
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
      new THREE.BoxGeometry(BLOCK_SIZE - 4, 0.28, BLOCK_SIZE - 4),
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

    // 3) Vast Sparkling Turquoise Ocean (East, South & Bay around Palma Keys, Bayside Marina & Fort Vera!)
    const waterGeo = new THREE.PlaneGeometry(2100, 2000, 20, 20);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x0b6b94,
      emissive: 0x062c44,
      emissiveIntensity: 0.42,
      roughness: 0.16,
      metalness: 0.58,
    });
    this.waterMesh = new THREE.Mesh(waterGeo, waterMat);
    this.waterMesh.position.set(360, -0.45, 160);
    this.scene.add(this.waterMesh);

    // 4) Grand Wooden Sunset Pier extending flush from Boardwalk out into Ocean at z = 0 (x: 271..406)
    const pierWoodMat = new THREE.MeshStandardMaterial({ color: 0x7c5333, roughness: 0.85 });
    const pierDeck = new THREE.Mesh(new THREE.BoxGeometry(135, 0.55, 13), pierWoodMat);
    pierDeck.position.set(338.5, 0.44, 0);
    pierDeck.receiveShadow = true;
    this.scene.add(pierDeck);

    // Smooth entry ramp connecting boardwalk asphalt cleanly onto wooden pier deck
    const pierRamp = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.25, 13), pierWoodMat);
    pierRamp.position.set(270, 0.22, 0);
    pierRamp.rotation.z = 0.09;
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
        const bar = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.04, 12), whiteStripeMat);
        bar.position.set(-424 + k * 3.8, 0.24, tz);
        this.scene.add(bar);
      }
    }
    for (let rz = -196; rz <= 118; rz += 22) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.04, 11), whiteStripeMat);
      dash.position.set(-424, 0.24, rz);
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
      new THREE.BoxGeometry(192, 0.18, 152),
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

    // 3 Luxury Mediterranean Cliffside Mansions with Turquoise Pools!
    // Center Villa at (115, -360) hosts the interactive 'Вилла Серра-Альта' safehouse at (115, -334)!
    const poolMat = new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x0891b2,
      emissiveIntensity: 0.45,
      roughness: 0.12,
      metalness: 0.4,
    });
    const villas: [number, number, string?][] = [
      [115, -362, 'safehouse'],
      [18, -365, undefined],
      [212, -362, undefined],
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
    this.addSignBoard(115, 9.2, -349.4, 20, 3.4, 0, 'ВИЛЛА СЕРРА-АЛЬТА', 'УБЕЖИЩЕ НА ХОЛМАХ', '#052e16', '#86efac', '#4ade80');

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
    this.buildHighwayDirectionGantries();
  }

  /**
   * GTA-VI EXPANSION DISTRICT 1: НЕОН-ЧАЙНАТАУН (Crimson Paifang Arch, Lantern Canopies & Viki's Hacker Loft)
   */
  private buildNeonChinatownLandmarks(): void {
    const redMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.42, metalness: 0.28 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3, metalness: 0.72 });
    const lanternMat = this.getNeonTrimMaterial(0xf43f5e);
    const goldNeon = this.getNeonTrimMaterial(0xfacc15);

    // Ceremonial Paifang Gate spanning the Chinatown avenue (x = -175, z = -175)
    const gx = LANDMARKS.chinatownArch.x;
    const gz = LANDMARKS.chinatownArch.z;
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
      [148, -305, 22, 18, 12, 'l_wing'],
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
    const rampLight = new THREE.Mesh(new THREE.BoxGeometry(9.8, 0.35, 0.45), goldNeon);
    rampLight.position.set(cx, 2.35, cz + 49);
    this.scene.add(ramp, rampLight);
    this.stuntRamps.push({
      x: cx,
      z: cz + 56,
      halfW: 5.0,
      halfL: 7.2,
      height: 3.1,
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
    mainBlvd.position.set(-565, 0.032, 24);
    mainBlvd.receiveShadow = true;
    this.scene.add(mainBlvd);

    for (const cz of [-175, 165, 248]) {
      const conn = new THREE.Mesh(new THREE.PlaneGeometry(165, 16), asphaltEWMat);
      conn.rotation.x = -Math.PI / 2;
      conn.position.set(-512, 0.03, cz);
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

    // Bridge side guardrails (keep cars cleanly on the bridge from boardwalk to island!)
    for (const rz of [-150.2, -129.8]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(208, 1.35, 0.85), railMat);
      curb.position.set(368, 0.9, rz);
      this.scene.add(curb);
      this.colliders.push({ minX: 266, maxX: 470, minZ: rz - 0.5, maxZ: rz + 0.5, height: 2.2, tag: 'bridge_rail' });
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
    const islandGreen = new THREE.Mesh(new THREE.BoxGeometry(182, 0.2, 298), grassMat);
    islandGreen.position.set(566, 0.0, -86);
    islandGreen.receiveShadow = true;
    this.scene.add(islandGreen);

    // Resort Palma Boulevard Loop (N-S at x=505 & x=632, E-W at z=-215, z=-140 & z=25)
    for (const rx of [505, 632]) {
      const roadNS = new THREE.Mesh(new THREE.PlaneGeometry(16, 256), asphaltNSMat);
      roadNS.rotation.x = -Math.PI / 2;
      roadNS.position.set(rx, 0.13, -95);
      roadNS.receiveShadow = true;
      this.scene.add(roadNS);
    }
    for (const rz of [-215, -140, 25]) {
      const roadEW = new THREE.Mesh(new THREE.PlaneGeometry(142, 16), asphaltEWMat);
      roadEW.rotation.x = -Math.PI / 2;
      roadEW.position.set(568, 0.132, rz);
      roadEW.receiveShadow = true;
      this.scene.add(roadEW);
    }
    // Connector strip from Golden Bridge onto Palma Boulevard West
    const bridgeLanding = new THREE.Mesh(new THREE.PlaneGeometry(46, 18), asphaltEWMat);
    bridgeLanding.rotation.x = -Math.PI / 2;
    bridgeLanding.position.set(486, 0.135, -140);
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

    // Гранд-Отель «Пальма-Кис» (Twin White Luxury Resort Towers + Grounded Lobby Podium + Skybridge!)
    this.addBuilding(598, -196, 22, 22, 38, 'modern', 0xffffff, 'safehouse', 0x2dd4bf, { balconies: true, stepped: true });
    this.addBuilding(634, -196, 22, 22, 34, 'modern', 0xffffff, 'safehouse', 0x38bdf8, { balconies: true, stepped: true });
    // Luxury Grand Lobby Podium uniting both hotel towers (so the Grand Hotel sign is solidly mounted!)
    const lobbyPodium = new THREE.Mesh(
      new THREE.BoxGeometry(36, 13.2, 20),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35, metalness: 0.25 })
    );
    lobbyPodium.position.set(616, 6.6, -196);
    lobbyPodium.castShadow = true;
    lobbyPodium.receiveShadow = true;
    const lobbyGlass = new THREE.Mesh(
      new THREE.BoxGeometry(26, 7.2, 20.3),
      new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.14, metalness: 0.85 })
    );
    lobbyGlass.position.set(616, 4.2, -196);
    this.scene.add(lobbyPodium, lobbyGlass);
    this.colliders.push({ minX: 598, maxX: 634, minZ: -206, maxZ: -186, height: 13.2, tag: 'palma_lobby' });

    const skybridge = new THREE.Mesh(
      new THREE.BoxGeometry(20, 4.2, 9),
      new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.18, metalness: 0.82 })
    );
    skybridge.position.set(616, 24, -196);
    this.scene.add(skybridge);
    this.addSignBoard(616, 10.8, -185.7, 24, 4.0, 0, 'ГРАНД-ОТЕЛЬ ПАЛЬМА-КИС', 'ЛЮКСЫ • ПЛЯЖ • УБЕЖИЩЕ', '#0f172a', '#5eead4', '#2dd4bf');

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

    // Wide Suburban Highway-66 running E-W at z = -545 (x: -435..345)
    const hwy66 = new THREE.Mesh(new THREE.PlaneGeometry(785, 18), asphaltEWMat);
    hwy66.rotation.x = -Math.PI / 2;
    hwy66.position.set(-45, 0.032, -545);
    hwy66.receiveShadow = true;
    this.scene.add(hwy66);

    // 3 North-South mountain pass avenues linking Serra-Alta Highway (z=-305) -> Highway-66 (z=-545)
    for (const px of [-245, 35, 245]) {
      const pass = new THREE.Mesh(new THREE.PlaneGeometry(16, 250), asphaltNSMat);
      pass.rotation.x = -Math.PI / 2;
      pass.position.set(px, 0.028, -425);
      pass.receiveShadow = true;
      this.scene.add(pass);
    }

    // Cozy Suburban Houses with pitched terracotta roofs, driveways & backyard pools!
    const houseCoords: [number, number, number][] = [
      [-375, -586, 0xfef3c7],
      [-320, -586, 0xe0f2fe],
      [-270, -586, 0xfce7f3],
      [-190, -586, 0xdcfce7],
      [-120, -586, 0xffedd5],
      [-55, -586, 0xfef3c7],
      [92, -586, 0xe0f2fe],
      [152, -586, 0xfce7f3],
      [-355, -504, 0xffedd5],
      [-295, -504, 0xdcfce7],
      [-30, -504, 0xfef3c7],
    ];
    for (const [hx, hz, tint] of houseCoords) {
      this.addBuilding(hx, hz, 22, 16, 8.2, 'mediterranean', tint, 'suburbs', undefined, { pitchedRoof: true });
      // Driveway pad
      const drive = new THREE.Mesh(
        new THREE.PlaneGeometry(6.5, 22),
        new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.9 })
      );
      drive.rotation.x = -Math.PI / 2;
      drive.position.set(hx + 7, 0.02, hz > -545 ? hz - 18 : hz + 18);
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

    // Suburban Pine & Leafy Trees framing Highway-66
    for (let tx = -420; tx <= 330; tx += 44) {
      this.addLeafyTree(tx, -622);
      if (Math.abs(tx + 245) > 22 && Math.abs(tx - 35) > 22 && Math.abs(tx - 245) > 22) {
        this.addLeafyTree(tx + 15, -478);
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
    this.colliders.push({ minX: -215, maxX: -108, minZ: 477, maxZ: 499, height: 25, tag: 'cargo_ship' });
    this.footprints.push({ x: -162, z: 488, w: 96, d: 22, color: '#991b1b' });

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
    this.scene.add(g);

    this.stuntRamps.push({
      x,
      z,
      halfW: width * 0.5,
      halfL: length * 0.5,
      height,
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
      if (Math.abs(side) <= r.halfW + 0.5 && Math.abs(fwd) <= r.halfL + 0.6) {
        const t = THREE.MathUtils.clamp((fwd + r.halfL) / (r.halfL * 2), 0, 1);
        return {
          height: t * r.height,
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
        g.add(pole, arm, bulb);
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

    // 4. Flock of 14 Gliding Seagulls circling above Sol-Beach, Pier & Lighthouse Island!
    const gullMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.DoubleSide });
    const wingGeo = new THREE.BoxGeometry(0.95, 0.06, 0.36);
    const bodyGeo = new THREE.BoxGeometry(0.24, 0.16, 0.72);
    for (let i = 0; i < 14; i++) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(bodyGeo, gullMat);
      const wingL = new THREE.Mesh(wingGeo, gullMat);
      wingL.position.x = -0.48;
      const wingR = new THREE.Mesh(wingGeo, gullMat);
      wingR.position.x = 0.48;
      g.add(body, wingL, wingR);
      this.scene.add(g);
      this.seagulls.push({
        group: g,
        wingL,
        wingR,
        cx: i < 5 ? 320 : i < 10 ? 375 : 435,
        cz: i < 5 ? -90 + i * 42 : i < 10 ? 15 + (i - 5) * 35 : -85,
        r: 18 + (i % 4) * 9,
        h: 15 + (i % 5) * 4.5,
        speed: 0.36 + (i % 3) * 0.14,
        phase: i * 1.15,
      });
    }

    // 5. Sailing Speedboats & Coastal Sailboats gliding strictly along 100% open ocean corridors!
    const sailColors = [0xfef08a, 0x38bdf8, 0xff2a6d, 0x4ade80, 0xf97316];
    const sailLanes: { bx: number; minZ: number; maxZ: number; startZ: number }[] = [
      { bx: 416, minZ: 24, maxZ: 335, startZ: 85 },
      { bx: 556, minZ: 115, maxZ: 390, startZ: 210 },
      { bx: 618, minZ: 115, maxZ: 390, startZ: 310 },
      { bx: 712, minZ: -235, maxZ: 210, startZ: -60 },
      { bx: 342, minZ: 270, maxZ: 465, startZ: 350 },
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

    // Directional shadow light follows the Sun by day, Moon by night!
    const activeLightDir = sunDirY > 0.05 ? this.tmpSunDir : this.tmpMoonDir;
    const clampedY = Math.max(0.24, activeLightDir.y);
    this.sunLight.position.set(
      focusX + activeLightDir.x * 160,
      clampedY * 165,
      focusZ + activeLightDir.z * 160
    );
    this.sunLight.target.position.set(focusX, 0, focusZ);
    this.sunLight.target.updateMatrixWorld();

    // Ocean waves
    const waveAmp = this.weather === 'storm' ? 0.36 : 0.09;
    this.waterMesh.position.y = -0.45 + Math.sin(elapsed * (this.weather === 'storm' ? 3.2 : 1.4)) * waveAmp;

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
    this.updateWeatherReactiveSurfaces(elapsed);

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
    let fogDensity = 0.00145;
    let sunGlow = 1.0 - THREE.MathUtils.lerp(a.nightFactor, b.nightFactor, smoothF) * 0.85;
    this.nightFactor = THREE.MathUtils.lerp(a.nightFactor, b.nightFactor, smoothF);

    // Weather overrides smoothly blended into sky & lighting
    if (this.weather === 'rain') {
      this.cZenith.lerp(this.cTmp.setHex(0x1b2638), 0.65);
      this.cHorizon.lerp(this.cTmp.setHex(0x2b394f), 0.65);
      this.cFog.lerp(this.cTmp.setHex(0x253247), 0.72);
      fogDensity = 0.0044;
      sunInt *= 0.58;
      starOpacity *= 0.15;
      sunGlow *= 0.2;
      winEmissive = Math.max(winEmissive, 0.95);
      lampEmissive = Math.max(lampEmissive, 2.2);
    } else if (this.weather === 'storm') {
      this.cZenith.lerp(this.cTmp.setHex(0x0b1221), 0.85);
      this.cHorizon.lerp(this.cTmp.setHex(0x162036), 0.85);
      this.cFog.lerp(this.cTmp.setHex(0x141d33), 0.88);
      fogDensity = 0.0058;
      sunInt = 0.62;
      starOpacity = 0;
      sunGlow = 0;
      winEmissive = 1.5;
      lampEmissive = 3.1;
      this.nightFactor = Math.max(this.nightFactor, 0.85);
    } else if (this.weather === 'fog') {
      fogDensity = 0.0074;
      sunInt *= 0.76;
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
    this.starMat.opacity = starOpacity;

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
  }

  /**
   * Exact ground/bridge/pier/island footprint check matching every 3D landmass in Santa Vera!
   * Everything outside these solid zones is open Ocean Water.
   */
  public isOnSolidLand(x: number, z: number): boolean {
    // 1. Core City, Port San Lazaro, Airport SVX, Steel City, Vera-Ring & Serra-Alta / San Valley mainland
    if (x >= -722 && x <= 272 && z >= -700 && z <= 333) return true;
    // 2. Northeast Hills & Vista Heights northern shelf
    if (x >= -722 && x <= 418 && z >= -700 && z <= -262) return true;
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
    if (x >= -351 && x <= 271 && z >= 371.5 && z <= 486.5) return true;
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
}
