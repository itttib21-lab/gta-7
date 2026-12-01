import * as THREE from 'three';
import { LANE_OFFSET, ROAD_COORDS, VEHICLE_SPECS } from './constants';
import { applyVehicleHeadlightVisuals, createVehicleMesh, VehicleRig } from './models';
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
  public waterlogged = false;
  public waterSubmergeTimer = 0;
  public burningTimer = 0;
  public sirenActive = false;
  public locked = false;
  private splashAcc = 0;

  // Expert Boss Roof Machine-Gun Turret state (bursts with short reload pauses!)
  public turretEnabled = false;
  public turretBurstLeft = 0;
  public turretFireCd = 0;
  public turretPauseTimer = 1.4;
  public turretMuzzleFlash = 0;

  public enableBossTurret(enabled: boolean): void {
    this.turretEnabled = enabled;
    if (this.rig.bossTurret) {
      this.rig.bossTurret.visible = enabled;
    }
    if (this.rig.bossMuzzle) {
      this.rig.bossMuzzle.visible = false;
    }
  }

  // Traffic AI state (Smart GTA-style road brain!)
  public aiAxis: 'x' | 'z' = 'x';
  public aiDir: 1 | -1 = 1;
  public aiRoadIndex = 2;
  public aiTurnCooldown = 0;
  public aiStuckTimer = 0;
  public aiUnstickSign: 1 | -1 = 1;
  public aiCruiseSpeed = 12.5;
  public aiLaneOffset = 0; // smooth lateral shift (+ right yield / - left overtake)
  public aiBlockedTime = 0;
  public aiHornCooldown = 0;
  public aiPanicTimer = 0;
  public aiRecoverTimer = 0;
  public aiOvertakeTimer = 0;
  public aiPlannedTurn: -1 | 0 | 1 = 0; // pre-planned turn at next intersection (-1 left, 0 straight, 1 right)

  // Smart Police / SWAT Tactical AI state
  public policeCrewCount = 0;
  public policeFlankSide: -1 | 0 | 1 = 0;
  public policeSearchTarget: { x: number; z: number } | null = null;
  public policeBoatFireCd = 0;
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
  private terrainPitch = 0;
  private terrainRoll = 0;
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
    this.rig = createVehicleMesh(type, this.colorHex, isTaxi, id);
    this.rig.root.rotation.order = 'YXZ';
    this.rig.root.position.set(x, 0, z);
    this.rig.root.rotation.set(0, yaw, 0);
    if (type === 'police' || type === 'swat') {
      this.sirenActive = role === 'police';
      this.policeCrewCount = type === 'swat' ? 3 : 2;
      this.policeFlankSide = ([-1, 0, 1] as const)[id % 3];
    }
    this.hasNpcDriver =
      role === 'traffic' ||
      role === 'vigilante_target' ||
      role === 'police' ||
      role === 'syndicate_chase' ||
      role === 'boss';
    if (this.rig.motoRider) {
      this.rig.motoRider.root.visible = this.hasNpcDriver;
    }
    // Natural driver personality cruise speed by vehicle class
    const baseCruise =
      type === 'supercar' || type === 'sports' || type === 'moto' || type === 'hovercar'
        ? 14.5 + (id % 4) * 0.75
        : type === 'muscle' || type === 'boss'
        ? 13.2 + (id % 3) * 0.7
        : type === 'suv' || type === 'van' || type === 'monster' || type === 'swat'
        ? 10.6 + (id % 3) * 0.55
        : 12.0 + (id % 3) * 0.65;
    this.aiCruiseSpeed = baseCruise;
  }

  public triggerPanic(duration = 5.5): void {
    this.aiPanicTimer = Math.max(this.aiPanicTimer, duration);
  }

  /** Instantly aligns vehicle wheels & chassis pitch/roll onto the exact ground surface underneath. */
  public snapToGround(world: CityWorld): void {
    if (this.spec.isAquatic || this.waterlogged) return;
    const g = world.sampleVehicleGround(
      this.x,
      this.z,
      this.yaw,
      this.spec.width * 0.5,
      this.spec.length * 0.5
    );
    this.y = g.groundY;
    this.vy = 0;
    this.airTime = 0;
    this.terrainPitch = g.pitch;
    this.terrainRoll = g.roll;
    this.rig.root.position.set(this.x, this.y, this.z);
    this.rig.root.rotation.set(this.terrainPitch, this.yaw, this.terrainRoll);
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
    this.waterlogged = false;
    this.waterSubmergeTimer = 0;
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

    if (this.waterlogged) {
      this.vx *= Math.pow(0.08, dt);
      this.vz *= Math.pow(0.08, dt);
      this.speed *= Math.pow(0.08, dt);
      this.y = Math.max(-1.85, this.y - dt * 1.35);
      this.isNitroActive = false;
      this.isDrifting = false;
      this.splashAcc += dt;
      if (this.splashAcc > 0.22 && this.y > -1.8) {
        this.splashAcc = 0;
        particles.spawnSmoke(this.x, -0.08, this.z, 0xe0f2fe, 0.95, 0.55);
      }
      this.syncTransform(dt, false, particles);
      return;
    }

    if (this.destroyed) {
      this.vx *= Math.pow(0.08, dt);
      this.vz *= Math.pow(0.08, dt);
      const groundH = this.spec.isAquatic ? 0 : world.getGroundHeight(this.x, this.z);
      this.y = Math.max(groundH, this.y - dt * 14);
      this.speed = 0;
      this.syncTransform(dt, false);
      return;
    }

    // Flight (Secret Aerocar) or Diving (Submarine) vertical control
    if (this.spec.canFly) {
      this.justLandedAirTime = 0;
      const climbSpeed = this.isNitroActive ? 19.5 : 14.5;
      if (verticalInput > 0.1) {
        this.vy = THREE.MathUtils.lerp(this.vy, climbSpeed, Math.min(1, dt * 6.5));
      } else if (verticalInput < -0.1) {
        this.vy = THREE.MathUtils.lerp(this.vy, -15.0, Math.min(1, dt * 6.5));
      } else {
        // Smooth anti-gravity hover hold when airborne!
        this.vy *= Math.exp(-7.5 * dt);
      }
      const groundH = world.getGroundHeight(this.x, this.z);
      const minAlt = world.isInWater(this.x, this.z) ? Math.max(1.15, groundH) : groundH;
      this.y = THREE.MathUtils.clamp(this.y + this.vy * dt, minAlt, 88);
      if (this.y <= minAlt + 0.02 && this.vy < 0) this.vy = 0;
      this.airTime = this.y > groundH + 0.8 ? this.airTime + dt : 0;
      if (this.y > groundH + 0.35) {
        this.terrainPitch = THREE.MathUtils.lerp(this.terrainPitch, 0, Math.min(1, dt * 8));
        this.terrainRoll = THREE.MathUtils.lerp(this.terrainRoll, 0, Math.min(1, dt * 8));
      }
    } else if (this.spec.isAquatic) {
      if (this.type === 'police_boat') {
        this.vy = 0;
        this.y = -0.05;
      } else {
        if (verticalInput > 0.1) {
          this.vy = THREE.MathUtils.lerp(this.vy, 5.5, Math.min(1, dt * 6));
        } else if (verticalInput < -0.1) {
          this.vy = THREE.MathUtils.lerp(this.vy, -5.5, Math.min(1, dt * 6));
        } else {
          this.vy *= Math.exp(-6 * dt);
        }
        this.y = THREE.MathUtils.clamp(this.y + this.vy * dt, -3.6, 0.15);
      }
      this.terrainPitch = 0;
      this.terrainRoll = 0;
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
      this.airTime < 0.08 &&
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
    const prevX = this.x;
    const prevZ = this.z;
    const nextX = this.x + this.vx * dt;
    const nextZ = this.z + this.vz * dt;
    const allowOcean = Boolean(this.spec.canFly || this.spec.isAquatic);
    const col = world.resolveCircleCollision(nextX, nextZ, this.getRadius(), this.y, allowOcean);
    this.x = col.x;
    this.z = col.z;

    // Keep aquatic boats/coast-guard interceptors strictly in water (hull + bow clearance, never beach onto piers!)
    if (this.spec.isAquatic) {
      const bowX = this.x + newFwdX * (this.spec.length * 0.55);
      const bowZ = this.z + newFwdZ * (this.spec.length * 0.55);
      const hitsShore = world.isOnSolidLand(this.x, this.z) || (this.type === 'police_boat' && world.isOnSolidLand(bowX, bowZ));
      if (hitsShore && world.isInWater(prevX, prevZ)) {
        this.x = prevX;
        this.z = prevZ;
        this.vx *= -0.35;
        this.vz *= -0.35;
        this.speed *= -0.25;
      }
    }

    // Realistic Ocean Water Physics: regular land vehicles CANNOT drive across water!
    if (!allowOcean && this.y < 0.8) {
      const nowInWater = world.isInWater(this.x, this.z);
      if (nowInWater) {
        const isNpcControlled =
          this.hasNpcDriver &&
          (this.role === 'traffic' || this.role === 'police' || this.role === 'syndicate_chase');
        if (isNpcControlled && !world.isInWater(prevX, prevZ)) {
          // Smart NPC drivers never casually drive themselves off the beach into the ocean
          this.x = prevX;
          this.z = prevZ;
          this.vx *= -0.35;
          this.vz *= -0.35;
          this.speed = 0;
        } else {
          // Strong hydrodynamic drag + water spray + rapid engine flooding & sinking!
          const drag = Math.exp(-5.0 * dt);
          this.vx *= drag;
          this.vz *= drag;
          this.speed *= drag;
          this.y = Math.min(this.y, -0.25 - this.waterSubmergeTimer * 0.9);
          this.waterSubmergeTimer += dt;
          this.splashAcc += dt;
          if (this.splashAcc > 0.08) {
            this.splashAcc = 0;
            particles.spawnBurst(this.x, 0.12, this.z, 0xe0f2fe, 5, 4.5, 0.45, 9, 0.35);
          }
          if (world.isDeepWater(this.x, this.z) || this.waterSubmergeTimer > 0.55) {
            this.waterlogged = true;
            this.destroyed = true;
            this.hp = 0;
            this.vx *= 0.25;
            this.vz *= 0.25;
            this.speed = 0;
            particles.spawnBurst(this.x, 0.25, this.z, 0xe0f2fe, 14, 7.2, 0.55, 11, 0.45);
            particles.spawnSmoke(this.x, 0.15, this.z, 0x38bdf8, 1.4, 0.7);
          }
        }
      } else {
        this.waterSubmergeTimer = Math.max(0, this.waterSubmergeTimer - dt * 2.5);
      }
    }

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

    // Exact post-move 4-wheel ground collision, curb/bridge/pier alignment, stunt ramps & airborne gravity!
    if (!this.spec.canFly && !this.spec.isAquatic && !this.waterlogged && this.waterSubmergeTimer <= 0) {
      this.justLandedAirTime = 0;
      this.rampLaunchCd = Math.max(0, this.rampLaunchCd - dt);
      const g = world.sampleVehicleGround(
        this.x,
        this.z,
        this.yaw,
        this.spec.width * 0.5,
        this.spec.length * 0.5
      );
      const groundH = g.groundY;

      if (g.onRamp && this.y <= groundH + 0.55) {
        this.y = groundH;
        const align = Math.sin(this.yaw) * g.dirX + Math.cos(this.yaw) * g.dirZ;
        if (g.nearLip && align > 0.45 && this.speed > 13 && this.rampLaunchCd <= 0) {
          this.vy = Math.min(20, this.speed * 0.44);
          this.rampLaunchCd = 0.7;
        } else {
          this.vy = Math.max(0, this.vy);
        }
        const tiltK = Math.min(1, dt * 18);
        this.terrainPitch = THREE.MathUtils.lerp(this.terrainPitch, g.pitch, tiltK);
        this.terrainRoll = THREE.MathUtils.lerp(this.terrainRoll, g.roll, tiltK);
      } else if (this.y > groundH + 0.28 || this.vy > 0.1) {
        this.vy -= 21 * dt;
        this.y += this.vy * dt;
        this.airTime += dt;
        if (this.y <= groundH) {
          this.y = groundH;
          if (this.airTime > 0.65) {
            this.justLandedAirTime = this.airTime;
            particles.spawnBurst(this.x, this.y + 0.3, this.z, 0xfbbf24, 8, 6, 0.4, 8, 0.35);
          }
          this.vy = 0;
          this.airTime = 0;
          const tiltK = Math.min(1, dt * 18);
          this.terrainPitch = THREE.MathUtils.lerp(this.terrainPitch, g.pitch, tiltK);
          this.terrainRoll = THREE.MathUtils.lerp(this.terrainRoll, g.roll, tiltK);
        } else {
          this.terrainPitch = THREE.MathUtils.lerp(this.terrainPitch, 0, Math.min(1, dt * 6));
          this.terrainRoll = THREE.MathUtils.lerp(this.terrainRoll, 0, Math.min(1, dt * 6));
        }
      } else {
        // Never allow wheels to clip below ascending curbs/ramps; gently settle when stepping down small curbs
        if (groundH >= this.y) {
          this.y = groundH;
        } else {
          this.y = Math.max(groundH, this.y - dt * 4.2);
        }
        this.vy = 0;
        this.airTime = 0;
        const tiltK = Math.min(1, dt * 18);
        this.terrainPitch = THREE.MathUtils.lerp(this.terrainPitch, g.pitch, tiltK);
        this.terrainRoll = THREE.MathUtils.lerp(this.terrainRoll, g.roll, tiltK);
      }
    } else if (this.spec.canFly && !this.waterlogged) {
      const g = world.sampleVehicleGround(
        this.x,
        this.z,
        this.yaw,
        this.spec.width * 0.5,
        this.spec.length * 0.5
      );
      if (this.y < g.groundY) {
        this.y = g.groundY;
        if (this.vy < 0) this.vy = 0;
      }
      if (this.y <= g.groundY + 0.25) {
        const tiltK = Math.min(1, dt * 14);
        this.terrainPitch = THREE.MathUtils.lerp(this.terrainPitch, g.pitch, tiltK);
        this.terrainRoll = THREE.MathUtils.lerp(this.terrainRoll, g.roll, tiltK);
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
      particles.spawnSmoke(rearX, this.y + 0.25, rearZ, 0xd1d5db, 0.7, 0.5);
    } else if (this.isNitroActive && this.smokeAcc > 0.04) {
      this.smokeAcc = 0;
      const rearX = this.x - newFwdX * (this.spec.length * 0.52);
      const rearZ = this.z - newFwdZ * (this.spec.length * 0.52);
      particles.spawnBurst(rearX, this.y + 0.45, rearZ, 0x05d9e8, 2, 3.2, 0.55, 0, 0.22);
    }

    // Dynamic chassis lean & pitch (including flight bank & sharp motorcycle corner lean!)
    const bankMul = this.spec.isMoto ? 0.42 : this.spec.canFly && this.y > 1 ? 0.24 : 0.085;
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
    playerZ: number,
    pedestrians?: ReadonlyArray<{ x: number; z: number; alive: boolean }>,
    onHonk?: (v: Vehicle) => void
  ): void {
    if (this.destroyed) {
      this.syncTransform(dt, false, particles);
      return;
    }

    this.aiTurnCooldown = Math.max(0, this.aiTurnCooldown - dt);
    this.aiHornCooldown = Math.max(0, this.aiHornCooldown - dt);
    this.aiPanicTimer = Math.max(0, this.aiPanicTimer - dt);
    this.aiOvertakeTimer = Math.max(0, this.aiOvertakeTimer - dt);

    // 0. Regional Highway / Island Loop Traffic Mode (bridges, Starfish Island, Palma Keys, Vice Point, Little Havana, Highway-66!)
    if (this.waypoints.length >= 2) {
      if (this.aiRecoverTimer > 0) {
        this.aiRecoverTimer -= dt;
        this.driveWithControls(dt, -0.55, this.aiUnstickSign * 0.85, false, false, world, particles);
        if (this.aiRecoverTimer <= 0) {
          this.aiStuckTimer = 0;
          this.aiUnstickSign = this.aiUnstickSign > 0 ? -1 : 1;
        }
        return;
      }

      const wp = this.waypoints[this.waypointIdx % this.waypoints.length];
      const dx = wp.x - this.x;
      const dz = wp.z - this.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 11.5) {
        this.waypointIdx = (this.waypointIdx + 1) % this.waypoints.length;
      }
      const nextWp = this.waypoints[this.waypointIdx % this.waypoints.length];
      const ndx = nextWp.x - this.x;
      const ndz = nextWp.z - this.z;
      const desiredYaw = Math.atan2(ndx, ndz);
      const diff = normalizeAngle(desiredYaw - this.yaw);
      const steer = THREE.MathUtils.clamp(diff * 2.1, -1, 1);

      const fwdX = Math.sin(this.yaw);
      const fwdZ = Math.cos(this.yaw);
      const rightX = Math.cos(this.yaw);
      const rightZ = -Math.sin(this.yaw);

      // Polite obstacle & pedestrian check along highway route
      let blocked = false;
      let slowDown = false;
      for (let i = 0; i < allVehicles.length; i++) {
        const other = allVehicles[i];
        if (other === this) continue;
        const odx = other.x - this.x;
        const odz = other.z - this.z;
        const along = odx * fwdX + odz * fwdZ;
        if (along > 0.5 && along < 21) {
          const lat = Math.abs(odx * rightX + odz * rightZ);
          if (lat < 3.4) {
            if (along < 11) blocked = true;
            else slowDown = true;
          }
        }
      }
      const pdx = playerX - this.x;
      const pdz = playerZ - this.z;
      const pAlong = pdx * fwdX + pdz * fwdZ;
      if (pAlong > 0.4 && pAlong < 15 && Math.abs(pdx * rightX + pdz * rightZ) < 3.4) {
        blocked = true;
      }
      if (!blocked && pedestrians) {
        for (let i = 0; i < pedestrians.length; i++) {
          const ped = pedestrians[i];
          if (!ped.alive) continue;
          const adx = ped.x - this.x;
          const adz = ped.z - this.z;
          const aAlong = adx * fwdX + adz * fwdZ;
          if (aAlong > 0.4 && aAlong < 11 && Math.abs(adx * rightX + adz * rightZ) < 2.6) {
            blocked = true;
            break;
          }
        }
      }

      if (blocked) {
        if (this.aiHornCooldown <= 0 && onHonk) {
          onHonk(this);
          this.aiHornCooldown = 3.5 + Math.random() * 2.5;
        }
        this.aiStuckTimer = Math.max(0, this.aiStuckTimer - dt);
        this.driveWithControls(dt, 0, steer * 0.4, true, false, world, particles);
        return;
      }

      if (Math.abs(this.speed) < 1.2) {
        this.aiStuckTimer += dt;
        if (this.aiStuckTimer > 2.2) {
          this.aiRecoverTimer = 1.0;
          return;
        }
      } else {
        this.aiStuckTimer = Math.max(0, this.aiStuckTimer - dt * 2);
      }

      const cruise = this.type === 'sports' || this.type === 'supercar' ? 19.5 : 15.5;
      const targetSpd = slowDown ? cruise * 0.45 : Math.abs(diff) > 0.65 ? cruise * 0.52 : cruise;
      const throttle = this.speed < targetSpd ? 0.68 : 0.08;
      this.driveWithControls(dt, throttle, steer, this.speed > targetSpd + 3.5, false, world, particles);
      return;
    }

    // 1. Auto-snap to nearest real road if knocked far off-lane by a collision
    const curRoadCoord = ROAD_COORDS[this.aiRoadIndex] ?? 35;
    const lateralFromRoad = this.aiAxis === 'x' ? Math.abs(this.z - curRoadCoord) : Math.abs(this.x - curRoadCoord);
    if (lateralFromRoad > 13.5) {
      let bestIdx = this.aiRoadIndex;
      let bestDist = Infinity;
      const crossPos = this.aiAxis === 'x' ? this.z : this.x;
      for (let i = 0; i < ROAD_COORDS.length; i++) {
        const d = Math.abs(crossPos - ROAD_COORDS[i]);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      this.aiRoadIndex = bestIdx;
    }

    // 2. Smart Stuck-Recovery Maneuver (reverse + steer clear if wedged in a pile-up/wall)
    if (this.aiRecoverTimer > 0) {
      this.aiRecoverTimer -= dt;
      this.driveWithControls(dt, -0.58, this.aiUnstickSign * 0.9, false, false, world, particles);
      if (this.aiRecoverTimer <= 0) {
        this.aiStuckTimer = 0;
        this.aiBlockedTime = 0;
        this.aiOvertakeTimer = 2.6;
        this.aiUnstickSign = this.aiUnstickSign > 0 ? -1 : 1;
      }
      return;
    }

    const roadCoord = ROAD_COORDS[this.aiRoadIndex] ?? 35;
    const fwd = this.getForward();
    const rightX = -Math.cos(this.yaw);
    const rightZ = Math.sin(this.yaw);

    // 3. Weather & Panic Cruise Speed Adaptation
    const weather = world.weather;
    const weatherSpeedMult =
      weather === 'storm' || weather === 'fog' ? 0.74 : weather === 'rain' ? 0.84 : 1.0;
    const weatherGapMult =
      weather === 'storm' || weather === 'fog' ? 1.35 : weather === 'rain' ? 1.2 : 1.0;
    const panicMult = this.aiPanicTimer > 0 ? 1.42 : 1.0;
    let desiredSpd = Math.min(this.spec.maxSpeed * 0.72, this.aiCruiseSpeed * weatherSpeedMult * panicMult);
    let hardStop = false;
    let waitingLegally = false;
    let desiredLaneOffset = this.aiOvertakeTimer > 0 ? -3.35 : 0;

    // 4. Emergency Siren Yielding — pull politely toward right curb for active police sirens!
    if (this.role === 'traffic' && !this.sirenActive && this.aiPanicTimer <= 0) {
      for (const other of allVehicles) {
        if (other.id === this.id || other.destroyed || !other.sirenActive) continue;
        const dx = other.x - this.x;
        const dz = other.z - this.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 34) {
          desiredLaneOffset = 1.65;
          desiredSpd = Math.min(desiredSpd, dist < 18 ? 2.2 : 5.5);
          waitingLegally = true;
          break;
        }
      }
    }

    // 5. Intelligent Intersection Planning, Cornering Deceleration, Red Lights & Cross-Traffic Yield
    const axisPos = this.aiAxis === 'x' ? this.x : this.z;
    let nextInterIdx = -1;
    let nextInterAhead = Infinity;
    for (let i = 0; i < ROAD_COORDS.length; i++) {
      const ahead = (ROAD_COORDS[i] - axisPos) * this.aiDir;
      if (ahead > -2.5 && ahead < nextInterAhead) {
        nextInterAhead = ahead;
        nextInterIdx = i;
      }
    }

    if (nextInterIdx !== -1) {
      const interCoord = ROAD_COORDS[nextInterIdx];
      const interX = this.aiAxis === 'x' ? interCoord : roadCoord;
      const interZ = this.aiAxis === 'x' ? roadCoord : interCoord;

      // Pre-decide turn when approaching an intersection so we smoothly slow down for corners!
      if (this.aiTurnCooldown <= 0 && nextInterAhead < 22 && nextInterAhead > 4 && this.aiPlannedTurn === 0) {
        const atEdge =
          (this.aiDir > 0 && nextInterIdx === ROAD_COORDS.length - 1) ||
          (this.aiDir < 0 && nextInterIdx === 0);
        if (atEdge || Math.random() < 0.34) {
          const canNeg = this.aiRoadIndex > 0;
          const canPos = this.aiRoadIndex < ROAD_COORDS.length - 1;
          if (canNeg && canPos) {
            this.aiPlannedTurn = Math.random() < 0.5 ? -1 : 1;
          } else if (canNeg) {
            this.aiPlannedTurn = -1;
          } else if (canPos) {
            this.aiPlannedTurn = 1;
          }
        }
      }

      // Smooth corner slowdown before turning
      if (this.aiPlannedTurn !== 0 && nextInterAhead < 18 && nextInterAhead > 1.5) {
        desiredSpd = Math.min(desiredSpd, 7.2 + (nextInterAhead / 18) * 3.5);
      }

      // Execute turn cleanly inside the intersection
      if (this.aiTurnCooldown <= 0 && Math.abs(axisPos - interCoord) < 3.6) {
        const atEdge =
          (this.aiDir > 0 && nextInterIdx === ROAD_COORDS.length - 1) ||
          (this.aiDir < 0 && nextInterIdx === 0);
        if (this.aiPlannedTurn !== 0 || atEdge) {
          const possibleDirs: (1 | -1)[] = [];
          if (this.aiRoadIndex > 0) possibleDirs.push(-1);
          if (this.aiRoadIndex < ROAD_COORDS.length - 1) possibleDirs.push(1);
          if (possibleDirs.length > 0) {
            const chosenDir =
              this.aiPlannedTurn !== 0 && possibleDirs.includes(this.aiPlannedTurn)
                ? this.aiPlannedTurn
                : possibleDirs[Math.floor(Math.random() * possibleDirs.length)];
            this.aiAxis = this.aiAxis === 'x' ? 'z' : 'x';
            this.aiRoadIndex = nextInterIdx;
            this.aiDir = chosenDir;
            this.aiTurnCooldown = 2.6;
            this.aiOvertakeTimer = 0;
          }
        } else {
          this.aiTurnCooldown = 1.6;
        }
        this.aiPlannedTurn = 0;
      }

      // Smooth Red Traffic Light stopping (gradual deceleration 10..22m before intersection!)
      if (
        this.role === 'traffic' &&
        this.aiPanicTimer <= 0 &&
        nextInterAhead > 8.5 &&
        nextInterAhead < 22 &&
        world.isTrafficLightRed(this.x, this.z, this.aiAxis)
      ) {
        waitingLegally = true;
        if (nextInterAhead < 13.5) {
          desiredSpd = 0;
          hardStop = true;
        } else {
          const factor = (nextInterAhead - 13.5) / 8.5;
          desiredSpd = Math.min(desiredSpd, factor * 8.5);
        }
      }

      // Cross-Traffic Right-of-Way Check: yield if a perpendicular car is currently crossing the junction!
      if (!hardStop && nextInterAhead > 7.5 && nextInterAhead < 18.5 && this.aiPanicTimer <= 0) {
        for (const other of allVehicles) {
          if (other.id === this.id || other.destroyed) continue;
          const oDistInter = Math.hypot(other.x - interX, other.z - interZ);
          if (oDistInter < 9.5) {
            const oFwd = other.getForward();
            const align = Math.abs(oFwd.x * fwd.x + oFwd.z * fwd.z);
            // Perpendicular vehicle occupying or rushing through intersection
            if (align < 0.55 && Math.abs(other.speed) > 1.8) {
              waitingLegally = true;
              if (nextInterAhead < 12.5) {
                desiredSpd = 0;
                hardStop = true;
              } else {
                desiredSpd = Math.min(desiredSpd, 4.0);
              }
              break;
            }
          }
        }
      }
    }

    // 6. Adaptive Cruise Control (IDM Headway) + Stalled Vehicle Detection + Smart Overtaking!
    const curLaneCoord = this.aiAxis === 'x' ? this.z : this.x;
    const laneSign = this.aiAxis === 'x' ? (this.aiDir > 0 ? 1 : -1) : (this.aiDir > 0 ? -1 : 1);
    const baseLaneCoord = roadCoord + laneSign * LANE_OFFSET;
    const curRightFromBase = (curLaneCoord - baseLaneCoord) * laneSign;
    const remainingOvertakeShift = this.aiOvertakeTimer > 0 ? desiredLaneOffset - curRightFromBase : 0;

    let closestLeadAhead = Infinity;
    let closestLeadSpeed = Infinity;
    let closestLeadBlocked = false;
    let leftLaneClear = true;
    const scanDist = 24 * weatherGapMult;

    for (const other of allVehicles) {
      if (other.id === this.id) continue;
      const dx = other.x - this.x;
      const dz = other.z - this.z;
      const distSq = dx * dx + dz * dz;
      if (distSq > 34 * 34) continue;

      const ahead = dx * fwd.x + dz * fwd.z;
      const lateral = dx * rightX + dz * rightZ;

      // Check if left overtaking lane is occupied or has fast oncoming traffic
      if (lateral < -1.35 && lateral > -5.6) {
        const oFwd = other.getForward();
        const sameDir = oFwd.x * fwd.x + oFwd.z * fwd.z > 0.3;
        if (sameDir && ahead > -7 && ahead < 22) {
          leftLaneClear = false;
        } else if (!sameDir && ahead > -4 && ahead < 34) {
          leftLaneClear = false;
        }
      }

      // Check our planned travel corridor (during active overtake, evaluate the left overtaking corridor!)
      const effectiveLat = lateral - remainingOvertakeShift;
      if (ahead > 0.5 && ahead < scanDist && Math.abs(effectiveLat) < 2.25) {
        const oFwd = other.getForward();
        const leadVelAlongUs = other.speed * (oFwd.x * fwd.x + oFwd.z * fwd.z);
        if (ahead < closestLeadAhead) {
          closestLeadAhead = ahead;
          closestLeadSpeed = leadVelAlongUs;
          closestLeadBlocked =
            other.destroyed || other.role === 'parked' || Math.abs(other.speed) < 1.9;
        }
      }
    }

    if (closestLeadAhead < scanDist) {
      const stopGap = (this.spec.length * 0.5 + 4.4) * weatherGapMult;
      const cruiseGap = stopGap + 9.5 * weatherGapMult;

      if (closestLeadAhead <= stopGap) {
        desiredSpd = 0;
        hardStop = true;
      } else if (closestLeadAhead < cruiseGap) {
        const t = (closestLeadAhead - stopGap) / (cruiseGap - stopGap);
        const matchSpd = Math.max(0, closestLeadSpeed) + t * 5.2;
        desiredSpd = Math.min(desiredSpd, matchSpd);
      } else if (closestLeadSpeed < desiredSpd) {
        // Gentle early matching to slower car ahead (smooth natural flow!)
        const t = (closestLeadAhead - cruiseGap) / Math.max(1, scanDist - cruiseGap);
        desiredSpd = Math.min(desiredSpd, THREE.MathUtils.lerp(Math.max(2, closestLeadSpeed), desiredSpd, t));
      }

      // If stuck behind a stationary/parked/player-abandoned vehicle: politely honk, then OVERTAKE!
      if (closestLeadBlocked && closestLeadAhead < 14.5 && !waitingLegally) {
        this.aiBlockedTime += dt;
        if (this.aiBlockedTime > 0.85 && this.aiHornCooldown <= 0) {
          this.aiHornCooldown = 7.5 + Math.random() * 5.5;
          onHonk?.(this);
        }
        // Only overtake on straight road segments (away from intersections) when left lane is safe!
        if (this.aiBlockedTime > 1.25 && leftLaneClear && nextInterAhead > 16) {
          this.aiOvertakeTimer = 3.8;
          desiredLaneOffset = -3.6;
          this.aiBlockedTime = 0;
          hardStop = false;
          desiredSpd = Math.max(desiredSpd, 10.5);
          if (closestLeadAhead < 4.5) {
            // Too bumper-to-bumper to turn cleanly: back up briefly to make room!
            this.aiRecoverTimer = 0.45;
          }
        }
      } else if (!closestLeadBlocked) {
        waitingLegally = true;
        this.aiBlockedTime = Math.max(0, this.aiBlockedTime - dt * 1.5);
      }
    } else {
      this.aiBlockedTime = Math.max(0, this.aiBlockedTime - dt * 2);
    }

    // 7. Polite Pedestrian & On-Foot Player Awareness (brake smoothly before crossing pedestrians!)
    const pdx = playerX - this.x;
    const pdz = playerZ - this.z;
    const pAhead = pdx * fwd.x + pdz * fwd.z;
    const pLat = pdx * rightX + pdz * rightZ;
    if (pAhead > 0.6 && pAhead < 14.5 && Math.abs(pLat) < 2.2) {
      waitingLegally = true;
      if (pAhead < 7.2) {
        desiredSpd = 0;
        hardStop = true;
        if (this.aiHornCooldown <= 0 && this.speed < 2.5) {
          this.aiHornCooldown = 6.5 + Math.random() * 4;
          onHonk?.(this);
        }
      } else {
        desiredSpd = Math.min(desiredSpd, ((pAhead - 7.2) / 7.3) * 8.5);
      }
    }

    if (pedestrians && !hardStop && this.aiPanicTimer <= 0) {
      for (let i = 0; i < pedestrians.length; i++) {
        const ped = pedestrians[i];
        if (!ped.alive) continue;
        const dx = ped.x - this.x;
        const dz = ped.z - this.z;
        if (dx * dx + dz * dz > 15 * 15) continue;
        const ahead = dx * fwd.x + dz * fwd.z;
        if (ahead < 0.8 || ahead > 13.0) continue;
        const lat = dx * rightX + dz * rightZ;
        if (Math.abs(lat) < 2.15) {
          waitingLegally = true;
          if (ahead < 6.0) {
            desiredSpd = 0;
            hardStop = true;
            break;
          } else {
            desiredSpd = Math.min(desiredSpd, ((ahead - 6.0) / 7.0) * 7.5);
          }
        }
      }
    }

    // 8. Smooth Lane Offset Interpolation & Target Steering Point
    this.aiLaneOffset = THREE.MathUtils.lerp(this.aiLaneOffset, desiredLaneOffset, Math.min(1, dt * 3.8));
    const effectiveLane = LANE_OFFSET + this.aiLaneOffset;
    const lookAhead =
      Math.abs(remainingOvertakeShift) > 1.2
        ? 7.2
        : THREE.MathUtils.clamp(9 + Math.abs(this.speed) * 0.55, 9, 17);

    let targetX = this.x;
    let targetZ = this.z;
    if (this.aiAxis === 'x') {
      targetX = this.x + this.aiDir * lookAhead;
      targetZ = roadCoord + (this.aiDir > 0 ? effectiveLane : -effectiveLane);
    } else {
      targetZ = this.z + this.aiDir * lookAhead;
      targetX = roadCoord + (this.aiDir > 0 ? -effectiveLane : effectiveLane);
    }

    const desiredYaw = Math.atan2(targetX - this.x, targetZ - this.z);
    const diff = normalizeAngle(desiredYaw - this.yaw);
    const steer = THREE.MathUtils.clamp(diff * 2.1, -1, 1);

    // 9. Proportional Smooth Throttle & Braking (no jerky binary slamming!)
    const speedErr = desiredSpd - this.speed;
    let throttle = 0;
    if (hardStop) {
      throttle = this.speed > 1.2 ? -0.75 : 0;
    } else if (speedErr > 0.35) {
      throttle = THREE.MathUtils.clamp(speedErr * 0.14, 0.14, this.aiPanicTimer > 0 ? 0.92 : 0.62);
    } else if (speedErr < -1.2) {
      throttle = THREE.MathUtils.clamp(speedErr * 0.12, -0.65, -0.08);
    }

    // Detect unintended physical wedging (stuck against wall/car when trying to drive)
    if (!waitingLegally && !hardStop && desiredSpd > 4.0 && Math.abs(this.speed) < 0.9) {
      this.aiStuckTimer += dt;
      if (this.aiStuckTimer > 1.65) {
        this.aiRecoverTimer = 0.92;
      }
    } else {
      this.aiStuckTimer = Math.max(0, this.aiStuckTimer - dt * 2.0);
    }

    const braking = hardStop || speedErr < -2.2;
    this.driveWithControls(dt, throttle, steer, braking, false, world, particles);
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
    let navX = targetX;
    let navZ = targetZ;
    const bridgeWp = world.getBridgeRouteWaypoint(this.x, this.z, targetX, targetZ);
    if (bridgeWp) {
      navX = bridgeWp.x;
      navZ = bridgeWp.z;
    }
    const dx = navX - this.x;
    const dz = navZ - this.z;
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
    if (!bridgeWp && dist < 7.5) throttle = -0.3;

    this.driveWithControls(dt, throttle, steer, Math.abs(diff) > 1.2 && this.speed > 14, false, world, particles);
  }

  /**
   * Coast Guard / Police Interceptor Boat AI:
   * - Pursues suspects across open ocean, coves & tiny islands
   * - Continuously scans ahead to avoid beaching onto piers, islands or shorelines
   * - Orbits smoothly at 22..32m when suspect is on a nearby pier/beach so onboard officers can fire!
   */
  private updatePoliceBoatAI(
    dt: number,
    goalX: number,
    goalZ: number,
    goalVx: number,
    goalVz: number,
    isPursuit: boolean,
    world: CityWorld,
    particles: ParticleSystem,
    speedCap: number
  ): void {
    let destX = goalX;
    let destZ = goalZ;
    const directDist = Math.hypot(goalX - this.x, goalZ - this.z);
    const targetInWater = world.isInWater(goalX, goalZ);

    if (isPursuit && targetInWater) {
      const leadT = Math.min(0.6, directDist / Math.max(18, speedCap * 1.3));
      destX += goalVx * leadT;
      destZ += goalVz * leadT;
      // Flank slightly so multiple police boats fan out around the suspect
      if (directDist > 16 && this.policeFlankSide !== 0) {
        const nx = -(goalZ - this.z) / Math.max(1, directDist);
        const nz = (goalX - this.x) / Math.max(1, directDist);
        destX += nx * this.policeFlankSide * 8.5;
        destZ += nz * this.policeFlankSide * 8.5;
      }
    } else if (!targetInWater && directDist < 42) {
      // Orbit smoothly in open water off the shoreline/pier where the suspect stands
      const ang = Math.atan2(this.z - goalZ, this.x - goalX) + (this.policeFlankSide || 1) * 0.65;
      destX = goalX + Math.cos(ang) * 28;
      destZ = goalZ + Math.sin(ang) * 28;
    }

    let desiredYaw = Math.atan2(destX - this.x, destZ - this.z);

    // Multi-ray shoreline/pier avoidance with hull clearance margin so bow never clips piers!
    const rayClearInWater = (yaw: number): boolean => {
      const fx = Math.sin(yaw);
      const fz = Math.cos(yaw);
      const rx = Math.cos(yaw);
      const rz = -Math.sin(yaw);
      return (
        world.isDeepWater(this.x + fx * 7, this.z + fz * 7) &&
        world.isDeepWater(this.x + fx * 15, this.z + fz * 15) &&
        world.isInWater(this.x + fx * 25, this.z + fz * 25) &&
        world.isInWater(this.x + fx * 11 + rx * 3.2, this.z + fz * 11 + rz * 3.2) &&
        world.isInWater(this.x + fx * 11 - rx * 3.2, this.z + fz * 11 - rz * 3.2)
      );
    };

    if (!rayClearInWater(desiredYaw)) {
      const offsets = [0.45, -0.45, 0.9, -0.9, 1.4, -1.4, 2.0, -2.0, 2.6, -2.6];
      for (const off of offsets) {
        const cand = desiredYaw + off;
        if (rayClearInWater(cand)) {
          desiredYaw = cand;
          break;
        }
      }
    }

    // Unstick if somehow pinched against a pier pilings
    if (Math.abs(this.speed) < 1.5 && directDist > 16) {
      this.aiStuckTimer += dt;
    } else {
      this.aiStuckTimer = Math.max(0, this.aiStuckTimer - dt * 2.5);
    }
    if (this.aiStuckTimer > 1.1) {
      this.driveWithControls(dt, -0.85, this.aiUnstickSign * 0.95, false, false, world, particles);
      if (this.aiStuckTimer > 1.9) {
        this.aiStuckTimer = 0;
        this.aiUnstickSign = this.aiUnstickSign === 1 ? -1 : 1;
      }
      return;
    }

    const diff = normalizeAngle(desiredYaw - this.yaw);
    const steer = THREE.MathUtils.clamp(diff * 2.3, -1, 1);
    const effCap = isPursuit ? Math.max(24, speedCap) : 16;
    let throttle = isPursuit ? 0.92 : 0.58;
    if (Math.abs(diff) > 1.25) throttle = 0.35;
    if (this.speed > effCap) throttle = 0.14;
    if (targetInWater && directDist < 13) throttle = 0.15;

    this.driveWithControls(dt, throttle, steer, false, false, world, particles);
  }

  /**
   * Smart Tactical Police / SWAT Vehicle AI:
   * - Full mega-map bridge routing across all 6 inter-island bridges & bay-bypass corners
   * - Dedicated Coast Guard boat pursuit AI when operating a police_boat on water
   * - Proactive shoreline water-avoidance lookahead (never slams repeatedly into beaches/water)
   * - Road-grid aware navigation around buildings when LOS is blocked
   * - Predictive velocity-lead intercept & lateral flank/PIT offset during active chase
   * - Full-map search-grid sweeping around Last Known Position (LKP) during 'searching' phase
   * - Safe dry-land crew disembark signal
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

    // Coast Guard / Police Interceptor Boat AI on water!
    if (this.spec.isAquatic) {
      this.updatePoliceBoatAI(dt, goalX, goalZ, goalVx, goalVz, isPursuit, world, particles, speedCap);
      return { wantsDisembark: false };
    }

    // If all crew disembarked, park cruiser cleanly with flashing lights
    if (this.policeCrewCount <= 0) {
      this.driveWithControls(dt, 0, 0, true, false, world, particles);
      return { wantsDisembark: false };
    }

    // Determine effective destination (Pursuit with velocity lead & flank vs full-map Search patrol)
    let destX = goalX;
    let destZ = goalZ;
    const directDist = Math.hypot(goalX - this.x, goalZ - this.z);
    const goalInWater = world.isInWater(goalX, goalZ);

    if (isPursuit) {
      this.policeSearchTarget = null;
      const targetSpd = Math.hypot(goalVx, goalVz);
      if (targetSpd > 5.5 && directDist > 16 && !goalInWater) {
        const leadT = Math.min(0.65, directDist / Math.max(18, speedCap * 1.4));
        const leadX = destX + goalVx * leadT;
        const leadZ = destZ + goalVz * leadT;
        if (world.isOnSolidLand(leadX, leadZ)) {
          destX = leadX;
          destZ = leadZ;
        }
      }
    } else {
      // SEARCH MODE: sweep valid dry roads anywhere across the full mega-map around LKP!
      if (!this.policeSearchTarget || Math.hypot(this.policeSearchTarget.x - this.x, this.policeSearchTarget.z - this.z) < 14) {
        const pt = world.findSafeRoadSpawnNear(goalX, goalZ, 18, 72, true);
        if (pt) {
          this.policeSearchTarget = { x: pt.x, z: pt.z };
        } else {
          this.policeSearchTarget = { x: goalX, z: goalZ };
        }
      }
      destX = this.policeSearchTarget.x;
      destZ = this.policeSearchTarget.z;
    }

    // 1. Inter-island bridge & cove-bypass navigation (lets police cross ALL 6 bridges smoothly!)
    const bridgeWp = world.getBridgeRouteWaypoint(this.x, this.z, destX, destZ);
    const onBridge = Boolean(bridgeWp?.onBridge);
    if (bridgeWp) {
      destX = bridgeWp.x;
      destZ = bridgeWp.z;
    } else if (isPursuit && directDist > 14 && directDist < 52 && this.policeFlankSide !== 0 && !goalInWater) {
      // Gentle pursuit spacing only on open dry land (never push cars off bridge edges!)
      const nx = -(goalZ - this.z) / Math.max(1, directDist);
      const nz = (goalX - this.x) / Math.max(1, directDist);
      const fx = destX + nx * this.policeFlankSide * 3.4;
      const fz = destZ + nz * this.policeFlankSide * 3.4;
      if (world.isOnSolidLand(fx, fz)) {
        destX = fx;
        destZ = fz;
      }
    }

    // 2. Downtown 8x8 road-grid obstacle avoidance (strictly scoped to Downtown so outer districts/islands never pull back to center!)
    const inDowntown =
      Math.abs(this.x) < 252 &&
      Math.abs(this.z) < 252 &&
      Math.abs(destX) < 252 &&
      Math.abs(destZ) < 252;
    const hasStraightClear = world.hasLineOfSight(this.x, 1.2, this.z, destX, 1.2, destZ);
    if (inDowntown && !bridgeWp && !hasStraightClear && Math.hypot(destX - this.x, destZ - this.z) > 16) {
      let nearestRx: number = ROAD_COORDS[0];
      let nearestRz: number = ROAD_COORDS[0];
      for (const rc of ROAD_COORDS) {
        if (Math.abs(rc - this.x) < Math.abs(nearestRx - this.x)) nearestRx = rc;
        if (Math.abs(rc - this.z) < Math.abs(nearestRz - this.z)) nearestRz = rc;
      }
      const distToXRoad = Math.abs(this.x - nearestRx);
      const distToZRoad = Math.abs(this.z - nearestRz);
      if (distToXRoad < distToZRoad) {
        let targetRz: number = ROAD_COORDS[0];
        for (const rc of ROAD_COORDS) {
          if (Math.abs(rc - destZ) < Math.abs(targetRz - destZ)) targetRz = rc;
        }
        if (Math.abs(this.z - targetRz) > 11) {
          destX = nearestRx;
          destZ = targetRz;
        }
      } else {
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
    // Never disembark mid-bridge or right on a narrow water edge!
    const dryAroundCar =
      !onBridge &&
      world.isOnSolidLand(this.x + 2.8, this.z) &&
      world.isOnSolidLand(this.x - 2.8, this.z) &&
      world.isOnSolidLand(this.x, this.z + 2.8) &&
      world.isOnSolidLand(this.x, this.z - 2.8);
    const targetSpdNow = Math.hypot(goalVx, goalVz);
    const arrivedAtShoreWatchingWater =
      goalInWater && dryAroundCar && Math.hypot(destX - this.x, destZ - this.z) < 12 && directDist < 55;
    const shouldStopAndDeploy =
      isPursuit &&
      dryAroundCar &&
      this.policeDisembarkCooldown <= 0 &&
      (arrivedAtShoreWatchingWater ||
        (!bridgeWp &&
          ((playerOnFoot && directDist < 17) || (!playerOnFoot && targetSpdNow < 2.8 && directDist < 13.5))));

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

    // Park calmly at the shoreline if player is far out in ocean & we've reached our dry shore watch point
    if (goalInWater && dist < 8) {
      this.driveWithControls(dt, 0, 0, true, false, world, particles);
      return { wantsDisembark: false };
    }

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

    let desiredYaw = Math.atan2(dx, dz);

    // 3. Proactive shoreline water-avoidance lookahead (keeps cruisers on dry ground & curves cleanly around coves!)
    if (!onBridge) {
      const dryAhead = (yaw: number): boolean => {
        const fx = Math.sin(yaw);
        const fz = Math.cos(yaw);
        return (
          world.isOnSolidLand(this.x + fx * 7.5, this.z + fz * 7.5) &&
          world.isOnSolidLand(this.x + fx * 15.0, this.z + fz * 15.0)
        );
      };
      if (!dryAhead(desiredYaw)) {
        const steerAngles = [0.42, -0.42, 0.85, -0.85, 1.35, -1.35, 1.9, -1.9, 2.5, -2.5];
        for (const off of steerAngles) {
          if (dryAhead(desiredYaw + off)) {
            desiredYaw += off;
            break;
          }
        }
      }
    }

    const diff = normalizeAngle(desiredYaw - this.yaw);
    const steer = THREE.MathUtils.clamp(diff * 2.5, -1, 1);

    const effCap = onBridge ? Math.min(speedCap, 22) : isPursuit ? speedCap : Math.min(18, speedCap * 0.65);
    let throttle = isPursuit ? 0.94 : 0.62;
    if (Math.abs(diff) > 1.25) throttle = 0.32;
    if (this.speed > effCap) throttle = 0.12;
    if (!bridgeWp && isPursuit && directDist < 8.0 && playerOnFoot) throttle = -0.35;

    this.driveWithControls(
      dt,
      throttle,
      steer,
      !onBridge && Math.abs(diff) > 1.15 && this.speed > 13,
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

  public headlightState: 'off' | 'low' | 'high' = 'off';
  public lastHeadlightStrength = 0;
  private isBrakingNow = false;
  private lastHeadlightVisualKey = '';

  public setHeadlights(
    nightFactor: number,
    opts?: { forcedMode?: 'auto' | 'off' | 'low' | 'high'; fogBoost?: number; isPlayerCar?: boolean }
  ): void {
    const forced = opts?.forcedMode ?? 'auto';
    const fogBoost = opts?.fogBoost ?? 0;

    if (this.destroyed) {
      this.headlightState = 'off';
      this.lastHeadlightStrength = 0;
      if (this.lastHeadlightVisualKey !== 'destroyed') {
        this.lastHeadlightVisualKey = 'destroyed';
        applyVehicleHeadlightVisuals(this.rig, 0, { grounded: false, braking: false, tailActive: false });
        if (this.rig.underglow) this.rig.underglow.visible = false;
      }
      return;
    }

    let mode: 'off' | 'low' | 'high';
    if (forced !== 'auto') {
      mode = forced;
    } else {
      // Automatically switch on headlights at dusk/night or in rain/storm/fog (parked cars stay off unless occupied/player)
      const shouldAutoOn = nightFactor > 0.22 || fogBoost > 0.25;
      const isParkedUnoccupied = this.role === 'parked' && !opts?.isPlayerCar && Math.abs(this.speed) < 0.35;
      mode = shouldAutoOn && !isParkedUnoccupied ? 'low' : 'off';
    }

    this.headlightState = mode;
    const isOn = mode !== 'off';
    const highBeam = mode === 'high';

    // Visible both at night (full atmospheric intensity) and when manually toggled on in daylight
    const nightWeight = Math.max(0.32, Math.min(1, nightFactor * 1.15 + fogBoost * 0.45));
    const strength = isOn ? (forced !== 'auto' ? Math.max(0.55, nightWeight) : nightWeight) : 0;
    this.lastHeadlightStrength = strength;

    const grounded = this.y < 2.2;
    const visKey = `${mode}|${Math.round(strength * 20)}|${Math.round(fogBoost * 10)}|${grounded ? 1 : 0}|${this.isBrakingNow ? 1 : 0}`;
    if (visKey === this.lastHeadlightVisualKey) return;
    this.lastHeadlightVisualKey = visKey;

    applyVehicleHeadlightVisuals(this.rig, strength, {
      highBeam,
      fogBoost,
      grounded,
      braking: this.isBrakingNow,
      tailActive: isOn,
    });

    if (this.rig.underglow) {
      this.rig.underglow.visible = isOn && grounded;
      const uMat = this.rig.underglow.material as THREE.MeshBasicMaterial;
      uMat.opacity = Math.min(0.75, 0.25 + strength * 0.48);
    }
  }

  public setNightFactor(nightFactor: number): void {
    this.setHeadlights(nightFactor);
  }

  public syncTransform(dt: number, braking: boolean, particles?: ParticleSystem): void {
    this.rig.root.position.set(this.x, this.y, this.z);
    this.rig.root.rotation.set(this.terrainPitch, this.yaw, this.terrainRoll);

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
    const targetPitch = this.waterlogged
      ? 0.22
      : this.airTime > 0.05
      ? THREE.MathUtils.clamp(-this.vy * 0.025, -0.35, 0.28)
      : THREE.MathUtils.clamp(-accelEst * 0.0032, -0.075, 0.085);
    const targetRoll = this.spec.isMoto
      ? THREE.MathUtils.clamp(
          -this.steerAngle * Math.min(1, Math.abs(this.speed) / 14) * 0.44,
          -0.42,
          0.42
        )
      : THREE.MathUtils.clamp(
          this.steerAngle * Math.min(1, Math.abs(this.speed) / 18) * (this.isDrifting ? 0.22 : 0.13),
          -0.14,
          0.14
        );
    this.bodyPitch = THREE.MathUtils.lerp(this.bodyPitch, targetPitch, Math.min(1, dt * 9));
    this.bodyRoll = THREE.MathUtils.lerp(this.bodyRoll, targetRoll, Math.min(1, dt * 9));
    this.rig.bodyGroup.rotation.x = this.bodyPitch;
    this.rig.bodyGroup.rotation.z = this.bodyRoll;

    // Visible 3D NPC Biker on motorcycles whenever driven by an NPC (auto-hidden when parked, hijacked, or player-ridden!)
    if (this.rig.motoRider) {
      const showNpcRider = this.hasNpcDriver && !this.destroyed && !this.waterlogged;
      this.rig.motoRider.root.visible = showNpcRider;
      if (showNpcRider) {
        const steerNorm = THREE.MathUtils.clamp(this.steerAngle / 0.55, -1, 1);
        this.rig.motoRider.animate(dt, 0, false, 0, 'bike_ride', steerNorm);
      }
    }

    // Spin wheels & steer front wheels
    this.wheelSpin += this.speed * dt * 2.4;
    for (const w of this.rig.wheels) {
      w.rotation.x = this.wheelSpin;
    }
    for (const fw of this.rig.frontWheels) {
      fw.rotation.y = this.steerAngle;
    }

    // Brake lights intensity + red asphalt reflection boost
    this.isBrakingNow = braking && !this.destroyed;
    for (const bl of this.rig.brakeLights) {
      bl.emissiveIntensity = braking ? 2.8 : this.headlightState !== 'off' ? 1.05 : 0.45;
    }
    if (this.rig.headlightRig && !this.destroyed) {
      const hr = this.rig.headlightRig;
      const tailOn = this.headlightState !== 'off' || braking;
      hr.tailGround.visible = tailOn && this.y < 2.2;
      if (hr.tailGround.visible) {
        hr.tailGroundMat.opacity = Math.min(
          0.44,
          (this.headlightState !== 'off' ? this.lastHeadlightStrength * 0.16 : 0) + (braking ? 0.25 : 0)
        );
      }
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
