import * as THREE from 'three';
import { OUTFIT_STYLES } from './constants';
import { CharacterAppearance, CharacterRig, createCharacterMesh, createVehicleMesh, IdlePose, VehicleRig } from './models';
import { BoxCollider, InteractiveBuildingDef, OutfitStyleId, VehicleType } from './types';

export const INTERIOR_ORIGIN = { x: 1600, z: 0 };

export type GymExerciseType = 'bench' | 'dumbbells' | 'treadmill' | 'boxing';

export interface GymStationAnchor {
  x: number;
  y: number;
  z: number;
  yaw: number;
  camPos: THREE.Vector3;
  camLook: THREE.Vector3;
  hitPoint?: THREE.Vector3;
}

export interface InteriorStation {
  id: string;
  x: number;
  z: number;
  radius: number;
  prompt: string;
  colorHex: number;
  kind: 'exit' | 'modal' | 'instant';
  instantAction?: string;
  instantPayload?: string;
  ringMesh?: THREE.Mesh;
  diamondMesh?: THREE.Mesh;
}

interface InteriorNpc {
  rig: CharacterRig;
  pose: IdlePose;
  baseYaw: number;
  lookAtPlayer?: boolean;
}

export interface ActiveInteriorBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  ceilingY: number;
}

export class InteriorManager {
  private group = new THREE.Group();
  private colliders: BoxCollider[] = [];
  private stations: InteriorStation[] = [];
  private npcs: InteriorNpc[] = [];
  private turntables: THREE.Object3D[] = [];
  private discoTiles: { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial; phase: number }[] = [];
  private discoBeams: THREE.Mesh[] = [];
  private rouletteWheel: THREE.Object3D | null = null;
  private alarmLight: THREE.PointLight | null = null;
  private alarmActive = false;
  private tuningCarRig: VehicleRig | null = null;
  private gymBenchBarbellGroup: THREE.Group | null = null;
  private gymTreadmillStripes: THREE.Mesh[] = [];
  private gymTreadmillScroll = 0;
  private gymTreadmillSpeed = 0;
  private gymBagPivot: THREE.Group | null = null;
  private gymBagAngleZ = 0;
  private gymBagAngleX = 0;
  private gymBagVelZ = 0;
  private gymBagVelX = 0;

  public activeBuilding: InteractiveBuildingDef | null = null;
  public bounds: ActiveInteriorBounds = { minX: 1592, maxX: 1608, minZ: -8, maxZ: 8, ceilingY: 5.4 };
  public returnPos = { x: 0, z: 0, yaw: 0 };
  public returnVehicleId: number | null = null;
  public spawnPos = { x: INTERIOR_ORIGIN.x, z: INTERIOR_ORIGIN.z + 5, yaw: Math.PI };

  constructor(private scene: THREE.Scene) {
    this.group.visible = false;
    this.scene.add(this.group);
  }

  public isInside(): boolean {
    return this.activeBuilding !== null;
  }

  public enter(
    building: InteractiveBuildingDef,
    returnX: number,
    returnZ: number,
    returnYaw: number,
    playerCar?: { type: VehicleType; colorHex: number; id: number } | null
  ): { x: number; z: number; yaw: number } {
    this.clearRoom();
    this.activeBuilding = building;
    this.returnPos = { x: returnX, z: returnZ, yaw: returnYaw };
    this.returnVehicleId = playerCar?.id ?? null;
    this.alarmActive = false;

    switch (building.type) {
      case 'safehouse':
        this.buildSafehouse();
        break;
      case 'gunshop':
        this.buildGunshop();
        break;
      case 'supermarket':
        this.buildSupermarket(building.id);
        break;
      case 'boutique':
        this.buildBoutique();
        break;
      case 'dealership':
        this.buildDealership();
        break;
      case 'casino':
        this.buildCasino();
        break;
      case 'club':
        this.buildClub();
        break;
      case 'cafe':
        this.buildCafe();
        break;
      case 'tuning':
        this.buildTuning(playerCar ?? null);
        break;
      case 'bank':
        this.buildBank();
        break;
      case 'hospital':
        this.buildHospital();
        break;
      case 'hotel':
        this.buildHotel(building.seed ?? 0);
        break;
      case 'apartment':
        this.buildApartment(building.seed ?? 0);
        break;
      case 'office':
        this.buildOffice(building.seed ?? 0);
        break;
      case 'bar':
        this.buildBarLounge(building.seed ?? 0);
        break;
      case 'police':
        this.buildPoliceStation();
        break;
      case 'warehouse':
        this.buildWarehouse(building.seed ?? 0);
        break;
      case 'fastfood':
        this.buildFastFood();
        break;
      case 'gym':
        this.buildGym();
        break;
    }

    this.group.visible = true;
    return { ...this.spawnPos };
  }

  public exit(): { x: number; z: number; yaw: number; vehicleId: number | null } {
    const out = { ...this.returnPos, vehicleId: this.returnVehicleId };
    this.clearRoom();
    this.activeBuilding = null;
    this.returnVehicleId = null;
    this.group.visible = false;
    return out;
  }

  public triggerAlarm(): void {
    this.alarmActive = true;
    for (const npc of this.npcs) {
      npc.pose = 'panic';
    }
  }

  public repaintTuningVehicle(colorHex: number): void {
    if (!this.tuningCarRig) return;
    for (const mat of this.tuningCarRig.paintMaterials) {
      mat.color.setHex(colorHex);
    }
  }

  public setGymBenchBarbellVisible(visible: boolean): void {
    if (this.gymBenchBarbellGroup) {
      this.gymBenchBarbellGroup.visible = visible;
    }
  }

  public setGymMarkersVisible(visible: boolean): void {
    for (const s of this.stations) {
      if (s.ringMesh) s.ringMesh.visible = visible;
      if (s.diamondMesh) s.diamondMesh.visible = visible;
    }
  }

  public setGymTreadmillSpeed(speed: number): void {
    this.gymTreadmillSpeed = Math.max(0, speed);
  }

  public kickGymPunchingBag(power: number, lateralDir = 0): void {
    // Player stands east of bag facing -X, so punches launch bag toward -X (positive rotation around Z at ceiling pivot)!
    this.gymBagVelZ -= power * 1.45;
    this.gymBagVelX += lateralDir * power * 0.65;
  }

  public getGymStationAnchor(type: GymExerciseType): GymStationAnchor {
    const ox = INTERIOR_ORIGIN.x;
    const oz = INTERIOR_ORIGIN.z;
    if (type === 'bench') {
      return {
        x: ox - 6.8,
        y: 0,
        z: oz - 4.92,
        yaw: 0,
        camPos: new THREE.Vector3(ox - 4.45, 1.72, oz - 3.25),
        camLook: new THREE.Vector3(ox - 6.8, 0.94, oz - 4.98),
      };
    }
    if (type === 'dumbbells') {
      return {
        x: ox + 6.9,
        y: 0,
        z: oz - 2.4,
        yaw: -Math.PI * 0.72,
        camPos: new THREE.Vector3(ox + 5.15, 1.54, oz - 4.05),
        camLook: new THREE.Vector3(ox + 6.9, 1.18, oz - 2.4),
      };
    }
    if (type === 'treadmill') {
      return {
        x: ox + 2.6,
        y: 0.25,
        z: oz - 5.02,
        yaw: Math.PI,
        camPos: new THREE.Vector3(ox + 0.55, 1.66, oz - 3.35),
        camLook: new THREE.Vector3(ox + 2.6, 1.24, oz - 5.05),
      };
    }
    // boxing
    return {
      x: ox - 6.82,
      y: 0,
      z: oz + 0.8,
      yaw: -Math.PI * 0.5,
      camPos: new THREE.Vector3(ox - 5.15, 1.58, oz + 2.65),
      camLook: new THREE.Vector3(ox - 7.35, 1.32, oz + 0.8),
      hitPoint: new THREE.Vector3(ox - 7.46, 1.38, oz + 0.8),
    };
  }

  public resolveCollision(x: number, z: number, radius: number): { x: number; z: number } {
    let rx = THREE.MathUtils.clamp(x, this.bounds.minX + radius + 0.2, this.bounds.maxX - radius - 0.2);
    let rz = THREE.MathUtils.clamp(z, this.bounds.minZ + radius + 0.2, this.bounds.maxZ - radius - 0.2);

    for (const c of this.colliders) {
      const cx = THREE.MathUtils.clamp(rx, c.minX, c.maxX);
      const cz = THREE.MathUtils.clamp(rz, c.minZ, c.maxZ);
      const dx = rx - cx;
      const dz = rz - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 < radius * radius) {
        const d = Math.sqrt(d2);
        if (d > 0.0001) {
          const push = radius - d;
          rx += (dx / d) * push;
          rz += (dz / d) * push;
        } else {
          const toL = Math.abs(rx - c.minX);
          const toR = Math.abs(c.maxX - rx);
          const toT = Math.abs(rz - c.minZ);
          const toB = Math.abs(c.maxZ - rz);
          const m = Math.min(toL, toR, toT, toB);
          if (m === toL) rx = c.minX - radius;
          else if (m === toR) rx = c.maxX + radius;
          else if (m === toT) rz = c.minZ - radius;
          else rz = c.maxZ + radius;
        }
      }
    }
    return { x: rx, z: rz };
  }

  public getNearestStation(px: number, pz: number): InteriorStation | null {
    let best: InteriorStation | null = null;
    let bestDist = Infinity;
    for (const s of this.stations) {
      const d = Math.hypot(s.x - px, s.z - pz);
      if (d <= s.radius && d < bestDist) {
        best = s;
        bestDist = d;
      }
    }
    return best;
  }

  public update(dt: number, elapsed: number, playerX: number, playerZ: number): void {
    if (!this.activeBuilding) return;

    // Animate station rings & floating diamonds
    for (let i = 0; i < this.stations.length; i++) {
      const s = this.stations[i];
      if (s.ringMesh) {
        const sc = 0.94 + Math.sin(elapsed * 4.5 + i) * 0.08;
        s.ringMesh.scale.set(sc, sc, 1);
      }
      if (s.diamondMesh) {
        s.diamondMesh.position.y = 1.65 + Math.sin(elapsed * 3.4 + i) * 0.16;
        s.diamondMesh.rotation.y = elapsed * 2.2 + i;
      }
    }

    // Animate indoor NPCs
    for (const npc of this.npcs) {
      if (npc.lookAtPlayer) {
        const dx = playerX - npc.rig.root.position.x;
        const dz = playerZ - npc.rig.root.position.z;
        const targetYaw = Math.atan2(dx, dz);
        npc.rig.root.rotation.y += Math.sin(targetYaw - npc.rig.root.rotation.y) * Math.min(1, dt * 4);
      }
      npc.rig.animate(dt, 0, false, 0, npc.pose);
    }

    // Rotate dealership turntables
    for (const t of this.turntables) {
      t.rotation.y += dt * 0.38;
    }

    // Spin casino roulette wheel
    if (this.rouletteWheel) {
      this.rouletteWheel.rotation.y += dt * 2.2;
    }

    // Pulse nightclub RGB dancefloor & beams
    if (this.discoTiles.length > 0) {
      const palette = [0xff2a6d, 0x05d9e8, 0x9333ea, 0xfbbf24, 0x22c55e];
      for (const tile of this.discoTiles) {
        const idx = Math.floor(elapsed * 2.8 + tile.phase) % palette.length;
        tile.mat.emissive.setHex(palette[idx]);
        tile.mat.emissiveIntensity = 0.45 + Math.abs(Math.sin(elapsed * 5 + tile.phase)) * 0.75;
      }
    }
    for (let i = 0; i < this.discoBeams.length; i++) {
      const b = this.discoBeams[i];
      b.rotation.z = Math.sin(elapsed * 1.8 + i * 2.1) * 0.45;
      b.rotation.x = Math.cos(elapsed * 1.4 + i * 1.6) * 0.35;
    }

    // Flashing red robbery alarm inside supermarket
    if (this.alarmLight) {
      this.alarmLight.intensity = this.alarmActive
        ? Math.sin(elapsed * 18) > 0
          ? 3.8
          : 0.2
        : 0;
    }

    // Damped pendulum physics for interactive gym punching bag!
    if (this.gymBagPivot) {
      const k = 15.5; // gravity restoring stiffness for 3.4m hanging chain
      const damp = Math.exp(-dt * 2.4);
      this.gymBagVelZ = (this.gymBagVelZ - k * this.gymBagAngleZ * dt) * damp;
      this.gymBagVelX = (this.gymBagVelX - k * this.gymBagAngleX * dt) * damp;
      this.gymBagAngleZ = THREE.MathUtils.clamp(this.gymBagAngleZ + this.gymBagVelZ * dt, -0.58, 0.58);
      this.gymBagAngleX = THREE.MathUtils.clamp(this.gymBagAngleX + this.gymBagVelX * dt, -0.42, 0.42);
      this.gymBagPivot.rotation.z = this.gymBagAngleZ;
      this.gymBagPivot.rotation.x = this.gymBagAngleX;
    }

    // Animated scrolling belt stripes on active gym treadmill!
    if (this.gymTreadmillStripes.length > 0 && this.gymTreadmillSpeed > 0.05) {
      const oz = INTERIOR_ORIGIN.z;
      this.gymTreadmillScroll = (this.gymTreadmillScroll + dt * this.gymTreadmillSpeed * 0.48) % 2.1;
      for (let i = 0; i < this.gymTreadmillStripes.length; i++) {
        const offset = (this.gymTreadmillScroll + i * (2.1 / this.gymTreadmillStripes.length)) % 2.1;
        this.gymTreadmillStripes[i].position.z = oz - 5.95 + offset;
      }
    }
  }

  private clearRoom(): void {
    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    this.colliders = [];
    this.stations = [];
    this.npcs = [];
    this.turntables = [];
    this.discoTiles = [];
    this.discoBeams = [];
    this.rouletteWheel = null;
    this.alarmLight = null;
    this.tuningCarRig = null;
    this.gymBenchBarbellGroup = null;
    this.gymTreadmillStripes = [];
    this.gymTreadmillScroll = 0;
    this.gymTreadmillSpeed = 0;
    this.gymBagPivot = null;
    this.gymBagAngleZ = 0;
    this.gymBagAngleX = 0;
    this.gymBagVelZ = 0;
    this.gymBagVelX = 0;
  }

  // ==========================================
  // SHARED ROOM BUILDING HELPERS
  // ==========================================

  private buildRoomShell(
    width: number,
    depth: number,
    height: number,
    floorColor: number,
    wallColor: number,
    ceilingColor: number,
    accentHex: number,
    lightIntensity = 1.65
  ): void {
    const ox = INTERIOR_ORIGIN.x;
    const oz = INTERIOR_ORIGIN.z;
    const hw = width * 0.5;
    const hd = depth * 0.5;

    this.bounds = {
      minX: ox - hw,
      maxX: ox + hw,
      minZ: oz - hd,
      maxZ: oz + hd,
      ceilingY: height,
    };

    // Floor
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(width, 0.2, depth),
      new THREE.MeshStandardMaterial({ color: floorColor, roughness: 0.55, metalness: 0.1 })
    );
    floor.position.set(ox, -0.1, oz);
    floor.receiveShadow = true;
    this.group.add(floor);

    // Subtle decorative floor grid border
    const borderMat = new THREE.MeshStandardMaterial({
      color: accentHex,
      emissive: accentHex,
      emissiveIntensity: 0.45,
      roughness: 0.3,
    });
    const stripN = new THREE.Mesh(new THREE.BoxGeometry(width - 0.8, 0.04, 0.14), borderMat);
    stripN.position.set(ox, 0.02, oz - hd + 0.5);
    const stripS = stripN.clone();
    stripS.position.z = oz + hd - 0.5;
    const stripW = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, depth - 0.8), borderMat);
    stripW.position.set(ox - hw + 0.5, 0.02, oz);
    const stripE = stripW.clone();
    stripE.position.x = ox + hw - 0.5;
    this.group.add(stripN, stripS, stripW, stripE);

    // Ceiling
    const ceiling = new THREE.Mesh(
      new THREE.BoxGeometry(width, 0.25, depth),
      new THREE.MeshStandardMaterial({ color: ceilingColor, roughness: 0.85 })
    );
    ceiling.position.set(ox, height + 0.1, oz);
    this.group.add(ceiling);

    // 4 Walls
    const wallMat = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.78 });
    const north = new THREE.Mesh(new THREE.BoxGeometry(width, height, 0.4), wallMat);
    north.position.set(ox, height * 0.5, oz - hd);
    const south = north.clone();
    south.position.z = oz + hd;
    const west = new THREE.Mesh(new THREE.BoxGeometry(0.4, height, depth), wallMat);
    west.position.set(ox - hw, height * 0.5, oz);
    const east = west.clone();
    east.position.x = ox + hw;
    this.group.add(north, south, west, east);

    // Ceiling neon light strips + warm point lights
    const lightStripMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    for (const lx of [-hw * 0.42, hw * 0.42]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.08, depth * 0.55), lightStripMat);
      bar.position.set(ox + lx, height - 0.06, oz);
      this.group.add(bar);
    }

    const mainLight = new THREE.PointLight(0xfff5e4, lightIntensity, width * 2.2, 1.2);
    mainLight.position.set(ox, height - 0.7, oz);
    const accentLight = new THREE.PointLight(accentHex, 0.95, width * 1.8, 1.3);
    accentLight.position.set(ox, height - 1.1, oz - hd * 0.45);
    this.group.add(mainLight, accentLight);

    // Neon molding near ceiling + baseboards along floor
    const crownN = new THREE.Mesh(new THREE.BoxGeometry(width - 0.6, 0.12, 0.12), borderMat);
    crownN.position.set(ox, height - 0.35, oz - hd + 0.25);
    this.group.add(crownN);

    const baseMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6, metalness: 0.18 });
    const baseN = new THREE.Mesh(new THREE.BoxGeometry(width - 0.4, 0.22, 0.12), baseMat);
    baseN.position.set(ox, 0.11, oz - hd + 0.24);
    const baseS = baseN.clone();
    baseS.position.z = oz + hd - 0.24;
    const baseW = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.22, depth - 0.4), baseMat);
    baseW.position.set(ox - hw + 0.24, 0.11, oz);
    const baseE = baseW.clone();
    baseE.position.x = ox + hw - 0.24;
    this.group.add(baseN, baseS, baseW, baseE);

    // Panoramic glowing 3D side windows looking out over Santa Vera skyline (with frames, sills & curtains!)
    const winFrameMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4, metalness: 0.45 });
    const winGlowMat = new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      emissive: 0x7dd3fc,
      emissiveIntensity: 0.52,
      roughness: 0.12,
      metalness: 0.35,
    });
    const curtainMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.85 });
    const winW = Math.min(3.6, depth * 0.28);
    const winH = Math.min(2.35, height * 0.46);
    const winY = Math.min(height - winH * 0.5 - 0.45, 2.35);
    const winZOffsets = depth >= 14 ? [-depth * 0.2, depth * 0.2] : [0];
    for (const side of [-1, 1]) {
      const wx = ox + side * (hw - 0.24);
      const inShift = -side * 0.08;
      for (const wzOff of winZOffsets) {
        const glass = new THREE.Mesh(new THREE.BoxGeometry(0.08, winH, winW), winGlowMat);
        glass.position.set(wx, winY, oz + wzOff);
        const sill = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, winW + 0.36), baseMat);
        sill.position.set(wx + inShift, winY - winH * 0.5 - 0.06, oz + wzOff);
        const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, winW + 0.3), winFrameMat);
        topBar.position.set(wx + inShift, winY + winH * 0.5 + 0.06, oz + wzOff);
        const mullV = new THREE.Mesh(new THREE.BoxGeometry(0.14, winH, 0.1), winFrameMat);
        mullV.position.set(wx + inShift * 0.5, winY, oz + wzOff);
        const curtL = new THREE.Mesh(new THREE.BoxGeometry(0.16, winH + 0.3, 0.36), curtainMat);
        curtL.position.set(wx + inShift, winY, oz + wzOff - winW * 0.5 - 0.12);
        const curtR = curtL.clone();
        curtR.position.z = oz + wzOff + winW * 0.5 + 0.12;
        this.group.add(glass, sill, topBar, mullV, curtL, curtR);
      }
    }

    // Lush Potted Corner Palms near entry so every room feels alive and furnished
    for (const px of [-hw + 1.15, hw - 1.15]) {
      this.addCornerPlant(px, hd - 1.15);
    }

    // EXIT DOOR on South wall
    const doorFrame = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 2.9, 0.32),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4, metalness: 0.5 })
    );
    doorFrame.position.set(ox, 1.45, oz + hd - 0.25);
    const doorLeaf = new THREE.Mesh(
      new THREE.BoxGeometry(2.15, 2.65, 0.2),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.4 })
    );
    doorLeaf.position.set(ox, 1.35, oz + hd - 0.22);
    const exitSign = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.34, 0.16),
      new THREE.MeshStandardMaterial({ color: 0x4ade80, emissive: 0x22c55e, emissiveIntensity: 1.6 })
    );
    exitSign.position.set(ox, 3.15, oz + hd - 0.28);
    this.group.add(doorFrame, doorLeaf, exitSign);

    // Spawn player facing NORTH into room
    this.spawnPos = { x: ox, z: oz + hd - 2.9, yaw: Math.PI };

    // Add EXIT interactive station right in front of door
    this.addStation({
      id: 'exit_door',
      x: ox,
      z: oz + hd - 1.25,
      radius: 1.75,
      prompt: 'Нажми [E] — 🚪 Выйти на улицу в Санта-Веру',
      colorHex: 0x22c55e,
      kind: 'exit',
    });
  }

  private addPropBox(
    relX: number,
    relZ: number,
    w: number,
    h: number,
    d: number,
    colorHex: number,
    opts?: { y?: number; collide?: boolean; emissive?: number; emissiveIntensity?: number; metalness?: number; roughness?: number }
  ): THREE.Mesh {
    const ox = INTERIOR_ORIGIN.x + relX;
    const oz = INTERIOR_ORIGIN.z + relZ;
    const mat = new THREE.MeshStandardMaterial({
      color: colorHex,
      roughness: opts?.roughness ?? 0.6,
      metalness: opts?.metalness ?? 0.15,
      emissive: opts?.emissive ?? 0x000000,
      emissiveIntensity: opts?.emissiveIntensity ?? 0,
    });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(ox, (opts?.y ?? 0) + h * 0.5, oz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);

    if (opts?.collide !== false) {
      this.colliders.push({
        minX: ox - w * 0.5,
        maxX: ox + w * 0.5,
        minZ: oz - d * 0.5,
        maxZ: oz + d * 0.5,
        height: (opts?.y ?? 0) + h,
      });
    }
    return mesh;
  }

  private addInteriorNpc(
    relX: number,
    relZ: number,
    yaw: number,
    appearance: CharacterAppearance,
    pose: IdlePose,
    seed = 1,
    lookAtPlayer = true
  ): CharacterRig {
    const rig = createCharacterMesh(appearance, seed);
    rig.root.position.set(INTERIOR_ORIGIN.x + relX, 0, INTERIOR_ORIGIN.z + relZ);
    rig.root.rotation.y = yaw;
    this.group.add(rig.root);
    this.npcs.push({ rig, pose, baseYaw: yaw, lookAtPlayer });
    return rig;
  }

  private addStation(def: Omit<InteriorStation, 'ringMesh' | 'diamondMesh'>): void {
    const ringMat = new THREE.MeshBasicMaterial({
      color: def.colorHex,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.92, 24), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(def.x, 0.04, def.z);
    this.group.add(ring);

    const diamond = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.24),
      new THREE.MeshBasicMaterial({ color: def.colorHex })
    );
    diamond.position.set(def.x, 1.65, def.z);
    this.group.add(diamond);

    this.stations.push({ ...def, ringMesh: ring, diamondMesh: diamond });
  }

  private addPottedPlant(relX: number, relZ: number): void {
    const ox = INTERIOR_ORIGIN.x + relX;
    const oz = INTERIOR_ORIGIN.z + relZ;
    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.36, 0.28, 0.55, 10),
      new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.8 })
    );
    pot.position.set(ox, 0.28, oz);
    const bush = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.55),
      new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.75 })
    );
    bush.position.set(ox, 0.95, oz);
    this.group.add(pot, bush);
    this.colliders.push({ minX: ox - 0.45, maxX: ox + 0.45, minZ: oz - 0.45, maxZ: oz + 0.45, height: 1.4 });
  }

  // ==========================================
  // 11 BESPOKE WALKABLE 3D INTERIORS
  // ==========================================

  private buildSafehouse(): void {
    const ox = INTERIOR_ORIGIN.x;
    const oz = INTERIOR_ORIGIN.z;
    this.buildRoomShell(16, 14, 4.8, 0x5c4033, 0x2e293b, 0x1e1b29, 0x4ade80, 1.5);

    // Cozy living rug
    this.addPropBox(0, 0.6, 5.4, 0.04, 3.6, 0x1d4ed8, { collide: false });
    // Large Bed on left
    this.addPropBox(-5.1, -3.5, 3.6, 0.62, 2.8, 0x334155);
    this.addPropBox(-5.1, -3.5, 3.3, 0.22, 2.5, 0xe2e8f0, { y: 0.62, collide: false });
    this.addPropBox(-6.2, -3.5, 0.85, 0.24, 2.1, 0x38bdf8, { y: 0.84, collide: false });
    // Nightstand + warm lamp
    this.addPropBox(-5.2, -1.3, 0.9, 0.65, 0.9, 0x78350f);
    this.addPropBox(-5.2, -1.3, 0.35, 0.45, 0.35, 0xfef08a, { y: 0.68, emissive: 0xfde047, emissiveIntensity: 1.4, collide: false });

    // Sofa + Coffee Table + Glowing TV on right
    this.addPropBox(4.8, -1.0, 1.4, 0.85, 3.6, 0x7c2d12);
    this.addPropBox(2.2, -1.0, 1.2, 0.48, 2.2, 0x1e293b);
    this.addPropBox(0, -6.5, 3.2, 1.7, 0.22, 0x0f172a, { y: 1.15, collide: false });
    this.addPropBox(0, -6.36, 2.9, 1.45, 0.08, 0x38bdf8, { y: 1.28, emissive: 0x0ea5e9, emissiveIntensity: 0.9, collide: false });

    // Wardrobe Closet on back-right
    this.addPropBox(5.5, -5.6, 2.6, 2.6, 1.1, 0x451a03);
    // Dog cushion near door
    this.addPropBox(-4.8, 3.6, 1.6, 0.22, 1.2, 0xf59e0b);
    this.addPottedPlant(6.6, 4.6);
    this.addPottedPlant(-6.6, -5.8);

    // 3 Walk-up Stations inside the Safehouse!
    this.addStation({
      id: 'bed_sleep',
      x: ox - 2.3,
      z: oz - 3.3,
      radius: 2.1,
      prompt: 'Нажми [E] — 🛏 Кровать: Поспать (+8ч / Рассвет / Ночь) и сохранить игру',
      colorHex: 0x4ade80,
      kind: 'modal',
    });
    this.addStation({
      id: 'wardrobe',
      x: ox + 4.4,
      z: oz - 4.1,
      radius: 2.0,
      prompt: 'Нажми [E] — 👔 Гардероб: Сменить героя и снаряжение',
      colorHex: 0x38bdf8,
      kind: 'modal',
    });
    this.addStation({
      id: 'dog_bed',
      x: ox - 3.2,
      z: oz + 3.4,
      radius: 1.8,
      prompt: 'Нажми [E] — 🐕 Лежанка: Приютить пса-компаньона «Рекса» ($800)',
      colorHex: 0xfbbf24,
      kind: 'instant',
      instantAction: 'adopt_dog',
    });
  }

  private buildGunshop(): void {
    const ox = INTERIOR_ORIGIN.x;
    const oz = INTERIOR_ORIGIN.z;
    this.buildRoomShell(18, 14, 5.0, 0x292524, 0x1c1917, 0x0c0a09, 0xef4444, 1.55);

    // Long weapon showcase counter
    this.addPropBox(-1.0, -2.0, 9.6, 1.05, 1.3, 0x44403c);
    this.addPropBox(-1.0, -2.0, 9.2, 0.14, 1.1, 0x38bdf8, { y: 1.05, emissive: 0x0ea5e9, emissiveIntensity: 0.35, collide: false });
    // Rear gun wall rack with silhouetted rifles
    this.addPropBox(-1.0, -6.5, 10.5, 3.0, 0.45, 0x27272a);
    for (let i = -4; i <= 4; i += 2) {
      this.addPropBox(i - 1, -6.15, 1.15, 0.24, 0.16, 0x94a3b8, { y: 1.45, metalness: 0.85, collide: false });
      this.addPropBox(i - 1, -6.15, 1.15, 0.24, 0.16, 0xef4444, { y: 2.25, emissive: 0xef4444, emissiveIntensity: 0.4, collide: false });
    }
    // Ammo crates
    this.addPropBox(-7.2, 1.5, 1.5, 1.1, 1.5, 0x3f6212);
    this.addPropBox(-7.2, -0.5, 1.4, 0.9, 1.4, 0x4d7c0f);
    // Shooting range silhouette targets on right bay
    this.addPropBox(6.8, -5.8, 1.2, 2.2, 0.18, 0xf8fafc, { y: 0.5 });
    this.addPropBox(6.8, -5.68, 0.5, 0.5, 0.08, 0xef4444, { y: 1.75, collide: false });

    // NPC Gun Dealer behind counter + Armor dummy
    this.addInteriorNpc(-1.0, -3.5, 0, 'dima', 'wave', 12, true);
    this.addInteriorNpc(5.5, 1.5, -Math.PI * 0.5, 'syndicate', 'idle', 4, false);

    this.addStation({
      id: 'gun_counter',
      x: ox - 1.0,
      z: oz - 0.1,
      radius: 2.3,
      prompt: 'Нажми [E] — 🔫 Прилавок «Арсенал-7»: Купить оружие, патроны и гранаты',
      colorHex: 0xef4444,
      kind: 'modal',
    });
    this.addStation({
      id: 'armor_rack',
      x: ox + 4.0,
      z: oz + 1.5,
      radius: 1.9,
      prompt: 'Нажми [E] — 🛡 Быстро купить Кевларовую броню 100% ($420)',
      colorHex: 0x38bdf8,
      kind: 'instant',
      instantAction: 'buy_shop',
      instantPayload: 'armor',
    });
  }

  private buildSupermarket(buildingId: string): void {
    const ox = INTERIOR_ORIGIN.x;
    const oz = INTERIOR_ORIGIN.z;
    this.buildRoomShell(18, 16, 4.9, 0xdbeafe, 0xf1f5f9, 0xe2e8f0, 0x22c55e, 1.85);

    // 3 Stocked supermarket aisles with colorful boxes
    const shelfColors = [0xef4444, 0xf59e0b, 0x22c55e, 0x3b82f6, 0xec4899];
    for (const sx of [-4.6, 0.4, 5.0]) {
      this.addPropBox(sx, -0.5, 1.4, 2.0, 7.2, 0x334155);
      for (let k = -2.8; k <= 2.8; k += 1.4) {
        const col = shelfColors[Math.abs(Math.round(sx + k * 2)) % shelfColors.length];
        this.addPropBox(sx, -0.5 + k, 1.55, 0.42, 0.9, col, { y: 1.15, collide: false });
      }
    }

    // Illuminated Cold Drinks Refrigerator along North wall
    this.addPropBox(-1.0, -7.2, 8.5, 2.7, 1.1, 0x0f172a);
    this.addPropBox(-1.0, -6.62, 7.8, 2.2, 0.1, 0x38bdf8, { y: 0.35, emissive: 0x0ea5e9, emissiveIntensity: 0.75, collide: false });

    // Checkout Counter + Cash Register near front-left
    this.addPropBox(-5.6, 4.4, 4.2, 1.05, 1.3, 0x1e293b);
    this.addPropBox(-5.0, 4.3, 0.65, 0.45, 0.55, 0x94a3b8, { y: 1.05, collide: false });

    // Alarm Light (red strobe on robbery!)
    this.alarmLight = new THREE.PointLight(0xff0022, 0, 22);
    this.alarmLight.position.set(ox, 4.2, oz);
    this.group.add(this.alarmLight);

    // NPC Cashier behind register
    this.addInteriorNpc(-5.6, 5.6, Math.PI, 'vendor', 'wave', 7, true);
    // NPC Shopper browsing an aisle
    this.addInteriorNpc(2.6, -1.8, -Math.PI * 0.5, 'civilian', 'talk', 19, false);

    this.addStation({
      id: 'fridge_snacks',
      x: ox - 1.0,
      z: oz - 5.4,
      radius: 2.3,
      prompt: 'Нажми [E] — 🥤 Холодильник и продукты: Кофе, энергетик, еда и аптечка',
      colorHex: 0x22c55e,
      kind: 'modal',
    });
    this.addStation({
      id: 'cash_register',
      x: ox - 5.2,
      z: oz + 2.6,
      radius: 2.1,
      prompt: 'Нажми [E] — 💰 ОГРАБИТЬ КАССУ (+$550–$950 • Тревога VERA-ID ★★!)',
      colorHex: 0xef4444,
      kind: 'instant',
      instantAction: 'rob_store',
      instantPayload: buildingId,
    });
  }

  private buildBoutique(): void {
    const ox = INTERIOR_ORIGIN.x;
    const oz = INTERIOR_ORIGIN.z;
    this.buildRoomShell(18, 16, 5.2, 0x1e1b2e, 0x2e1065, 0x0f0720, 0xe879f9, 1.65);

    // Illuminated Pink Catwalk Carpet in center
    this.addPropBox(0, -0.5, 3.2, 0.05, 11.5, 0xff2a6d, { emissive: 0xff2a6d, emissiveIntensity: 0.35, collide: false });

    // 5 Full-Size 3D Mannequins wearing REAL purchasable outfits!
    const displayIds: OutfitStyleId[] = ['street', 'neon', 'tuxedo', 'tactical', 'gold'];
    const positions: [number, number, number][] = [
      [-6.2, -3.5, Math.PI * 0.5],
      [-6.2, 1.5, Math.PI * 0.5],
      [0, -6.2, 0],
      [6.2, -3.5, -Math.PI * 0.5],
      [6.2, 1.5, -Math.PI * 0.5],
    ];

    displayIds.forEach((oid, idx) => {
      const style = OUTFIT_STYLES[oid];
      const [mx, mz, yaw] = positions[idx];
      // Pedestal
      this.addPropBox(mx, mz, 1.8, 0.32, 1.8, 0x3b0764, { emissive: 0xc026d3, emissiveIntensity: 0.35 });
      const mannequin = createCharacterMesh('mateo', idx + 3);
      mannequin.applyOutfit(style.jacket, style.shirt, style.pants);
      mannequin.root.position.set(ox + mx, 0.32, oz + mz);
      mannequin.root.rotation.y = yaw;
      this.group.add(mannequin.root);

      const frontX = mx + Math.sin(yaw) * 1.9;
      const frontZ = mz + Math.cos(yaw) * 1.9;
      this.addStation({
        id: `mannequin_${oid}`,
        x: ox + frontX,
        z: oz + frontZ,
        radius: 1.75,
        prompt: `Нажми [E] — 👔 Надеть 3D-костюм «${style.name}» ($${style.price})`,
        colorHex: 0xe879f9,
        kind: 'instant',
        instantAction: 'buy_outfit',
        instantPayload: oid,
      });
    });

    // Stylist NPC + Mirror Counter
    this.addInteriorNpc(-2.8, -5.8, 0.2, 'elena', 'wave', 2, true);
    this.addStation({
      id: 'boutique_catalog',
      x: ox - 2.6,
      z: oz - 4.0,
      radius: 1.85,
      prompt: 'Нажми [E] — 🪞 Каталог бутика «Неон-Мода» (все костюмы)',
      colorHex: 0x05d9e8,
      kind: 'modal',
    });
  }

  private buildDealership(): void {
    const ox = INTERIOR_ORIGIN.x;
    const oz = INTERIOR_ORIGIN.z;
    this.buildRoomShell(26, 22, 6.2, 0x0f172a, 0x1e293b, 0x090d16, 0x38bdf8, 1.9);

    // 3 REAL 3D SHOWCASE VEHICLES rotating on glowing display turntables!!
    const showcase: { type: VehicleType; color: number; rx: number; rz: number; name: string; price: number }[] = [
      { type: 'sports', color: 0xff2a6d, rx: -6.8, rz: -2.0, name: 'Спорткар «Аврора GT»', price: 1400 },
      { type: 'hovercar', color: 0x05d9e8, rx: 0, rz: -4.2, name: 'Классик-купе «Вера GT»', price: 1900 },
      { type: 'suv', color: 0xf59e0b, rx: 6.8, rz: -2.0, name: 'Внедорожник «Тайфун 4×4»', price: 950 },
    ];

    for (const item of showcase) {
      const turntable = new THREE.Group();
      turntable.position.set(ox + item.rx, 0, oz + item.rz);

      const disc = new THREE.Mesh(
        new THREE.CylinderGeometry(3.2, 3.4, 0.24, 24),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.25, metalness: 0.7 })
      );
      disc.position.y = 0.12;
      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(3.25, 0.08, 8, 28),
        new THREE.MeshBasicMaterial({ color: item.color })
      );
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.22;

      const vRig = createVehicleMesh(item.type, item.color);
      vRig.root.position.y = 0.24;
      turntable.add(disc, rim, vRig.root);
      this.group.add(turntable);
      this.turntables.push(turntable);

      this.colliders.push({
        minX: ox + item.rx - 2.9,
        maxX: ox + item.rx + 2.9,
        minZ: oz + item.rz - 2.9,
        maxZ: oz + item.rz + 2.9,
        height: 2.5,
      });

      this.addStation({
        id: `buy_display_${item.type}`,
        x: ox + item.rx,
        z: oz + item.rz + 4.3,
        radius: 2.1,
        prompt: `Нажми [E] — 🚗 Купить ${item.name} ($${item.price.toLocaleString('en-US')})`,
        colorHex: item.color,
        kind: 'instant',
        instantAction: 'buy_car',
        instantPayload: item.type,
      });
    }

    // Manager reception desk on right-front
    this.addPropBox(8.0, 5.5, 3.8, 1.05, 1.3, 0x0f172a);
    this.addInteriorNpc(8.0, 6.8, Math.PI, 'suit', 'wave', 5, true);
    this.addPottedPlant(-11.2, 8.8);
    this.addPottedPlant(11.2, 8.8);

    this.addStation({
      id: 'dealer_desk',
      x: ox + 7.5,
      z: oz + 3.6,
      radius: 2.2,
      prompt: 'Нажми [E] — 📋 Полный каталог «Люкс-Моторс» (вкл. Субмарину и Фургон)',
      colorHex: 0x38bdf8,
      kind: 'modal',
    });
  }

  private buildCasino(): void {
    const ox = INTERIOR_ORIGIN.x;
    const oz = INTERIOR_ORIGIN.z;
    this.buildRoomShell(24, 20, 5.8, 0x450a0a, 0x1c1917, 0x09090b, 0xfbbf24, 1.75);

    // Central 3D Roulette Table with green felt & spinning golden wheel
    this.addPropBox(0, -1.5, 4.6, 0.95, 2.5, 0x78350f);
    this.addPropBox(0, -1.5, 4.2, 0.08, 2.1, 0x15803d, { y: 0.95, collide: false });

    const wheelGroup = new THREE.Group();
    wheelGroup.position.set(ox - 1.2, 1.08, oz - 1.5);
    const wheelRim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 0.72, 0.16, 18),
      new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.85, roughness: 0.2 })
    );
    const wheelInner = new THREE.Mesh(
      new THREE.CylinderGeometry(0.52, 0.52, 0.18, 16),
      new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.4 })
    );
    const wheelSpoke = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.22, 0.08),
      new THREE.MeshStandardMaterial({ color: 0xfef08a, metalness: 0.9 })
    );
    wheelGroup.add(wheelRim, wheelInner, wheelSpoke);
    this.group.add(wheelGroup);
    this.rouletteWheel = wheelGroup;

    // Row of 4 Glowing 3D Slot Machines along West Wall!
    for (let i = 0; i < 4; i++) {
      const sz = -5.5 + i * 3.0;
      this.addPropBox(-9.8, sz, 1.4, 2.3, 1.6, 0x7c2d12);
      this.addPropBox(-9.05, sz, 0.14, 0.95, 1.15, 0xfef08a, {
        y: 1.15,
        emissive: i % 2 === 0 ? 0xfbbf24 : 0xff2a6d,
        emissiveIntensity: 1.2,
        collide: false,
      });
    }

    // VIP Cashier Bar along North Wall
    this.addPropBox(6.0, -7.8, 6.2, 1.1, 1.4, 0x292524);
    this.addInteriorNpc(0, -3.4, 0, 'suit', 'talk', 9, true); // Croupier
    this.addInteriorNpc(6.0, -8.8, 0, 'danny', 'wave', 3, true); // VIP Manager
    this.addInteriorNpc(3.2, -1.5, -Math.PI * 0.5, 'clubber', 'talk', 14, false); // Gambler
    this.addInteriorNpc(-7.6, -2.5, -Math.PI * 0.5, 'suit', 'idle', 21, false); // Slot player

    this.addStation({
      id: 'casino_roulette',
      x: ox,
      z: oz + 1.0,
      radius: 2.3,
      prompt: 'Нажми [E] — 🎡 Стол рулетки: Сделать ставку ($500 / $1,500)',
      colorHex: 0x22c55e,
      kind: 'modal',
    });
    this.addStation({
      id: 'casino_slots',
      x: ox - 7.3,
      z: oz + 0.5,
      radius: 2.3,
      prompt: 'Нажми [E] — 🎰 Крутить автомат «777» ($300 • Джекпот $3,000!)',
      colorHex: 0xfbbf24,
      kind: 'instant',
      instantAction: 'play_slots',
      instantPayload: '300',
    });
    this.addStation({
      id: 'casino_vip',
      x: ox + 6.0,
      z: oz - 5.9,
      radius: 2.2,
      prompt: 'Нажми [E] — 🏛 VIP-менеджер: Купить казино или VIP-ставки',
      colorHex: 0xf59e0b,
      kind: 'modal',
    });
  }

  private buildClub(): void {
    const ox = INTERIOR_ORIGIN.x;
    const oz = INTERIOR_ORIGIN.z;
    this.buildRoomShell(22, 18, 5.8, 0x090d16, 0x170b2b, 0x050510, 0xff2a6d, 1.15);

    // Animated RGB 4x4 Disco Dancefloor in center!
    for (let gx = 0; gx < 4; gx++) {
      for (let gz = 0; gz < 4; gz++) {
        const mat = new THREE.MeshStandardMaterial({
          color: 0x1e1b4b,
          emissive: 0xff2a6d,
          emissiveIntensity: 0.7,
          roughness: 0.2,
        });
        const tile = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.08, 1.75), mat);
        tile.position.set(ox - 2.7 + gx * 1.85, 0.04, oz - 2.5 + gz * 1.85);
        this.group.add(tile);
        this.discoTiles.push({ mesh: tile, mat, phase: gx * 0.9 + gz * 1.3 });
      }
    }

    // Rotating Volumetric Laser Cones from ceiling!
    const beamColors = [0xff2a6d, 0x05d9e8, 0xc026d3];
    for (let i = 0; i < 3; i++) {
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(2.4, 5.5, 12, 1, true),
        new THREE.MeshBasicMaterial({
          color: beamColors[i],
          transparent: true,
          opacity: 0.14,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      cone.position.set(ox + (i - 1) * 4.5, 3.0, oz - 1.5);
      this.group.add(cone);
      this.discoBeams.push(cone);
    }

    // DJ Booth on North stage
    this.addPropBox(0, -7.2, 6.2, 1.3, 2.0, 0x1e1b4b, { emissive: 0x05d9e8, emissiveIntensity: 0.4 });
    this.addInteriorNpc(0, -8.0, 0, 'viki', 'dance', 11, false);

    // 4 Dancing Clubbers on the RGB Floor!
    this.addInteriorNpc(-2.2, -1.6, 0.8, 'clubber', 'dance', 2, false);
    this.addInteriorNpc(2.3, -1.8, -0.9, 'clubber', 'dance', 5, false);
    this.addInteriorNpc(-1.9, 1.7, 2.4, 'clubber', 'dance', 8, false);
    this.addInteriorNpc(2.1, 1.6, -2.2, 'clubber', 'dance', 13, false);

    // Neon Bar Counter on West side + Bartender + Story Book «Хроники Санта-Веры» on the counter!
    this.addPropBox(-8.2, -1.0, 1.6, 1.15, 7.2, 0x3b0764, { emissive: 0xff2a6d, emissiveIntensity: 0.35 });
    this.addInteriorNpc(-9.6, -1.0, Math.PI * 0.5, 'elena', 'wave', 4, true);

    // 3D Hardcover Story Book with golden spine & pages resting on the bar counter!
    const bookGroup = new THREE.Group();
    const bookCover = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.1, 0.62),
      new THREE.MeshStandardMaterial({
        color: 0x7c2d12,
        emissive: 0xd97706,
        emissiveIntensity: 0.32,
        roughness: 0.42,
        metalness: 0.35,
      })
    );
    const bookPages = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.08, 0.57),
      new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.8 })
    );
    bookPages.position.set(0.025, 0, 0);
    const bookGoldEmblem = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.02, 0.34),
      new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xfbbf24,
        emissiveIntensity: 0.85,
        roughness: 0.25,
        metalness: 0.78,
      })
    );
    bookGoldEmblem.position.set(0, 0.055, 0);
    const bookBookmark = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.02, 0.16),
      new THREE.MeshStandardMaterial({ color: 0xe11d48, emissive: 0xf43f5e, emissiveIntensity: 0.4 })
    );
    bookBookmark.position.set(0.08, 0.045, 0.32);
    bookGroup.add(bookCover, bookPages, bookGoldEmblem, bookBookmark);
    bookGroup.position.set(ox - 7.85, 1.21, oz + 1.6);
    bookGroup.rotation.y = 0.26;
    this.group.add(bookGroup);

    // VIP Lounge Sofa on East side
    this.addPropBox(8.5, -1.0, 1.6, 0.9, 5.5, 0x831843);

    this.addStation({
      id: 'club_bar',
      x: ox - 6.0,
      z: oz - 1.4,
      radius: 2.1,
      prompt: 'Нажми [E] — 🍸 Бармен: Коктейль, слухи и 📖 Книга с сюжетом',
      colorHex: 0xff2a6d,
      kind: 'modal',
    });
    this.addStation({
      id: 'club_story_book',
      x: ox - 6.0,
      z: oz + 1.6,
      radius: 2.0,
      prompt: 'Нажми [E] — 📖 Взять у бармена книгу с сюжетом «Хроники Санта-Веры»',
      colorHex: 0xfacc15,
      kind: 'instant',
      instantAction: 'club_story_book',
    });
    this.addStation({
      id: 'club_rumor_quick',
      x: ox + 6.4,
      z: oz - 1.0,
      radius: 2.1,
      prompt: 'Нажми [E] — 💬 VIP-зона: Узнать секрет Санта-Веры',
      colorHex: 0x05d9e8,
      kind: 'instant',
      instantAction: 'club_rumor',
    });
  }

  private buildCafe(): void {
    const ox = INTERIOR_ORIGIN.x;
    const oz = INTERIOR_ORIGIN.z;
    this.buildRoomShell(16, 14, 4.7, 0xd6b07c, 0xfef3c7, 0x92400e, 0xf97316, 1.85);

    // Tropical Bamboo Bar Counter
    this.addPropBox(0, -4.4, 7.6, 1.1, 1.4, 0x9a3412);
    this.addPropBox(0, -4.4, 7.8, 0.14, 1.6, 0xf59e0b, { y: 1.1, collide: false });
    // Surfboard mounted on North wall
    this.addPropBox(-4.8, -6.65, 2.8, 0.72, 0.14, 0x06b6d4, { y: 2.2, collide: false });
    // Cafe tables + beach patrons
    for (const [tx, tz] of [
      [-4.2, 0.8],
      [4.2, 0.8],
    ]) {
      this.addPropBox(tx, tz, 1.6, 0.85, 1.6, 0x78350f);
    }
    this.addInteriorNpc(0, -5.6, 0, 'beach', 'wave', 3, true);
    this.addInteriorNpc(4.2, -0.5, 0, 'beach', 'talk', 9, false);
    this.addPottedPlant(-6.6, -5.4);
    this.addPottedPlant(6.6, -5.4);

    this.addStation({
      id: 'cafe_counter',
      x: ox,
      z: oz - 2.4,
      radius: 2.3,
      prompt: 'Нажми [E] — 🌮 Стойка «Сол-Бич»: Заказать тако, смузи или кофе',
      colorHex: 0xf97316,
      kind: 'modal',
    });
  }

  private buildTuning(playerCar: { type: VehicleType; colorHex: number } | null): void {
    const ox = INTERIOR_ORIGIN.x;
    const oz = INTERIOR_ORIGIN.z;
    this.buildRoomShell(22, 18, 5.8, 0x334155, 0x1e293b, 0x0f172a, 0x06b6d4, 1.8);

    // Hydraulic lift pad in center with ACTUAL player vehicle (or demo sports car) on it!
    this.addPropBox(0, -1.5, 4.2, 0.14, 6.2, 0xf59e0b, { collide: false });
    const carRig = createVehicleMesh(playerCar?.type ?? 'sports', playerCar?.colorHex ?? 0x06b6d4);
    carRig.root.position.set(ox, 0.14, oz - 1.5);
    this.group.add(carRig.root);
    this.tuningCarRig = carRig;
    this.colliders.push({ minX: ox - 1.5, maxX: ox + 1.5, minZ: oz - 4.2, maxZ: oz + 1.2, height: 2.0 });

    // Tool cabinets & tire stacks
    this.addPropBox(-9.0, -5.0, 1.4, 1.6, 3.8, 0xdc2626);
    this.addPropBox(9.0, -5.0, 1.6, 1.4, 3.5, 0x0f172a);
    // Mechanic NPC beside the car!
    this.addInteriorNpc(4.5, -1.8, -Math.PI * 0.5, 'dima', 'wave', 1, true);

    this.addStation({
      id: 'tuning_mechanic',
      x: ox + 3.0,
      z: oz - 1.8,
      radius: 2.4,
      prompt: 'Нажми [E] — 🔧 Мастерская «Турбо-Бич»: Ремонт, сброс VERA-ID и покраска авто',
      colorHex: 0x06b6d4,
      kind: 'modal',
    });
  }

  private buildBank(): void {
    const ox = INTERIOR_ORIGIN.x;
    const oz = INTERIOR_ORIGIN.z;
    this.buildRoomShell(22, 18, 6.0, 0xe2e8f0, 0xcbd5e1, 0x94a3b8, 0x84cc16, 1.9);

    // Classical marble pillars
    for (const px of [-7.0, 7.0]) {
      for (const pz of [-4.0, 2.5]) {
        this.addPropBox(px, pz, 1.2, 5.8, 1.2, 0xf8fafc);
      }
    }
    // Bulletproof Teller Counter along North wall
    this.addPropBox(0, -5.5, 11.5, 1.15, 1.4, 0x334155);
    this.addPropBox(0, -5.5, 11.0, 1.5, 0.12, 0xbae6fd, { y: 1.15, collide: false });
    // Giant Steel Bank Vault Door on East wall
    const vault = new THREE.Mesh(
      new THREE.CylinderGeometry(1.9, 1.9, 0.5, 20),
      new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.9, roughness: 0.25 })
    );
    vault.rotation.z = Math.PI / 2;
    vault.position.set(ox + 10.6, 2.2, oz - 1.5);
    this.group.add(vault);

    this.addInteriorNpc(0, -6.9, 0, 'suit', 'wave', 15, true);
    this.addInteriorNpc(-8.8, -1.5, Math.PI * 0.5, 'police', 'idle', 6, false);

    this.addStation({
      id: 'bank_teller',
      x: ox,
      z: oz - 3.6,
      radius: 2.3,
      prompt: 'Нажми [E] — ⚖ Окно VERA-ID: Погасить штрафы и снизить розыск (-2★ за $600)',
      colorHex: 0x84cc16,
      kind: 'modal',
    });
  }

  private buildHospital(): void {
    const ox = INTERIOR_ORIGIN.x;
    const oz = INTERIOR_ORIGIN.z;
    this.buildRoomShell(18, 14, 4.9, 0xf0fdfa, 0xe0f2fe, 0xf8fafc, 0xf43f5e, 1.9);

    // Red Medical Cross on North wall
    this.addPropBox(0, -6.7, 2.4, 0.65, 0.14, 0xef4444, { y: 2.5, emissive: 0xef4444, emissiveIntensity: 0.6, collide: false });
    this.addPropBox(0, -6.7, 0.65, 2.4, 0.14, 0xef4444, { y: 1.62, emissive: 0xef4444, emissiveIntensity: 0.6, collide: false });

    // Reception desk + Hospital beds
    this.addPropBox(0, -3.5, 5.4, 1.05, 1.3, 0x0284c7);
    this.addPropBox(-6.2, -1.5, 2.6, 0.72, 1.5, 0xf8fafc);
    this.addPropBox(6.2, -1.5, 2.6, 0.72, 1.5, 0xf8fafc);
    this.addInteriorNpc(0, -4.8, 0, 'medic', 'wave', 2, true);

    this.addStation({
      id: 'clinic_desk',
      x: ox,
      z: oz - 1.6,
      radius: 2.3,
      prompt: 'Нажми [E] — 🏥 Регистратура клиники: Лечение 100% HP ($150) и аптечки',
      colorHex: 0xf43f5e,
      kind: 'modal',
    });
  }

  private addCornerPlant(relX: number, relZ: number): void {
    const ox = INTERIOR_ORIGIN.x + relX;
    const oz = INTERIOR_ORIGIN.z + relZ;
    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.24, 0.58, 10),
      new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.65 })
    );
    pot.position.set(ox, 0.29, oz);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.72 });
    const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(0.46, 0), leafMat);
    crown.position.set(ox, 0.92, oz);
    const crown2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.34, 0), leafMat);
    crown2.position.set(ox + 0.12, 1.32, oz - 0.08);
    this.group.add(pot, crown, crown2);
  }

  private addWallArt(relX: number, relZ: number, w: number, h: number, artColor: number, rotY = 0): void {
    const ox = INTERIOR_ORIGIN.x + relX;
    const oz = INTERIOR_ORIGIN.z + relZ;
    const artGrp = new THREE.Group();
    artGrp.position.set(ox, 2.45, oz);
    artGrp.rotation.y = rotY;
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.16, h + 0.16, 0.08),
      new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.35, metalness: 0.65 })
    );
    const canvas = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, 0.1),
      new THREE.MeshStandardMaterial({ color: artColor, emissive: artColor, emissiveIntensity: 0.15, roughness: 0.5 })
    );
    artGrp.add(frame, canvas);
    this.group.add(artGrp);
  }

  private addCouchSet(relX: number, relZ: number, fabricColor: number, tableColor = 0x78350f): void {
    this.addPropBox(relX, relZ, 3.2, 0.52, 1.05, fabricColor);
    this.addPropBox(relX, relZ - 0.44, 3.2, 0.95, 0.24, fabricColor);
    this.addPropBox(relX - 1.5, relZ, 0.24, 0.72, 1.05, fabricColor);
    this.addPropBox(relX + 1.5, relZ, 0.24, 0.72, 1.05, fabricColor);
    // Coffee table in front
    this.addPropBox(relX, relZ + 1.45, 2.0, 0.44, 0.85, tableColor);
  }

  private buildHotel(seed: number): void {
    const ox = INTERIOR_ORIGIN.x;
    const oz = INTERIOR_ORIGIN.z;
    const palettes = [
      { floor: 0xfef3c7, wall: 0xfffbeb, accent: 0xd97706, carpet: 0x991b1b, sofa: 0x7c2d12 },
      { floor: 0xe2e8f0, wall: 0xf8fafc, accent: 0x0284c7, carpet: 0x1e3a8a, sofa: 0x0f766e },
      { floor: 0xfce7f3, wall: 0xfff1f2, accent: 0xec4899, carpet: 0x831843, sofa: 0x4c1d95 },
    ];
    const pal = palettes[seed % palettes.length];
    this.buildRoomShell(22, 18, 5.8, pal.floor, pal.wall, 0xf8fafc, pal.accent, 1.9);

    // Grand Carpet Runner + Ornate Golden Chandelier
    this.addPropBox(0, 0.5, 4.4, 0.04, 13.0, pal.carpet, { collide: false });
    const chMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfde047,
      emissiveIntensity: 1.0,
      metalness: 0.7,
      roughness: 0.2,
    });
    const chRing = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.14, 10, 24), chMat);
    chRing.rotation.x = Math.PI / 2;
    chRing.position.set(ox, 4.75, oz - 0.5);
    const chRod = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.1, 8), chMat);
    chRod.position.set(ox, 5.25, oz - 0.5);
    this.group.add(chRing, chRod);

    // Marble Reception Desk along North Wall + Key Rack + Bellboy Cart
    this.addPropBox(0, -6.0, 7.6, 1.12, 1.45, 0x334155);
    this.addPropBox(0, -6.0, 7.8, 0.14, 1.65, 0xfef3c7, { y: 1.12, collide: false });
    this.addWallArt(0, -8.72, 3.6, 1.5, pal.accent);

    // Twin Elevator Doors on East Wall with Glowing Floor Indicator
    for (const ez of [-2.8, 1.2]) {
      this.addPropBox(10.65, ez, 0.22, 2.75, 2.2, 0xcbd5e1, { metalness: 0.75, roughness: 0.25 });
      this.addPropBox(10.52, ez, 0.08, 0.24, 0.7, 0xfacc15, { y: 2.95, emissive: 0xfacc15, emissiveIntensity: 0.9, collide: false });
    }

    // Lounge Sofas on West Side + Luggage Cart
    this.addCouchSet(-6.6, -2.5, pal.sofa, 0x92400e);
    this.addCouchSet(-6.6, 3.2, pal.sofa, 0x92400e);
    this.addPropBox(7.2, -5.6, 1.2, 0.18, 0.85, 0xfacc15);
    this.addPropBox(7.2, -5.6, 0.75, 0.65, 0.55, 0x7c2d12, { y: 0.18, collide: false });

    // Hotel Receptionist + Guest
    this.addInteriorNpc(0, -7.25, 0, 'suit', 'wave', 14 + (seed % 5), true);
    this.addInteriorNpc(-6.2, 1.2, 0.5, 'tourist', 'idle', 8 + (seed % 7), false);

    this.addStation({
      id: 'hotel_checkin',
      x: ox,
      z: oz - 4.1,
      radius: 2.4,
      prompt: 'Нажми [E] — 🏨 Ресепшн отеля: Снять номер Люкс ($80 → 100% HP + Автосохранение)',
      colorHex: 0xfbbf24,
      kind: 'instant',
      instantAction: 'hotel_checkin',
    });
    this.addStation({
      id: 'hotel_concierge',
      x: ox - 5.2,
      z: oz - 1.1,
      radius: 2.2,
      prompt: 'Нажми [E] — 🗝 Лаунж-зона: Перевести дух (+35 HP бесплатно)',
      colorHex: 0x38bdf8,
      kind: 'instant',
      instantAction: 'hotel_concierge',
    });
  }

  private buildApartment(seed: number): void {
    const ox = INTERIOR_ORIGIN.x;
    const oz = INTERIOR_ORIGIN.z;
    const themes = [
      { floor: 0x92400e, wall: 0xfef3c7, accent: 0xf59e0b, rug: 0x0f766e, couch: 0x1e3a8a, bed: 0xbe123c },
      { floor: 0x78350f, wall: 0xf1f5f9, accent: 0x38bdf8, rug: 0x4c1d95, couch: 0x334155, bed: 0x0369a1 },
      { floor: 0x713f12, wall: 0xfce7f3, accent: 0xec4899, rug: 0xb45309, couch: 0x7c2d12, bed: 0x6d28d9 },
      { floor: 0x57534e, wall: 0xecfdf5, accent: 0x10b981, rug: 0x166534, couch: 0x1f2937, bed: 0xd97706 },
    ];
    const th = themes[seed % themes.length];
    this.buildRoomShell(18, 15, 4.4, th.floor, th.wall, 0xf8fafc, th.accent, 1.75);

    // Living Room Rug + Sofa + Wide Flat-Screen TV & Console
    this.addPropBox(-3.6, -1.8, 5.4, 0.04, 4.6, th.rug, { collide: false });
    this.addCouchSet(-3.6, -0.4, th.couch, 0x451a03);
    // TV Console on North Wall
    this.addPropBox(-3.6, -6.5, 3.6, 0.72, 0.85, 0x1e293b);
    this.addPropBox(-3.6, -6.6, 2.85, 1.45, 0.14, 0x0f172a, { y: 0.9, collide: false });
    this.addPropBox(-3.6, -6.51, 2.65, 1.25, 0.05, 0x38bdf8, { y: 1.0, emissive: 0x0ea5e9, emissiveIntensity: 0.65, collide: false });

    // Kitchenette & Fridge on East Wall
    this.addPropBox(6.8, -4.6, 2.6, 0.95, 4.2, 0xf8fafc);
    this.addPropBox(6.8, -4.6, 2.7, 0.1, 4.3, 0x334155, { y: 0.95, collide: false });
    // Stainless Fridge
    this.addPropBox(7.2, -0.6, 1.15, 2.25, 1.15, 0xe2e8f0, { metalness: 0.55, roughness: 0.25 });
    // Dining Table & 2 Stools
    this.addPropBox(3.8, -4.2, 1.7, 0.82, 1.2, 0x78350f);

    // Cozy Bedroom Corner on East-South side + Bookshelf + Wall Art
    this.addPropBox(5.5, 3.2, 2.8, 0.62, 3.4, th.bed);
    this.addPropBox(5.5, 4.45, 2.4, 0.35, 0.65, 0xf8fafc, { y: 0.62, collide: false });
    this.addPropBox(-7.8, -5.2, 0.8, 2.6, 2.2, 0x78350f);
    this.addWallArt(3.2, -7.25, 2.4, 1.35, th.accent);

    // Friendly Resident inside apartment
    const residentApp: CharacterAppearance = seed % 2 === 0 ? 'civilian' : 'beach';
    this.addInteriorNpc(2.6, -2.6, -0.8, residentApp, 'wave', 3 + (seed % 14), false);

    this.addStation({
      id: 'apt_rest',
      x: ox + 3.2,
      z: oz + 2.6,
      radius: 2.3,
      prompt: 'Нажми [E] — 🛏 Отдохнуть в апартаментах (100% HP + Автосохранение)',
      colorHex: 0x4ade80,
      kind: 'instant',
      instantAction: 'apt_rest',
    });
    this.addStation({
      id: 'apt_fridge',
      x: ox + 5.3,
      z: oz - 0.6,
      radius: 2.1,
      prompt: 'Нажми [E] — 🥤 Перекусить из холодильника (+45 HP)',
      colorHex: 0x38bdf8,
      kind: 'instant',
      instantAction: 'apt_fridge',
    });
    this.addStation({
      id: 'apt_tv',
      x: ox - 3.6,
      z: oz - 4.8,
      radius: 2.2,
      prompt: 'Нажми [E] — 📺 Включить новости Санта-Веры',
      colorHex: 0xf59e0b,
      kind: 'instant',
      instantAction: 'apt_tv',
    });
  }

  private buildOffice(seed: number): void {
    const ox = INTERIOR_ORIGIN.x;
    const oz = INTERIOR_ORIGIN.z;
    const accent = seed % 2 === 0 ? 0x06b6d4 : 0x6366f1;
    this.buildRoomShell(22, 17, 5.2, 0xe2e8f0, 0xf8fafc, 0xf1f5f9, accent, 1.85);

    // Executive Conference Table in Center + Glowing City Holo-Map
    this.addPropBox(0, -1.8, 5.2, 0.85, 2.4, 0x1e293b);
    this.addPropBox(0, -1.8, 2.8, 0.14, 1.4, accent, { y: 0.86, emissive: accent, emissiveIntensity: 0.75, collide: false });

    // 4 Modern Computer Workstations (Desk + Glowing Monitor + Chair)
    for (const [dx, dz] of [
      [-6.8, -4.4],
      [-6.8, 1.4],
      [6.8, -4.4],
      [6.8, 1.4],
    ]) {
      this.addPropBox(dx, dz, 2.6, 0.82, 1.25, 0x475569);
      this.addPropBox(dx, dz - 0.35, 1.15, 0.68, 0.1, 0x0f172a, { y: 0.82, collide: false });
      this.addPropBox(dx, dz - 0.28, 1.02, 0.56, 0.04, 0x38bdf8, { y: 0.88, emissive: 0x38bdf8, emissiveIntensity: 0.65, collide: false });
      this.addPropBox(dx, dz + 0.95, 0.75, 0.92, 0.75, 0x1e293b);
    }

    // Executive Wall Safe + Coffee Machine + Water Cooler along North Wall
    this.addPropBox(0, -7.4, 1.5, 1.65, 1.1, 0x334155, { metalness: 0.75, roughness: 0.3 });
    this.addPropBox(0, -6.82, 0.52, 0.52, 0.12, 0xfacc15, { y: 0.65, metalness: 0.9, roughness: 0.2, collide: false });
    this.addPropBox(-4.2, -7.4, 1.4, 1.0, 0.95, 0x78350f);
    this.addPropBox(4.2, -7.4, 0.7, 1.5, 0.7, 0xbae6fd);
    this.addWallArt(-7.5, -8.25, 2.8, 1.4, accent);
    this.addWallArt(7.5, -8.25, 2.8, 1.4, 0xf59e0b);

    // Office Managers
    this.addInteriorNpc(-5.4, -2.8, 0.9, 'suit', 'idle', 5 + (seed % 9), false);
    this.addInteriorNpc(4.8, -5.6, -0.7, 'suit', 'wave', 11 + (seed % 7), true);

    this.addStation({
      id: 'office_safe',
      x: ox,
      z: oz - 5.6,
      radius: 2.3,
      prompt: 'Нажми [E] — 🔐 Корпоративный сейф: Вскрыть бонусный кэш (+$450, +1★)',
      colorHex: 0xfacc15,
      kind: 'instant',
      instantAction: 'office_safe',
    });
    this.addStation({
      id: 'office_coffee',
      x: ox - 4.2,
      z: oz - 5.8,
      radius: 2.1,
      prompt: 'Нажми [E] — ☕ Офисная кофемашина: Бодрящий эспрессо (+40 HP)',
      colorHex: 0x06b6d4,
      kind: 'instant',
      instantAction: 'office_coffee',
    });
  }

  private buildBarLounge(seed: number): void {
    const ox = INTERIOR_ORIGIN.x;
    const oz = INTERIOR_ORIGIN.z;
    const neon = seed % 2 === 0 ? 0xec4899 : 0xf97316;
    this.buildRoomShell(20, 16, 4.8, 0x291a12, 0x3b1f2b, 0x1e1b2e, neon, 1.55);

    // Long Illuminated Bar Counter + Shelves of Glowing Bottles along North Wall
    this.addPropBox(0, -4.8, 9.6, 1.15, 1.25, 0x451a03);
    this.addPropBox(0, -4.2, 9.4, 0.12, 0.14, neon, { y: 0.95, emissive: neon, emissiveIntensity: 1.1, collide: false });
    this.addPropBox(0, -7.3, 8.8, 2.6, 0.65, 0x1e293b);
    for (let bx = -3.4; bx <= 3.4; bx += 0.85) {
      this.addPropBox(bx, -7.1, 0.22, 0.52, 0.22, bx % 1.7 === 0 ? 0x22c55e : 0xf59e0b, {
        y: 1.35,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.45,
        collide: false,
      });
    }

    // Green Felt Pool Table in Center-Left!
    this.addPropBox(-4.6, 0.8, 3.6, 0.88, 2.1, 0x451a03);
    this.addPropBox(-4.6, 0.8, 3.2, 0.08, 1.75, 0x15803d, { y: 0.88, collide: false });

    // Retro Glowing Jukebox on West Wall + Red Booths on East Wall
    this.addPropBox(-8.8, -3.5, 1.1, 2.2, 1.2, 0xbe185d, { emissive: 0xec4899, emissiveIntensity: 0.45 });
    this.addCouchSet(5.8, -0.6, 0x991b1b, 0x1e293b);
    this.addCouchSet(5.8, 3.4, 0x991b1b, 0x1e293b);

    // Bartender & Guests
    this.addInteriorNpc(0, -6.1, 0, 'vendor', 'wave', 12 + (seed % 5), true);
    this.addInteriorNpc(-2.2, 0.8, -Math.PI * 0.5, 'bodyguard', 'idle', 7 + (seed % 8), false);
    this.addInteriorNpc(4.6, 1.4, -0.6, 'clubber', 'dance', 1 + (seed % 9), false);

    this.addStation({
      id: 'bar_drink',
      x: ox,
      z: oz - 3.1,
      radius: 2.4,
      prompt: 'Нажми [E] — 🍸 Барная стойка: Коктейль «Закат-86» ($40 → +55 HP)',
      colorHex: 0xec4899,
      kind: 'instant',
      instantAction: 'bar_drink',
    });
    this.addStation({
      id: 'bar_jukebox',
      x: ox - 7.1,
      z: oz - 3.5,
      radius: 2.2,
      prompt: 'Нажми [E] — 🎵 Джукбокс: Переключить волну радио Санта-Веры',
      colorHex: 0x38bdf8,
      kind: 'instant',
      instantAction: 'bar_jukebox',
    });
  }

  private buildPoliceStation(): void {
    const ox = INTERIOR_ORIGIN.x;
    const oz = INTERIOR_ORIGIN.z;
    this.buildRoomShell(22, 17, 5.2, 0xcbd5e1, 0xe2e8f0, 0xf8fafc, 0x3b82f6, 1.85);

    // SVPD Emblem Banner + Duty Desk with Glass Shield
    this.addPropBox(0, -8.25, 5.2, 1.4, 0.14, 0x1d4ed8, { y: 2.6, emissive: 0x2563eb, emissiveIntensity: 0.55, collide: false });
    this.addPropBox(0, -4.8, 7.2, 1.15, 1.35, 0x1e293b);
    this.addPropBox(0, -4.8, 7.0, 1.35, 0.1, 0xbae6fd, { y: 1.15, collide: false });

    // Holding Cell with Vertical Iron Bars on East Wall
    this.addPropBox(7.2, -1.6, 4.4, 0.45, 3.6, 0x475569);
    for (let bz = -3.2; bz <= 0.2; bz += 0.55) {
      this.addPropBox(5.1, bz, 0.1, 3.8, 0.1, 0x334155, { metalness: 0.85, roughness: 0.3 });
    }
    // Detective Desks & Evidence Board on West Side
    this.addPropBox(-6.6, -2.8, 2.8, 0.82, 1.3, 0x334155);
    this.addPropBox(-6.6, 1.8, 2.8, 0.82, 1.3, 0x334155);
    this.addWallArt(-10.7, -0.5, 3.4, 1.8, 0x1e3a8a, Math.PI / 2);

    this.addInteriorNpc(0, -6.2, 0, 'police', 'wave', 4, true);
    this.addInteriorNpc(-5.4, -1.2, 0.8, 'police', 'idle', 9, false);

    this.addStation({
      id: 'police_fine',
      x: ox,
      z: oz - 3.0,
      radius: 2.5,
      prompt: 'Нажми [E] — 🚓 Дежурная часть SVPD: Погасить штрафы и обнулить розыск ($450)',
      colorHex: 0x3b82f6,
      kind: 'instant',
      instantAction: 'police_fine',
    });
    this.addStation({
      id: 'police_brief',
      x: ox - 5.0,
      z: oz - 2.8,
      radius: 2.2,
      prompt: 'Нажми [E] — 📋 Доска сводок SVPD: Получить бронежилет (+50% щит, $200)',
      colorHex: 0xfacc15,
      kind: 'instant',
      instantAction: 'police_brief',
    });
  }

  private buildWarehouse(seed: number): void {
    const ox = INTERIOR_ORIGIN.x;
    const oz = INTERIOR_ORIGIN.z;
    const accent = seed % 2 === 0 ? 0xf97316 : 0xeab308;
    this.buildRoomShell(24, 19, 6.2, 0x475569, 0x64748b, 0x334155, accent, 1.7);

    // 2 Colorful Shipping Containers inside the warehouse!
    this.addPropBox(-7.4, -4.6, 5.2, 2.8, 2.6, seed % 2 === 0 ? 0xb91c1c : 0x1d4ed8);
    this.addPropBox(7.4, -4.6, 5.2, 2.8, 2.6, seed % 2 === 0 ? 0x0f766e : 0xb45309);

    // Tall Industrial Shelving Racks + Stacked Wooden Crates
    this.addPropBox(-7.6, 2.2, 2.2, 3.4, 4.8, 0x334155);
    this.addPropBox(7.6, 2.2, 2.2, 3.4, 4.8, 0x334155);
    this.addPropBox(-1.8, -5.8, 1.6, 1.4, 1.6, 0x92400e);
    this.addPropBox(0.2, -6.1, 1.4, 2.1, 1.4, 0xb45309);
    // Secret glowing supply crate on workbench
    this.addPropBox(2.8, -5.8, 2.6, 0.95, 1.3, 0x1e293b);
    this.addPropBox(2.8, -5.8, 1.1, 0.55, 0.72, 0xfacc15, { y: 0.95, emissive: 0xf59e0b, emissiveIntensity: 0.45, collide: false });

    // Warehouse Foreman & Worker
    this.addInteriorNpc(-1.2, -2.5, 0.4, 'vendor', 'wave', 10 + (seed % 6), true);
    this.addInteriorNpc(4.8, 1.6, -1.2, 'bodyguard', 'idle', 3 + (seed % 7), false);

    this.addStation({
      id: 'warehouse_stash',
      x: ox + 2.8,
      z: oz - 4.0,
      radius: 2.4,
      prompt: 'Нажми [E] — 📦 Тайник на верстаке: Забрать боеприпасы и $300',
      colorHex: 0xf97316,
      kind: 'instant',
      instantAction: 'warehouse_stash',
    });
  }

  private buildFastFood(): void {
    const ox = INTERIOR_ORIGIN.x;
    const oz = INTERIOR_ORIGIN.z;
    this.buildRoomShell(20, 16, 4.6, 0xfff7ed, 0xfef3c7, 0xdc2626, 0xf97316, 1.85);

    // Long Fast-Food Order Counter along North Wall + Glowing Menu Lightbox!
    this.addPropBox(0, -4.4, 12.2, 1.08, 1.35, 0xdc2626);
    this.addPropBox(0, -4.4, 12.4, 0.1, 1.5, 0xfbbf24, { y: 1.08, collide: false });
    this.addPropBox(0, -7.2, 9.4, 1.6, 0.18, 0x1e293b, { y: 2.35, collide: false });
    this.addPropBox(-2.8, -7.08, 2.5, 1.25, 0.08, 0xfef08a, { y: 2.52, emissive: 0xf97316, emissiveIntensity: 0.9, collide: false });
    this.addPropBox(0, -7.08, 2.5, 1.25, 0.08, 0xfef08a, { y: 2.52, emissive: 0xef4444, emissiveIntensity: 0.9, collide: false });
    this.addPropBox(2.8, -7.08, 2.5, 1.25, 0.08, 0xfef08a, { y: 2.52, emissive: 0xfacc15, emissiveIntensity: 0.9, collide: false });

    // 3D Burgers & Red Fries Trays sitting on the counter!
    for (const bx of [-3.2, -0.4, 2.8]) {
      this.addPropBox(bx, -4.2, 0.72, 0.05, 0.52, 0x991b1b, { y: 1.18, collide: false });
      const bunBot = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.14, 0.06, 12),
        new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.7 })
      );
      bunBot.position.set(ox + bx - 0.12, 1.24, oz - 4.2);
      const patty = new THREE.Mesh(
        new THREE.CylinderGeometry(0.145, 0.145, 0.05, 12),
        new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.85 })
      );
      patty.position.set(ox + bx - 0.12, 1.29, oz - 4.2);
      const bunTop = new THREE.Mesh(
        new THREE.SphereGeometry(0.145, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
        new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.65 })
      );
      bunTop.position.set(ox + bx - 0.12, 1.32, oz - 4.2);
      const sodaCup = new THREE.Mesh(
        new THREE.CylinderGeometry(0.065, 0.05, 0.22, 10),
        new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35 })
      );
      sodaCup.position.set(ox + bx + 0.18, 1.32, oz - 4.2);
      this.group.add(bunBot, patty, bunTop, sodaCup);
    }

    // 4 Classic Diner Booths (Tables + Red Vinyl Benches) on West & East Sides
    for (const sx of [-6.4, 6.4]) {
      for (const sz of [-0.5, 3.6]) {
        this.addPropBox(sx, sz, 2.1, 0.85, 1.25, 0xfef3c7);
        this.addPropBox(sx, sz - 1.15, 2.2, 0.95, 0.65, 0xb91c1c);
        this.addPropBox(sx, sz + 1.15, 2.2, 0.95, 0.65, 0xb91c1c);
      }
    }

    // Friendly Fast-Food Cashier & Hungry Customer
    this.addInteriorNpc(0, -5.8, 0, 'vendor', 'wave', 4, true);
    this.addInteriorNpc(-3.2, -5.8, 0.1, 'vendor', 'talk', 8, true);
    this.addInteriorNpc(-4.5, 1.6, 1.2, 'tourist', 'idle', 5, false);

    this.addStation({
      id: 'fastfood_menu',
      x: ox,
      z: oz - 2.6,
      radius: 2.6,
      prompt: 'Нажми [E] — 🍔 Меню фастфуда (Бургеры, Крылья XXL, Салат)',
      colorHex: 0xf97316,
      kind: 'modal',
    });
    this.addStation({
      id: 'fastfood_quick',
      x: ox + 3.2,
      z: oz - 2.6,
      radius: 2.1,
      prompt: 'Нажми [E] — 🍗 Быстрый заказ: Мега-Бургер Комбо ($35 • +85 HP, +16% живота)',
      colorHex: 0xfacc15,
      kind: 'instant',
      instantAction: 'fastfood_eat',
      instantPayload: 'burger_combo',
    });
  }

  private buildGym(): void {
    const ox = INTERIOR_ORIGIN.x;
    const oz = INTERIOR_ORIGIN.z;
    this.buildRoomShell(22, 18, 5.2, 0x1e293b, 0x0f172a, 0x0b0f19, 0x10b981, 1.7);

    // Wall Mirrors along North Wall + Neon Gym Banner
    this.addPropBox(0, -8.55, 15.0, 2.4, 0.12, 0x38bdf8, { y: 1.05, emissive: 0x0369a1, emissiveIntensity: 0.28, collide: false });
    this.addPropBox(0, -8.5, 8.0, 0.65, 0.18, 0x10b981, { y: 3.7, emissive: 0x10b981, emissiveIntensity: 1.15, collide: false });

    const steelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.25 });
    const plateMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.45, metalness: 0.4 });
    const leatherMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.55 });
    const bagMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.48 });

    // 1. Two 3D Olympic Bench-Press Stations (narrow 42cm padded leather bench on steel T-legs so knees & shoes plant cleanly on floor!)
    for (let bi = 0; bi < 2; bi++) {
      const bx = bi === 0 ? -6.8 : -3.2;
      // Narrow athletic leather pad (width 0.42m, height 0.11m, top at y=0.55, length 1.44m from -5.64 to -4.20)
      this.addPropBox(bx, -4.92, 0.42, 0.11, 1.44, 0x991b1b, { y: 0.44, roughness: 0.46 });
      // Dark steel support spine + front & rear T-legs
      this.addPropBox(bx, -4.92, 0.12, 0.08, 1.3, 0x1e293b, { y: 0.36, collide: false });
      this.addPropBox(bx, -5.45, 0.1, 0.42, 0.1, 0x334155, { collide: false });
      this.addPropBox(bx, -4.34, 0.1, 0.42, 0.1, 0x334155, { collide: false });
      this.addPropBox(bx, -4.34, 0.48, 0.05, 0.1, 0x1e293b, { collide: false });
      // Tall barbell rack uprights + chrome J-hooks
      this.addPropBox(bx - 0.56, -5.3, 0.13, 1.48, 0.13, 0x334155, { collide: false });
      this.addPropBox(bx + 0.56, -5.3, 0.13, 1.48, 0.13, 0x334155, { collide: false });
      this.addPropBox(bx, -5.3, 1.18, 0.06, 0.1, 0x1e293b, { y: 0.02, collide: false });
      const barGroup = new THREE.Group();
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 2.2, 10), steelMat);
      bar.rotation.z = Math.PI / 2;
      bar.position.set(ox + bx, 1.38, oz - 5.3);
      barGroup.add(bar);
      for (const side of [-1, 1]) {
        for (const off of [0.76, 0.91]) {
          const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.065, 14), plateMat);
          plate.rotation.z = Math.PI / 2;
          plate.position.set(ox + bx + side * off, 1.38, oz - 5.3);
          barGroup.add(plate);
        }
      }
      this.group.add(barGroup);
      if (bi === 0) this.gymBenchBarbellGroup = barGroup;
    }

    // 2. Dumbbell Rack along East Wall
    this.addPropBox(8.6, -2.5, 1.2, 0.95, 5.4, 0x334155);
    for (let i = 0; i < 6; i++) {
      const dz = -4.6 + i * 0.85;
      const dbBar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.46, 8), steelMat);
      dbBar.rotation.z = Math.PI / 2;
      dbBar.position.set(ox + 8.5, 1.06, oz + dz);
      const dbL = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.09, 10), plateMat);
      dbL.rotation.z = Math.PI / 2;
      dbL.position.set(ox + 8.32, 1.06, oz + dz);
      const dbR = dbL.clone();
      dbR.position.x = ox + 8.68;
      this.group.add(dbBar, dbL, dbR);
    }

    // 3. Two 3D Cardio Treadmills with Animated Scrolling Belt Stripes & Chrome Handrails (East-North)
    const beltStripeMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      emissive: 0x0f766e,
      emissiveIntensity: 0.35,
      roughness: 0.7,
    });
    for (let ti = 0; ti < 2; ti++) {
      const tx = ti === 0 ? 2.6 : 5.4;
      this.addPropBox(tx, -5.0, 1.25, 0.22, 2.5, 0x0f172a);
      this.addPropBox(tx, -6.1, 1.25, 1.35, 0.35, 0x334155);
      this.addPropBox(tx, -5.92, 0.85, 0.38, 0.1, 0x10b981, {
        y: 1.28,
        emissive: 0x10b981,
        emissiveIntensity: 0.85,
        collide: false,
      });
      // Sleek chrome safety rails flanking the running deck
      for (const s of [-1, 1] as const) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1.35), steelMat);
        rail.position.set(ox + tx + s * 0.58, 1.06, oz - 5.45);
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.92, 0.06), steelMat);
        post.position.set(ox + tx + s * 0.58, 0.62, oz - 4.82);
        this.group.add(rail, post);
      }
      if (ti === 0) {
        for (let si = 0; si < 7; si++) {
          const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.012, 0.06), beltStripeMat);
          stripe.position.set(ox + tx, 0.226, oz - 5.95 + si * 0.3);
          this.group.add(stripe);
          this.gymTreadmillStripes.push(stripe);
        }
      }
    }

    // 4. Two Hanging Red Punching Bags (First bag uses live ceiling pendulum pivot for punch physics!)
    const bagBandMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 });
    for (let pi = 0; pi < 2; pi++) {
      const pz = pi === 0 ? 0.8 : 3.6;
      const pivot = new THREE.Group();
      pivot.position.set(ox - 7.8, 5.2, oz + pz);

      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 3.05, 8), steelMat);
      chain.position.set(0, -1.525, 0);
      // Center of bag at world y = 1.44 (5.2 - 3.76) with white strike band at y = 1.38 — right in the glove punch zone!
      const bag = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 1.42, 14), bagMat);
      bag.position.set(0, -3.76, 0);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.14, 14), leatherMat);
      cap.position.set(0, -3.02, 0);
      const stripeBand = new THREE.Mesh(new THREE.CylinderGeometry(0.316, 0.316, 0.18, 14), bagBandMat);
      stripeBand.position.set(0, -3.82, 0);

      pivot.add(chain, bag, cap, stripeBand);
      this.group.add(pivot);
      if (pi === 0) this.gymBagPivot = pivot;
    }

    // Gym Coach & Lifter NPC
    this.addInteriorNpc(0, -6.2, 0, 'dima', 'wave', 12, true);
    this.addInteriorNpc(-3.2, -3.2, Math.PI, 'bodyguard', 'gym_workout', 6, false);

    // 5 Interactive Gym Stations (100% FREE real interactive workouts on all 4 machines + Coach hub!)
    this.addStation({
      id: 'gym_menu',
      x: ox,
      z: oz - 3.6,
      radius: 2.3,
      prompt: 'Нажми [E] — 📋 Тренер Дима «Титан-Джим» (Форма тела, Спорт-майка и Тренажёры)',
      colorHex: 0x10b981,
      kind: 'modal',
    });
    this.addStation({
      id: 'gym_bench',
      x: ox - 5.6,
      z: oz - 3.0,
      radius: 2.6,
      prompt: 'Нажми [E] — 🏋️ Жим штанги лёжа (Интерактивный подход • +Мышцы, -Жир)',
      colorHex: 0x22c55e,
      kind: 'instant',
      instantAction: 'gym_train',
      instantPayload: 'bench',
    });
    this.addStation({
      id: 'gym_treadmill',
      x: ox + 3.4,
      z: oz - 3.0,
      radius: 2.6,
      prompt: 'Нажми [E] — 🏃 Беговая дорожка (Интерактивный бег • Сжигание жира)',
      colorHex: 0x38bdf8,
      kind: 'instant',
      instantAction: 'gym_train',
      instantPayload: 'treadmill',
    });
    this.addStation({
      id: 'gym_dumbbells',
      x: ox + 6.8,
      z: oz - 1.8,
      radius: 2.5,
      prompt: 'Нажми [E] — 💪 Гантели на бицепс (Интерактивный памп • +Сила удара)',
      colorHex: 0xa3e635,
      kind: 'instant',
      instantAction: 'gym_train',
      instantPayload: 'dumbbells',
    });
    this.addStation({
      id: 'gym_boxing',
      x: ox - 6.2,
      z: oz + 1.4,
      radius: 2.6,
      prompt: 'Нажми [E] — 🥊 Боксёрская груша (Серии ударов • +Мышцы и Адреналин)',
      colorHex: 0xef4444,
      kind: 'instant',
      instantAction: 'gym_train',
      instantPayload: 'boxing',
    });
  }
}
