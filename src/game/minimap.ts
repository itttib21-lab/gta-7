import { INTERACTIVE_BUILDINGS, LANDMARKS, ROAD_COORDS, ROAD_WIDTH } from './constants';
import { BuildingFootprint, MinimapBlip, MinimapCrimeZone, PoliceVisionCone, WantedPhase } from './types';

export class MinimapRenderer {
  private ctx: CanvasRenderingContext2D;
  private size: number;
  private staticMapCanvas: HTMLCanvasElement | null = null;
  private bakedFootprintCount = -1;
  private readonly mapScale = 0.52;
  private readonly mapWorldHalf = 2420;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    this.size = canvas.width;
  }

  /**
   * Pre-renders the entire static Santa Vera 7x7 mega-map (islands, highways, airport, parks,
   * 250+ building footprints & fixed landmarks) ONCE into an offscreen canvas so every frame
   * draws the full radar background in 1 single `drawImage()` call instead of ~380 Canvas2D calls!
   */
  private ensureStaticMapBaked(footprints: BuildingFootprint[]): void {
    if (this.staticMapCanvas && this.bakedFootprintCount === footprints.length) return;
    if (typeof document === 'undefined') return;

    const scale = this.mapScale;
    const worldHalf = this.mapWorldHalf;
    const dim = Math.ceil(worldHalf * 2 * scale);
    const off = this.staticMapCanvas ?? document.createElement('canvas');
    off.width = dim;
    off.height = dim;
    const ctx = off.getContext('2d');
    if (!ctx) return;

    const toX = (wx: number) => (wx + worldHalf) * scale;
    const toY = (wz: number) => (wz + worldHalf) * scale;

    // Base ocean backdrop
    ctx.fillStyle = '#0a253b';
    ctx.fillRect(0, 0, dim, dim);

    // Outer Archipelago Islands (Desert Village, Crescent Atoll, Emerald Pine, Basalt Spire, Twin Coral, Starlight Cove)
    const drawCircle = (wx: number, wz: number, r: number, color: string) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(toX(wx), toY(wz), r * scale, 0, Math.PI * 2);
      ctx.fill();
    };
    // Desert Village Island (-180, 820)
    drawCircle(-180, 820, 108, '#c89b62');
    drawCircle(-255, 800, 62, '#c89b62');
    drawCircle(-105, 845, 58, '#c89b62');
    // Crescent Atoll (-930, -240)
    drawCircle(-930, -240, 82, '#c9b37e');
    drawCircle(-898, -250, 36, '#0a253b');
    // Emerald Pine Island (80, -920)
    ctx.fillStyle = '#1e5631';
    ctx.beginPath();
    ctx.ellipse(toX(80), toY(-920), 105 * scale, 54 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    // Basalt Spire Island (960, -160)
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.ellipse(toX(960), toY(-160), 64 * scale, 86 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    // Twin Coral Islets (-860, 440)
    drawCircle(-895, 430, 42, '#c9b37e');
    drawCircle(-820, 455, 36, '#c9b37e');
    // Starlight Cove Island (900, 620)
    drawCircle(900, 620, 68, '#c9b37e');
    drawCircle(955, 645, 44, '#1f4232');

    // 3 New Major Districts: North Tech Valley, El Mirador Resort Island, East Harbor Industrial
    ctx.fillStyle = '#1f4232';
    ctx.fillRect(toX(-1050), toY(-980), 370 * scale, 340 * scale);
    ctx.fillStyle = '#c9b37e';
    ctx.fillRect(toX(-1150), toY(680), 370 * scale, 340 * scale);
    ctx.fillStyle = '#475569';
    ctx.fillRect(toX(780), toY(120), 370 * scale, 360 * scale);
    // Grand Factory Complex (780..1150, -420..-120)
    ctx.fillStyle = '#64748b';
    ctx.fillRect(toX(780), toY(-420), 370 * scale, 300 * scale);
    // Huge District: WHY CITY (-1650..-1120, -480..480)
    ctx.fillStyle = '#312e81';
    ctx.fillRect(toX(-1650), toY(-480), 530 * scale, 960 * scale);
    // Small District: Lyudin Dvor (-540..-360, -920..-740)
    ctx.fillStyle = '#2d6a4f';
    ctx.fillRect(toX(-540), toY(-920), 180 * scale, 180 * scale);
    // Paris City (1280..1820, -520..420)
    ctx.fillStyle = '#d4c5a9';
    ctx.fillRect(toX(1280), toY(-520), 540 * scale, 940 * scale);
    // Big City: Moscow City (-550..550, -1750..-1150)
    ctx.fillStyle = '#1e3a8a';
    ctx.fillRect(toX(-550), toY(-1750), 1100 * scale, 600 * scale);
    // British City (1180..1820, 580..1220)
    ctx.fillStyle = '#7f1d1d';
    ctx.fillRect(toX(1180), toY(580), 640 * scale, 640 * scale);
    // Old USA San Andreas District (-1750..-1150, -1350..-750)
    ctx.fillStyle = '#166534';
    ctx.fillRect(toX(-1750), toY(-1350), 600 * scale, 600 * scale);
    // Secret Zombie Bio-Lab (780..1080, -860..-560)
    ctx.fillStyle = '#14532d';
    ctx.fillRect(toX(780), toY(-860), 300 * scale, 300 * scale);

    // Grand Trans-Island Railway Loop (-620..620 x -620..760) & 6 Stations
    ctx.strokeStyle = '#e11d48';
    ctx.lineWidth = Math.max(1.5, 3.0 * scale);
    ctx.strokeRect(toX(-620), toY(-620), 1240 * scale, 1380 * scale);
    for (const [sx, sz] of [
      [-180, 760],
      [620, 380],
      [620, -100],
      [0, -620],
      [-620, 0],
      [-620, 440],
    ]) {
      drawCircle(sx, sz, 9, '#facc15');
    }

    // Expanded Western & Northern Green Landmass (Steel City, Airport, Raceway, Serra-Alta, San Valley & Vera Studios!)
    ctx.fillStyle = '#1c3b2c';
    ctx.fillRect(toX(-675), toY(-645), 1080 * scale, 380 * scale);
    ctx.fillRect(toX(-675), toY(-268), 410 * scale, 615 * scale);

    // Vice Point North Riviera (Northeast expansion: x: 342..668, z: -585..-270) + Northern Beach + Link Bridge to Palma Keys!
    ctx.fillStyle = '#1f4232';
    ctx.fillRect(toX(342), toY(-585), 288 * scale, 315 * scale);
    ctx.fillStyle = '#b59a64';
    ctx.fillRect(toX(624), toY(-582), 46 * scale, 310 * scale);
    ctx.fillStyle = '#384152';
    ctx.fillRect(toX(340), toY(-554), 292 * scale, 18 * scale);
    ctx.fillRect(toX(340), toY(-360), 292 * scale, 16 * scale);
    ctx.fillRect(toX(556), toY(-554), 18 * scale, 310 * scale);

    // Vera InterGlobal Movie Studios Lot (Northwest: x: -668..-438, z: -610..-470)
    ctx.fillStyle = '#2d3442';
    ctx.fillRect(toX(-668), toY(-610), 230 * scale, 140 * scale);
    ctx.fillStyle = '#384152';
    ctx.fillRect(toX(-650), toY(-554), 220 * scale, 18 * scale);
    ctx.fillRect(toX(-583), toY(-554), 16 * scale, 130 * scale);

    // Little Havana Southwest Expansion (x: -668..-355, z: 342..512)
    ctx.fillStyle = '#2b2a34';
    ctx.fillRect(toX(-668), toY(342), 314 * scale, 170 * scale);
    ctx.fillStyle = '#384152';
    ctx.fillRect(toX(-640), toY(407), 300 * scale, 16 * scale);
    ctx.fillRect(toX(-640), toY(481), 270 * scale, 14 * scale);
    ctx.fillRect(toX(-452), toY(318), 16 * scale, 174 * scale);
    ctx.fillRect(toX(-582), toY(294), 16 * scale, 198 * scale);

    // Starfish Island Luxury Mansion Island (x: 420..668, z: 286..482) + 2 Bridges + South Yacht Pier!
    ctx.fillStyle = '#b59a64';
    ctx.fillRect(toX(420), toY(286), 248 * scale, 196 * scale);
    ctx.fillStyle = '#224a36';
    ctx.fillRect(toX(432), toY(298), 224 * scale, 172 * scale);
    ctx.fillStyle = '#475569';
    ctx.fillRect(toX(262), toY(406), 168 * scale, 18 * scale);
    ctx.fillRect(toX(603), toY(76), 18 * scale, 218 * scale);
    ctx.fillStyle = '#384152';
    ctx.fillRect(toX(426), toY(407), 212 * scale, 16 * scale);
    ctx.fillRect(toX(604), toY(289), 16 * scale, 162 * scale);
    ctx.fillRect(toX(466), toY(305), 148 * scale, 14 * scale);
    ctx.fillRect(toX(457), toY(309), 14 * scale, 114 * scale);
    ctx.fillStyle = '#855836';
    ctx.fillRect(toX(538), toY(478), 12 * scale, 36 * scale);

    // Steel City Industrial Concrete & Boulevard (West of Airport, x: -662..-488)
    ctx.fillStyle = '#2b323d';
    ctx.fillRect(toX(-664), toY(-258), 176 * scale, 560 * scale);
    ctx.fillStyle = '#384152';
    ctx.fillRect(toX(-574), toY(-254), 18 * scale, 555 * scale);
    for (const cz of [-175, 165, 248]) {
      ctx.fillRect(toX(-595), toY(cz - 8), 165 * scale, 16 * scale);
    }

    // San Valley Suburban Highway-66 & 3 Mountain Passes (Far North, z = -545)
    ctx.fillStyle = '#384152';
    ctx.fillRect(toX(-438), toY(-554), 785 * scale, 18 * scale);
    for (const px of [-245, 35, 245]) {
      ctx.fillRect(toX(px - 8), toY(-545), 16 * scale, 245 * scale);
    }

    // Mount Santa Vera mountain silhouette + 94m Highway-66 San Valley Tunnel Pass indicator
    ctx.fillStyle = 'rgba(38, 65, 72, 0.78)';
    ctx.beginPath();
    ctx.arc(toX(-25), toY(-476), 52 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#263244';
    ctx.fillRect(toX(-72), toY(-556), 94 * scale, 22 * scale);
    ctx.fillStyle = '#475569';
    ctx.fillRect(toX(-72), toY(-553), 94 * scale, 16 * scale);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(toX(-72), toY(-555), 94 * scale, 20 * scale);
    ctx.setLineDash([]);

    // Airport SVX Concrete Apron & Runway
    ctx.fillStyle = '#2b3342';
    ctx.fillRect(toX(-476), toY(-257), 204 * scale, 430 * scale);
    ctx.fillStyle = '#111827';
    ctx.fillRect(toX(-440), toY(-228), 32 * scale, 376 * scale);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(toX(-424), toY(-218));
    ctx.lineTo(toX(-424), toY(138));
    ctx.stroke();
    ctx.setLineDash([]);

    // Vera-Ring GP Asphalt Raceway Circuit
    ctx.fillStyle = '#384152';
    ctx.fillRect(toX(-455), toY(191), 162 * scale, 22 * scale);
    ctx.fillRect(toX(-455), toY(303), 162 * scale, 22 * scale);
    ctx.fillRect(toX(-455), toY(191), 22 * scale, 134 * scale);
    ctx.fillRect(toX(-315), toY(191), 22 * scale, 134 * scale);

    // Northern Scenic Ring Highway + Feeders + Observatory Road
    ctx.fillStyle = '#384152';
    ctx.fillRect(toX(-429), toY(-314), 690 * scale, 18 * scale);
    for (const fx of [-424, -245, -105, 35, 175]) {
      ctx.fillRect(toX(fx - 8), toY(-306), 16 * scale, 64 * scale);
    }
    ctx.fillRect(toX(-103), toY(-395), 16 * scale, 86 * scale);
    for (const az of [-105, -35, 35, 105, 245]) {
      ctx.fillRect(toX(-290), toY(az - 8), 44 * scale, 16 * scale);
    }

    // Main 7x7 urban landmass (-268..268)
    ctx.fillStyle = '#1b2230';
    ctx.fillRect(toX(-268), toY(-268), 536 * scale, 536 * scale);

    // Golden Sol-Beach east (272..346, -268..156)
    ctx.fillStyle = '#b59a64';
    ctx.fillRect(toX(272), toY(-268), 74 * scale, 424 * scale);

    // Cable-Stayed Golden Suspension Bridge -> Palma Keys Resort Island!
    ctx.fillStyle = '#b59a64';
    ctx.fillRect(toX(462), toY(-254), 212 * scale, 336 * scale);
    ctx.fillStyle = '#224a36';
    ctx.fillRect(toX(475), toY(-235), 182 * scale, 298 * scale);
    ctx.fillStyle = '#475569';
    ctx.fillRect(toX(252), toY(-150), 223 * scale, 20 * scale);
    ctx.fillStyle = '#384152';
    for (const rx of [505, 632]) {
      ctx.fillRect(toX(rx - 8), toY(-223), 16 * scale, 256 * scale);
    }
    for (const rz of [-215, -140, 25]) {
      ctx.fillRect(toX(497), toY(rz - 8), 142 * scale, 16 * scale);
    }

    // Expanded Port San Lazaro docks south (-260..276, 254..332) + Fort Vera Naval Peninsula!
    ctx.fillStyle = '#2d3544';
    ctx.fillRect(toX(-260), toY(254), 536 * scale, 78 * scale);
    ctx.fillRect(toX(-350), toY(372), 620 * scale, 114 * scale);
    ctx.fillStyle = '#384152';
    ctx.fillRect(toX(-150), toY(326), 20 * scale, 52 * scale);
    ctx.fillRect(toX(110), toY(326), 20 * scale, 52 * scale);
    ctx.fillRect(toX(-330), toY(406), 580 * scale, 18 * scale);

    // Grand Sunset Pier & Bayside Marina Piers
    ctx.fillStyle = '#855836';
    ctx.fillRect(toX(271), toY(-6.5), 135 * scale, 13 * scale);
    ctx.fillRect(toX(373), toY(-23.5), 22 * scale, 18 * scale);
    ctx.fillRect(toX(342), toY(104.5), 44 * scale, 7 * scale);
    ctx.fillRect(toX(271), toY(188), 72 * scale, 18 * scale);
    ctx.fillRect(toX(305), toY(216), 64 * scale, 8 * scale);

    // Canyon Speedway Oval Track
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = Math.max(2, 16 * scale);
    ctx.beginPath();
    ctx.arc(toX(LANDMARKS.canyonSpeedway.x), toY(LANDMARKS.canyonSpeedway.z), 57 * scale, 0, Math.PI * 2);
    ctx.stroke();

    // Vista Heights Panoramic Boulevard & Lookout
    ctx.fillStyle = '#384152';
    ctx.fillRect(toX(105), toY(-352), 240 * scale, 14 * scale);
    ctx.fillStyle = '#7e22ce';
    ctx.beginPath();
    ctx.arc(toX(LANDMARKS.vistaLookout.x), toY(LANDMARKS.vistaLookout.z), 16 * scale, 0, Math.PI * 2);
    ctx.fill();

    // Neon-Chinatown crimson plaza accent
    ctx.fillStyle = 'rgba(244, 63, 94, 0.22)';
    ctx.fillRect(toX(-245), toY(-245), 115 * scale, 115 * scale);

    // Lighthouse Island & Smuggler's Island
    ctx.fillStyle = '#c4a972';
    ctx.beginPath();
    ctx.arc(toX(LANDMARKS.lighthouseIsland.x), toY(LANDMARKS.lighthouseIsland.z), 22 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(toX(LANDMARKS.smugglersIsland.x), toY(LANDMARKS.smugglersIsland.z), 30 * scale, 0, Math.PI * 2);
    ctx.fill();

    // 8x8 Avenues
    ctx.fillStyle = '#384152';
    const roadSpan = (ROAD_COORDS[ROAD_COORDS.length - 1] - ROAD_COORDS[0] + ROAD_WIDTH) * scale;
    const rMin = ROAD_COORDS[0] - ROAD_WIDTH * 0.5;
    for (const r of ROAD_COORDS) {
      ctx.fillRect(toX(r - ROAD_WIDTH * 0.5), toY(rMin), ROAD_WIDTH * scale, roadSpan);
      ctx.fillRect(toX(rMin), toY(r - ROAD_WIDTH * 0.5), roadSpan, ROAD_WIDTH * scale);
    }

    // Central Park & North Park greenery
    ctx.fillStyle = '#245838';
    ctx.fillRect(toX(-25), toY(-25), 50 * scale, 50 * scale);
    ctx.fillRect(toX(-25), toY(-235), 50 * scale, 50 * scale);

    // Building footprints
    for (const b of footprints) {
      ctx.fillStyle = b.color;
      ctx.fillRect(toX(b.x - b.w * 0.5), toY(b.z - b.d * 0.5), b.w * scale, b.d * scale);
    }

    // Pay 'n' Spray fixed cyan landmark
    const pnsX = toX(LANDMARKS.payNSpray.x);
    const pnsY = toY(LANDMARKS.payNSpray.z);
    ctx.fillStyle = '#06b6d4';
    ctx.beginPath();
    ctx.arc(pnsX, pnsY, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Interactive Buildings & Shops Markers on Radar
    for (const ib of INTERACTIVE_BUILDINGS) {
      const ix = toX(ib.x);
      const iy = toY(ib.z);
      ctx.fillStyle = ib.color;
      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(ix, iy, 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    this.staticMapCanvas = off;
    this.bakedFootprintCount = footprints.length;
  }

  public render(
    playerX: number,
    playerZ: number,
    cameraYaw: number,
    playerYaw: number,
    footprints: BuildingFootprint[],
    blips: MinimapBlip[],
    primaryTarget: { x: number; z: number; color: string } | null,
    elapsed: number,
    wantedLevel: number,
    wantedPhase: WantedPhase = 'none',
    _visionCones: PoliceVisionCone[] = [],
    lastKnownPos: { x: number; z: number } | null = null,
    crimeZones: MinimapCrimeZone[] = []
  ): void {
    this.ensureStaticMapBaked(footprints);

    const ctx = this.ctx;
    const s = this.size;
    const half = s / 2;
    const scale = this.mapScale;

    ctx.save();
    ctx.clearRect(0, 0, s, s);

    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(0, 0, s, s, 14);
    } else {
      ctx.rect(0, 0, s, s);
    }
    ctx.clip();

    // Base ocean backdrop
    ctx.fillStyle = '#0a253b';
    ctx.fillRect(0, 0, s, s);

    ctx.save();
    ctx.translate(half, half);
    ctx.rotate(cameraYaw - Math.PI);

    const toX = (wx: number) => (wx - playerX) * scale;
    const toY = (wz: number) => (wz - playerZ) * scale;

    // 1 single GPU-accelerated blit of the entire pre-baked static Santa Vera map!
    if (this.staticMapCanvas) {
      ctx.drawImage(
        this.staticMapCanvas,
        toX(-this.mapWorldHalf),
        toY(-this.mapWorldHalf)
      );
    }

    // GPS route dashed line to primary target
    if (primaryTarget) {
      ctx.save();
      ctx.strokeStyle = primaryTarget.color;
      ctx.lineWidth = 2.4;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(toX(primaryTarget.x), toY(primaryTarget.z));
      ctx.stroke();
      ctx.restore();
    }

    // Police radar & patrol vision cones are intentionally HIDDEN on the minimap —
    // players must rely on sight (flashing lightbars/searchlight) & sound (sirens/radio)!
    // Instead, render persistent Crime Zones & severity-scaled Wanted Cordon perimeters!
    if (crimeZones.length > 0) {
      for (const cz of crimeZones) {
        const cx = toX(cz.x);
        const cy = toY(cz.z);
        const r = Math.max(12, cz.radius * scale);
        if (Math.hypot(cx, cy) > half + r + 24) continue;
        ctx.save();
        if (cz.isActiveCordon) {
          const pulse = 0.14 + Math.abs(Math.sin(elapsed * 3.2)) * 0.08;
          ctx.fillStyle = cz.severity >= 6 ? `rgba(220, 38, 38, ${pulse.toFixed(2)})` : `rgba(239, 68, 68, ${pulse.toFixed(2)})`;
          ctx.strokeStyle = cz.severity >= 3 ? 'rgba(248, 113, 113, 0.92)' : 'rgba(250, 204, 21, 0.85)';
          ctx.lineWidth = cz.severity >= 3 ? 2.2 : 1.6;
          ctx.setLineDash([7, 4]);
        } else {
          ctx.fillStyle = 'rgba(249, 115, 22, 0.17)';
          ctx.strokeStyle = 'rgba(251, 146, 60, 0.78)';
          ctx.lineWidth = 1.5;
          ctx.setLineDash([4, 3]);
        }
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
        // Crime zone center badge
        if (Math.hypot(cx, cy) < half - 8) {
          ctx.fillStyle = cz.isActiveCordon ? '#ef4444' : '#f97316';
          ctx.beginPath();
          ctx.arc(cx, cy, 6.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#090d16';
          ctx.font = 'bold 9px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('!', cx, cy + 0.5);
        }
        ctx.restore();
      }
    }

    // Last Known Position (LKP) marker during 'searching' phase (no police positions revealed!)
    if (wantedLevel > 0 && wantedPhase === 'searching' && lastKnownPos) {
      const lx = toX(lastKnownPos.x);
      const ly = toY(lastKnownPos.z);
      const cordonRadius =
        wantedLevel >= 6 ? 480 : wantedLevel >= 5 ? 300 : wantedLevel >= 4 ? 220 : wantedLevel >= 3 ? 165 : wantedLevel === 2 ? 105 : 68;
      const pulseR = (cordonRadius + Math.sin(elapsed * 3.5) * 4) * scale;
      ctx.save();
      ctx.strokeStyle = wantedLevel >= 3 ? 'rgba(248, 113, 113, 0.85)' : 'rgba(250, 204, 21, 0.85)';
      ctx.fillStyle = wantedLevel >= 3 ? 'rgba(239, 68, 68, 0.11)' : 'rgba(250, 204, 21, 0.10)';
      ctx.lineWidth = wantedLevel >= 3 ? 2.1 : 1.7;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(lx, ly, pulseR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      if (Math.hypot(lx, ly) < half - 8) {
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(lx, ly, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#090d16';
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('?', lx, ly + 0.5);
      }
      ctx.restore();
    }

    // Dynamic blips (Police radar blips are NEVER rendered!)
    for (const blip of blips) {
      if (blip.isPolice) continue;
      const bx = toX(blip.x);
      const by = toY(blip.z);
      const dist = Math.hypot(bx, by);
      const maxR = half - 12;

      let drawX = bx;
      let drawY = by;
      let clamped = false;
      if (dist > maxR && (blip.shape === 'diamond' || blip.shape === 'star' || blip.pulse)) {
        drawX = (bx / dist) * maxR;
        drawY = (by / dist) * maxR;
        clamped = true;
      } else if (dist > maxR + 8) {
        continue;
      }

      ctx.fillStyle = blip.color;
      ctx.strokeStyle = '#0b101b';
      ctx.lineWidth = 1.5;

      const rad = blip.size * (blip.pulse ? 1 + Math.sin(elapsed * 6) * 0.18 : 1);

      if (blip.shape === 'diamond' || clamped) {
        ctx.beginPath();
        ctx.moveTo(drawX, drawY - rad - 1);
        ctx.lineTo(drawX + rad + 1, drawY);
        ctx.lineTo(drawX, drawY + rad + 1);
        ctx.lineTo(drawX - rad - 1, drawY);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (blip.shape === 'square') {
        ctx.fillRect(drawX - rad, drawY - rad, rad * 2, rad * 2);
        ctx.strokeRect(drawX - rad, drawY - rad, rad * 2, rad * 2);
      } else {
        ctx.beginPath();
        ctx.arc(drawX, drawY, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    ctx.restore();

    if (wantedLevel > 0) {
      if (wantedLevel >= 6) {
        // 6★ State-wide lockdown pulse across entire minimap!
        const pulse = 0.22 + Math.abs(Math.sin(elapsed * 7)) * 0.18;
        ctx.fillStyle = `rgba(220, 38, 38, ${pulse.toFixed(2)})`;
        ctx.fillRect(0, 0, s, s);
      }
      if (wantedPhase === 'searching') {
        const pulse = 0.45 + Math.abs(Math.sin(elapsed * 4.5)) * 0.45;
        ctx.strokeStyle = `rgba(250, 204, 21, ${pulse.toFixed(2)})`;
      } else {
        const flashRed = Math.sin(elapsed * 12) > 0;
        ctx.strokeStyle = flashRed ? 'rgba(239, 68, 68, 0.9)' : 'rgba(59, 130, 246, 0.9)';
      }
      ctx.lineWidth = wantedLevel >= 6 ? 7 : 6;
      ctx.strokeRect(3, 3, s - 6, s - 6);
    }

    // Player chevron
    ctx.save();
    ctx.translate(half, half);
    ctx.rotate(cameraYaw - playerYaw);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#090d16';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(6, 7);
    ctx.lineTo(0, 3.5);
    ctx.lineTo(-6, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Rotating North ("N" = -Z) indicator
    const nx = half - Math.sin(cameraYaw) * (half - 12);
    const ny = half + Math.cos(cameraYaw) * (half - 12);
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(nx, ny, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 10px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', nx, ny + 0.5);

    ctx.restore();
  }
}
