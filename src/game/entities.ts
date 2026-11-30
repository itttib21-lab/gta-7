import * as THREE from 'three';
import { OUTFIT_STYLES, ROAD_COORDS, WEAPONS } from './constants';
import {
  CharacterAppearance,
  CharacterRig,
  createCharacterMesh,
  createPetDogMesh,
  createWitnessAlertMesh,
  GymGear,
  IdlePose,
  PetDogRig,
} from './models';
import { ParticleSystem } from './particles';
import { OutfitStyleId, ProtagonistId, WantedPhase, WeaponId } from './types';
import { Vehicle } from './vehicles';
import { CityWorld } from './world';

export type ActorRole = 'civilian' | 'police' | 'syndicate' | 'boss' | 'ally';
export type CivilianActivity =
  | 'walk'
  | 'jog'
  | 'chat'
  | 'dance'
  | 'beach_chill'
  | 'phone_call'
  | 'tourist_photo'
  | 'roller_cruise'
  | 'guard';

export class Actor {
  public id: number;
  public role: ActorRole;
  public appearance: CharacterAppearance;
  public isRoamingCrowd = false;
  public rig: CharacterRig;
  public x: number;
  public y = 0;
  public z: number;
  public yaw: number;
  public hp: number;
  public maxHp: number;
  public alive = true;
  public deadTimer = 0;
  public weapon: WeaponId;
  public fireCooldown = 0;
  public missionTag?: string;

  // Civilian patrol & lively behavior state
  public walkDirX = 1;
  public walkDirZ = 0;
  public activity: CivilianActivity = 'walk';
  public activityTimer = 4 + Math.random() * 6;
  public panicTimer = 0;
  public strafeDir = Math.random() > 0.5 ? 1 : -1;
  public strafeTimer = 1 + Math.random() * 2;
  public aggroRange = 54;
  public isSwat = false;
  public isElite = false;
  public damageMul = 1.0;
  public fireRateMul = 1.0;
  public accuracyMul = 1.0;
  public searchScanPhase = Math.random() * 6;
  public isRoadblockGuard = false;
  public tumbleTimer = 0;
  public tumbleDuration = 1.15;
  public tumbleVx = 0;
  public tumbleVz = 0;

  // Squad Ally Companion state (friends fighting & riding alongside the player!)
  public allyName = '';
  public allyVoiceKey = 'viki';
  public allySlot = 0;
  public allyRecoveryTimer = 0;
  public allyRidingWithPlayer = false;
  private allyMarkerMesh: THREE.Mesh | null = null;

  // Realistic Witness Phone Call state (civilian reports observed crime unless stopped!)
  public witnessCallTimer = 0;
  public witnessCallDuration = 4.2;
  public witnessCrimeStars = 1;
  public witnessCrimeReason = '';
  public witnessCrimeLethal = false;
  public witnessCrimeX = 0;
  public witnessCrimeZ = 0;
  public witnessSawFace = false;
  public witnessSawOutfit: OutfitStyleId | null = null;
  public witnessSawVehicleId = -1;
  public witnessMarker: THREE.Group | null = null;

  public startWitnessCall(opts: {
    duration: number;
    stars: number;
    reason: string;
    lethal: boolean;
    crimeX: number;
    crimeZ: number;
    sawFace: boolean;
    sawOutfit: OutfitStyleId | null;
    sawVehicleId: number;
  }): void {
    this.witnessCallDuration = opts.duration;
    this.witnessCallTimer = opts.duration;
    this.witnessCrimeStars = opts.stars;
    this.witnessCrimeReason = opts.reason;
    this.witnessCrimeLethal = opts.lethal;
    this.witnessCrimeX = opts.crimeX;
    this.witnessCrimeZ = opts.crimeZ;
    this.witnessSawFace = opts.sawFace;
    this.witnessSawOutfit = opts.sawOutfit;
    this.witnessSawVehicleId = opts.sawVehicleId;
    this.panicTimer = 0;
    if (!this.witnessMarker) {
      this.witnessMarker = createWitnessAlertMesh();
      this.witnessMarker.position.set(0, 2.38, 0);
      this.rig.root.add(this.witnessMarker);
    }
    this.witnessMarker.visible = true;
  }

  public cancelWitnessCall(): void {
    this.witnessCallTimer = 0;
    if (this.witnessMarker) {
      this.witnessMarker.visible = false;
    }
  }

  /**
   * Scales an Actor's HP, damage, rate of fire & Elite Syndicate visuals according to DifficultyLevel!
   */
  public applyDifficulty(
    cfg: {
      eliteChance: number;
      banditHpMul: number;
      banditDmgMul: number;
      banditFireRateMul: number;
      banditAccuracyMul: number;
      policeFireRateMul: number;
      policeAccuracyMul: number;
      policeDmgMul: number;
      bossDmgMul: number;
    },
    forceElite?: boolean
  ): void {
    if (this.role === 'syndicate') {
      const promote = forceElite ?? (cfg.eliteChance >= 1 ? true : cfg.eliteChance > 0 && Math.random() < cfg.eliteChance);
      this.isElite = promote;
      const eliteHpBonus = promote ? 1.55 : 1.0;
      const eliteDmgBonus = promote ? 1.4 : 1.0;
      const eliteRofBonus = promote ? 1.28 : 1.0;
      this.maxHp = Math.max(35, Math.round(this.maxHp * cfg.banditHpMul * eliteHpBonus));
      this.hp = this.maxHp;
      this.damageMul = cfg.banditDmgMul * eliteDmgBonus;
      this.fireRateMul = cfg.banditFireRateMul * eliteRofBonus;
      this.accuracyMul = cfg.banditAccuracyMul * (promote ? 1.22 : 1.0);
      this.aggroRange = promote ? 68 : 54;

      if (promote) {
        // Elite Syndicate operatives carry automatic weapons & wear Crimson/Gold armor pauldrons + floating chevron!
        if (this.weapon === 'fists' || this.weapon === 'pistol') {
          this.weapon = this.id % 2 === 0 ? 'rifle' : 'smg';
          this.rig.setWeapon(this.weapon);
        }
        const goldArmorMat = new THREE.MeshStandardMaterial({
          color: 0xf59e0b,
          emissive: 0xb45309,
          emissiveIntensity: 0.45,
          roughness: 0.25,
          metalness: 0.85,
        });
        const crimsonCoreMat = new THREE.MeshStandardMaterial({
          color: 0xe11d48,
          emissive: 0xf43f5e,
          emissiveIntensity: 0.75,
          roughness: 0.3,
          metalness: 0.6,
        });
        const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.44, 0.27), crimsonCoreMat);
        chestPlate.position.set(0, 1.18, 0);
        const pauldronL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.22), goldArmorMat);
        pauldronL.position.set(-0.24, 1.35, 0);
        const pauldronR = pauldronL.clone();
        pauldronR.position.x = 0.24;
        // Distinct floating gold/crimson Elite Chevron overhead so player spots Elite Bandits immediately!
        const eliteMarker = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.17, 0),
          new THREE.MeshBasicMaterial({ color: 0xfacc15 })
        );
        eliteMarker.position.set(0, 2.28, 0);
        this.rig.root.add(chestPlate, pauldronL, pauldronR, eliteMarker);
      }
    } else if (this.role === 'police') {
      this.damageMul = cfg.policeDmgMul;
      this.fireRateMul = cfg.policeFireRateMul;
      this.accuracyMul = cfg.policeAccuracyMul;
      if (this.isSwat && cfg.policeDmgMul > 1.2) {
        this.maxHp = Math.round(this.maxHp * 1.18);
        this.hp = this.maxHp;
      }
    } else if (this.role === 'boss') {
      this.isElite = true;
      this.damageMul = cfg.bossDmgMul;
      this.fireRateMul = cfg.bossDmgMul > 1.4 ? 1.35 : cfg.bossDmgMul > 1.1 ? 1.18 : 1.0;
      this.accuracyMul = cfg.bossDmgMul > 1.4 ? 1.35 : cfg.bossDmgMul > 1.1 ? 1.18 : 1.0;
    }
  }

  public triggerTumble(vx: number, vz: number, duration = 1.15): void {
    this.tumbleDuration = duration;
    this.tumbleTimer = duration;
    this.tumbleVx = vx;
    this.tumbleVz = vz;
    this.panicTimer = 14;
  }

  constructor(
    id: number,
    role: ActorRole,
    x: number,
    z: number,
    seed: number,
    weapon: WeaponId = 'fists',
    hpOverride?: number,
    missionTag?: string,
    activityOverride?: CivilianActivity,
    appearanceOverride?: CharacterAppearance
  ) {
    this.id = id;
    this.role = role;
    this.x = x;
    this.z = z;
    this.yaw = Math.random() * Math.PI * 2;
    this.weapon = weapon;
    this.missionTag = missionTag;

    // Auto-select rich Vice City district-themed outfit for civilians!
    const appearance: CharacterAppearance =
      appearanceOverride ??
      (role === 'police'
        ? 'police'
        : role === 'syndicate'
        ? 'syndicate'
        : role === 'boss'
        ? 'boss'
        : x > 415 && z > 275
        ? seed % 3 === 0
          ? 'bodyguard'
          : seed % 3 === 1
          ? 'suit'
          : 'tourist'
        : x > 240
        ? seed % 4 === 0
          ? 'tourist'
          : seed % 4 === 1
          ? 'skater'
          : 'beach'
        : x < -355 && z > 338
        ? seed % 3 === 0
          ? 'clubber'
          : seed % 3 === 1
          ? 'vendor'
          : 'tourist'
        : x > 35 && z < -30 && z > -150
        ? seed % 2 === 0
          ? 'clubber'
          : 'civilian'
        : x > -90 && x < 75 && z > -140 && z < 45 && seed % 2 === 0
        ? 'suit'
        : seed % 6 === 0
        ? 'tourist'
        : 'civilian');
    this.appearance = appearance;

    if (role === 'civilian') {
      if (activityOverride) {
        this.activity = activityOverride;
      } else if (appearance === 'skater') {
        this.activity = 'roller_cruise';
      } else if (appearance === 'bodyguard') {
        this.activity = 'guard';
      } else if (appearance === 'tourist' && seed % 2 === 0) {
        this.activity = 'tourist_photo';
      } else if (x > 258 && seed % 3 === 0) {
        this.activity = 'jog';
      } else if (x > 272 && seed % 3 === 1) {
        this.activity = 'beach_chill';
      } else if (seed % 5 === 0) {
        this.activity = 'chat';
      } else if (seed % 6 === 0) {
        this.activity = 'phone_call';
      } else if (seed % 7 === 0) {
        this.activity = 'jog';
      }
    }

    this.isSwat = appearanceOverride === 'swat';
    this.maxHp =
      hpOverride ??
      (role === 'boss'
        ? 520
        : role === 'ally'
        ? 260
        : this.isSwat
        ? 165
        : role === 'syndicate'
        ? 90
        : role === 'police'
        ? 95
        : 45);
    this.hp = this.maxHp;

    this.rig = createCharacterMesh(appearance, seed);
    this.rig.setWeapon(weapon);
    this.rig.root.position.set(x, 0, z);
    this.rig.root.rotation.y = this.yaw;

    if (role === 'ally') {
      // Friendly floating emerald/cyan diamond chevron overhead so squad friends are easy to spot!
      const allyChevron = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.16, 0),
        new THREE.MeshBasicMaterial({ color: 0x2dd4bf })
      );
      allyChevron.position.set(0, 2.28, 0);
      this.rig.root.add(allyChevron);
      this.allyMarkerMesh = allyChevron;
    }

    const ang = (seed % 4) * (Math.PI / 2);
    this.walkDirX = Math.cos(ang);
    this.walkDirZ = Math.sin(ang);
  }

  public syncGround(world: CityWorld, dt?: number): void {
    const targetY = world.getGroundHeight(this.x, this.z);
    if (dt === undefined || Math.abs(targetY - this.y) > 0.65) {
      this.y = targetY;
    } else if (targetY >= this.y) {
      this.y = targetY;
    } else {
      this.y = Math.max(targetY, this.y - dt * 5.5);
    }
    this.rig.root.position.set(this.x, this.y, this.z);
  }

  public damage(amount: number, particles: ParticleSystem): boolean {
    if (!this.alive) return false;
    if (this.role === 'ally') {
      // Allies recover with tactical bandage instead of permanently dying mid-mission!
      if (this.allyRecoveryTimer > 0) return false;
      this.hp -= amount * 0.65;
      particles.spawnBurst(this.x, this.y + 1.2, this.z, 0x38bdf8, 5, 4.0, 0.4, 9, 0.35);
      if (this.hp <= 15) {
        this.hp = 15;
        this.allyRecoveryTimer = 4.5;
      }
      return false;
    }
    this.hp -= amount;
    particles.spawnBurst(this.x, this.y + 1.2, this.z, 0xdc2626, 6, 4.5, 0.5, 11, 0.42);
    if (this.hp <= 0) {
      this.hp = 0;
      this.alive = false;
      this.rig.root.rotation.x = -Math.PI / 2;
      this.rig.root.position.y = this.y + 0.22;
      return true;
    }
    return false;
  }

  /**
   * Tactical Squad Companion AI: follows player in formation, rides inside player's vehicle at speed,
   * disembarks dynamically on stop, strafes in gunfights & lays down real covering fire against hostiles!
   */
  public updateAlly(
    dt: number,
    world: CityWorld,
    playerX: number,
    playerZ: number,
    playerYaw: number,
    inVehicle: boolean,
    vehicleSpeed: number,
    insideRoom: boolean,
    playerWanted: number,
    actors: ReadonlyArray<Actor>,
    onAllyShoot: (ally: Actor, target: Actor) => void
  ): void {
    if (!this.alive || this.role !== 'ally') return;
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    if (this.allyMarkerMesh) {
      this.allyMarkerMesh.rotation.y += dt * 3.2;
      this.allyMarkerMesh.position.y = 2.28 + Math.sin(this.id + performance.now() * 0.004) * 0.06;
    }

    // Hide inside interior or while cruising fast inside player's car; hop out right beside player when slowing down!
    if (insideRoom) {
      this.rig.root.visible = false;
      return;
    }

    const distToPlayer = Math.hypot(playerX - this.x, playerZ - this.z);
    if (inVehicle && (Math.abs(vehicleSpeed) > 6.5 || distToPlayer > 14)) {
      this.allyRidingWithPlayer = true;
      this.x = playerX;
      this.z = playerZ;
      this.rig.root.visible = false;
      return;
    }
    if (this.allyRidingWithPlayer && (!inVehicle || Math.abs(vehicleSpeed) < 3.0)) {
      this.allyRidingWithPlayer = false;
      const sideAng = playerYaw + (this.allySlot % 2 === 0 ? Math.PI * 0.5 : -Math.PI * 0.5) + (this.allySlot >= 2 ? 0.45 : 0);
      const dropDist = 2.8 + Math.floor(this.allySlot / 2) * 1.3;
      const safe = world.resolveCircleCollision(
        playerX + Math.sin(sideAng) * dropDist,
        playerZ + Math.cos(sideAng) * dropDist,
        0.48
      );
      this.x = safe.x;
      this.z = safe.z;
      this.rig.root.visible = true;
    } else if (!this.rig.root.visible) {
      this.rig.root.visible = true;
    }

    // Catch-up warp if far behind on foot (e.g. player fell off ramp or teleported)
    if (distToPlayer > 42) {
      const ang = playerYaw + Math.PI + (this.allySlot - 1.5) * 0.55;
      const safe = world.resolveCircleCollision(playerX + Math.sin(ang) * 3.8, playerZ + Math.cos(ang) * 3.8, 0.48);
      if (!world.isInWater(safe.x, safe.z)) {
        this.x = safe.x;
        this.z = safe.z;
      }
    }

    // Tactical self-heal / recovery crouch when low on HP
    if (this.allyRecoveryTimer > 0) {
      this.allyRecoveryTimer -= dt;
      if (this.allyRecoveryTimer <= 0) {
        this.hp = Math.round(this.maxHp * 0.72);
      }
      this.syncGround(world, dt);
      this.rig.root.rotation.y = this.yaw;
      this.rig.animate(dt, 0, false, 0, 'brace_cover');
      return;
    }

    // Passive out-of-combat regen
    if (this.hp < this.maxHp) {
      this.hp = Math.min(this.maxHp, this.hp + dt * 7);
    }

    // Find closest active hostile enemy within 56m!
    let target: Actor | null = null;
    let bestEnemyDist = 56;
    for (const a of actors) {
      if (!a.alive || a === this) continue;
      const isHostile =
        a.role === 'syndicate' || a.role === 'boss' || (a.role === 'police' && playerWanted >= 2);
      if (!isHostile) continue;
      const d = Math.hypot(a.x - this.x, a.z - this.z);
      if (d < bestEnemyDist) {
        bestEnemyDist = d;
        target = a;
      }
    }

    let moveX = 0;
    let moveZ = 0;
    let aiming = false;

    if (target) {
      aiming = true;
      const edx = target.x - this.x;
      const edz = target.z - this.z;
      const edist = Math.max(0.01, Math.hypot(edx, edz));
      this.yaw = Math.atan2(edx, edz);

      this.strafeTimer -= dt;
      if (this.strafeTimer <= 0) {
        this.strafeDir *= -1;
        this.strafeTimer = 1.1 + Math.random() * 1.6;
      }
      const dirX = edx / edist;
      const dirZ = edz / edist;
      const perpX = -dirZ * this.strafeDir;
      const perpZ = dirX * this.strafeDir;
      const moveSpd = 5.4;

      if (distToPlayer > 24) {
        // Stay reasonably close to player even during combat
        const pdx = playerX - this.x;
        const pdz = playerZ - this.z;
        const pd = Math.max(0.01, Math.hypot(pdx, pdz));
        moveX = (pdx / pd) * 6.4;
        moveZ = (pdz / pd) * 6.4;
      } else if (edist > 19) {
        moveX = (dirX + perpX * 0.35) * moveSpd;
        moveZ = (dirZ + perpZ * 0.35) * moveSpd;
      } else if (edist < 7.5) {
        moveX = (-dirX + perpX * 0.5) * (moveSpd * 0.8);
        moveZ = (-dirZ + perpZ * 0.5) * (moveSpd * 0.8);
      } else {
        moveX = perpX * (moveSpd * 0.65);
        moveZ = perpZ * (moveSpd * 0.65);
      }

      if (edist < 38 && this.fireCooldown <= 0) {
        if (world.hasLineOfSight(this.x, 1.35, this.z, target.x, 1.2, target.z)) {
          onAllyShoot(this, target);
          const baseCd = this.weapon === 'smg' ? 0.42 : this.weapon === 'rifle' ? 0.52 : 0.72;
          this.fireCooldown = baseCd + Math.random() * 0.22;
        } else {
          this.fireCooldown = 0.2;
        }
      }
    } else {
      // Smooth squad formation around player!
      const formAngles = [-2.25, 2.25, -1.35, 1.35];
      const formDists = [3.1, 3.1, 4.4, 4.4];
      const fAng = playerYaw + formAngles[this.allySlot % formAngles.length];
      const fDist = formDists[this.allySlot % formDists.length];
      const goalX = playerX + Math.sin(fAng) * fDist;
      const goalZ = playerZ + Math.cos(fAng) * fDist;
      const gdx = goalX - this.x;
      const gdz = goalZ - this.z;
      const gDist = Math.hypot(gdx, gdz);
      if (gDist > 0.9) {
        const followSpd = gDist > 9 ? 8.2 : gDist > 3.5 ? 6.0 : 3.6;
        moveX = (gdx / gDist) * followSpd;
        moveZ = (gdz / gDist) * followSpd;
        this.yaw = Math.atan2(moveX, moveZ);
      } else {
        this.yaw = Math.atan2(playerX - this.x, playerZ - this.z);
      }
    }

    const speed = Math.hypot(moveX, moveZ);
    if (speed > 0.05) {
      const nextX = this.x + moveX * dt;
      const nextZ = this.z + moveZ * dt;
      if (!world.isInWater(nextX, nextZ)) {
        const res = world.resolveCircleCollision(nextX, nextZ, 0.44);
        this.x = res.x;
        this.z = res.z;
      }
    }

    this.syncGround(world, dt);
    this.rig.root.rotation.y = this.yaw;
    this.rig.animate(dt, speed, aiming, 0, aiming ? 'idle' : speed > 0.2 ? 'idle' : 'lean_cool');
  }

  public update(
    dt: number,
    world: CityWorld,
    playerX: number,
    playerZ: number,
    playerWanted: number,
    playerAlive: boolean,
    onShootPlayer: (actor: Actor, dist: number) => void,
    policeContext?: {
      phase: WantedPhase;
      lkpX: number;
      lkpZ: number;
      lethalAllowed: boolean;
    },
    vehicles?: ReadonlyArray<Vehicle>
  ): void {
    if (!this.alive) {
      this.deadTimer += dt;
      return;
    }

    if (this.tumbleTimer > 0) {
      this.tumbleTimer = Math.max(0, this.tumbleTimer - dt);
      const prog = 1 - this.tumbleTimer / Math.max(0.01, this.tumbleDuration);
      if (prog < 0.65) {
        const col = world.resolveCircleCollision(this.x + this.tumbleVx * dt, this.z + this.tumbleVz * dt, 0.5);
        this.x = col.x;
        this.z = col.z;
        this.tumbleVx *= Math.pow(0.18, dt);
        this.tumbleVz *= Math.pow(0.18, dt);
      }
      this.syncGround(world, dt);
      this.rig.root.rotation.y = this.yaw;
      this.rig.animate(dt, 0, false, 0, 'tumble', prog);
      return;
    }

    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    const dx = playerX - this.x;
    const dz = playerZ - this.z;
    const dist = Math.hypot(dx, dz);

    let moveX = 0;
    let moveZ = 0;
    let speed = 0;
    let aiming = false;

    const isSyndicateHostile = playerAlive && (this.role === 'syndicate' || this.role === 'boss');
    const isPoliceWanted = playerAlive && this.role === 'police' && playerWanted > 0;

    if (isPoliceWanted && policeContext?.phase === 'searching') {
      // SMART POLICE SEARCH MODE: Jog to Last Known Position and sweep area with vision cone!
      aiming = true;
      const lx = policeContext.lkpX - this.x;
      const lz = policeContext.lkpZ - this.z;
      const lDist = Math.hypot(lx, lz);
      this.searchScanPhase += dt * 1.45;
      if (lDist > 8 && !this.isRoadblockGuard) {
        const moveSpd = this.isSwat ? 4.4 : 3.7;
        const dirX = lx / lDist;
        const dirZ = lz / lDist;
        moveX = dirX * moveSpd;
        moveZ = dirZ * moveSpd;
        speed = moveSpd;
        this.yaw = Math.atan2(dirX, dirZ) + Math.sin(this.searchScanPhase) * 0.35;
      } else {
        // Reached LKP or guarding roadblock: stand alert sweeping left & right
        speed = 0;
        this.yaw += Math.sin(this.searchScanPhase) * dt * 1.3;
      }
    } else if (isPoliceWanted) {
      // ACTIVE POLICE PURSUIT (1★ Non-Lethal Arrest OR 2★–5★ Armed / SWAT Tactical Combat)
      const lethal = policeContext ? policeContext.lethalAllowed : playerWanted >= 2;
      const hasLOS = world.hasLineOfSight(this.x, 1.35, this.z, playerX, 1.15, playerZ);
      aiming = true;
      this.yaw = Math.atan2(dx, dz);

      const dirX = dx / Math.max(0.01, dist);
      const dirZ = dz / Math.max(0.01, dist);

      if (!lethal) {
        // 1★ ARREST MODE: Jog to apprehend suspect (easy to outrun on foot or by car!)
        const arrestSpd = 4.3;
        if (dist > 2.2) {
          moveX = dirX * arrestSpd;
          moveZ = dirZ * arrestSpd;
          speed = arrestSpd;
        }
      } else {
        // 2★–5★ FAIR TACTICAL POLICE COMBAT
        this.strafeTimer -= dt;
        if (this.strafeTimer <= 0) {
          this.strafeDir *= -1;
          this.strafeTimer = (this.isSwat ? 1.5 : 1.9) + Math.random() * 1.6;
        }
        const perpX = -dirZ * this.strafeDir;
        const perpZ = dirX * this.strafeDir;
        const idealDist = this.isSwat ? 16 : 13;
        const moveSpd = this.isSwat ? 4.35 : 3.85;

        if (!hasLOS && !this.isRoadblockGuard) {
          moveX = (dirX + perpX * 0.38) * moveSpd;
          moveZ = (dirZ + perpZ * 0.38) * moveSpd;
        } else if (this.isRoadblockGuard) {
          moveX = perpX * 1.4;
          moveZ = perpZ * 1.4;
        } else if (dist > idealDist + 3.5) {
          moveX = (dirX + perpX * 0.3) * moveSpd;
          moveZ = (dirZ + perpZ * 0.3) * moveSpd;
        } else if (dist < 6.5) {
          moveX = (-dirX + perpX * 0.45) * (moveSpd * 0.8);
          moveZ = (-dirZ + perpZ * 0.45) * (moveSpd * 0.8);
        } else {
          moveX = perpX * (moveSpd * 0.6);
          moveZ = perpZ * (moveSpd * 0.6);
        }
        speed = Math.hypot(moveX, moveZ);

        const shootDist = this.isSwat ? 32 : 26;
        if (dist < shootDist && hasLOS && this.fireCooldown <= 0) {
          onShootPlayer(this, dist);
          const baseCd = this.isSwat
            ? 0.66
            : this.weapon === 'smg'
            ? 0.72
            : this.weapon === 'rifle'
            ? 0.78
            : 1.15;
          this.fireCooldown = (baseCd + Math.random() * 0.38) / Math.max(0.5, this.fireRateMul);
        }
      }
    } else if (isSyndicateHostile && dist < this.aggroRange) {
      aiming = true;
      this.yaw = Math.atan2(dx, dz);

      const idealDist = this.role === 'boss' ? 18 : 14;
      this.strafeTimer -= dt;
      if (this.strafeTimer <= 0) {
        this.strafeDir *= -1;
        this.strafeTimer = 1.4 + Math.random() * 2;
      }

      const dirX = dx / Math.max(0.01, dist);
      const dirZ = dz / Math.max(0.01, dist);
      const perpX = -dirZ * this.strafeDir;
      const perpZ = dirX * this.strafeDir;

      const moveSpd = this.role === 'boss' ? 5.2 : 4.5;
      if (dist > idealDist + 3) {
        moveX = (dirX + perpX * 0.35) * moveSpd;
        moveZ = (dirZ + perpZ * 0.35) * moveSpd;
      } else if (dist < 6) {
        moveX = (-dirX + perpX * 0.5) * (moveSpd * 0.8);
        moveZ = (-dirZ + perpZ * 0.5) * (moveSpd * 0.8);
      } else {
        moveX = perpX * (moveSpd * 0.65);
        moveZ = perpZ * (moveSpd * 0.65);
      }
      speed = Math.hypot(moveX, moveZ);

      // Shoot at player if clear line of sight
      const shootDist = this.role === 'boss' ? 38 : 30;
      if (dist < shootDist && this.fireCooldown <= 0) {
        if (world.hasLineOfSight(this.x, 1.35, this.z, playerX, 1.15, playerZ)) {
          onShootPlayer(this, dist);
          const baseCd =
            this.role === 'boss'
              ? 0.45
              : this.weapon === 'smg'
              ? 0.58
              : this.weapon === 'rifle'
              ? 0.65
              : 0.98;
          this.fireCooldown = (baseCd + Math.random() * 0.3) / Math.max(0.5, this.fireRateMul);
        } else {
          this.fireCooldown = 0.25;
        }
      }
    } else if (this.role === 'police' && playerWanted === 0) {
      // Calm beat patrol when no crime is active
      const patrolSpd = 2.0;
      moveX = this.walkDirX * patrolSpd;
      moveZ = this.walkDirZ * patrolSpd;
      this.yaw = Math.atan2(this.walkDirX, this.walkDirZ);
      speed = patrolSpd;
      if (Math.random() < dt * 0.22) {
        const rot = Math.random() > 0.5 ? Math.PI / 2 : -Math.PI / 2;
        const nx = this.walkDirX * Math.cos(rot) - this.walkDirZ * Math.sin(rot);
        const nz = this.walkDirX * Math.sin(rot) + this.walkDirZ * Math.cos(rot);
        this.walkDirX = Math.round(nx);
        this.walkDirZ = Math.round(nz);
      }
    } else if (this.role === 'civilian') {
      // 1. Smart Vehicle-Avoidance Reflex: leap sideways out of an oncoming vehicle's path!
      let dodgingCar = false;
      if (vehicles) {
        let bestThreatDist = Infinity;
        let dodgeX = 0;
        let dodgeZ = 0;
        for (let i = 0; i < vehicles.length; i++) {
          const v = vehicles[i];
          if (v.destroyed || Math.abs(v.speed) < 3.2) continue;
          const vdx = this.x - v.x;
          const vdz = this.z - v.z;
          const dSq = vdx * vdx + vdz * vdz;
          if (dSq > 19 * 19) continue;
          const dirSign = v.speed >= 0 ? 1 : -1;
          const vFwdX = Math.sin(v.yaw) * dirSign;
          const vFwdZ = Math.cos(v.yaw) * dirSign;
          const ahead = vdx * vFwdX + vdz * vFwdZ;
          if (ahead < 0.2 || ahead > 17.5) continue;
          const vRightX = -vFwdZ;
          const vRightZ = vFwdX;
          const lateral = vdx * vRightX + vdz * vRightZ;
          if (Math.abs(lateral) < 3.6 && ahead < bestThreatDist) {
            bestThreatDist = ahead;
            // If nearly dead-center in front of the bumper, leap right (+1) toward the curb/sidewalk!
            const side = Math.abs(lateral) < 0.45 ? 1 : lateral > 0 ? 1 : -1;
            dodgeX = vRightX * side + vFwdX * 0.2;
            dodgeZ = vRightZ * side + vFwdZ * 0.2;
          }
        }
        if (bestThreatDist < Infinity) {
          const len = Math.hypot(dodgeX, dodgeZ) || 1;
          const dodgeSpd = bestThreatDist < 7.5 ? 6.0 : 4.8;
          moveX = (dodgeX / len) * dodgeSpd;
          moveZ = (dodgeZ / len) * dodgeSpd;
          this.yaw = Math.atan2(moveX, moveZ);
          speed = dodgeSpd;
          dodgingCar = true;
          if (this.activity === 'chat') this.activity = 'walk';
        }
      }

      if (dodgingCar) {
        // Already sprinting cleanly out of harm's way!
      } else if (this.witnessCallTimer > 0) {
        // Standing still while phoning police dispatch with description!
        speed = 0;
        this.yaw = Math.atan2(dx, dz);
        if (this.witnessMarker) {
          this.witnessMarker.visible = true;
          this.witnessMarker.rotation.y += dt * 5.2;
          this.witnessMarker.position.y = 2.38 + Math.sin(performance.now() * 0.012) * 0.09;
        }
      } else if (this.panicTimer > 0) {
        this.panicTimer -= dt;
        const awayX = -dx / Math.max(0.01, dist);
        const awayZ = -dz / Math.max(0.01, dist);
        moveX = awayX * 6.2;
        moveZ = awayZ * 6.2;
        this.yaw = Math.atan2(awayX, awayZ);
        speed = 6.2;
      } else if (
        this.activity === 'dance' ||
        this.activity === 'beach_chill' ||
        this.activity === 'tourist_photo' ||
        this.activity === 'guard'
      ) {
        // Stay vibing at the club entrance, beach volleyball, mansion gate, or sightseeing spot!
        speed = 0;
        if (dist < 7.5 && this.activity !== 'guard') {
          this.yaw = Math.atan2(dx, dz);
        }
      } else if (this.activity === 'chat' || this.activity === 'phone_call') {
        this.activityTimer -= dt;
        speed = 0;
        // Don't stand chatting in the middle of live asphalt lanes — step onto sidewalk!
        for (let r = 0; r < ROAD_COORDS.length; r++) {
          const rc = ROAD_COORDS[r];
          if (Math.abs(this.x - rc) < 5.8 || Math.abs(this.z - rc) < 5.8) {
            this.activity = 'walk';
            this.activityTimer = 5;
            break;
          }
        }
        if (this.activityTimer <= 0) {
          this.activity = 'walk';
          this.activityTimer = 7 + Math.random() * 8;
        }
      } else {
        const walkSpd =
          this.activity === 'roller_cruise' ? 4.9 : this.activity === 'jog' ? 4.35 : 2.35;
        let stepX = this.walkDirX;
        let stepZ = this.walkDirZ;

        // 2. Smart Sidewalk Preference & Look-Before-Crossing Intelligence!
        let nearRoadX: number = ROAD_COORDS[0];
        let minDx = Infinity;
        let nearRoadZ: number = ROAD_COORDS[0];
        let minDz = Infinity;
        for (let r = 0; r < ROAD_COORDS.length; r++) {
          const dRx = Math.abs(this.x - ROAD_COORDS[r]);
          if (dRx < minDx) {
            minDx = dRx;
            nearRoadX = ROAD_COORDS[r];
          }
          const dRz = Math.abs(this.z - ROAD_COORDS[r]);
          if (dRz < minDz) {
            minDz = dRz;
            nearRoadZ = ROAD_COORDS[r];
          }
        }

        // If walking along Z while drifting inside road X asphalt, gently steer back to sidewalk (±7.6m)
        if (Math.abs(stepZ) > 0.5 && minDx < 6.0) {
          const sideSign = this.x >= nearRoadX ? 1 : -1;
          stepX += sideSign * 0.65;
        }
        // If walking along X while drifting inside road Z asphalt, gently steer back to sidewalk (±7.6m)
        if (Math.abs(stepX) > 0.5 && minDz < 6.0) {
          const sideSign = this.z >= nearRoadZ ? 1 : -1;
          stepZ += sideSign * 0.65;
        }

        // Look-before-crossing curb check: if about to step from curb into live asphalt, wait if car is close!
        let waitAtCurb = false;
        const nextX = this.x + stepX * 1.4;
        const nextZ = this.z + stepZ * 1.4;
        const steppingIntoXRoad = minDx >= 6.0 && Math.abs(nextX - nearRoadX) < 6.0;
        const steppingIntoZRoad = minDz >= 6.0 && Math.abs(nextZ - nearRoadZ) < 6.0;
        if ((steppingIntoXRoad || steppingIntoZRoad) && vehicles) {
          for (let i = 0; i < vehicles.length; i++) {
            const v = vehicles[i];
            if (v.destroyed || Math.abs(v.speed) < 3.0) continue;
            const dSq = (v.x - this.x) * (v.x - this.x) + (v.z - this.z) * (v.z - this.z);
            if (dSq < 22 * 22) {
              waitAtCurb = true;
              break;
            }
          }
        }

        if (waitAtCurb) {
          speed = 0;
        } else {
          const sLen = Math.hypot(stepX, stepZ) || 1;
          moveX = (stepX / sLen) * walkSpd;
          moveZ = (stepZ / sLen) * walkSpd;
          this.yaw = Math.atan2(moveX, moveZ);
          speed = walkSpd;
        }

        this.activityTimer -= dt;
        if (this.activity === 'walk' && this.activityTimer <= 0 && minDx > 6.4 && minDz > 6.4) {
          this.activity = Math.random() < 0.45 ? 'phone_call' : 'chat';
          this.activityTimer = 3.5 + Math.random() * 4.5;
        }

        // Occasional turn at corners (only on sidewalks, never spinning randomly in mid-road!)
        if (minDx > 6.3 && minDz > 6.3 && Math.random() < dt * 0.24) {
          const rot = Math.random() > 0.5 ? Math.PI / 2 : -Math.PI / 2;
          const nx = this.walkDirX * Math.cos(rot) - this.walkDirZ * Math.sin(rot);
          const nz = this.walkDirX * Math.sin(rot) + this.walkDirZ * Math.cos(rot);
          this.walkDirX = Math.round(nx);
          this.walkDirZ = Math.round(nz);
        }
      }
    }

    if (speed > 0.05) {
      const col = world.resolveCircleCollision(this.x + moveX * dt, this.z + moveZ * dt, 0.5);
      // NPCs on foot can never walk out onto ocean water!
      if (world.isInWater(col.x, col.z)) {
        if (this.role === 'civilian' || this.role === 'police') {
          this.walkDirX = -this.walkDirX;
          this.walkDirZ = -this.walkDirZ;
        }
      } else {
        this.x = col.x;
        this.z = col.z;
        if (col.hit && this.role === 'civilian') {
          this.walkDirX = -this.walkDirX;
          this.walkDirZ = -this.walkDirZ;
        }
      }
    }

    let idlePose: IdlePose = 'idle';
    if (this.role === 'civilian') {
      if (this.witnessCallTimer > 0) idlePose = 'phone_call';
      else if (this.panicTimer > 0) idlePose = 'panic';
      else if (this.activity === 'dance') idlePose = 'dance';
      else if (this.activity === 'phone_call') idlePose = 'phone_call';
      else if (this.activity === 'tourist_photo') idlePose = dist < 10 ? 'wave' : this.id % 2 === 0 ? 'point' : 'celebrate';
      else if (this.activity === 'guard') idlePose = this.id % 2 === 0 ? 'cross_arms' : 'lean_cool';
      else if (this.activity === 'beach_chill') idlePose = dist < 9 ? 'wave' : this.id % 2 === 0 ? 'talk_emphatic' : 'lean_cool';
      else if (this.activity === 'chat') idlePose = this.id % 2 === 0 ? 'talk_emphatic' : 'talk';
    }

    this.syncGround(world, dt);
    this.rig.root.rotation.y = this.yaw;
    this.rig.animate(dt, speed, aiming, 0, idlePose);
  }
}

export type PickupKind = 'health' | 'armor' | 'cash' | 'ammo' | 'mission_stash';

export class WorldPickup {
  public id: number;
  public kind: PickupKind;
  public mesh: THREE.Group;
  public x: number;
  public baseY = 0;
  public z: number;
  public value: number;
  public collected = false;
  public missionTag?: string;

  constructor(
    id: number,
    kind: PickupKind,
    x: number,
    z: number,
    value: number,
    missionTag?: string
  ) {
    this.id = id;
    this.kind = kind;
    this.x = x;
    this.z = z;
    this.value = value;
    this.missionTag = missionTag;

    this.mesh = new THREE.Group();
    this.mesh.position.set(x, 0.9, z);

    const color =
      kind === 'health'
        ? 0x22c55e
        : kind === 'armor'
        ? 0x3b82f6
        : kind === 'ammo'
        ? 0xf59e0b
        : kind === 'mission_stash'
        ? 0xfacc15
        : 0x10b981;

    const coreMat = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.9,
      roughness: 0.25,
    });

    if (kind === 'mission_stash' || kind === 'cash') {
      const caseMesh = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.65, 0.35), coreMat);
      const handle = new THREE.Mesh(
        new THREE.BoxGeometry(0.35, 0.16, 0.14),
        new THREE.MeshStandardMaterial({ color: 0x1e293b })
      );
      handle.position.y = 0.4;
      this.mesh.add(caseMesh, handle);
    } else if (kind === 'health') {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(0.85, 0.85, 0.4),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0x22c55e, emissiveIntensity: 0.35 })
      );
      const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.18, 0.44), coreMat);
      const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.55, 0.44), coreMat);
      this.mesh.add(box, c1, c2);
    } else {
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), coreMat);
      this.mesh.add(gem);
    }

    const halo = new THREE.Mesh(
      new THREE.RingGeometry(0.8, 1.1, 20),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.6 })
    );
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = -0.78;
    this.mesh.add(halo);
  }

  public update(elapsed: number): void {
    this.mesh.rotation.y = elapsed * 2.2;
    this.mesh.position.y = this.baseY + 0.95 + Math.sin(elapsed * 3.5 + this.id) * 0.22;
  }
}

export class ExplosiveProp {
  public id: number;
  public mesh: THREE.Group;
  public x: number;
  public z: number;
  public hp: number;
  public maxHp: number;
  public destroyed = false;
  public missionTag?: string;
  public label: string;

  constructor(
    id: number,
    x: number,
    z: number,
    kind: 'barrel' | 'cargo_depot',
    missionTag?: string
  ) {
    this.id = id;
    this.x = x;
    this.z = z;
    this.missionTag = missionTag;
    this.maxHp = kind === 'cargo_depot' ? 140 : 40;
    this.hp = this.maxHp;
    this.label = kind === 'cargo_depot' ? 'Груз Синдиката' : 'Топливная бочка';

    this.mesh = new THREE.Group();
    this.mesh.position.set(x, 0, z);

    const redMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      emissive: 0x7f1d1d,
      emissiveIntensity: 0.45,
      roughness: 0.45,
      metalness: 0.4,
    });
    const hazardMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xca8a04,
      emissiveIntensity: 0.5,
    });

    if (kind === 'cargo_depot') {
      // Cluster of crates + red fuel drums + glowing target beacon ring
      const crate = new THREE.Mesh(
        new THREE.BoxGeometry(3.2, 2.2, 2.4),
        new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 })
      );
      crate.position.set(0, 1.1, 0);
      crate.castShadow = true;
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.35, 2.5), hazardMat);
      stripe.position.set(0, 1.6, 0);

      for (const [bx, bz] of [
        [-1.9, 0.8],
        [1.9, -0.7],
        [1.8, 0.9],
      ]) {
        const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 1.35, 10), redMat);
        drum.position.set(bx, 0.68, bz);
        drum.castShadow = true;
        this.mesh.add(drum);
      }
      const markerRing = new THREE.Mesh(
        new THREE.RingGeometry(2.6, 3.1, 24),
        new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide, transparent: true, opacity: 0.75 })
      );
      markerRing.rotation.x = -Math.PI / 2;
      markerRing.position.y = 0.12;
      this.mesh.add(crate, stripe, markerRing);
    } else {
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 1.3, 10), redMat);
      drum.position.y = 0.65;
      drum.castShadow = true;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.47, 0.22, 10), hazardMat);
      band.position.y = 0.65;
      this.mesh.add(drum, band);
    }
  }
}

export class GrenadeProjectile {
  public mesh: THREE.Group;
  public x: number;
  public y: number;
  public z: number;
  public vx: number;
  public vy: number;
  public vz: number;
  public fuse = 1.65;
  public exploded = false;

  constructor(x: number, y: number, z: number, vx: number, vy: number, vz: number) {
    this.x = x;
    this.y = y;
    this.z = z;
    this.vx = vx;
    this.vy = vy;
    this.vz = vz;

    this.mesh = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.SphereGeometry(0.19, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.5 })
    );
    const led = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xff2222 })
    );
    led.position.y = 0.2;
    this.mesh.add(body, led);
    this.mesh.position.set(x, y, z);
  }

  public update(dt: number, world: CityWorld): boolean {
    this.fuse -= dt;
    this.vy -= 18 * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.z += this.vz * dt;

    if (this.y < 0.2) {
      this.y = 0.2;
      this.vy = Math.abs(this.vy) * 0.42;
      this.vx *= 0.68;
      this.vz *= 0.68;
    }

    const col = world.resolveCircleCollision(this.x, this.z, 0.25);
    if (col.hit) {
      this.x = col.x;
      this.z = col.z;
      this.vx *= -0.45;
      this.vz *= -0.45;
    }

    this.mesh.position.set(this.x, this.y, this.z);
    this.mesh.rotation.x += dt * 8;
    this.mesh.rotation.z += dt * 5;

    if (this.fuse <= 0) {
      this.exploded = true;
      return true;
    }
    return false;
  }
}

export class PetCompanion {
  public rig: PetDogRig;
  public x: number;
  public y = 0;
  public z: number;
  public yaw = 0;
  private biteCooldown = 0;

  constructor(x: number, z: number) {
    this.x = x;
    this.z = z;
    this.rig = createPetDogMesh();
    this.rig.root.position.set(x, 0, z);
  }

  public update(
    dt: number,
    elapsed: number,
    world: CityWorld,
    playerX: number,
    playerZ: number,
    inVehicle: boolean,
    actors: Actor[],
    onBiteEnemy: (enemy: Actor) => void,
    customResolve?: (x: number, z: number, r: number) => { x: number; z: number }
  ): void {
    this.biteCooldown = Math.max(0, this.biteCooldown - dt);
    if (inVehicle) {
      this.rig.root.visible = false;
      this.x = playerX;
      this.z = playerZ;
      return;
    }
    this.rig.root.visible = true;

    const resolve = customResolve ?? ((x: number, z: number, r: number) => world.resolveCircleCollision(x, z, r));

    // Teleport close if too far
    const dPlayer = Math.hypot(playerX - this.x, playerZ - this.z);
    if (dPlayer > 22) {
      const safe = resolve(playerX + 1.4, playerZ + 1.4, 0.4);
      this.x = safe.x;
      this.z = safe.z;
    }

    // Look for nearby hostile Syndicate/Boss enemies within 16m
    let targetEnemy: Actor | null = null;
    let bestEnemyD = 16;
    if (!customResolve) {
      for (const a of actors) {
        if (!a.alive) continue;
        if (a.role === 'syndicate' || a.role === 'boss') {
          const d = Math.hypot(a.x - playerX, a.z - playerZ);
          if (d < bestEnemyD) {
            bestEnemyD = d;
            targetEnemy = a;
          }
        }
      }
    }

    let speed = 0;
    if (targetEnemy) {
      const dx = targetEnemy.x - this.x;
      const dz = targetEnemy.z - this.z;
      const dist = Math.hypot(dx, dz);
      this.yaw = Math.atan2(dx, dz);
      if (dist > 1.35) {
        const spd = 8.4;
        const col = resolve(this.x + (dx / dist) * spd * dt, this.z + (dz / dist) * spd * dt, 0.4);
        this.x = col.x;
        this.z = col.z;
        speed = spd;
      } else if (this.biteCooldown <= 0) {
        this.biteCooldown = 1.15;
        onBiteEnemy(targetEnemy);
      }
    } else if (dPlayer > 2.4) {
      const dx = playerX - this.x;
      const dz = playerZ - this.z;
      this.yaw = Math.atan2(dx, dz);
      const spd = dPlayer > 6 ? 8.2 : 4.8;
      const col = resolve(this.x + (dx / dPlayer) * spd * dt, this.z + (dz / dPlayer) * spd * dt, 0.4);
      this.x = col.x;
      this.z = col.z;
      speed = spd;
    }

    const targetY = customResolve ? 0 : world.getGroundHeight(this.x, this.z);
    if (Math.abs(targetY - this.y) > 0.65 || targetY >= this.y) {
      this.y = targetY;
    } else {
      this.y = Math.max(targetY, this.y - dt * 5.5);
    }
    this.rig.root.position.set(this.x, this.y, this.z);
    this.rig.root.rotation.y = this.yaw;
    this.rig.animate(dt, speed, elapsed);
  }
}

export class PlayerController {
  public rig: CharacterRig;
  public protagonist: ProtagonistId = 'mateo';
  private rigs: Record<ProtagonistId, CharacterRig>;
  public rootGroup: THREE.Group;

  public x: number;
  public y = 0;
  public z: number;
  public yaw = 0;
  public hp = 135;
  public maxHp = 135;
  public armor = 25;
  public maxArmor = 100;
  public alive = true;

  private baseMaxHp = 100;
  public fat = 12; // 0..100 (grows from fastfood -> visible 3D belly + debuffs!)
  public muscle = 18; // 0..100 (grows from gym -> broad 3D chest/arms + strong buffs!)

  public getPhysiqueModifiers(): {
    speedMul: number;
    jumpMul: number;
    meleeDamageMul: number;
    maxHpBonus: number;
    incomingDamageMul: number;
    specialChargeMul: number;
    recoilMul: number;
    statusLabel: string;
    buffs: string[];
    debuffs: string[];
  } {
    const f = Math.max(0, Math.min(100, this.fat)) / 100;
    const m = Math.max(0, Math.min(100, this.muscle)) / 100;

    // Debuffs kick in steadily above 25% fat; Buffs kick in steadily above 20% muscle!
    const fatExcess = Math.max(0, (f - 0.25) / 0.75);
    const musGain = Math.max(0, (m - 0.2) / 0.8);

    const speedMul = Math.max(0.64, Math.min(1.22, 1.0 + musGain * 0.2 - fatExcess * 0.36));
    const jumpMul = Math.max(0.66, Math.min(1.18, 1.0 + musGain * 0.16 - fatExcess * 0.34));
    const meleeDamageMul = Math.max(0.84, 1.0 + musGain * 1.15 - fatExcess * 0.16);
    const maxHpBonus = Math.round(musGain * 50);
    const incomingDamageMul = Math.max(0.82, 1.0 - musGain * 0.18 + fatExcess * 0.08);
    const specialChargeMul = Math.max(0.68, 1.0 + musGain * 0.25 - fatExcess * 0.32);
    const recoilMul = Math.max(0.76, 1.0 - musGain * 0.24 + fatExcess * 0.18);

    const buffs: string[] = [];
    const debuffs: string[] = [];
    if (musGain >= 0.1) {
      buffs.push(`🥊 Удар +${Math.round(musGain * 115)}%`);
      if (maxHpBonus >= 5) buffs.push(`❤️ Макс HP +${maxHpBonus}`);
      if (musGain >= 0.25) buffs.push(`🛡️ Броня тела -${Math.round(musGain * 18)}% урона`);
      if (speedMul > 1.03) buffs.push(`⚡ Бег +${Math.round((speedMul - 1) * 100)}%`);
    }
    if (fatExcess >= 0.12) {
      if (speedMul < 0.97) debuffs.push(`🐢 Бег ${Math.round((speedMul - 1) * 100)}%`);
      debuffs.push(`🧱 Прыжок -${Math.round(fatExcess * 34)}%`);
      if (fatExcess >= 0.35) debuffs.push(`😮‍💨 Одышка (-${Math.round(fatExcess * 32)}% спец)`);
    }

    let statusLabel = '⚖️ НОРМА';
    if (this.fat >= 75) statusLabel = '🍔 ПЕРЕЕЛ (ДЕБАФЫ)';
    else if (this.fat >= 42 && this.muscle < 55) statusLabel = '🍔 ПОЛНЫЙ ЖИВОТ';
    else if (this.muscle >= 80 && this.fat < 45) statusLabel = '💪 КАЧОК-ТИТАН';
    else if (this.muscle >= 45 && this.fat < 55) statusLabel = '🏋️ АТЛЕТ';
    else if (this.muscle >= 60 && this.fat >= 55) statusLabel = '🐻 СИЛАЧ-ТЯЖ';

    return {
      speedMul,
      jumpMul,
      meleeDamageMul,
      maxHpBonus,
      incomingDamageMul,
      specialChargeMul,
      recoilMul,
      statusLabel,
      buffs,
      debuffs,
    };
  }

  public setPhysique(fat: number, muscle: number): void {
    this.fat = Math.max(0, Math.min(100, fat));
    this.muscle = Math.max(0, Math.min(100, muscle));
    for (const r of Object.values(this.rigs)) {
      r.setPhysique(this.fat, this.muscle);
    }
    const bonus = this.getPhysiqueModifiers().maxHpBonus;
    const prevMax = Math.max(1, this.maxHp);
    const targetMax = this.baseMaxHp + bonus;
    if (targetMax !== prevMax) {
      const diff = targetMax - prevMax;
      this.maxHp = targetMax;
      if (diff > 0) this.hp = Math.min(this.maxHp, this.hp + diff);
      else this.hp = Math.min(this.maxHp, this.hp);
    }
  }

  public setDifficultyMaxHp(newMaxHp: number, preserveRatio = true): void {
    this.baseMaxHp = newMaxHp;
    const totalMax = this.baseMaxHp + this.getPhysiqueModifiers().maxHpBonus;
    const prevMax = Math.max(1, this.maxHp);
    const ratio = this.hp / prevMax;
    this.maxHp = totalMax;
    this.hp = preserveRatio ? Math.max(1, Math.min(totalMax, Math.round(ratio * totalMax))) : totalMax;
  }

  public specialMeter = 100;
  public specialActiveTimer = 0;
  public activeOutfit: OutfitStyleId = 'default';

  public vehicle: Vehicle | null = null;
  public weapon: WeaponId = 'fists';
  public unlockedWeapons: Set<WeaponId> = new Set(['fists', 'pistol']);
  public ammo: Record<WeaponId, number> = {
    fists: 0,
    pistol: 90,
    smg: 0,
    rifle: 0,
    grenade: 0,
  };

  public fireCooldown = 0;
  public punchTimer = 0;
  public damageFlash = 0;
  public recoilTimer = 0;
  public comboStep = 0;
  public comboResetTimer = 0;
  public reloadTimer = 0;
  public reloadDuration = 1.05;
  public dodgeRollTimer = 0;
  public dodgeRollDuration = 0.52;
  public dodgeDirX = 0;
  public dodgeDirZ = 1;
  public jumpTimer = 0;
  public jumpDuration = 0.62;
  public bailoutTimer = 0;
  public bailoutDuration = 0.95;
  public bailoutVx = 0;
  public bailoutVz = 0;

  constructor(x: number, z: number) {
    this.x = x;
    this.z = z;
    this.rootGroup = new THREE.Group();
    this.rigs = {
      mateo: createCharacterMesh('mateo', 1),
      viki: createCharacterMesh('viki', 2),
      danny: createCharacterMesh('danny', 3),
    };
    for (const [id, r] of Object.entries(this.rigs)) {
      r.root.visible = id === 'mateo';
      r.setWeapon('pistol');
      r.setPhysique(this.fat, this.muscle);
      this.rootGroup.add(r.root);
    }
    this.rig = this.rigs.mateo;
    this.rootGroup.position.set(x, 0, z);
    this.weapon = 'pistol';
  }

  public setProtagonist(id: ProtagonistId): void {
    this.protagonist = id;
    for (const [key, r] of Object.entries(this.rigs)) {
      r.root.visible = key === id;
      r.setWeapon(this.weapon);
    }
    this.rig = this.rigs[id];
    this.rig.root.rotation.set(0, 0, 0);
    this.rig.root.position.set(0, 0, 0);
    this.rig.body.position.y = 0;
    this.rig.leftLeg.visible = true;
    this.rig.rightLeg.visible = true;
    this.rootGroup.visible = !this.vehicle;
  }

  public wearingMask = false;
  public wearingGymTank = false;

  public setMask(wearing: boolean): void {
    this.wearingMask = wearing;
    for (const r of Object.values(this.rigs)) {
      r.setMask(wearing);
    }
  }

  public setGymTank(wearing: boolean, persist = true): void {
    if (persist) this.wearingGymTank = wearing;
    const effective = wearing || this.wearingGymTank;
    for (const r of Object.values(this.rigs)) {
      r.setGymTank?.(effective);
    }
  }

  public setGymTankVisual(wearing: boolean): void {
    for (const r of Object.values(this.rigs)) {
      r.setGymTank?.(wearing);
    }
  }

  public setGymGear(gear: GymGear): void {
    for (const r of Object.values(this.rigs)) {
      r.setGymGear?.(gear);
    }
  }

  public setBarbellWeightTier(tier: 0 | 1 | 2): void {
    for (const r of Object.values(this.rigs)) {
      r.setBarbellWeightTier?.(tier);
    }
  }

  public applyOutfit(styleId: OutfitStyleId): void {
    this.activeOutfit = styleId;
    const def = OUTFIT_STYLES[styleId];
    for (const r of Object.values(this.rigs)) {
      if (styleId === 'default') {
        r.resetOutfit();
      } else {
        r.applyOutfit(def.jacket, def.shirt, def.pants);
      }
    }
  }

  public selectWeapon(id: WeaponId): boolean {
    if (!this.unlockedWeapons.has(id)) return false;
    this.weapon = id;
    for (const r of Object.values(this.rigs)) {
      r.setWeapon(id);
    }
    return true;
  }

  public unlockWeapon(id: WeaponId, bonusAmmo = 0): void {
    this.unlockedWeapons.add(id);
    if (bonusAmmo > 0) {
      const max = WEAPONS[id].maxAmmo;
      this.ammo[id] = Math.min(max, (this.ammo[id] ?? 0) + bonusAmmo);
    }
  }

  public takeDamage(amount: number): boolean {
    if (!this.alive) return false;
    this.damageFlash = 0.42;
    let remaining = amount * this.getPhysiqueModifiers().incomingDamageMul;
    if (this.armor > 0) {
      const absorbed = Math.min(this.armor, remaining * 0.72);
      this.armor = Math.max(0, this.armor - absorbed);
      remaining -= absorbed;
    }
    this.hp = Math.max(0, this.hp - remaining);
    if (this.hp <= 0) {
      this.alive = false;
      this.rootGroup.rotation.x = -Math.PI / 2;
      this.rootGroup.position.y = this.y + 0.2;
      return true;
    }
    return false;
  }

  public enterVehicle(v: Vehicle): void {
    this.vehicle = v;
    this.rootGroup.visible = Boolean(v.spec.isMoto);
    this.x = v.x;
    this.y = v.y;
    this.z = v.z;
  }

  public exitVehicle(world: CityWorld, highSpeedBailout = false): void {
    if (!this.vehicle) return;
    const v = this.vehicle;
    // Safely land flying hovercar / bring out of ocean near pier
    if (v.y > 1.5) v.snapToGround(world);
    const doorPos = v.getDriverDoorWorldPos(0.88);
    if (!v.spec.isMoto) v.openDriverDoor(0.75);
    let exitPos = world.resolveCircleCollision(doorPos.x, doorPos.z, 0.55);
    // Never strand the player standing on open ocean water!
    if (world.isInWater(exitPos.x, exitPos.z)) {
      const land = world.findNearestLand(v.x, v.z);
      exitPos = { x: land.x, z: land.z, hit: false, normalX: 0, normalZ: 0 };
    }
    const groundY = world.getGroundHeight(exitPos.x, exitPos.z);
    this.x = exitPos.x;
    this.y = groundY;
    this.z = exitPos.z;
    this.yaw = v.yaw;
    this.vehicle = null;
    this.rootGroup.visible = true;
    this.rootGroup.rotation.set(0, this.yaw, 0);
    this.rootGroup.position.set(this.x, this.y, this.z);
    this.rig.root.rotation.set(0, 0, 0);
    this.rig.body.position.set(0, 0, 0);

    if (highSpeedBailout) {
      const fwd = v.getForward();
      const sideX = Math.cos(v.yaw);
      const sideZ = -Math.sin(v.yaw);
      this.bailoutTimer = this.bailoutDuration;
      this.bailoutVx = fwd.x * Math.min(11, Math.abs(v.speed) * 0.45) + sideX * 4.5;
      this.bailoutVz = fwd.z * Math.min(11, Math.abs(v.speed) * 0.45) + sideZ * 4.5;
      this.takeDamage(Math.min(14, Math.round(Math.abs(v.speed) * 0.45)));
    }
  }

  public respawnAt(x: number, z: number, groundY = 0): void {
    this.vehicle = null;
    this.x = x;
    this.y = groundY;
    this.z = z;
    this.hp = this.maxHp;
    this.armor = Math.max(this.armor, 25);
    this.alive = true;
    this.specialActiveTimer = 0;
    this.dodgeRollTimer = 0;
    this.jumpTimer = 0;
    this.reloadTimer = 0;
    this.bailoutTimer = 0;
    this.recoilTimer = 0;
    this.rootGroup.visible = true;
    this.rootGroup.rotation.set(0, 0, 0);
    this.rootGroup.position.set(x, groundY, z);
  }
}

export function getRandomSidewalkSpawn(): { x: number; z: number } {
  const rx = ROAD_COORDS[Math.floor(Math.random() * ROAD_COORDS.length)];
  const rz = ROAD_COORDS[Math.floor(Math.random() * ROAD_COORDS.length)];
  const offset = (Math.random() > 0.5 ? 1 : -1) * 10.5;
  if (Math.random() > 0.5) {
    return { x: rx + offset, z: rz + (Math.random() - 0.5) * 40 };
  }
  return { x: rx + (Math.random() - 0.5) * 40, z: rz + offset };
}

/**
 * Finds a lively dry-land sidewalk/promenade spot 52..118m around the player
 * across ALL 25 districts so streets feel bustling everywhere on the mega-map!
 */
export function getSmartCrowdSpawnNear(
  px: number,
  pz: number,
  world: CityWorld
): { x: number; z: number } | null {
  for (let attempt = 0; attempt < 18; attempt++) {
    const ang = Math.random() * Math.PI * 2;
    const dist = 52 + Math.random() * 68;
    let tx = px + Math.cos(ang) * dist;
    let tz = pz + Math.sin(ang) * dist;

    // Inside core 7x7 city grid, snap gently onto sidewalk edge (±10.2m from nearest avenue)
    if (tx >= -260 && tx <= 260 && tz >= -260 && tz <= 260) {
      let bestX: number = ROAD_COORDS[0];
      let bestDx = Infinity;
      let bestZ: number = ROAD_COORDS[0];
      let bestDz = Infinity;
      for (let i = 0; i < ROAD_COORDS.length; i++) {
        const dx = Math.abs(tx - ROAD_COORDS[i]);
        if (dx < bestDx) {
          bestDx = dx;
          bestX = ROAD_COORDS[i];
        }
        const dz = Math.abs(tz - ROAD_COORDS[i]);
        if (dz < bestDz) {
          bestDz = dz;
          bestZ = ROAD_COORDS[i];
        }
      }
      if (bestDx < bestDz) {
        tx = bestX + (tx >= bestX ? 10.2 : -10.2);
      } else {
        tz = bestZ + (tz >= bestZ ? 10.2 : -10.2);
      }
    }

    if (!world.isOnSolidLand(tx, tz)) continue;
    const safe = world.resolveCircleCollision(tx, tz, 0.75);
    if (!world.isOnSolidLand(safe.x, safe.z)) continue;
    if (world.isInWater(safe.x + 1.5, safe.z) || world.isInWater(safe.x - 1.5, safe.z)) continue;
    if (Math.hypot(safe.x - px, safe.z - pz) < 38) continue;
    return { x: safe.x, z: safe.z };
  }
  return null;
}
