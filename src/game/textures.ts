import * as THREE from 'three';

export type FacadeStyle =
  | 'glass'
  | 'glassGold'
  | 'neon'
  | 'deco'
  | 'mediterranean'
  | 'brick'
  | 'modern'
  | 'industrial';

export interface FacadeTexturePair {
  map: THREE.CanvasTexture;
  emissive: THREE.CanvasTexture;
}

export interface TextureLibrary {
  roadNS: THREE.CanvasTexture;
  roadEW: THREE.CanvasTexture;
  intersection: THREE.CanvasTexture;
  sidewalk: THREE.CanvasTexture;
  grass: THREE.CanvasTexture;
  sand: THREE.CanvasTexture;
  concrete: THREE.CanvasTexture;
  helipad: THREE.CanvasTexture;
  roofTile: THREE.CanvasTexture;
  surfaceBump: THREE.CanvasTexture;
  lampHalo: THREE.CanvasTexture;
  billboards: THREE.CanvasTexture[];
  facades: Record<FacadeStyle, FacadeTexturePair>;
  storefront: FacadeTexturePair;
  createSignTexture: (text: string, subtext: string, bg: string, fg: string, border: string) => THREE.CanvasTexture;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function configureTex(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  return tex;
}

function addGrain(ctx: CanvasRenderingContext2D, w: number, h: number, count: number, alpha = 0.055): void {
  let seed = w * 31 + h * 17 + count;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < count; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const v = rnd() > 0.5 ? 255 : 0;
    const sz = rnd() > 0.7 ? 3 : 2;
    ctx.fillStyle = `rgba(${v},${v},${v},${alpha})`;
    ctx.fillRect(x, y, sz, sz);
  }
}

function createRoadTexture(horizontal: boolean): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#242831';
  ctx.fillRect(0, 0, 512, 512);
  addGrain(ctx, 512, 512, 5000, 0.048);

  if (horizontal) {
    // Curb shadows + realistic tire wear tracks in both lanes
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, 0, 512, 14);
    ctx.fillRect(0, 498, 512, 14);
    ctx.fillStyle = 'rgba(12,14,18,0.24)';
    ctx.fillRect(0, 74, 512, 34);
    ctx.fillRect(0, 152, 512, 34);
    ctx.fillRect(0, 326, 512, 34);
    ctx.fillRect(0, 404, 512, 34);

    // Crisp white edge lines
    ctx.fillStyle = 'rgba(240, 245, 255, 0.82)';
    ctx.fillRect(0, 22, 512, 8);
    ctx.fillRect(0, 482, 512, 8);

    // Double yellow highway centerline
    ctx.fillStyle = '#f5b82e';
    ctx.fillRect(0, 247, 512, 6);
    ctx.fillRect(0, 259, 512, 6);

    // Subtle white lane dashes
    ctx.fillStyle = 'rgba(230,238,250,0.45)';
    for (let x = 20; x < 512; x += 96) {
      ctx.fillRect(x, 132, 46, 5);
      ctx.fillRect(x, 375, 46, 5);
    }
  } else {
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, 0, 14, 512);
    ctx.fillRect(498, 0, 14, 512);
    ctx.fillStyle = 'rgba(12,14,18,0.24)';
    ctx.fillRect(74, 0, 34, 512);
    ctx.fillRect(152, 0, 34, 512);
    ctx.fillRect(326, 0, 34, 512);
    ctx.fillRect(404, 0, 34, 512);

    ctx.fillStyle = 'rgba(240, 245, 255, 0.82)';
    ctx.fillRect(22, 0, 8, 512);
    ctx.fillRect(482, 0, 8, 512);

    ctx.fillStyle = '#f5b82e';
    ctx.fillRect(247, 0, 6, 512);
    ctx.fillRect(259, 0, 6, 512);

    ctx.fillStyle = 'rgba(230,238,250,0.45)';
    for (let y = 20; y < 512; y += 96) {
      ctx.fillRect(132, y, 5, 46);
      ctx.fillRect(375, y, 5, 46);
    }
  }
  return configureTex(c);
}

function createIntersectionTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#222630';
  ctx.fillRect(0, 0, 512, 512);
  addGrain(ctx, 512, 512, 4500, 0.045);

  // Subtle manhole cover in center
  ctx.strokeStyle = 'rgba(70,78,92,0.5)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(256, 256, 22, 0, Math.PI * 2);
  ctx.stroke();

  // Crisp stop bars + zebra crosswalk stripes on all 4 sides
  ctx.fillStyle = 'rgba(242, 246, 255, 0.78)';
  ctx.fillRect(48, 58, 416, 6);
  ctx.fillRect(48, 448, 416, 6);
  ctx.fillRect(58, 48, 6, 416);
  ctx.fillRect(448, 48, 6, 416);

  ctx.fillStyle = 'rgba(242, 246, 255, 0.68)';
  for (let i = 60; i < 452; i += 36) {
    ctx.fillRect(i, 10, 18, 40);
    ctx.fillRect(i, 462, 18, 40);
    ctx.fillRect(10, i, 40, 18);
    ctx.fillRect(462, i, 40, 18);
  }
  return configureTex(c);
}

function createSidewalkTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#7c8594';
  ctx.fillRect(0, 0, 512, 512);

  // Varied architectural stone paving slabs
  let seed = 9182;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let y = 0; y < 512; y += 64) {
    for (let x = 0; x < 512; x += 64) {
      const tone = 114 + Math.floor(rnd() * 22);
      ctx.fillStyle = `rgb(${tone}, ${tone + 5}, ${tone + 14})`;
      ctx.fillRect(x + 2, y + 2, 60, 60);
    }
  }
  ctx.strokeStyle = 'rgba(35,40,52,0.42)';
  ctx.lineWidth = 3;
  for (let i = 0; i <= 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }
  addGrain(ctx, 512, 512, 3200, 0.04);
  return configureTex(c, 4, 4);
}

function createGrassTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#2d6a3e';
  ctx.fillRect(0, 0, 512, 512);

  // Seamless organic meadow patches (wrapped across all 9 tile neighbors -> zero tile seams or flicker)
  let seed = 41827;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 42; i++) {
    const cx = rnd() * 512;
    const cy = rnd() * 512;
    const r = 34 + rnd() * 68;
    const lighter = rnd() > 0.45;
    const col = lighter ? 'rgba(72, 142, 78, 0.16)' : 'rgba(22, 62, 34, 0.18)';
    for (let ox = -512; ox <= 512; ox += 512) {
      for (let oy = -512; oy <= 512; oy += 512) {
        const px = cx + ox;
        const py = cy + oy;
        if (px + r < 0 || px - r > 512 || py + r < 0 || py - r > 512) continue;
        const g = ctx.createRadialGradient(px, py, 2, px, py, r);
        g.addColorStop(0, col);
        g.addColorStop(1, 'rgba(45, 106, 62, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Soft anti-aliased grass tufts (low aliasing -> crisp at grazing angles without shimmering)
  for (let i = 0; i < 2400; i++) {
    const gx = rnd() * 512;
    const gy = rnd() * 512;
    const w = 3 + rnd() * 4;
    const h = 4 + rnd() * 6;
    ctx.fillStyle = rnd() > 0.48 ? 'rgba(84, 158, 88, 0.18)' : 'rgba(20, 58, 30, 0.20)';
    ctx.fillRect(gx, gy, w, h);
  }
  return configureTex(c, 1, 1);
}

function createSandTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#ebd098';
  ctx.fillRect(0, 0, 512, 512);
  // Soft wind-blown beach ripples
  for (let y = 0; y < 512; y += 22) {
    ctx.fillStyle = 'rgba(255,248,224,0.18)';
    ctx.fillRect(0, y, 512, 6);
    ctx.fillStyle = 'rgba(185,148,86,0.12)';
    ctx.fillRect(0, y + 7, 512, 4);
  }
  addGrain(ctx, 512, 512, 5500, 0.045);
  return configureTex(c, 8, 12);
}

function createConcreteTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#58606d';
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = 'rgba(22,26,34,0.34)';
  ctx.lineWidth = 3;
  for (let i = 0; i <= 512; i += 128) {
    ctx.strokeRect(0, i, 512, 128);
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
  }
  addGrain(ctx, 512, 512, 4200, 0.055);
  return configureTex(c, 8, 4);
}

function createRoofTileTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#b4482a';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 24) {
    for (let x = 0; x < 256; x += 28) {
      const ox = (y / 24) % 2 === 0 ? 0 : 14;
      ctx.fillStyle = (x + y) % 56 === 0 ? '#c85838' : '#9f3b20';
      ctx.beginPath();
      ctx.arc(x + ox, y + 12, 14, 0, Math.PI);
      ctx.fill();
      ctx.strokeStyle = 'rgba(50,15,8,0.45)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
  return configureTex(c, 4, 4);
}

function createHelipadTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#2b313c';
  ctx.fillRect(0, 0, 256, 256);
  addGrain(ctx, 256, 256, 1200, 0.04);
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(128, 128, 102, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(82, 68, 22, 120);
  ctx.fillRect(152, 68, 22, 120);
  ctx.fillRect(82, 118, 92, 22);
  return configureTex(c);
}

function createRichFacade(config: {
  wallBase: string;
  wallSecondary?: string;
  frameColor: string;
  darkGlass: string;
  litColors: string[];
  litChance: number;
  cols: number;
  rows: number;
  pattern: 'curtain' | 'brick' | 'deco' | 'mediterranean' | 'modern' | 'neon' | 'industrial';
  accentLine?: string;
  seedOffset: number;
}): FacadeTexturePair {
  const W = 512;
  const H = 1024;
  const [c, ctx] = makeCanvas(W, H);
  const [ec, ectx] = makeCanvas(W, H);

  // Base wall fill
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, config.wallSecondary ?? config.wallBase);
  bgGrad.addColorStop(1, config.wallBase);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, W, H);

  let seed = 1713 + config.seedOffset * 733;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Architectural wall material detail BEFORE windows
  if (config.pattern === 'brick') {
    ctx.strokeStyle = 'rgba(30,18,14,0.34)';
    ctx.lineWidth = 2;
    for (let y = 0; y < H; y += 18) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
      const offset = (y / 18) % 2 === 0 ? 0 : 22;
      for (let x = offset; x < W; x += 44) {
        if (rand() < 0.28) {
          ctx.fillStyle = rand() > 0.5 ? 'rgba(0,0,0,0.09)' : 'rgba(255,200,170,0.06)';
          ctx.fillRect(x, y, 44, 18);
        }
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + 18);
        ctx.stroke();
      }
    }
  } else if (config.pattern === 'curtain') {
    // Diagonal metallic sky reflection band across glass tower
    const sheen = ctx.createLinearGradient(0, 0, W, H * 0.7);
    sheen.addColorStop(0, 'rgba(186,230,253,0.16)');
    sheen.addColorStop(0.4, 'rgba(255,255,255,0.04)');
    sheen.addColorStop(0.6, 'rgba(125,211,252,0.18)');
    sheen.addColorStop(1, 'rgba(15,23,42,0.12)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, W, H);
  } else if (config.pattern === 'deco') {
    // Vertical Art-Deco fluted pilasters
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    for (let x = 0; x < W; x += W / config.cols) {
      ctx.fillRect(x, 0, 12, H);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.1)';
    for (let x = 12; x < W; x += W / config.cols) {
      ctx.fillRect(x, 0, 6, H);
    }
  } else if (config.pattern === 'industrial') {
    // Corrugated ribbed steel vertical grooves
    for (let x = 0; x < W; x += 16) {
      ctx.fillStyle = x % 32 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.12)';
      ctx.fillRect(x, 0, 8, H);
    }
    // Hazard stripes near bottom loading level
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(0, H - 64, W, 24);
    ctx.fillStyle = '#111827';
    for (let x = -32; x < W + 32; x += 36) {
      ctx.beginPath();
      ctx.moveTo(x, H - 64);
      ctx.lineTo(x + 18, H - 64);
      ctx.lineTo(x + 6, H - 40);
      ctx.lineTo(x - 12, H - 40);
      ctx.closePath();
      ctx.fill();
    }
  }

  addGrain(ctx, W, H, 3200, 0.032);

  // Ground-floor architectural storefront / lobby band (bottom 110px)
  const lobbyH = 108;
  ctx.fillStyle = 'rgba(10,14,24,0.55)';
  ctx.fillRect(0, H - lobbyH, W, lobbyH);
  if (config.pattern !== 'industrial') {
    for (let sx = 24; sx < W - 24; sx += 118) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(sx - 4, H - lobbyH + 14, 98, lobbyH - 22);
      const shopGlow = rand() < 0.72;
      const sg = shopGlow ? '#ffe6a7' : '#1e293b';
      ctx.fillStyle = sg;
      ctx.fillRect(sx, H - lobbyH + 18, 90, lobbyH - 30);
      if (shopGlow) {
        ectx.fillStyle = '#ffd98a';
        ectx.fillRect(sx, H - lobbyH + 18, 90, lobbyH - 30);
      }
      // Awning bar over shop window
      ctx.fillStyle = config.accentLine ?? '#38bdf8';
      ctx.fillRect(sx - 6, H - lobbyH + 6, 102, 10);
    }
  }

  // Upper stories windows
  const padX = 20;
  const padTop = 26;
  const usableH = H - lobbyH - padTop - 16;
  const cellW = (W - padX * 2) / config.cols;
  const cellH = usableH / config.rows;

  for (let r = 0; r < config.rows; r++) {
    const rowY = padTop + r * cellH;
    // Horizontal floor slab / spandrel ledge
    if (config.pattern === 'modern') {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, rowY + cellH - 12, W, 12);
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(0, rowY + cellH, W, 5);
    } else if (config.pattern === 'curtain') {
      ctx.fillStyle = config.frameColor;
      ctx.fillRect(0, rowY + cellH - 10, W, 10);
    }

    for (let col = 0; col < config.cols; col++) {
      const wx = padX + col * cellW + (config.pattern === 'curtain' ? 4 : 9);
      const wy = rowY + 8;
      const ww = cellW - (config.pattern === 'curtain' ? 8 : 18);
      const wh = cellH - (config.pattern === 'modern' ? 24 : 20);

      // Stone lintel & sill for brick / mediterranean
      if (config.pattern === 'brick' || config.pattern === 'mediterranean') {
        ctx.fillStyle = 'rgba(235,225,210,0.75)';
        ctx.fillRect(wx - 4, wy - 5, ww + 8, 6);
        ctx.fillRect(wx - 5, wy + wh, ww + 10, 6);
      }

      // Deep recessed window casing + shadow reveal
      ctx.fillStyle = 'rgba(8,12,20,0.45)';
      ctx.fillRect(wx - 5, wy - 4, ww + 10, wh + 8);
      ctx.fillStyle = config.frameColor;
      ctx.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);

      const isLit = rand() < config.litChance;
      if (isLit) {
        const litCol = config.litColors[Math.floor(rand() * config.litColors.length)];
        // Living 3D-perspective room interior inside each lit window!
        const roomBack = ctx.createLinearGradient(wx, wy, wx, wy + wh);
        roomBack.addColorStop(0, '#5a4332');
        roomBack.addColorStop(0.24, litCol);
        roomBack.addColorStop(0.76, '#e8cfa6');
        roomBack.addColorStop(1, '#4a3528');
        ctx.fillStyle = roomBack;
        ctx.fillRect(wx, wy, ww, wh);

        // Perspective ceiling + warm chandelier light pool
        ctx.fillStyle = 'rgba(255,250,235,0.72)';
        ctx.beginPath();
        ctx.ellipse(wx + ww * 0.5, wy + wh * 0.22, ww * 0.34, wh * 0.14, 0, 0, Math.PI * 2);
        ctx.fill();

        // Perspective side walls (depth illusion!)
        ctx.fillStyle = 'rgba(30,22,18,0.22)';
        ctx.beginPath();
        ctx.moveTo(wx, wy);
        ctx.lineTo(wx + ww * 0.16, wy + wh * 0.16);
        ctx.lineTo(wx + ww * 0.16, wy + wh * 0.86);
        ctx.lineTo(wx, wy + wh);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(wx + ww, wy);
        ctx.lineTo(wx + ww * 0.84, wy + wh * 0.16);
        ctx.lineTo(wx + ww * 0.84, wy + wh * 0.86);
        ctx.lineTo(wx + ww, wy + wh);
        ctx.closePath();
        ctx.fill();

        // Emissive glow concentrated inside room interior (leaving curtains/furniture silhouetted!)
        ectx.fillStyle = litCol;
        ectx.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);

        // Room furnishings silhouettes: curtains, bookshelves, floor lamps, TV glow, plants!
        const roomStyle = Math.floor(rand() * 5);
        if (roomStyle === 0 || roomStyle === 1) {
          // Soft draped side curtains
          const curtW = ww * 0.19;
          ctx.fillStyle = 'rgba(35,28,42,0.52)';
          ctx.fillRect(wx, wy, curtW, wh);
          ctx.fillRect(wx + ww - curtW, wy, curtW, wh);
          ectx.fillStyle = 'rgba(0,0,0,0.55)';
          ectx.fillRect(wx, wy, curtW, wh);
          ectx.fillRect(wx + ww - curtW, wy, curtW, wh);
        } else if (roomStyle === 2) {
          // Half-lowered Venetian blinds
          for (let by = wy + 3; by < wy + wh * 0.42; by += 5) {
            ctx.fillStyle = 'rgba(20,25,38,0.42)';
            ctx.fillRect(wx, by, ww, 2.5);
            ectx.fillStyle = 'rgba(0,0,0,0.5)';
            ectx.fillRect(wx, by, ww, 2.5);
          }
        }
        // Furniture silhouettes along lower room floor (sofa / lamp / plant / desk)
        ctx.fillStyle = 'rgba(25,20,28,0.56)';
        ectx.fillStyle = 'rgba(0,0,0,0.6)';
        if (roomStyle % 2 === 0) {
          // Bookshelf or cabinet on left + potted palm/lamp on right
          ctx.fillRect(wx + ww * 0.14, wy + wh * 0.56, ww * 0.24, wh * 0.44);
          ectx.fillRect(wx + ww * 0.14, wy + wh * 0.56, ww * 0.24, wh * 0.44);
          ctx.fillRect(wx + ww * 0.68, wy + wh * 0.66, ww * 0.18, wh * 0.34);
          ectx.fillRect(wx + ww * 0.68, wy + wh * 0.66, ww * 0.18, wh * 0.34);
        } else {
          // Sofa / office desk silhouette + ceiling pendant lamp
          ctx.fillRect(wx + ww * 0.22, wy + wh * 0.72, ww * 0.56, wh * 0.28);
          ectx.fillRect(wx + ww * 0.22, wy + wh * 0.72, ww * 0.56, wh * 0.28);
          ctx.fillRect(wx + ww * 0.48, wy, 2, wh * 0.18);
        }
      } else {
        // Reflective live glass with subtle unlit room interior & sky reflection!
        const dg = ctx.createLinearGradient(wx, wy, wx + ww * 0.4, wy + wh);
        dg.addColorStop(0, '#3a5d82');
        dg.addColorStop(0.38, config.darkGlass);
        dg.addColorStop(0.75, '#132135');
        dg.addColorStop(1, '#0c1422');
        ctx.fillStyle = dg;
        ctx.fillRect(wx, wy, ww, wh);
        // Subtle unlit room ceiling/curtain hint behind glass
        ctx.fillStyle = 'rgba(180,210,240,0.12)';
        ctx.fillRect(wx + ww * 0.18, wy + wh * 0.15, ww * 0.64, wh * 0.12);
      }

      // Crisp diagonal glass specular reflection streak on EVERY window!
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.beginPath();
      ctx.moveTo(wx + ww * 0.12, wy);
      ctx.lineTo(wx + ww * 0.34, wy);
      ctx.lineTo(wx + ww * 0.08, wy + wh * 0.62);
      ctx.lineTo(wx, wy + wh * 0.42);
      ctx.closePath();
      ctx.fill();

      // Window mullions (crossbars) + horizontal sash + wrought-iron balcony railing
      ctx.fillStyle = config.frameColor;
      ctx.fillRect(wx + ww * 0.5 - 1.5, wy, 3, wh);
      ctx.fillRect(wx, wy + wh * 0.52 - 1, ww, 2.2);
      if (config.pattern === 'mediterranean' || config.pattern === 'modern') {
        ctx.fillStyle = 'rgba(15,23,42,0.75)';
        ctx.fillRect(wx - 2, wy + wh * 0.7, ww + 4, 3.5);
        for (let bx = wx; bx <= wx + ww; bx += 10) {
          ctx.fillRect(bx, wy + wh * 0.7, 2, wh * 0.3);
        }
      }
      // Subtle lower sill shadow & highlight
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ctx.fillRect(wx - 3, wy + wh + 1, ww + 6, 3);
    }
  }

  // Optional neon architectural light tubes
  if (config.accentLine && (config.pattern === 'neon' || config.pattern === 'deco')) {
    ctx.fillStyle = config.accentLine;
    ectx.fillStyle = config.accentLine;
    ctx.fillRect(0, 14, W, 10);
    ectx.fillRect(0, 14, W, 10);
    if (config.pattern === 'neon') {
      ctx.fillRect(10, 0, 8, H);
      ctx.fillRect(W - 18, 0, 8, H);
      ectx.fillRect(10, 0, 8, H);
      ectx.fillRect(W - 18, 0, 8, H);
    }
  }

  return {
    map: configureTex(c),
    emissive: configureTex(ec),
  };
}

function createStorefrontTexture(): FacadeTexturePair {
  const W = 512;
  const H = 256;
  const [c, ctx] = makeCanvas(W, H);
  const [ec, ectx] = makeCanvas(W, H);

  // Warm stone & dark bronze storefront surround
  ctx.fillStyle = '#2a3240';
  ctx.fillRect(0, 0, W, H);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, W, H);

  // Base granite kickplate
  ctx.fillStyle = '#1e2530';
  ctx.fillRect(0, H - 36, W, 36);
  ctx.fillStyle = '#475569';
  ctx.fillRect(0, H - 38, W, 4);

  // 3 illuminated architectural shop/lobby bays with visible warm interior!
  const bays = 3;
  const pad = 16;
  const bayW = (W - pad * (bays + 1)) / bays;
  const bayH = H - 62;

  for (let i = 0; i < bays; i++) {
    const bx = pad + i * (bayW + pad);
    const by = 22;

    // Warm glowing interior room behind clear storefront glass
    const g = ctx.createLinearGradient(bx, by, bx, by + bayH);
    g.addColorStop(0, '#fff2c9');
    g.addColorStop(0.35, '#f6d294');
    g.addColorStop(0.75, '#b88655');
    g.addColorStop(1, '#4b3626');
    ctx.fillStyle = g;
    ctx.fillRect(bx, by, bayW, bayH);

    // Subtle emissive warm interior glow (brightest near ceiling lamps!)
    const eg = ectx.createLinearGradient(bx, by, bx, by + bayH);
    eg.addColorStop(0, '#ffdf9e');
    eg.addColorStop(0.55, '#c28f52');
    eg.addColorStop(1, '#3b2814');
    ectx.fillStyle = eg;
    ectx.fillRect(bx, by, bayW, bayH);

    // Hanging pendant lights inside shop/lobby
    for (const lx of [bx + bayW * 0.28, bx + bayW * 0.72]) {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(lx - 1, by, 2, 22);
      ctx.fillStyle = '#fffbeb';
      ctx.beginPath();
      ctx.arc(lx, by + 26, 8, 0, Math.PI * 2);
      ctx.fill();
      ectx.fillStyle = '#ffffff';
      ectx.beginPath();
      ectx.arc(lx, by + 26, 8, 0, Math.PI * 2);
      ectx.fill();
    }

    // Interior furniture: display shelves, counter, potted plant silhouette
    ctx.fillStyle = 'rgba(42,30,24,0.68)';
    ectx.fillStyle = 'rgba(0,0,0,0.65)';
    if (i === 1) {
      // Center bay: double glass entrance doors + welcome reception desk behind
      ctx.fillRect(bx + bayW * 0.22, by + bayH * 0.62, bayW * 0.56, bayH * 0.38);
      ectx.fillRect(bx + bayW * 0.22, by + bayH * 0.62, bayW * 0.56, bayH * 0.38);
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 4;
      ctx.strokeRect(bx + 10, by + 8, bayW * 0.5 - 12, bayH - 12);
      ctx.strokeRect(bx + bayW * 0.5 + 2, by + 8, bayW * 0.5 - 12, bayH - 12);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(bx + bayW * 0.5 - 9, by + bayH * 0.46, 4, 24);
      ctx.fillRect(bx + bayW * 0.5 + 5, by + bayH * 0.46, 4, 24);
    } else {
      // Side display bays: shelves / lounge sofa / boutique racks
      ctx.fillRect(bx + 12, by + bayH * 0.52, bayW * 0.46, bayH * 0.48);
      ectx.fillRect(bx + 12, by + bayH * 0.52, bayW * 0.46, bayH * 0.48);
      ctx.fillRect(bx + bayW * 0.64, by + bayH * 0.66, bayW * 0.28, bayH * 0.34);
      ectx.fillRect(bx + bayW * 0.64, by + bayH * 0.66, bayW * 0.28, bayH * 0.34);
    }

    // Crisp diagonal glass reflection across storefront pane
    ctx.fillStyle = 'rgba(220,242,255,0.22)';
    ctx.beginPath();
    ctx.moveTo(bx + bayW * 0.1, by);
    ctx.lineTo(bx + bayW * 0.36, by);
    ctx.lineTo(bx + bayW * 0.08, by + bayH);
    ctx.lineTo(bx, by + bayH * 0.72);
    ctx.closePath();
    ctx.fill();

    // Aluminum mullion frame
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 5;
    ctx.strokeRect(bx, by, bayW, bayH);
  }

  return {
    map: configureTex(c),
    emissive: configureTex(ec),
  };
}

function createBillboardTexture(
  title: string,
  tagline: string,
  gradA: string,
  gradB: string,
  accent: string
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 256);
  const grad = ctx.createLinearGradient(0, 0, 512, 256);
  grad.addColorStop(0, gradA);
  grad.addColorStop(1, gradB);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Decorative diagonal neon accent bars
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.beginPath();
  ctx.moveTo(350, 0);
  ctx.lineTo(512, 0);
  ctx.lineTo(430, 256);
  ctx.lineTo(270, 256);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = accent;
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 492, 236);

  ctx.shadowColor = accent;
  ctx.shadowBlur = 22;
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 56px "Inter", "Segoe UI", sans-serif';
  ctx.fillText(title, 256, 106);

  ctx.shadowBlur = 0;
  ctx.fillStyle = accent;
  ctx.font = '800 26px "Inter", "Segoe UI", sans-serif';
  ctx.fillText(tagline, 256, 178);

  return configureTex(c);
}

function createSurfaceBumpTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);
  let seed = 4242;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 6500; i++) {
    const x = rnd() * 256;
    const y = rnd() * 256;
    const v = Math.floor(85 + rnd() * 90);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, rnd() > 0.6 ? 3 : 2, rnd() > 0.6 ? 3 : 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  return tex;
}

function createLampHaloTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  grad.addColorStop(0.0, 'rgba(255, 250, 224, 1.0)');
  grad.addColorStop(0.22, 'rgba(255, 214, 140, 0.72)');
  grad.addColorStop(0.55, 'rgba(255, 130, 180, 0.22)');
  grad.addColorStop(1.0, 'rgba(255, 90, 160, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createTextureLibrary(): TextureLibrary {
  const createSignTexture = (
    text: string,
    subtext: string,
    bg: string,
    fg: string,
    border: string
  ): THREE.CanvasTexture => {
    const [c, ctx] = makeCanvas(512, 160);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 160);

    ctx.strokeStyle = border;
    ctx.lineWidth = 10;
    ctx.strokeRect(8, 8, 496, 144);

    ctx.shadowColor = fg;
    ctx.shadowBlur = 18;
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 46px "Inter", "Segoe UI", sans-serif';
    ctx.fillText(text, 256, subtext ? 64 : 82, 468);

    if (subtext) {
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '700 22px "Inter", "Segoe UI", sans-serif';
      ctx.fillText(subtext, 256, 120, 468);
    }
    return configureTex(c);
  };

  return {
    roadNS: createRoadTexture(false),
    roadEW: createRoadTexture(true),
    intersection: createIntersectionTexture(),
    sidewalk: createSidewalkTexture(),
    grass: createGrassTexture(),
    sand: createSandTexture(),
    concrete: createConcreteTexture(),
    helipad: createHelipadTexture(),
    roofTile: createRoofTileTexture(),
    surfaceBump: createSurfaceBumpTexture(),
    lampHalo: createLampHaloTexture(),
    billboards: [
      createBillboardTexture('SOL-BEACH 86', 'ОУШЕН-ВЬЮ • КАЗИНО • ЯХТЫ 24/7', '#0c4a6e', '#db2777', '#fde047'),
      createBillboardTexture('ОСТРОВ ЗВЁЗД', 'ЭЛИТНЫЕ ВИЛЛЫ • МОСТ ОТ ФОРТ-ВЕРЫ', '#1e1b4b', '#be185d', '#38bdf8'),
      createBillboardTexture('КЛУБ «МИРАЖ»', 'НЕОН-ДРАЙВ • VIP ВХОД [E]', '#2e1065', '#831843', '#ff2a6d'),
      createBillboardTexture('ВАЙС-ПОЙНТ', 'МЕГА-МОЛЛ • АВТОКИНОТЕАТР', '#134e4a', '#701a75', '#2dd4bf'),
      createBillboardTexture('КЛУБ «ТРОПИКАНА»', 'МАЛЕНЬКАЯ ГАВАНА • ЖИВАЯ МУЗЫКА', '#7c2d12', '#be123c', '#facc15'),
      createBillboardTexture('VERA STUDIOS', 'КИНОСТУДИЯ • ПАВИЛЬОНЫ 1–3', '#1e1b4b', '#4c1d95', '#f472b6'),
    ],
    facades: {
      glass: createRichFacade({
        wallBase: '#223854',
        wallSecondary: '#3b648f',
        frameColor: '#101a28',
        darkGlass: '#162f4a',
        litColors: ['#fef3c7', '#7dd3fc', '#fde68a', '#f9a8d4'],
        litChance: 0.48,
        cols: 6,
        rows: 11,
        pattern: 'curtain',
        accentLine: '#38bdf8',
        seedOffset: 1,
      }),
      glassGold: createRichFacade({
        wallBase: '#4a3b26',
        wallSecondary: '#7a613b',
        frameColor: '#1f1912',
        darkGlass: '#262018',
        litColors: ['#fef08a', '#fed7aa', '#fffbeb'],
        litChance: 0.52,
        cols: 5,
        rows: 10,
        pattern: 'curtain',
        accentLine: '#fbbf24',
        seedOffset: 2,
      }),
      neon: createRichFacade({
        wallBase: '#21143d',
        wallSecondary: '#3b1c6e',
        frameColor: '#0e091c',
        darkGlass: '#160e2e',
        litColors: ['#ff5ca8', '#22e6ff', '#d946ef', '#fde047'],
        litChance: 0.62,
        cols: 4,
        rows: 8,
        pattern: 'neon',
        accentLine: '#ff2a6d',
        seedOffset: 3,
      }),
      deco: createRichFacade({
        wallBase: '#f4c6bc',
        wallSecondary: '#ffe0d4',
        frameColor: '#334155',
        darkGlass: '#1e3a52',
        litColors: ['#fff4cc', '#ffb4c8', '#a5f3fc'],
        litChance: 0.52,
        cols: 4,
        rows: 7,
        pattern: 'deco',
        accentLine: '#2dd4bf',
        seedOffset: 4,
      }),
      mediterranean: createRichFacade({
        wallBase: '#f2d4a7',
        wallSecondary: '#fce7c5',
        frameColor: '#7c3f23',
        darkGlass: '#29221d',
        litColors: ['#ffe294', '#ffd07b', '#fff5d6'],
        litChance: 0.48,
        cols: 4,
        rows: 6,
        pattern: 'mediterranean',
        accentLine: '#f97316',
        seedOffset: 5,
      }),
      brick: createRichFacade({
        wallBase: '#7c3f32',
        wallSecondary: '#965141',
        frameColor: '#26201e',
        darkGlass: '#1d242e',
        litColors: ['#ffd89b', '#ffe8b8', '#f5c070'],
        litChance: 0.4,
        cols: 4,
        rows: 7,
        pattern: 'brick',
        accentLine: '#b45309',
        seedOffset: 6,
      }),
      modern: createRichFacade({
        wallBase: '#dfe6ee',
        wallSecondary: '#f1f5f9',
        frameColor: '#334155',
        darkGlass: '#1f3347',
        litColors: ['#fff7d6', '#dbeafe', '#fde68a'],
        litChance: 0.5,
        cols: 4,
        rows: 8,
        pattern: 'modern',
        accentLine: '#0ea5e9',
        seedOffset: 7,
      }),
      industrial: createRichFacade({
        wallBase: '#47505c',
        wallSecondary: '#5b6573',
        frameColor: '#1e242c',
        darkGlass: '#151a21',
        litColors: ['#fde68a', '#fca5a5'],
        litChance: 0.28,
        cols: 5,
        rows: 5,
        pattern: 'industrial',
        accentLine: '#f59e0b',
        seedOffset: 8,
      }),
    },
    storefront: createStorefrontTexture(),
    createSignTexture,
  };
}
