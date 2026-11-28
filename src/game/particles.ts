import * as THREE from 'three';

interface Particle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scaleSpeed: number;
  gravity: number;
  startScale: number;
}

interface Tracer {
  line: THREE.Line;
  life: number;
  maxLife: number;
}

interface FlashLight {
  light: THREE.PointLight;
  life: number;
  maxLife: number;
  maxIntensity: number;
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
  private particles: Particle[] = [];
  private tracers: Tracer[] = [];
  private flashes: FlashLight[] = [];
  private beacons: WorldBeacon[] = [];

  private sphereGeo = new THREE.SphereGeometry(0.35, 7, 7);
  private boxGeo = new THREE.BoxGeometry(0.24, 0.24, 0.24);

  constructor(scene: THREE.Scene) {
    this.scene = scene;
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
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.95,
      });
      const mesh = new THREE.Mesh(i % 2 === 0 ? this.sphereGeo : this.boxGeo, mat);
      mesh.position.set(x, y, z);
      const s = scale * (0.6 + Math.random() * 0.7);
      mesh.scale.setScalar(s);
      this.scene.add(mesh);

      const theta = Math.random() * Math.PI * 2;
      const elev = Math.random() * Math.PI * 0.65 - 0.1;
      const spd = speed * (0.4 + Math.random() * 0.8);
      this.particles.push({
        mesh,
        vx: Math.cos(theta) * Math.cos(elev) * spd,
        vy: Math.sin(elev) * spd + 1.5,
        vz: Math.sin(theta) * Math.cos(elev) * spd,
        life: life * (0.7 + Math.random() * 0.6),
        maxLife: life,
        scaleSpeed: -0.4,
        gravity,
        startScale: s,
      });
    }
  }

  public spawnSmoke(x: number, y: number, z: number, color = 0x333842, scale = 0.9, life = 0.8): void {
    if (this.particles.length > 260) return;
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.55,
    });
    const mesh = new THREE.Mesh(this.sphereGeo, mat);
    mesh.position.set(x + (Math.random() - 0.5) * 0.5, y, z + (Math.random() - 0.5) * 0.5);
    mesh.scale.setScalar(scale);
    this.scene.add(mesh);

    this.particles.push({
      mesh,
      vx: (Math.random() - 0.5) * 1.4,
      vy: 2.2 + Math.random() * 1.8,
      vz: (Math.random() - 0.5) * 1.4,
      life,
      maxLife: life,
      scaleSpeed: 1.6,
      gravity: -0.6,
      startScale: scale,
    });
  }

  public spawnExplosion(x: number, y: number, z: number, scale = 1.0): void {
    // Core fireball
    this.spawnBurst(x, y + 0.6, z, 0xffdd55, 14, 7 * scale, 1.8 * scale, 2, 0.55);
    this.spawnBurst(x, y + 0.8, z, 0xff5511, 18, 11 * scale, 1.5 * scale, 5, 0.72);
    // Debris & dark smoke
    this.spawnBurst(x, y + 0.5, z, 0x222228, 16, 13 * scale, 1.4 * scale, 11, 1.15);
    this.spawnBurst(x, y + 1.0, z, 0xffaa22, 12, 17 * scale, 0.6 * scale, 15, 0.9);

    // Dynamic flash point light
    const light = new THREE.PointLight(0xff7722, 18 * scale, 38 * scale);
    light.position.set(x, y + 2.5, z);
    this.scene.add(light);
    this.flashes.push({ light, life: 0.48, maxLife: 0.48, maxIntensity: 18 * scale });
  }

  public spawnBulletTracer(from: THREE.Vector3, to: THREE.Vector3, color = 0xffe484): void {
    const geo = new THREE.BufferGeometry().setFromPoints([from.clone(), to.clone()]);
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9 });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.tracers.push({ line, life: 0.08, maxLife: 0.08 });
  }

  public spawnMuzzleFlash(pos: THREE.Vector3): void {
    this.spawnBurst(pos.x, pos.y, pos.z, 0xffee88, 3, 2.5, 0.45, 0, 0.08);
  }

  public createBeacon(): WorldBeacon {
    const group = new THREE.Group();
    const ringGeo = new THREE.RingGeometry(1.7, 2.35, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.16;

    const beamGeo = new THREE.CylinderGeometry(1.1, 1.6, 55, 16, 1, true);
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
    // Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.vy -= p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(0.08, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      const ratio = p.life / p.maxLife;
      const scale = Math.max(0.05, p.startScale + (1 - ratio) * p.scaleSpeed);
      p.mesh.scale.setScalar(scale);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = Math.min(0.95, ratio * 1.1);
    }

    // Tracers
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.scene.remove(t.line);
        t.line.geometry.dispose();
        (t.line.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
      } else {
        (t.line.material as THREE.LineBasicMaterial).opacity = t.life / t.maxLife;
      }
    }

    // Dynamic lights
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      f.life -= dt;
      if (f.life <= 0) {
        this.scene.remove(f.light);
        this.flashes.splice(i, 1);
      } else {
        f.light.intensity = f.maxIntensity * (f.life / f.maxLife);
      }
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
