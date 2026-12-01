import * as THREE from 'three';

interface PooledParticle {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scaleSpeed: number;
  gravity: number;
  startScale: number;
  startOpacity: number;
}

interface PooledTracer {
  line: THREE.Line;
  posAttr: THREE.BufferAttribute;
  mat: THREE.LineBasicMaterial;
  active: boolean;
  life: number;
  maxLife: number;
}

export interface WorldBeacon {
  group: THREE.Group;
  ring: THREE.Mesh;
  beam: THREE.Mesh;
  active: boolean;
  setPosition: (x: number, z: number, color: number, radius?: number) => void;
  hide: () => void;
}

export class ParticleSystem {
  private scene: THREE.Scene;
  private pool: PooledParticle[] = [];
  private activeCount = 0;
  private maxParticles = 180;
  private tracerPool: PooledTracer[] = [];
  private beacons: WorldBeacon[] = [];

  // Single pre-allocated PointLight kept permanently in scene (intensity=0 when idle)
  // -> eliminates 100% of WebGL shader recompilation freezes on explosions!
  private flashLight: THREE.PointLight;
  private flashLife = 0;
  private flashMaxLife = 0.45;
  private flashMaxIntensity = 0;

  private sphereGeo = new THREE.SphereGeometry(0.35, 6, 6);
  private boxGeo = new THREE.BoxGeometry(0.24, 0.24, 0.24);

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    // Pre-allocate explosion flash light once so Three.js never recompiles shaders mid-game
    this.flashLight = new THREE.PointLight(0xff7722, 0, 38);
    this.flashLight.position.set(0, -100, 0);
    this.scene.add(this.flashLight);

    // Pre-allocate tracer pool (24 lines)
    for (let i = 0; i < 24; i++) {
      const arr = new Float32Array(6);
      const geo = new THREE.BufferGeometry();
      const posAttr = new THREE.BufferAttribute(arr, 3);
      geo.setAttribute('position', posAttr);
      const mat = new THREE.LineBasicMaterial({ color: 0xffe484, transparent: true, opacity: 0.9 });
      const line = new THREE.Line(geo, mat);
      line.visible = false;
      line.frustumCulled = false;
      this.scene.add(line);
      this.tracerPool.push({ line, posAttr, mat, active: false, life: 0, maxLife: 0.08 });
    }
  }

  public setMaxParticles(cap: number): void {
    this.maxParticles = Math.max(40, Math.min(220, cap));
  }

  private acquireParticle(useSphere: boolean): PooledParticle | null {
    // Reuse inactive pooled mesh first
    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i];
      if (!p.active) {
        p.mesh.geometry = useSphere ? this.sphereGeo : this.boxGeo;
        p.mesh.visible = true;
        p.active = true;
        this.activeCount++;
        return p;
      }
    }
    if (this.pool.length >= this.maxParticles) {
      return null;
    }
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(useSphere ? this.sphereGeo : this.boxGeo, mat);
    mesh.frustumCulled = true;
    this.scene.add(mesh);
    const entry: PooledParticle = {
      mesh,
      mat,
      active: true,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 0.5,
      scaleSpeed: 0,
      gravity: 9.8,
      startScale: 1,
      startOpacity: 0.95,
    };
    this.pool.push(entry);
    this.activeCount++;
    return entry;
  }

  public spawnBurst(
    x: number,
    y: number,
    z: number,
    color: number,
    count: number,
    speed: number,
    scale = 1,
    gravity = 9.8,
    life = 0.55
  ): void {
    const budget = this.maxParticles < 100 ? Math.max(2, Math.ceil(count * 0.55)) : count;
    for (let i = 0; i < budget; i++) {
      const p = this.acquireParticle(i % 2 === 0);
      if (!p) break;
      p.mat.color.setHex(color);
      p.mat.opacity = 0.95;
      p.mesh.position.set(x, y, z);
      const s = scale * (0.6 + Math.random() * 0.7);
      p.mesh.scale.setScalar(s);

      const theta = Math.random() * Math.PI * 2;
      const elev = Math.random() * Math.PI * 0.65 - 0.1;
      const spd = speed * (0.4 + Math.random() * 0.8);
      p.vx = Math.cos(theta) * Math.cos(elev) * spd;
      p.vy = Math.sin(elev) * spd + 1.5;
      p.vz = Math.sin(theta) * Math.cos(elev) * spd;
      p.life = life * (0.7 + Math.random() * 0.6);
      p.maxLife = life;
      p.scaleSpeed = -0.4;
      p.gravity = gravity;
      p.startScale = s;
      p.startOpacity = 0.95;
    }
  }

  public spawnSmoke(x: number, y: number, z: number, color = 0x333842, scale = 0.9, life = 0.8): void {
    if (this.activeCount >= this.maxParticles * 0.85) return;
    const p = this.acquireParticle(true);
    if (!p) return;
    p.mat.color.setHex(color);
    p.mat.opacity = 0.55;
    p.mesh.position.set(x + (Math.random() - 0.5) * 0.5, y, z + (Math.random() - 0.5) * 0.5);
    p.mesh.scale.setScalar(scale);

    p.vx = (Math.random() - 0.5) * 1.4;
    p.vy = 2.2 + Math.random() * 1.8;
    p.vz = (Math.random() - 0.5) * 1.4;
    p.life = life;
    p.maxLife = life;
    p.scaleSpeed = 1.6;
    p.gravity = -0.6;
    p.startScale = scale;
    p.startOpacity = 0.55;
  }

  public spawnExplosion(x: number, y: number, z: number, scale = 1.0): void {
    this.spawnBurst(x, y + 0.6, z, 0xffdd55, 10, 7 * scale, 1.8 * scale, 2, 0.52);
    this.spawnBurst(x, y + 0.8, z, 0xff5511, 12, 11 * scale, 1.5 * scale, 5, 0.68);
    this.spawnBurst(x, y + 0.5, z, 0x222228, 10, 13 * scale, 1.4 * scale, 11, 1.05);
    this.spawnBurst(x, y + 1.0, z, 0xffaa22, 8, 17 * scale, 0.6 * scale, 15, 0.85);

    this.flashLight.position.set(x, y + 2.5, z);
    this.flashLight.distance = 38 * scale;
    this.flashMaxIntensity = 18 * scale;
    this.flashMaxLife = 0.45;
    this.flashLife = 0.45;
    this.flashLight.intensity = this.flashMaxIntensity;
  }

  public spawnBulletTracer(from: THREE.Vector3, to: THREE.Vector3, color = 0xffe484): void {
    let slot = this.tracerPool.find((t) => !t.active);
    if (!slot) slot = this.tracerPool[0];
    const arr = slot.posAttr.array as Float32Array;
    arr[0] = from.x;
    arr[1] = from.y;
    arr[2] = from.z;
    arr[3] = to.x;
    arr[4] = to.y;
    arr[5] = to.z;
    slot.posAttr.needsUpdate = true;
    slot.mat.color.setHex(color);
    slot.mat.opacity = 0.9;
    slot.life = 0.08;
    slot.maxLife = 0.08;
    slot.active = true;
    slot.line.visible = true;
  }

  public spawnMuzzleFlash(pos: THREE.Vector3): void {
    this.spawnBurst(pos.x, pos.y, pos.z, 0xffee88, 3, 2.5, 0.45, 0, 0.08);
  }

  public createBeacon(): WorldBeacon {
    const group = new THREE.Group();
    const ringGeo = new THREE.RingGeometry(1.7, 2.35, 24);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.16;

    const beamGeo = new THREE.CylinderGeometry(1.1, 1.6, 55, 12, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.2,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.y = 27.5;

    group.add(ring, beam);
    group.visible = false;
    this.scene.add(group);

    const beacon: WorldBeacon = {
      group,
      ring,
      beam,
      active: false,
      setPosition(x: number, z: number, color: number, radius = 2.4) {
        group.position.set(x, 0, z);
        const s = radius / 2.2;
        ring.scale.set(s, s, s);
        beam.scale.set(s * 0.75, 1, s * 0.75);
        (ring.material as THREE.MeshBasicMaterial).color.setHex(color);
        (beam.material as THREE.MeshBasicMaterial).color.setHex(color);
        group.visible = true;
        beacon.active = true;
      },
      hide() {
        group.visible = false;
        beacon.active = false;
      },
    };
    this.beacons.push(beacon);
    return beacon;
  }

  public update(dt: number, elapsed: number): void {
    // Pooled particles (zero GC, zero scene.add/remove!)
    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.mesh.visible = false;
        this.activeCount = Math.max(0, this.activeCount - 1);
        continue;
      }
      p.vy -= p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(0.08, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      const ratio = p.life / p.maxLife;
      const scale = Math.max(0.05, p.startScale + (1 - ratio) * p.scaleSpeed);
      p.mesh.scale.setScalar(scale);
      p.mat.opacity = Math.min(p.startOpacity, ratio * 1.1);
    }

    // Pooled tracers
    for (let i = 0; i < this.tracerPool.length; i++) {
      const t = this.tracerPool[i];
      if (!t.active) continue;
      t.life -= dt;
      if (t.life <= 0) {
        t.active = false;
        t.line.visible = false;
      } else {
        t.mat.opacity = t.life / t.maxLife;
      }
    }

    // Pre-allocated flash light decay
    if (this.flashLife > 0) {
      this.flashLife = Math.max(0, this.flashLife - dt);
      this.flashLight.intensity = this.flashMaxIntensity * (this.flashLife / this.flashMaxLife);
    }

    // Beacons animation
    for (const b of this.beacons) {
      if (!b.active) continue;
      const pulse = 1 + Math.sin(elapsed * 4.5) * 0.14;
      b.ring.rotation.z = elapsed * 1.4;
      b.beam.rotation.y = elapsed * 0.8;
      (b.beam.material as THREE.MeshBasicMaterial).opacity = 0.14 + Math.sin(elapsed * 3.5) * 0.07;
      b.ring.position.y = 0.18 + (pulse - 1) * 0.35;
    }
  }
}
