import * as THREE from 'three';
import { LANE_OFFSET, ROAD_COORDS, VEHICLE_SPECS } from './constants';
import { createVehicleMesh, VehicleRig } from './models';
import { ParticleSystem } from './particles';
import { VehicleSpec, VehicleType } from './types';
import { CityWorld } from './world';

export type VehicleRole =
  | 'traffic'
  | 'parked'
  | 'police'
  | 'mission_ally'
  | 'mission_target'
  | 'syndicate_chase'
  | 'boss'
  | 'vigilante_target';

export class Vehicle {
  public id: number;
  public type: VehicleType;
  public spec: VehicleSpec;
  public rig: VehicleRig;
  public role: VehicleRole;

  public x: number;
  public y = 0;
  public z: number;
  public yaw: number;
  public vx = 0;
  public vy = 0;
  public vz = 0;
  public speed = 0; // signed forward speed
  public steerAngle = 0;
  public nitro = 100;
  public isNitroActive = false;
  public isDrifting = false;
  public empDisabledTimer = 0;

  public hp: number;
  public maxHp: number;
  public destroyed = false;
  public burningTimer = 0;
  public sirenActive = false;
  public locked = false;

  // Traffic AI state
  public aiAxis: 'x' | 'z' = 'x';
  public aiDir: 1 | -1 = 1;
  public aiRoadIndex = 2;
  public aiTurnCooldown = 0;
  public aiStuckTimer = 0;
  public aiUnstickSign: 1 | -1 = 1;

  // Smart Police / SWAT Tactical AI state
  public policeCrewCount = 0;
  public policeFlankSide: -1 | 0 | 1 = 0;
  public policeSearchTarget: { x: number; z: number } | null = null;
  public isRoadblockCar = false;
  public policeDisembarkCooldown = 0;

  // Carjacking, Hinged Driver Door, Physical Suspension & Stunt Ramp Physics
  public hasNpcDriver = false;
  public doorOpen = 0;
  public doorTarget = 0;
  public doorAutoCloseTimer = 0;
  public airTime = 0;
  public justLandedAirTime = 0;
  private prevSpeed = 0;
  private bodyPitch = 0;
  private bodyRoll = 0;
  private rampLaunchCd = 0;

  // Route AI for Boss convoy
  public waypoints: { x: number; z: number }[] = [];
  public waypointIdx = 0;

  private smokeAcc = 0;
  private sirenPhase = Math.random() * 6;
  private wheelSpin = 0;

  public colorHex: number;
  public isTaxi: boolean;

  constructor(
    id: number,
    type: VehicleType,
    x: number,
    z: number,
    yaw: number,
    role: VehicleRole,
    colorHex?: number,
    isTaxi = false
  ) {
    this.id = id;
    this.type = type;
    this.spec = VEHICLE_SPECS[type];
    this.role = role;
    this.isTaxi = isTaxi;
    this.colorHex = isTaxi ? 0xfacc15 : colorHex ?? this.spec.colors[0];
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    this.hp = this.spec.maxHp;
    this.maxHp = this.spec.maxHp;
    this.rig = createVehicleMesh(type, this.colorHex, isTaxi);
    this.rig.root.position.set(x, 0, z);
    this.rig.root.rotation.y = yaw;
    if (type === 'police' || type === 'swat') {
      this.sirenActive = role === 'police';
      this.policeCrewCount = type === 'swat' ? 3 : 2;
      this.policeFlankSide = ([-1, 0, 1] as const)[id % 3];
    }
    this.hasNpcDriver = role === 'traffic' || role === 'vigilante_target' || role === 'police';
  }

  public getForward(): { x: number; z: number } {
    return { x: Math.sin(this.yaw), z: Math.cos(this.yaw) };
  }

  /** World position right beside the hinged left (driver) door (+X local) */
  public getDriverDoorWorldPos(extraDist = 0.72): { x: number; z: number; faceYaw: number } {
    const leftX = Math.cos(this.yaw);
    const leftZ = -Math.sin(this.yaw);
    const sideDist = this.spec.width * 0.5 + extraDist;
    return {
      x: this.x + leftX * sideDist,
      z: this.z + leftZ * sideDist,
      faceYaw: Math.atan2(-leftX, -leftZ),
    };
  }

  public openDriverDoor(autoCloseAfter = 0): void {
    this.doorTarget = 1;
    this.doorAutoCloseTimer = autoCloseAfter;
  }

  public closeDriverDoor(): void {
    this.doorTarget = 0;
    this.doorAutoCloseTimer = 0;
  }

  public getRadius(): number {
    return Math.max(this.spec.width, this.spec.length) * 0.42;
  }

  public repairAndRepaint(newColorHex?: number): void {
    this.hp = this.maxHp;
    this.destroyed = false;
    this.burningTimer = 0;
    this.nitro = 100;
    const color =
      newColorHex ?? this.spec.colors[Math.floor(Math.random() * this.spec.colors.length)];
    this.colorHex = color;
    for (const m of this.rig.paintMaterials) {
      m.color.setHex(color);
    }
  }

  public applyDamage(amount: number): boolean {
    if (this.destroyed) return false;
    this.hp = Math.max(0, this.hp - amount);
    if (this.hp <= 0) {
      this.destroyed = true;
      for (const m of this.rig.paintMaterials) {
        m.color.setHex(0x1f1f24);
      }
      return true; // just exploded!
    }
    return false;
  }

  public driveWithControls(
    dt: number,
    throttle: number, // -1..1
    steer: number, // -1..1 (+1 left, -1 right)
    handbrake: boolean,
    nitroPressed: boolean,
    world: CityWorld,
    particles: ParticleSystem,
    onCrash?: (intensity: number) => void,
    verticalInput = 0 // +1 ascend, -1 descend (for hovercar / sub)
  ): void {
    if (this.empDisabledTimer > 0) {
      this.empDisabledTimer = Math.max(0, this.empDisabledTimer - dt);
      this.vx *= Math.pow(0.08, dt);
      this.vz *= Math.pow(0.08, dt);
      this.speed = 0;
      if (Math.random() < dt * 8) {
        particles.spawnBurst(this.x, this.y + 1.2, this.z, 0x22d3ee, 2, 4, 0.35, 4, 0.25);
      }
      this.syncTransform(dt, true, particles);
      return;
    }

    if (this.destroyed) {
      this.vx *= Math.pow(0.08, dt);
      this.vz *= Math.pow(0.08, dt);
      this.y = Math.max(0, this.y - dt * 14);
      this.speed = 0;
      this.syncTransform(dt, false);
      return;
    }

    // Vertical flight (Hovercar) or Diving (Submarine)
    if (this.spec.canFly) {
      if (verticalInput > 0.1) {
        this.vy = THREE.MathUtils.lerp(this.vy, 17, Math.min(1, dt * 6));
      } else if (verticalInput < -0.1) {
        this.vy = THREE.MathUtils.lerp(this.vy, -17, Math.min(1, dt * 6));
      } else {
        this.vy *= Math.exp(-5.5 * dt);
      }
      this.y = THREE.MathUtils.clamp(this.y + this.vy * dt, 0, 78);
    } else if (this.spec.isAquatic) {
      if (verticalInput > 0.1) {
        this.vy = THREE.MathUtils.lerp(this.vy, 5.5, Math.min(1, dt * 6));
      } else if (verticalInput < -0.1) {
        this.vy = THREE.MathUtils.lerp(this.vy, -5.5, Math.min(1, dt * 6));
      } else {
        this.vy *= Math.exp(-6 * dt);
      }
      this.y = THREE.MathUtils.clamp(this.y + this.vy * dt, -3.6, 0.15);
    } else {
      // Ground Vehicle Stunt Ramp Climbing, Lip Launch & Airborne Gravity!
      this.justLandedAirTime = 0;
      this.rampLaunchCd = Math.max(0, this.rampLaunchCd - dt);
      const ramp = world.getRampInfo(this.x, this.z);
      const groundH = ramp.onRamp ? ramp.height : 0;

      if (ramp.onRamp && this.y <= groundH + 0.55) {
        this.y = groundH;
        const align = Math.sin(this.yaw) * ramp.dirX + Math.cos(this.yaw) * ramp.dirZ;
        if (ramp.nearLip && align > 0.45 && this.speed > 13 && this.rampLaunchCd <= 0) {
          this.vy = Math.min(20, this.speed * 0.44);
          this.rampLaunchCd = 0.7;
        } else {
          this.vy = Math.max(0, this.vy);
        }
      } else if (this.y > groundH + 0.04 || this.vy > 0.1) {
        this.vy -= 21 * dt;
        this.y += this.vy * dt;
        this.airTime += dt;
        if (this.y <= groundH) {
          this.y = groundH;
          if (this.airTime > 0.65) {
            this.justLandedAirTime = this.airTime;
            particles.spawnBurst(this.x, 0.3, this.z, 0xfbbf24, 8, 6, 0.4, 8, 0.35);
          }
          this.vy = 0;
          this.airTime = 0;
        }
      } else {
        this.y = groundH;
        this.vy = 0;
        this.airTime = 0;
      }
    }

    const fwdX = Math.sin(this.yaw);
    const fwdZ = Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);

    let forwardVel = this.vx * fwdX + this.vz * fwdZ;
    let lateralVel = this.vx * rightX + this.vz * rightZ;

    // Nitro boost
    this.isNitroActive = nitroPressed && throttle > 0.2 && this.nitro > 4;
    if (this.isNitroActive) {
      this.nitro = Math.max(0, this.nitro - dt * 34);
    } else {
      this.nitro = Math.min(100, this.nitro + dt * 11);
    }

    const maxSpd = this.spec.maxSpeed * (this.isNitroActive ? 1.35 : 1.0);
    const accel = this.spec.accel * (this.isNitroActive ? 1.55 : 1.0);

    // Longitudinal acceleration / braking
    let braking = false;
    if (throttle > 0.05) {
      if (forwardVel < -1) {
        forwardVel += this.spec.brake * dt;
        braking = true;
      } else {
        forwardVel = Math.min(maxSpd, forwardVel + accel * throttle * dt);
      }
    } else if (throttle < -0.05) {
      if (forwardVel > 1.2) {
        forwardVel -= this.spec.brake * dt;
        braking = true;
      } else {
        forwardVel = Math.max(-maxSpd * 0.42, forwardVel + accel * 0.65 * throttle * dt);
      }
    } else {
      forwardVel *= Math.pow(0.28, dt);
      if (Math.abs(forwardVel) < 0.15) forwardVel = 0;
    }

    if (handbrake && !this.spec.canFly && !this.spec.isAquatic) {
      forwardVel *= Math.pow(0.22, dt);
      braking = true;
    }

    // Steering (airborne hovercar & aquatic sub can pivot smoothly even at low speed!)
    const speedFactor = this.spec.canFly || this.spec.isAquatic ? 1.0 : Math.min(1, Math.abs(forwardVel) / 7.5);
    const dirSign = forwardVel >= -0.2 ? 1 : -1;
    const highSpeedDamp = 1 - Math.min(0.32, (Math.abs(forwardVel) / this.spec.maxSpeed) * 0.32);
    const turnRate = this.spec.turnSpeed * highSpeedDamp * (handbrake ? 1.32 : 1.0);
    this.yaw += steer * turnRate * speedFactor * dirSign * dt;
    this.steerAngle = THREE.MathUtils.lerp(this.steerAngle, steer * 0.48, Math.min(1, dt * 12));

    // Lateral grip (affected by dynamic Rain / Hurricane weather!)
    const weatherGrip = this.y > 1.5 ? 1.0 : world.getWeatherGripMultiplier();
    const grip = (handbrake && !this.spec.canFly ? this.spec.driftGrip : this.spec.grip) * weatherGrip;
    lateralVel *= Math.exp(-grip * dt);
    this.isDrifting =
      this.y < 0.5 &&
      !this.spec.isAquatic &&
      (handbrake || Math.abs(lateralVel) > 4.2) &&
      Math.abs(forwardVel) > 8;

    // Recompose world velocity along new orientation
    const newFwdX = Math.sin(this.yaw);
    const newFwdZ = Math.cos(this.yaw);
    const newRightX = Math.cos(this.yaw);
    const newRightZ = -Math.sin(this.yaw);

    this.vx = newFwdX * forwardVel + newRightX * lateralVel;
    this.vz = newFwdZ * forwardVel + newRightZ * lateralVel;
    this.speed = forwardVel;

    // Move & resolve 3D altitude / ocean-aware collision
    const nextX = this.x + this.vx * dt;
    const nextZ = this.z + this.vz * dt;
    const allowOcean = Boolean(this.spec.canFly || this.spec.isAquatic);
    const col = world.resolveCircleCollision(nextX, nextZ, this.getRadius(), this.y, allowOcean);
    this.x = col.x;
    this.z = col.z;

    if (col.hit) {
      const impact = Math.abs(this.vx * col.normalX + this.vz * col.normalZ);
      if (impact > 5.5) {
        this.applyDamage(impact * 1.1);
        onCrash?.(Math.min(1, impact / 22));
      }
      const dot = this.vx * col.normalX + this.vz * col.normalZ;
      if (dot < 0) {
        this.vx -= col.normalX * dot * 1.25;
        this.vz -= col.normalZ * dot * 1.25;
      }
      this.vx *= 0.72;
      this.vz *= 0.72;
    }

    // Knock down destructible streetlamps on ground impacts!
    if (this.y < 2.2 && Math.abs(this.speed) > 6) {
      for (const prop of world.destructibles) {
        if (prop.knocked) continue;
        if (Math.hypot(prop.x - this.x, prop.z - this.z) < this.getRadius() + 0.65) {
          prop.knocked = true;
          prop.fallDirX = newFwdX;
          prop.fallDirZ = newFwdZ;
          particles.spawnBurst(prop.x, 1.4, prop.z, 0xfbbf24, 7, 7, 0.35, 11, 0.38);
          onCrash?.(0.32);
        }
      }
    }

    // Visual effects: hover thrusters, water wake, drift smoke, nitro flames
    this.smokeAcc += dt;
    if (this.spec.canFly && this.y > 0.6 && this.smokeAcc > 0.06) {
      this.smokeAcc = 0;
      particles.spawnBurst(this.x, this.y + 0.1, this.z, 0x22d3ee, 2, 2.5, 0.5, 1, 0.25);
    } else if (this.spec.isAquatic && Math.abs(this.speed) > 4 && this.smokeAcc > 0.06) {
      this.smokeAcc = 0;
      const rearX = this.x - newFwdX * (this.spec.length * 0.5);
      const rearZ = this.z - newFwdZ * (this.spec.length * 0.5);
      particles.spawnSmoke(rearX, this.y + 0.2, rearZ, 0xe0f2fe, 0.85, 0.48);
    } else if (this.isDrifting && this.smokeAcc > 0.05) {
      this.smokeAcc = 0;
      const rearX = this.x - newFwdX * (this.spec.length * 0.42);
      const rearZ = this.z - newFwdZ * (this.spec.length * 0.42);
      particles.spawnSmoke(rearX, 0.25, rearZ, 0xd1d5db, 0.7, 0.5);
    } else if (this.isNitroActive && this.smokeAcc > 0.04) {
      this.smokeAcc = 0;
      const rearX = this.x - newFwdX * (this.spec.length * 0.52);
      const rearZ = this.z - newFwdZ * (this.spec.length * 0.52);
      particles.spawnBurst(rearX, this.y + 0.45, rearZ, 0x05d9e8, 2, 3.2, 0.55, 0, 0.22);
    }

    // Dynamic chassis lean & pitch (including flight bank!)
    const bankMul = this.spec.canFly && this.y > 1 ? 0.24 : 0.085;
    this.rig.bodyGroup.rotation.z = THREE.MathUtils.lerp(
      this.rig.bodyGroup.rotation.z,
      -steer * Math.min(1, Math.abs(this.speed) / 22 + (this.y > 1 ? 0.4 : 0)) * bankMul,
      Math.min(1, dt * 8)
    );
    const pitchTarget = this.spec.canFly
      ? -verticalInput * 0.16 - throttle * 0.05
      : braking
      ? 0.045
      : throttle > 0.2
      ? -0.035
      : 0;
    this.rig.bodyGroup.rotation.x = THREE.MathUtils.lerp(
      this.rig.bodyGroup.rotation.x,
      pitchTarget,
      Math.min(1, dt * 8)
    );

    this.syncTransform(dt, braking, particles);
  }

  public updateTrafficAI(
    dt: number,
    world: CityWorld,
    particles: ParticleSystem,
    allVehicles: Vehicle[],
    playerX: number,
    playerZ: number
  ): void {
    if (this.destroyed) {
      this.syncTransform(dt, false, particles);
      return;
    }
    this.aiTurnCooldown = Math.max(0, this.aiTurnCooldown - dt);

    const roadCoord = ROAD_COORDS[this.aiRoadIndex] ?? 35;
    let targetX = this.x;
    let targetZ = this.z;
    const lookAhead = 14;

    if (this.aiAxis === 'x') {
      targetX = this.x + this.aiDir * lookAhead;
      targetZ = roadCoord + (this.aiDir > 0 ? LANE_OFFSET : -LANE_OFFSET);
    } else {
      targetZ = this.z + this.aiDir * lookAhead;
      targetX = roadCoord + (this.aiDir > 0 ? -LANE_OFFSET : LANE_OFFSET);
    }

    // Check intersection turning
    if (this.aiTurnCooldown <= 0) {
      const axisPos = this.aiAxis === 'x' ? this.x : this.z;
      for (let i = 0; i < ROAD_COORDS.length; i++) {
        if (Math.abs(axisPos - ROAD_COORDS[i]) < 3.5) {
          const atEdge =
            (this.aiDir > 0 && i === ROAD_COORDS.length - 1) ||
            (this.aiDir < 0 && i === 0);
          if (atEdge || Math.random() < 0.35) {
            // Pick perpendicular turn or reverse at edge
            const possibleDirs: (1 | -1)[] = [];
            if (this.aiRoadIndex > 0) possibleDirs.push(-1);
            if (this.aiRoadIndex < ROAD_COORDS.length - 1) possibleDirs.push(1);
            if (possibleDirs.length > 0) {
              this.aiAxis = this.aiAxis === 'x' ? 'z' : 'x';
              this.aiRoadIndex = i;
              this.aiDir = possibleDirs[Math.floor(Math.random() * possibleDirs.length)];
              this.aiTurnCooldown = 2.6;
            }
          } else {
            this.aiTurnCooldown = 1.8;
          }
          break;
        }
      }
    }

    // Obstacle / car ahead check
    const fwd = this.getForward();
    let blocked = false;
    for (const other of allVehicles) {
      if (other.id === this.id) continue;
      const dx = other.x - this.x;
      const dz = other.z - this.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 11) {
        const dot = (dx * fwd.x + dz * fwd.z) / Math.max(0.01, dist);
        if (dot > 0.72) {
          blocked = true;
          break;
        }
      }
    }
    const pdx = playerX - this.x;
    const pdz = playerZ - this.z;
    const pdist = Math.hypot(pdx, pdz);
    if (pdist < 9 && (pdx * fwd.x + pdz * fwd.z) / Math.max(0.01, pdist) > 0.7) {
      blocked = true;
    }

    // Stop cleanly at Red Traffic Lights at signalized intersections!
    if (!blocked && this.role === 'traffic' && world.isTrafficLightRed(this.x, this.z, this.aiAxis)) {
      const axisPos = this.aiAxis === 'x' ? this.x : this.z;
      for (const rc of ROAD_COORDS) {
        const ahead = (rc - axisPos) * this.aiDir;
        if (ahead > 9.5 && ahead < 16.0) {
          blocked = true;
          break;
        }
      }
    }

    const desiredYaw = Math.atan2(targetX - this.x, targetZ - this.z);
    const diff = normalizeAngle(desiredYaw - this.yaw);
    const steer = THREE.MathUtils.clamp(diff * 2.2, -1, 1);
    const desiredSpd = blocked ? 0 : 12.5;
    const throttle = blocked ? -0.6 : this.speed < desiredSpd ? 0.52 : 0.1;

    this.driveWithControls(dt, throttle, steer, blocked, false, world, particles);
  }

  public updatePursuitAI(
    dt: number,
    targetX: number,
    targetZ: number,
    world: CityWorld,
    particles: ParticleSystem,
    speedCap = 27
  ): void {
    if (this.destroyed) {
      this.syncTransform(dt, false, particles);
      return;
    }
    const dx = targetX - this.x;
    const dz = targetZ - this.z;
    const dist = Math.hypot(dx, dz);

    // If stuck on a wall, back up and turn
    if (Math.abs(this.speed) < 1.8 && dist > 9) {
      this.aiStuckTimer += dt;
    } else {
      this.aiStuckTimer = Math.max(0, this.aiStuckTimer - dt * 2);
    }

    if (this.aiStuckTimer > 1.2) {
      this.driveWithControls(dt, -0.8, 0.85, false, false, world, particles);
      if (this.aiStuckTimer > 2.1) this.aiStuckTimer = 0;
      return;
    }

    const desiredYaw = Math.atan2(dx, dz);
    const diff = normalizeAngle(desiredYaw - this.yaw);
    const steer = THREE.MathUtils.clamp(diff * 2.4, -1, 1);

    let throttle = 0.88;
    if (Math.abs(diff) > 1.35) throttle = 0.35;
    if (this.speed > speedCap) throttle = 0.15;
    if (dist < 7.5) throttle = -0.3;

    this.driveWithControls(dt, throttle, steer, Math.abs(diff) > 1.2 && this.speed > 14, false, world, particles);
  }

  /**
   * Smart Tactical Police / SWAT Vehicle AI:
   * - Road-grid aware navigation around buildings when LOS is blocked
   * - Predictive velocity-lead intercept & lateral flank/PIT offset during active chase
   * - Search-grid sweeping around Last Known Position (LKP) during 'searching' phase
   * - Automatic crew disembark signal when closing in on a foot suspect or arriving at LKP
   */
  public updateSmartPoliceAI(
    dt: number,
    goalX: number,
    goalZ: number,
    goalVx: number,
    goalVz: number,
    playerOnFoot: boolean,
    isPursuit: boolean,
    world: CityWorld,
    particles: ParticleSystem,
    speedCap: number
  ): { wantsDisembark: boolean } {
    if (this.destroyed || this.isRoadblockCar) {
      this.syncTransform(dt, true, particles);
      return { wantsDisembark: false };
    }

    if (this.policeDisembarkCooldown > 0) {
      this.policeDisembarkCooldown = Math.max(0, this.policeDisembarkCooldown - dt);
    }

    // If all crew disembarked, park cruiser cleanly with flashing lights
    if (this.policeCrewCount <= 0) {
      this.driveWithControls(dt, 0, 0, true, false, world, particles);
      return { wantsDisembark: false };
    }

    // Determine effective destination (Pursuit with velocity lead & flank vs Search patrol)
    let destX = goalX;
    let destZ = goalZ;
    const directDist = Math.hypot(goalX - this.x, goalZ - this.z);

    if (isPursuit) {
      this.policeSearchTarget = null;
      const targetSpd = Math.hypot(goalVx, goalVz);
      if (targetSpd > 4.5 && directDist > 12) {
        const leadT = Math.min(1.15, directDist / Math.max(14, speedCap));
        destX += goalVx * leadT;
        destZ += goalVz * leadT;
      }
      // Subtle lateral flanking offset so cruisers surround/PIT instead of single-file conga line
      if (directDist > 11 && directDist < 65 && this.policeFlankSide !== 0) {
        const nx = -(goalZ - this.z) / Math.max(1, directDist);
        const nz = (goalX - this.x) / Math.max(1, directDist);
        destX += nx * this.policeFlankSide * 5.2;
        destZ += nz * this.policeFlankSide * 5.2;
      }
    } else {
      // SEARCH MODE: sweep road intersections around Last Known Position (goalX, goalZ)
      if (!this.policeSearchTarget || Math.hypot(this.policeSearchTarget.x - this.x, this.policeSearchTarget.z - this.z) < 12) {
        const angle = Math.random() * Math.PI * 2;
        const rad = 14 + Math.random() * 48;
        let sx = THREE.MathUtils.clamp(goalX + Math.cos(angle) * rad, -245, 250);
        let sz = THREE.MathUtils.clamp(goalZ + Math.sin(angle) * rad, -245, 250);
        // Snap search point near nearest road corridor for clean patrolling
        let bestRx: number = ROAD_COORDS[0];
        let bestRz: number = ROAD_COORDS[0];
        for (const rc of ROAD_COORDS) {
          if (Math.abs(rc - sx) < Math.abs(bestRx - sx)) bestRx = rc;
          if (Math.abs(rc - sz) < Math.abs(bestRz - sz)) bestRz = rc;
        }
        if (Math.random() < 0.5) sx = bestRx;
        else sz = bestRz;
        this.policeSearchTarget = { x: sx, z: sz };
      }
      destX = this.policeSearchTarget.x;
      destZ = this.policeSearchTarget.z;
    }

    // Road-grid obstacle avoidance: if a building sits between us and dest, route via nearest road corridor!
    const hasStraightClear = world.hasLineOfSight(this.x, 1.2, this.z, destX, 1.2, destZ);
    if (!hasStraightClear && Math.hypot(destX - this.x, destZ - this.z) > 16) {
      let nearestRx: number = ROAD_COORDS[0];
      let nearestRz: number = ROAD_COORDS[0];
      for (const rc of ROAD_COORDS) {
        if (Math.abs(rc - this.x) < Math.abs(nearestRx - this.x)) nearestRx = rc;
        if (Math.abs(rc - this.z) < Math.abs(nearestRz - this.z)) nearestRz = rc;
      }
      const distToXRoad = Math.abs(this.x - nearestRx);
      const distToZRoad = Math.abs(this.z - nearestRz);
      if (distToXRoad < distToZRoad) {
        // Ride along vertical road X = nearestRx until aligned with a horizontal road closer to destZ
        let targetRz: number = ROAD_COORDS[0];
        for (const rc of ROAD_COORDS) {
          if (Math.abs(rc - destZ) < Math.abs(targetRz - destZ)) targetRz = rc;
        }
        if (Math.abs(this.z - targetRz) > 11) {
          destX = nearestRx;
          destZ = targetRz;
        }
      } else {
        // Ride along horizontal road Z = nearestRz until aligned with a vertical road closer to destX
        let targetRx: number = ROAD_COORDS[0];
        for (const rc of ROAD_COORDS) {
          if (Math.abs(rc - destX) < Math.abs(targetRx - destX)) targetRx = rc;
        }
        if (Math.abs(this.x - targetRx) > 11) {
          destX = targetRx;
          destZ = nearestRz;
        }
      }
    }

    // Should the crew jump out on foot?
    // 1. Player is on foot & cruiser got within 16m with clear sight
    // 2. Or cruiser arrived right near a stopped player vehicle (< 13m) & player speed < 3
    const targetSpdNow = Math.hypot(goalVx, goalVz);
    const shouldStopAndDeploy =
      isPursuit &&
      this.policeDisembarkCooldown <= 0 &&
      ((playerOnFoot && directDist < 17) || (!playerOnFoot && targetSpdNow < 2.8 && directDist < 13.5));

    if (shouldStopAndDeploy) {
      this.driveWithControls(dt, -0.5, 0, true, false, world, particles);
      if (Math.abs(this.speed) < 5.5) {
        return { wantsDisembark: true };
      }
      return { wantsDisembark: false };
    }

    const dx = destX - this.x;
    const dz = destZ - this.z;
    const dist = Math.hypot(dx, dz);

    // Stuck recovery with randomized steer
    if (Math.abs(this.speed) < 1.6 && dist > 8) {
      this.aiStuckTimer += dt;
    } else {
      this.aiStuckTimer = Math.max(0, this.aiStuckTimer - dt * 2.2);
    }

    if (this.aiStuckTimer > 1.05) {
      this.driveWithControls(dt, -0.85, this.aiUnstickSign * 0.9, false, false, world, particles);
      if (this.aiStuckTimer > 1.85) {
        this.aiStuckTimer = 0;
        this.aiUnstickSign = this.aiUnstickSign === 1 ? -1 : 1;
      }
      return { wantsDisembark: false };
    }

    const desiredYaw = Math.atan2(dx, dz);
    const diff = normalizeAngle(desiredYaw - this.yaw);
    const steer = THREE.MathUtils.clamp(diff * 2.5, -1, 1);

    const effCap = isPursuit ? speedCap : Math.min(18, speedCap * 0.65);
    let throttle = isPursuit ? 0.94 : 0.62;
    if (Math.abs(diff) > 1.25) throttle = 0.32;
    if (this.speed > effCap) throttle = 0.12;
    if (isPursuit && directDist < 8.0 && playerOnFoot) throttle = -0.35;

    this.driveWithControls(
      dt,
      throttle,
      steer,
      Math.abs(diff) > 1.15 && this.speed > 13,
      false,
      world,
      particles
    );
    return { wantsDisembark: false };
  }

  public updateWaypointAI(
    dt: number,
    world: CityWorld,
    particles: ParticleSystem,
    speedCap = 22
  ): boolean {
    if (this.destroyed || this.waypoints.length === 0) {
      this.syncTransform(dt, false, particles);
      return false;
    }
    const wp = this.waypoints[this.waypointIdx];
    const dist = Math.hypot(wp.x - this.x, wp.z - this.z);
    if (dist < 11) {
      if (this.waypointIdx < this.waypoints.length - 1) {
        this.waypointIdx++;
      } else {
        this.driveWithControls(dt, 0, 0, true, false, world, particles);
        return true; // Reached final destination!
      }
    }
    this.updatePursuitAI(dt, wp.x, wp.z, world, particles, speedCap);
    return false;
  }

  public setNightFactor(nightFactor: number): void {
    const active = nightFactor > 0.28 && !this.destroyed;
    for (const hl of this.rig.headlights) {
      hl.emissiveIntensity = active ? 1.2 + nightFactor * 2.6 : 0.45;
    }
    if (this.rig.headlightBeams) {
      this.rig.headlightBeams.visible = active && this.y < 2.2;
      const mat = this.rig.headlightBeams.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.min(0.24, nightFactor * 0.24);
    }
  }

  public syncTransform(dt: number, braking: boolean, particles?: ParticleSystem): void {
    this.rig.root.position.set(this.x, this.y, this.z);
    this.rig.root.rotation.y = this.yaw;

    // Smooth Hinged 3D Driver Door Animation (carjacking / entry / exit!)
    if (this.doorAutoCloseTimer > 0) {
      this.doorAutoCloseTimer -= dt;
      if (this.doorAutoCloseTimer <= 0) {
        this.doorTarget = 0;
      }
    }
    this.doorOpen = THREE.MathUtils.lerp(this.doorOpen, this.doorTarget, Math.min(1, dt * 11));
    if (this.rig.driverDoorPivot) {
      this.rig.driverDoorPivot.rotation.y = -this.doorOpen * 1.18;
    }

    // Physical Chassis Suspension Pitch (accel squat / brake dive / stunt ramp airtime) & Cornering Roll!
    const accelEst = dt > 0.001 ? (this.speed - this.prevSpeed) / dt : 0;
    this.prevSpeed = this.speed;
    const targetPitch =
      this.airTime > 0.05
        ? THREE.MathUtils.clamp(-this.vy * 0.025, -0.35, 0.28)
        : THREE.MathUtils.clamp(-accelEst * 0.0032, -0.075, 0.085);
    const targetRoll = THREE.MathUtils.clamp(
      this.steerAngle * Math.min(1, Math.abs(this.speed) / 18) * (this.isDrifting ? 0.22 : 0.13),
      -0.14,
      0.14
    );
    this.bodyPitch = THREE.MathUtils.lerp(this.bodyPitch, targetPitch, Math.min(1, dt * 9));
    this.bodyRoll = THREE.MathUtils.lerp(this.bodyRoll, targetRoll, Math.min(1, dt * 9));
    this.rig.bodyGroup.rotation.x = this.bodyPitch;
    this.rig.bodyGroup.rotation.z = this.bodyRoll;

    // Spin wheels & steer front wheels
    this.wheelSpin += this.speed * dt * 2.4;
    for (const w of this.rig.wheels) {
      w.rotation.x = this.wheelSpin;
    }
    for (const fw of this.rig.frontWheels) {
      fw.rotation.y = this.steerAngle;
    }

    // Brake lights intensity
    for (const bl of this.rig.brakeLights) {
      bl.emissiveIntensity = braking ? 2.6 : 0.65;
    }

    // Police flashing lightbar
    if (this.rig.redLightMesh && this.rig.blueLightMesh) {
      const rMat = this.rig.redLightMesh.material as THREE.MeshStandardMaterial;
      const bMat = this.rig.blueLightMesh.material as THREE.MeshStandardMaterial;
      if (this.sirenActive && !this.destroyed) {
        this.sirenPhase += dt * 14;
        const redOn = Math.sin(this.sirenPhase) > 0;
        rMat.emissiveIntensity = redOn ? 4.2 : 0.25;
        bMat.emissiveIntensity = redOn ? 0.25 : 4.2;
      } else {
        rMat.emissiveIntensity = 0.25;
        bMat.emissiveIntensity = 0.25;
      }
    }

    // Low HP engine smoke / fire
    if (particles && !this.destroyed && this.hp < this.maxHp * 0.45) {
      this.burningTimer += dt;
      if (this.burningTimer > 0.14) {
        this.burningTimer = 0;
        const fwd = this.getForward();
        const hx = this.x + fwd.x * (this.spec.length * 0.35);
        const hz = this.z + fwd.z * (this.spec.length * 0.35);
        particles.spawnSmoke(hx, 1.1, hz, this.hp < this.maxHp * 0.22 ? 0xff5511 : 0x2a2d34, 0.85, 0.7);
      }
    }
  }
}

export function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
