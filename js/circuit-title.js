/*!
 * <circuit-title>: a page title whose letters are filled with circuit-board line art.
 * Resting a pointer or finger on the words feeds power into the wires: on dark letters it
 * spreads as a glow (trunks first, then branches, arcing across hidden joins) and cools back
 * down when the pointer leaves; on light letters the wires change color instead.
 *
 * No dependencies. Works in current Chrome, Edge, Firefox and Safari.
 *
 *   <script type="module" src="circuit-title.js"></script>
 *   <h1><circuit-title tile="circuit-tile.svg">Wired up</circuit-title></h1>
 *
 * The element takes its font and color from CSS, its line breaks and alignment from where the
 * browser lays out its text, and four custom properties:
 * --circuit-glow, --circuit-color, --circuit-line and --circuit-line-opacity. Its attributes
 * and their defaults are in _options() near the end of this file.
 *
 * Copyright (c) 2026 Marlene Wanberg. Released under the MIT License; see LICENSE.
 */

/* ------------------------------------------------------------------------------------------
   Tile: the SVG is drawn with canvas commands (never as an <img>), so the canvas stays
   readable in every browser. Ink (any non-white stroke or fill) becomes line; white fills
   become paper that hides whatever is under it. One TileSource is shared by every title
   that uses the same tile URL.
   ------------------------------------------------------------------------------------------ */
const XL = 'http://www.w3.org/1999/xlink';
const ST0 = { fill: '#000', stroke: 'none', sw: '1', cap: 'butt', join: 'miter' };
let DRAWMIN = 0; /* when set, only strokes at least this wide are drawn (used to find chip outlines) */

const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; };
const ink = v => { if (!v || v === 'none') return null; v = v.toLowerCase(); return (v === '#fff' || v === '#ffffff' || v === 'white') ? '#000' : '#fff'; };
const href = u => (u.getAttribute('href') || u.getAttributeNS(XL, 'href') || '').slice(1);

function applyTransform(c, s) {
  for (const m of s.matchAll(/(\w+)\(([^)]*)\)/g)) {
    const a = m[2].split(/[\s,]+/).filter(Boolean).map(Number);
    if (m[1] === 'translate') c.translate(a[0], a[1] || 0);
    else if (m[1] === 'rotate') { if (a.length === 3) { c.translate(a[1], a[2]); c.rotate(a[0] * Math.PI / 180); c.translate(-a[1], -a[2]); } else c.rotate(a[0] * Math.PI / 180); }
    else if (m[1] === 'scale') c.scale(a[0], a.length > 1 ? a[1] : a[0]);
    else if (m[1] === 'matrix') c.transform(a[0], a[1], a[2], a[3], a[4], a[5]);
  }
}
function shape(el, t) {
  const g = k => el.getAttribute(k), n = k => +g(k) || 0, p = new Path2D();
  if (t === 'rect') {
    const x = n('x'), y = n('y'), w = n('width'), h = n('height'), r = Math.min(n('rx') || n('ry'), w / 2, h / 2);
    if (!(w > 0 && h > 0)) return null;
    p.moveTo(x + r, y); p.arcTo(x + w, y, x + w, y + h, r); p.arcTo(x + w, y + h, x, y + h, r); p.arcTo(x, y + h, x, y, r); p.arcTo(x, y, x + w, y, r); p.closePath(); return p;
  }
  if (t === 'circle') { p.arc(n('cx'), n('cy'), n('r'), 0, Math.PI * 2); return p; }
  if (t === 'ellipse') { p.ellipse(n('cx'), n('cy'), n('rx'), n('ry'), 0, 0, Math.PI * 2); return p; }
  if (t === 'line') { p.moveTo(n('x1'), n('y1')); p.lineTo(n('x2'), n('y2')); return p; }
  if (t === 'path') return new Path2D(g('d') || '');
  if (t === 'polyline' || t === 'polygon') {
    const a = (g('points') || '').trim().split(/[\s,]+/).map(Number);
    for (let i = 0; i + 1 < a.length; i += 2) { if (i) p.lineTo(a[i], a[i + 1]); else p.moveTo(a[i], a[i + 1]); }
    if (t === 'polygon') p.closePath(); return p;
  }
  return null;
}

class TileSource {
  constructor(text, layers) {
    const svg = new DOMParser().parseFromString(text.trim(), 'image/svg+xml').documentElement;
    if (!svg || svg.localName !== 'svg') throw new Error('the tile is not a valid SVG');
    this.svg = svg; this.byId = {}; this.cache = new Map(); this.layers = layers;
    for (const e of svg.querySelectorAll('[id]')) this.byId[e.id] = e;
    const vb = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
    this.size = vb.length === 4 && vb[2] > 0 ? vb[2] : (parseFloat(svg.getAttribute('width')) || 1200);
    /* the pattern is laid out as copies (<use>) of layer groups; without them the whole SVG is one layer */
    this.uses = [...svg.children].filter(u => u.localName === 'use' && this.byId[href(u)]);
    /* pad centers, folded into one tile: power can jump from these to a nearby wire */
    this.pads = [];
    const seen = new Set(), P = this.size, padLayer = this.byId[layers.pads];
    if (padLayer) for (const c of padLayer.querySelectorAll('circle')) {
      const r = +c.getAttribute('r'); if (r < 3 * P / 1200) continue;
      const x = ((+c.getAttribute('cx')) % P + P) % P, y = ((+c.getAttribute('cy')) % P + P) % P, key = Math.round(x) + ',' + Math.round(y);
      if (!seen.has(key)) { seen.add(key); this.pads.push([x, y, r]); }
    }
  }
  draw(c, el, st) {
    const t = el.localName; if (t === 'defs' || t === 'metadata' || t === 'title' || t === 'desc' || t === 'style') return;
    const g = k => el.getAttribute(k);
    st = { fill: g('fill') ?? st.fill, stroke: g('stroke') ?? st.stroke, sw: g('stroke-width') ?? st.sw, cap: g('stroke-linecap') ?? st.cap, join: g('stroke-linejoin') ?? st.join };
    c.save(); if (g('transform')) applyTransform(c, g('transform'));
    if (t === 'use') { const r = this.byId[href(el)]; c.translate(+g('x') || 0, +g('y') || 0); if (r) this.draw(c, r, st); }
    else if (t === 'g' || t === 'svg' || t === 'symbol') { for (const ch of el.children) this.draw(c, ch, st); }
    else {
      const p = shape(el, t);
      if (p) {
        const f = DRAWMIN ? null : ink(st.fill), s = ink(st.stroke);
        if (DRAWMIN && +st.sw < DRAWMIN) { c.restore(); return; }
        if (f && t !== 'line') { c.fillStyle = f; c.fill(p); }
        if (s && +st.sw > 0) { c.strokeStyle = s; c.lineWidth = +st.sw; c.lineCap = st.cap; c.lineJoin = st.join; c.stroke(p); }
      }
    }
    c.restore();
  }
  /* a px-square bitmap of the tile: white lines on transparent. `only` limits it to some layers;
     `minsw` keeps only strokes at least that wide (in tile units) */
  bitmap(px, only, minsw) {
    px = Math.max(32, Math.min(1600, Math.round(px / 8) * 8));
    const key = px + (only ? ':' + only.join(',') : '') + (minsw ? '>' + minsw : '');
    if (this.cache.has(key)) return this.cache.get(key);
    const P = this.size, s = px / P, bp = P / 8 * s, lp = Math.ceil(P * 1.25 * s);
    const c = mk(px, px), x = c.getContext('2d', { willReadFrequently: true });
    if (this.uses.length) {
      const lc = mk(lp, lp), lx = lc.getContext('2d');
      let cur = '';
      for (const u of this.uses) {
        const h = href(u); if (only && !only.includes(h)) continue;
        if (h !== cur) { cur = h; lx.setTransform(1, 0, 0, 1, 0, 0); lx.clearRect(0, 0, lp, lp); lx.setTransform(s, 0, 0, s, bp, bp); DRAWMIN = minsw || 0; this.draw(lx, this.byId[h], ST0); DRAWMIN = 0; }
        x.drawImage(lc, Math.round((+u.getAttribute('x') || 0) * s - bp), Math.round((+u.getAttribute('y') || 0) * s - bp));
      }
      lc.width = lc.height = 1;
    } else if (!only) {
      x.setTransform(s, 0, 0, s, 0, 0); DRAWMIN = minsw || 0; this.draw(x, this.svg, ST0); DRAWMIN = 0; x.setTransform(1, 0, 0, 1, 0, 0);
    }
    const d = x.getImageData(0, 0, px, px), a = d.data;
    for (let i = 0; i < a.length; i += 4) { const v = a[i] * a[i + 3] / 255; a[i] = a[i + 1] = a[i + 2] = 255; a[i + 3] = v; }
    x.putImageData(d, 0, 0);
    this.cache.set(key, c); return c;
  }
}
const TILES = new Map();
function loadTile(url, layers) {
  const key = url + '|' + JSON.stringify(layers);
  /* a failed load is dropped from the cache, so the next build fetches the tile again */
  if (!TILES.has(key)) TILES.set(key, fetch(url).then(r => { if (!r.ok) throw new Error(`couldn't load the tile (${r.status})`); return r.text(); }).then(t => new TileSource(t, layers)).catch(e => { TILES.delete(key); throw e; }));
  return TILES.get(key);
}

/* ------------------------------------------------------------------------------------------
   Helpers
   ------------------------------------------------------------------------------------------ */
let probe = null;
/* any CSS color to [r, g, b] (null if empty or invalid) */
function cssColor(v) {
  v = (v || '').trim(); if (!v) return null;
  probe = probe || mk(1, 1).getContext('2d', { willReadFrequently: true });
  /* a canvas ignores a color it cannot parse and keeps the one before, so an invalid color shows as two
     different answers after two different starting colors */
  probe.fillStyle = '#fff'; probe.fillStyle = v; const first = probe.fillStyle;
  probe.clearRect(0, 0, 1, 1); probe.fillStyle = '#000'; probe.fillStyle = v; if (probe.fillStyle !== first) return null;
  probe.fillRect(0, 0, 1, 1);
  const d = probe.getImageData(0, 0, 1, 1).data; return d[3] ? [d[0], d[1], d[2]] : null;
}
const lum = c => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
const css = c => `rgb(${c.map(Math.round).join(',')})`;
/* the words under `host` where the browser laid them out: each word's text, the left and top of its box in
   the viewport, and the number of the line it sits on. Reading the layout, not redoing it, keeps the drawn
   letters on the page's own line breaks, alignment and direction */
function laidOutWords(host) {
  const range = document.createRange(), words = [];
  const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  let line = -1, top = -Infinity;
  for (let node; (node = walker.nextNode());) for (const m of node.data.matchAll(/\S+/g)) {
    range.setStart(node, m.index); range.setEnd(node, m.index + m[0].length);
    const r = range.getClientRects()[0]; if (!r) continue;
    if (r.top - top > r.height / 2) { line++; top = r.top; }
    words.push({ text: m[0], left: r.left, top: r.top, line });
  }
  return words;
}
const reduceMQ = matchMedia('(prefers-reduced-motion: reduce)');
const darkMQ = matchMedia('(prefers-color-scheme: dark)');
const num = (v, d) => { const x = parseFloat(v); return Number.isFinite(x) ? x : d; };
const flag = (el, name, d) => { if (!el.hasAttribute(name)) return d; const v = (el.getAttribute(name) || '').trim().toLowerCase(); return !(v === 'off' || v === 'false' || v === '0' || v === 'no'); };

/* ------------------------------------------------------------------------------------------
   Engine: one per title. Each title's state is in this closure, so any number of titles can share a page.
   ------------------------------------------------------------------------------------------ */
function createEngine(host, cv, box) {
  const ctx = cv.getContext('2d');
  let opt = {}, tileSrc = null, pal = { letter: [20, 28, 46], line: [238, 243, 255], add: true, glow: [255, 182, 39], color: [30, 78, 140], lines: .4 };
  let reduce = reduceMQ.matches;
  let LC = [0, 0, 0], LCo = [0, 0, 0], dtK = 1, lastT = 0, forceDraw = true, onScreen = true, tmH = null, coolT0 = 0, coolSc = 0, coolMax = 40, KT = null, TAU = null, SPR = [], PIN = [], TK = null, TL = null, Ls = null, B0 = null, Tb = .73, NDn = null, VR = null, EM = [0, 0, 0], RG = null, anyRG = false, fadeStart = -1, wasHolding = false, fadeSc = -1, fadeMax = 40, SW = .1, nodeMax = 0, B1, B2, B3, Gw, Nd, Ig, D, NODES = [], holding = false, holdUntil = 0, LAY = null, W = 0, H = 0, dpr = 1, cell = 2, cols = 0, rows = 0, C, E, E2, L, n = 0, gcv, gctx, gimg, h1, h2, A, Hc, base, litMask, tm, built = false, maxE = 0, idle = false, buildId = 0;
  let intro = null, nextSpark = 0, Src = null, V = null, V2 = null, Tm = null, Tm2 = null, Fr = null, Fr2 = null, JS = null, JT = null, nJ = 0, feedT = 0, sc = 0, acc = 0, glOn = false, now = 0, raf = 0, alive = true, fontOk = true;
  const TH = .25; /* below this share of its heat, a wire is too cool to glow */
  const LUT = new Uint8Array(768), glints = [], srcList = [], feeders = [], ptr = { on: false, x: 0, y: 0, px: 0, py: 0 };
  const drawTxt = c => {
    c.font = LAY.font; c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillStyle = '#fff';
    if ('letterSpacing' in c) c.letterSpacing = LAY.spacing;
    for (const w of LAY.words) c.fillText(w.text, w.x, w.y);
  };

/* light letters: the --circuit-color for wires and nodes, and a slightly softer tint of it for the offshoots
   (chip interiors and components), so the branches read as quieter than the trunks */
function recolorLight(){forceDraw=true;const c=pal.color,w=pal.letter;
  LC=c;LCo=c.map((v,k)=>Math.round(v+(w[k]-v)*.3))}
/* dark letters' color ramp: faint energy is deep and dark, hot energy is bright and pale */
function recolor(){if(!pal.add){recolorLight();return}
  forceDraw=true;const c=pal.glow,lerp=(a,b,t)=>a+(b-a)*t;
  const lo=c.map(v=>v*.55),mid=c,hi=c.map(v=>lerp(v,255,.7));
  for(let i=0;i<256;i++){const t=i/255;for(let k=0;k<3;k++)LUT[i*3+k]=t<.5?lerp(lo[k],mid[k],t*2):lerp(mid[k],hi[k],(t-.5)*2)}
  /* the color a wire cools toward as it fades: a deeper amber */
  EM=[c[0]*.95,c[1]*.42,c[2]*.18];
  /* node sprites at four temperatures, from hot (0) to ember amber (3) */
  SPR=[];PIN=[];const hN=[LUT[765],LUT[766],LUT[767]];
  for(let lv=0;lv<4;lv++){const f=lv/3,mix=(A,B)=>A.map((v,k)=>Math.round(lerp(v,B[k],f))).join(','),hc=mix(hN,EM),cc=mix([255,250,235],hN.map((v,k)=>lerp(v,EM[k],.5)));
    const s1=mk(64,64),x1=s1.getContext('2d'),g1=x1.createRadialGradient(32,32,0,32,32,32);
    g1.addColorStop(0,`rgba(${cc},1)`);g1.addColorStop(.16,`rgba(${hc},.95)`);g1.addColorStop(.4,`rgba(${hc},.32)`);g1.addColorStop(1,`rgba(${hc},0)`);
    x1.fillStyle=g1;x1.fillRect(0,0,64,64);SPR.push(s1);
    const s2=mk(16,16),x2=s2.getContext('2d'),g2=x2.createRadialGradient(8,8,0,8,8,8);
    g2.addColorStop(0,`rgba(${cc},1)`);g2.addColorStop(.4,`rgba(${hc},.9)`);g2.addColorStop(1,`rgba(${hc},0)`);x2.fillStyle=g2;x2.fillRect(0,0,16,16);PIN.push(s2)}
}
const star=(c,s)=>{c.beginPath();c.moveTo(0,-s);c.quadraticCurveTo(0,0,s*.8,0);c.quadraticCurveTo(0,0,0,s);c.quadraticCurveTo(0,0,-s*.8,0);c.quadraticCurveTo(0,0,0,-s);c.fill()};
function drawGlints(){
  if(!glints.length)return;
  const hi=`rgb(${LUT[765]},${LUT[766]},${LUT[767]})`,core='#fff';
  ctx.globalCompositeOperation='lighter';
  /* once a fade starts, glints burn out within about a tenth of a second instead of lingering on the nodes */
  for(let k=glints.length-1;k>=0;k--){const g=glints[k];if(!holding&&!g.q){g.q=1;g.life=Math.max(g.life,g.d*.6)}g.life+=(holding?1:1.5)*dtK;const p=g.life/g.d;if(p>=1){glints.splice(k,1);continue}
    const a=Math.sin(Math.PI*p),s=g.s*dpr*(.55+.45*a);
    ctx.save();ctx.translate(g.x*dpr,g.y*dpr);ctx.rotate(g.r);
    ctx.globalAlpha=a*.5;ctx.fillStyle=hi;star(ctx,s*1.6);
    ctx.globalAlpha=a;ctx.fillStyle=core;star(ctx,s);ctx.restore()}
  ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
}

/* feeding model: lines under the pointer are fed every frame. Light grows outward along the lines
   at the growth speed and holds while fed. Lines that stop being fed fade. */
let LEVEL=.45;/* every lit line glows at this one brightness (the brightness option) */
/* how fast the dark travels back toward the pointer's last position once feeding stops, in spread steps per
   second, so a small lit patch goes out sooner than a whole lit title. The fade-sweep option caps the trip */
const SWEEP_RATE=90;
function inject(x,y,str,rad){
  const gx=x/cell+1,gy=y/cell+1,R=rad/cell;
  const y0=Math.max(1,Math.floor(gy-R)),y1=Math.min(rows-2,Math.ceil(gy+R)),x0=Math.max(1,Math.floor(gx-R)),x1=Math.min(cols-2,Math.ceil(gx+R));
  for(let yy=y0;yy<=y1;yy++)for(let xx=x0;xx<=x1;xx++){const i=yy*cols+xx;if(!C[i])continue;const d=Math.hypot(xx-gx,yy-gy);if(d>R)continue;
    if(!Src[i])srcList.push(i);Src[i]=1;
    RG[i]=0;if(E[i]<.02){E[i]=LEVEL;Ig[i]=now;Ls[i]=sc}else if(E[i]<LEVEL)E[i]+=(LEVEL-E[i])*.5}
  idle=false;if(str>maxE)maxE=str;
}
function spark(str,rad,t){if(!n)return;const i=L[(Math.random()*n)|0];feeders.push({x:(i%cols-1)*cell,y:((i/cols|0)-1)*cell,s:str,r:rad,t:t||24})}

/* jump links: from each pad inside the letters to the nearest other line in each of 8 directions */
function buildJumps(tileCss){
  NODES.length=0;
  const js=[],jt=[],ts=tileCss/tileSrc.size,u=tileSrc.size/1200,J=48*u*ts/cell;
  for(let oy=0;oy<H+tileCss;oy+=tileCss)for(let ox=0;ox<W+tileCss;ox+=tileCss)for(const[px,py,pr]of tileSrc.pads){
    const gx=(ox+px*ts)/cell+1,gy=(oy+py*ts)/cell+1;if(gx<1||gy<1||gx>cols-2||gy>rows-2)continue;
    let src=-1,bd=9;
    for(let y=Math.floor(gy-2);y<=Math.ceil(gy+2);y++)for(let x=Math.floor(gx-2);x<=Math.ceil(gx+2);x++){
      if(x<1||y<1||x>cols-2||y>rows-2)continue;const i=y*cols+x;if(C[i]<.5)continue;const d=Math.hypot(x-gx,y-gy);if(d<bd){bd=d;src=i}}
    if(src<0)continue;
    const rin=Math.max(1.5,(pr+5*u)*ts/cell),best=new Array(8).fill(-1),bdist=new Array(8).fill(1e9);
    for(let y=Math.max(1,Math.floor(gy-J));y<=Math.min(rows-2,Math.ceil(gy+J));y++)for(let x=Math.max(1,Math.floor(gx-J));x<=Math.min(cols-2,Math.ceil(gx+J));x++){
      const i=y*cols+x;if(C[i]<.5)continue;const d=Math.hypot(x-gx,y-gy);if(d<rin||d>J)continue;
      const s=((Math.round(Math.atan2(y-gy,x-gx)/(Math.PI/4))%8)+8)%8;if(d<bdist[s]){bdist[s]=d;best[s]=i}}
    for(const t of best)if(t>=0){js.push(src);jt.push(t)}
    {const r=pr*ts*2.6+3,rn=Math.random();NODES.push({x:ox+px*ts,y:oy+py*ts,c:src,r,pr:pr*ts,rnd:rn,tau:.22+.011*r*r*(.45+1.6*rn**1.8)})}
  }
  /* hidden joins: find every separate island of wiring, then link each to its nearest neighbor
     (a minimum spanning tree over the gaps) so the light can reach the whole word */
  const N=cols*rows,comp=new Int32Array(N).fill(-1),O8=[-1,1,-cols,cols,-cols-1,-cols+1,cols-1,cols+1];let nc=0;const stk=[];
  for(let j=0;j<n;j++){const s=L[j];if(C[s]<.5||comp[s]>=0)continue;comp[s]=nc;stk.push(s);
    while(stk.length){const i=stk.pop();for(const o of O8){const q=i+o;if(C[q]>=.5&&comp[q]<0){comp[q]=nc;stk.push(q)}}}nc++}
  const own=new Int32Array(N).fill(-1),dist=new Int32Array(N).fill(-1),org=new Int32Array(N),Q=new Int32Array(N);let qh=0,qt=0;
  for(let j=0;j<n;j++){const s=L[j];if(comp[s]>=0){own[s]=comp[s];dist[s]=0;org[s]=s;Q[qt++]=s}}
  while(qh<qt){const i=Q[qh++];for(const o of [-1,1,-cols,cols]){const q=i+o,qx=q%cols,qy=q/cols|0;
    if(qx<1||qy<1||qx>cols-2||qy>rows-2||dist[q]>=0)continue;dist[q]=dist[i]+1;own[q]=own[i];org[q]=org[i];Q[qt++]=q}}
  const best=new Map();
  for(let y=1;y<rows-1;y++)for(let x=1;x<cols-1;x++){const a=y*cols+x;if(own[a]<0)continue;
    for(const b of [a+1,a+cols]){if(own[b]<0||own[b]===own[a])continue;const ca=Math.min(own[a],own[b]),cb=Math.max(own[a],own[b]),key=ca*nc+cb,len=dist[a]+dist[b]+1,e=best.get(key);
      if(!e||e[0]>len)best.set(key,[len,org[a],org[b],ca,cb])}}
  const par=new Int32Array(nc).map((_,i)=>i),find=x=>{while(par[x]!==x){par[x]=par[par[x]];x=par[x]}return x};
  for(const[len,a,b,ca,cb]of[...best.values()].sort((p,q)=>p[0]-q[0])){const ra=find(ca),rb=find(cb);if(ra===rb)continue;par[ra]=rb;js.push(a,b);jt.push(b,a);for(const q of[a,b]){const rn=Math.random();NODES.push({x:(q%cols-1)*cell+cell/2,y:((q/cols|0)-1)*cell+cell/2,c:q,r:4,pr:cell*.6,rnd:rn,tau:.22+.011*16*(.45+1.6*rn**1.8)})}}
  JS=Int32Array.from(js);JT=Int32Array.from(jt);nJ=js.length;
  /* distance along the wires to the nearest node (0 at a node, 1 from 22 cells away), so wire middles fade first */
  NDn=new Float32Array(N).fill(1);VR=new Float32Array(N);
  const nq=new Int32Array(N),nd2=new Int32Array(N).fill(-1);let qa=0,qb=0;
  for(const nd of NODES)if(nd2[nd.c]<0){nd2[nd.c]=0;nq[qb++]=nd.c}
  while(qa<qb){const i=nq[qa++];for(const o of O8){const q=i+o;if(C[q]>=.5&&nd2[q]<0){nd2[q]=nd2[i]+1;nq[qb++]=q}}}
  for(let j=0;j<n;j++){const i=L[j];if(nd2[i]>=0)NDn[i]=Math.min(1,nd2[i]/22)}
  /* slight variation, -1 to 1: a soft noise field over the title mixed with a random value per island */
  const hs=(a,b)=>{let x=(Math.imul(a,374761393)+Math.imul(b,668265263))|0;x=Math.imul(x^(x>>>13),1274126177);return((x^(x>>>16))>>>0)/4294967296};
  const sm=t=>t*t*(3-2*t);
  for(let j=0;j<n;j++){const i=L[j],gx=(i%cols)/20,gy=((i/cols)|0)/20,x0=Math.floor(gx),y0=Math.floor(gy),u=sm(gx-x0),w=sm(gy-y0);
    const nz=(hs(x0,y0)*(1-u)+hs(x0+1,y0)*u)*(1-w)+(hs(x0,y0+1)*(1-u)+hs(x0+1,y0+1)*u)*w,ir=comp[i]>=0?hs(comp[i],977):.5;
    VR[i]=(nz*.55+ir*.45)*2-1}
  /* heat: how long each bit of wire holds its heat once the power is cut (time constant, seconds). Thin offshoots
     (chip interiors and components) cool fastest, traces a little slower, thick chip outlines slowest; wire near a pad stays warm longer,
     and regions vary by about 30% */
  TAU=new Float32Array(N);
  for(let j=0;j<n;j++){const i=L[j],base=KT[i]?.3:TK[i]?.13:.1;TAU[i]=base*(1+1.6*(1-NDn[i]))*(1+.3*VR[i])}
}
/* not held: the dark sweeps back along the wires toward where the pointer last fed. dn is how far a
   wire's light had traveled from there (0 at the pointer, 1 at the furthest lit wire); the furthest
   wires start to cool at once and the nearest wait SW seconds, so the light retreats to that point
   and goes out there last. Each wire then cools at its own rate: wire middles go sooner than the
   parts near nodes (NDn), and each wire varies slightly in timing (VR). Nothing new lights. Cooling
   follows the clock, not the spread's steps, so it runs once a frame */
function cool(){
  if(fadeSc<0){fadeSc=sc;let m=40;for(let j=0;j<n;j++){const i=L[j];B0[i]=E[i];if(E[i]>.02){const d=sc-Tm[i];if(d>m&&d<1e6)m=d}}fadeMax=m;coolT0=fadeStart;coolSc=sc;coolMax=m;SW=Math.max(.1,Math.min(opt.sweep,m/SWEEP_RATE))}
  const ts=(now-fadeStart)/1000;let mx=0;
  for(let j=0;j<n;j++){const i=L[j],b0=B0[i];let ne=0;
    if(b0>.001&&E[i]>0){const dn=Math.min(1,Math.max(0,(fadeSc-Tm[i])/fadeMax)),vr=VR[i];
      /* cools exponentially at its own rate; the glow fades as it cools and goes dark below glowing temperature (TH) */
      const x=Math.exp(-Math.max(0,ts-(vr+1)*.03-SW*(1-dn))/(TAU[i]*(1-.55*dn)*Tb/.73));ne=x<=TH?0:b0*((x-TH)/(1-TH))**1.25}
    E[i]=ne;Fr[i]=0;if(ne>mx)mx=ne}
  maxE=mx;
}
function step(){
  if(!holding){cool();for(const i of srcList)Src[i]=0;srcList.length=0;return}
  /* growth eases out: it starts at about twice the set speed and settles to a little over half of it */
  const spd=opt.speed*.55*(.6+1.4*Math.exp(-feedT/1.6));
  acc+=spd*dtK;let steps=0;while(acc>=1){acc-=1;steps++}
  if(steps){
    const cw=cols,dd=Math.pow(opt.fade,1/spd);
    const OFF=[-1,1,-cw,cw,-cw-1,-cw+1,cw-1,cw+1];
    const ease=.3;
    for(let it=0;it<steps;it++){sc++;let mx=0;
      fadeSc=-1;
      for(let j=0;j<n;j++){const i=L[j],e=E[i],c=C[i],own=Tm[i];let bt=own,v=0;
        if(Src[i]>0){bt=sc;v=Src[i]}
        /* each cell carries the time its light last left the pointer. Only neighbors that were refreshed
           last step pass light on, so growth stops as soon as feeding stops */
        /* a dark detail cell (chip or component) next to a lit trunk waits 6 steps before lighting, so branches
           start a beat after the trunk passes */
        const cg=c>=.5?1:c,dark=e<.02,tk=TK[i];for(let o=0;o<8;o++){const nb=i+OFF[o];if(!Fr[nb])continue;if(dark&&!tk&&TK[nb]&&sc-Ls[nb]<6)continue;const u=V[nb]*cg;if(u>.03){const t=Tm[nb];if(t>bt){bt=t;v=u}else if(t===bt&&u>v)v=u}}
        let ne;
        if(bt>own){V2[i]=v;Tm2[i]=bt;Fr2[i]=1;RG[i]=0;ne=e<.02?LEVEL:e<LEVEL?e+(LEVEL-e)*ease:Math.max(LEVEL,e*dd);
          if(e<.02){Ig[i]=now;Ls[i]=sc;
            if(glOn&&glints.length<20&&Math.random()<.003)glints.push({x:(i%cols-1)*cell,y:((i/cols|0)-1)*cell,s:1.2+Math.random()*1.8,r:Math.random()*.5-.25,life:0,d:20+Math.random()*22})}}
        /* while anything is being fed, wires that are already lit hold their light */
        /* wires still fading from before keep fading until the new spread reaches them; other lit wires hold */
        else{V2[i]=V[i];Tm2[i]=own;Fr2[i]=0;if(RG[i]){const dn=Math.min(1,Math.max(0,(coolSc-own)/coolMax)),vr=VR[i],x=Math.exp(-Math.max(0,(now-coolT0)/1000-(vr+1)*.03-SW*(1-dn))/(TAU[i]*(1-.55*dn)*Tb/.73));
          ne=Math.min(e,x<=TH?0:B0[i]*((x-TH)/(1-TH))**1.25);if(ne<.02)RG[i]=0;else anyRG=true}else ne=e>.02?(e<LEVEL?e+(LEVEL-e)*.12:Math.max(LEVEL,e*dd)):e*dd}
        E2[i]=ne;if(ne>mx)mx=ne}
      /* hidden joins arc across once their source has been lit for 8 steps, with a spark */
      if(opt.jump)for(let q=0;q<nJ;q++){const s=JS[q];if(!Fr[s]||sc-Ls[s]<8)continue;const t=JT[q],st=Tm[s];if(st<=Tm[t])continue;
        const u=V[s];if(u<=.03)continue;
        if(st>Tm2[t]||(st===Tm2[t]&&u>V2[t])){
          if(E[t]<.02&&E2[t]<.02){Ig[t]=now;Ls[t]=sc;if(glOn&&glints.length<24)glints.push({x:(s%cols-1)*cell,y:((s/cols|0)-1)*cell,s:1.2+Math.random()*1.5,r:Math.random()*.5-.25,life:0,d:18+Math.random()*14})}
          V2[t]=u;Tm2[t]=st;Fr2[t]=1;RG[t]=0;const et=E[t];if(et<LEVEL){const ne=et<.02?LEVEL:et+(LEVEL-et)*ease;if(ne>E2[t])E2[t]=ne;if(ne>mx)mx=ne}}}
      let t=E;E=E2;E2=t;t=V;V=V2;V2=t;let u=Tm;Tm=Tm2;Tm2=u;u=Fr;Fr=Fr2;Fr2=u;maxE=mx;
      /* trunks carry the spread fast: two extra cells per step along the traces */
      for(let p=0;p<2;p++){const nf=[];
        for(const i of TL){if(Fr[i]||E[i]>=.02)continue;
          for(let o=0;o<8;o++){const nb=i+OFF[o];if(TK[nb]&&Fr[nb]&&E[nb]>=.02){nf.push(i,nb);break}}}
        if(!nf.length)break;
        for(let q=0;q<nf.length;q+=2){const i=nf[q],nb=nf[q+1];Tm[i]=Tm[nb];V[i]=V[nb];Fr[i]=1;RG[i]=0;E[i]=LEVEL;Ig[i]=now;Ls[i]=sc}}
      /* warm wires remember their path: the new spread runs through them two extra cells per step */
      if(anyRG){anyRG=false;for(let p=0;p<2;p++){const nf=[];
        for(let j=0;j<n;j++){const i=L[j];if(!RG[i]||Fr[i])continue;anyRG=true;
          for(let o=0;o<8;o++){const nb=i+OFF[o];if(Fr[nb]&&Tm[nb]>Tm[i]){nf.push(i,nb);break}}}
        for(let q=0;q<nf.length;q+=2){const i=nf[q],nb=nf[q+1],e=E[i];Tm[i]=Tm[nb];V[i]=V[nb];Fr[i]=1;RG[i]=0;
          if(e<.02){E[i]=LEVEL;Ig[i]=now;Ls[i]=sc}else if(e<LEVEL)E[i]=e+(LEVEL-e)*ease}}}
    }
  }
  for(const i of srcList)Src[i]=0;srcList.length=0;
}
/* ===== dark letters: light added along the wires, with halo, wire glow and glowing nodes ===== */
function render(){
  if(!pal.add){renderLight();return}
  const a=gimg.data;
  /* each wire eases in over RISE ms (smoothstep) and flickers a few times as it strikes. Trunks sit brighter
     than branches, and branches lean toward amber */
  const RISE=320,FP=[.25,1,.4,.95,.55,1],FLK=FP.length*36,fl=!reduce;let changed=false;
  for(let j=0;j<n;j++){const i=L[j],e=E[i],tk=TK[i];let d=0;
    if(e>.002){const age=now-Ig[i];let r=1;if(age<RISE){const x=age<0?0:age/RISE;r=x*x*(3-2*x)}if(fl&&age<FLK&&age>=0)r*=FP[(age/36)|0];d=e*r}
    if(!changed&&(d-D[i]>.002||D[i]-d>.002))changed=true;D[i]=d;const v=d*(tk?.84:.5);
    /* color and strength follow brightness */
    const q=(v>1.15?255:v*222|0)*3,al=v*340,cl=Math.max(e>.002&&e<LEVEL?(1-e/LEVEL)*.75:0,tk?0:.32);
    const o=i*4;
    if(cl>0){a[o]=LUT[q]+(EM[0]-LUT[q])*cl;a[o+1]=LUT[q+1]+(EM[1]-LUT[q+1])*cl;a[o+2]=LUT[q+2]+(EM[2]-LUT[q+2])*cl}else{a[o]=LUT[q];a[o+1]=LUT[q+1];a[o+2]=LUT[q+2]}
    a[o+3]=al>255?255:al}
  /* nothing moved since the last frame: keep it and skip all the drawing */
  if(!changed&&!forceDraw&&!glints.length&&(holding||nodeMax<.02))return;
  forceDraw=false;
  gctx.putImageData(gimg,0,0);
  const DW=cv.width,DH=cv.height,o=-cell*dpr,f=cell*dpr;
  if(opt.halo&&Hc){
  const x1=h1.getContext('2d'),x2=h2.getContext('2d');
  x1.clearRect(0,0,h1.width,h1.height);x1.drawImage(gcv,0,0,cols/2,rows/2);
  x2.clearRect(0,0,h2.width,h2.height);x2.drawImage(h1,0,0,h1.width/2,h1.height/2);
  const hx=Hc.getContext('2d');hx.globalCompositeOperation='source-over';hx.clearRect(0,0,DW,DH);
  hx.globalAlpha=.9;hx.drawImage(h2,o,o,h2.width*4*f,h2.height*4*f);hx.globalAlpha=.55;hx.drawImage(h1,o,o,h1.width*2*f,h1.height*2*f);
  hx.globalAlpha=1;hx.globalCompositeOperation='destination-in';hx.drawImage(tm,0,0);
  }
  const ax=A.getContext('2d');ax.globalCompositeOperation='source-over';ax.clearRect(0,0,DW,DH);
  ax.drawImage(gcv,o,o,cols*f,rows*f);ax.globalCompositeOperation='destination-in';ax.drawImage(litMask,0,0);
  ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1;ctx.clearRect(0,0,DW,DH);ctx.drawImage(base,0,0);
  if(opt.halo&&Hc){ctx.globalCompositeOperation='lighter';ctx.globalAlpha=1;ctx.drawImage(Hc,0,0)}ctx.globalCompositeOperation='lighter';
  /* wire glow: the lit lines, softened by halving them down twice and three times, then laid back
     around the lines so each wire has a gentle glow a few pixels wide */
  if(opt.wglow&&Gw){
    const c1=B1.getContext('2d'),c2=B2.getContext('2d'),c3=B3.getContext('2d'),gw=Gw.getContext('2d');
    c1.clearRect(0,0,B1.width,B1.height);c1.drawImage(A,0,0,DW/2,DH/2);
    c2.clearRect(0,0,B2.width,B2.height);c2.drawImage(B1,0,0,B1.width/2,B1.height/2);
    c3.clearRect(0,0,B3.width,B3.height);c3.drawImage(B2,0,0,B2.width/2,B2.height/2);
    /* the glow is soft, so it's built at half resolution and stretched back up */
    const GW=Gw.width,GH=Gw.height;gw.globalCompositeOperation='source-over';gw.clearRect(0,0,GW,GH);
    gw.globalAlpha=1;gw.drawImage(B2,0,0,B2.width*2,B2.height*2);gw.globalAlpha=.9;gw.drawImage(B3,0,0,B3.width*4,B3.height*4);gw.globalAlpha=1;
    gw.globalCompositeOperation='destination-in';gw.drawImage(tmH,0,0);
    ctx.globalCompositeOperation='lighter';ctx.globalAlpha=.55;ctx.drawImage(Gw,0,0,DW,DH);
    ctx.globalCompositeOperation='lighter';
  }
  ctx.globalAlpha=.85;ctx.drawImage(A,0,0);ctx.globalAlpha=1;
  /* bright nodes: pads and the ends of hidden joins glow as soft dots, brighter than the lines */
  if(opt.nodes&&NODES.length){const nx=Nd.getContext('2d');nx.globalCompositeOperation='source-over';nx.clearRect(0,0,DW,DH);let any=false;
    nodeMax=0;
    /* during a fade, nodes keep full brightness and full size until their wire has drained, tighten slightly, then shrink out
       quickly like a spark from a fire. Each lingers a slightly different time, so they go out one by one */
    const NA=.55;
    for(const nd of NODES){const d=D[nd.c];
      /* after coming back mid-fade, a cooling node keeps cooling until the new spread actually relights its wire */
      const cooling=!holding||(nd.f&&(RG[nd.c]||E[nd.c]<.02));
      if(!cooling){nd.f=0;nd.s=1;nd.h=0;nd.v=d>=(nd.v||0)?d:Math.max(d,nd.v*.974**dtK)}
      else{if(!nd.f){nd.f=1;nd.v0=Math.max(nd.v||0,E[nd.c]>.02?LEVEL:0);nd.cs=fadeStart;nd.dn=fadeSc>=0?Math.min(1,Math.max(0,(fadeSc-Tm[nd.c])/fadeMax)):undefined}
        /* a node cools like a little lump of metal: its heat falls exponentially at a rate set by its size (bigger
           pads hold heat longer). It glows a little less, shifts toward amber and shrinks slightly as it cools,
           then goes dark once it drops below glowing temperature */
        /* nodes further along the wiring from where the pointer last fed them cool on a time constant up to 65% shorter, and the nearest
           wait the sweep time (SW) before they start cooling, as their wires do */
        if(nd.dn===undefined&&fadeSc>=0)nd.dn=Math.min(1,Math.max(0,(coolSc-Tm[nd.c])/coolMax));
        const x=Math.exp(-Math.max(0,(now-nd.cs)/1000-.03-SW*(1-(nd.dn||0)))/(nd.tau*(1-.65*(nd.dn||0))*Tb/.73));
        if(x<=TH){nd.v=0;nd.s=0}else{const g=((x-TH)/(1-TH))**.75;nd.v=Math.max(d,nd.v0*g);nd.s=.6+.4*Math.sqrt(g);nd.h=Math.min(3,Math.round((1-g)*3.4))}}
      if(nd.v<.02||nd.s<.01)continue;any=true;if(nd.v>nodeMax)nodeMax=nd.v;const k=Math.min(1,nd.v/LEVEL),sz=nd.s||1;
      /* as the wire under a node fades, the node brightens itself to make up for the lost pad ring and wire glow,
         so it looks the same strength right up to its final shrink */
      const wf=1-Math.min(1,d/LEVEL),ka=Math.min(1,k*(NA+(1-NA)*wf*1.15));
      nx.globalAlpha=ka;const s=nd.r*dpr*sz;nx.drawImage(SPR[nd.h||0],nd.x*dpr-s,nd.y*dpr-s,s*2,s*2);
      /* a small solid core keeps the spark crisp as it shrinks */
      if(nd.f){const ps=1.8*dpr*Math.min(1,sz/.8);nx.globalAlpha=ka;nx.drawImage(PIN[nd.h||0],nd.x*dpr-ps,nd.y*dpr-ps,ps*2,ps*2)}}
    if(any){nx.globalAlpha=1;nx.globalCompositeOperation='destination-in';nx.drawImage(tm,0,0);
      ctx.globalCompositeOperation='lighter';ctx.globalAlpha=1;ctx.drawImage(Nd,0,0);ctx.globalAlpha=1}}
  ctx.globalCompositeOperation='source-over';
  drawGlints();
}

/* ===== light letters: a plain color change, kept fully separate from the dark letters' drawing =====
   Lit wires turn the --circuit-color, following the same spread, branching and timing as the glow. Pads and join ends
   hold their color a little longer, then shrink out like the dark letters' sparks. No glow, halo, bloom or glints:
   only the lines themselves change color */
function renderLight(){
  const a=gimg.data,RISE=320;let changed=false;
  for(let j=0;j<n;j++){const i=L[j],e=E[i];let d=0;
    if(e>.002){const age=now-Ig[i];let r=1;if(age<RISE){const x=age<0?0:age/RISE;r=x*x*(3-2*x)}d=e*r}
    if(!changed&&(d-D[i]>.002||D[i]-d>.002))changed=true;D[i]=d;
    /* the color changes over a short middle stretch of the wire's strength, so a wire switches cleanly between
       navy and the theme color instead of lingering half-mixed (a half-mix of navy and a bright color reads as mud) */
    const k=Math.min(1,d/LEVEL),t=k<=.2?0:k>=.7?1:(k-.2)/.5,o=i*4,cc=TK[i]?LC:LCo;
    a[o]=cc[0];a[o+1]=cc[1];a[o+2]=cc[2];a[o+3]=t*t*(3-2*t)*255}
  glints.length=0;
  /* nodes: the same timing as the dark letters' sparks. A node holds its color while its wire is fed, keeps it after
     the wire has changed back, then shrinks from the outside in and goes out. Bigger pads hold longer, and nodes
     further from where the pointer last fed go sooner */
  let nchg=false;nodeMax=0;
  if(opt.nodes)for(const nd of NODES){const d=D[nd.c],pv=nd.v||0,ps=nd.s||0;
    const cooling=!holding||(nd.f&&(RG[nd.c]||E[nd.c]<.02));
    if(!cooling){nd.f=0;nd.s=1;nd.v=d>=pv?d:Math.max(d,pv*.974**dtK)}
    else{if(!nd.f){nd.f=1;nd.v0=Math.max(pv,E[nd.c]>.02?LEVEL:0);nd.cs=fadeStart;nd.dn=fadeSc>=0?Math.min(1,Math.max(0,(fadeSc-Tm[nd.c])/fadeMax)):undefined}
      if(nd.dn===undefined&&fadeSc>=0)nd.dn=Math.min(1,Math.max(0,(coolSc-Tm[nd.c])/coolMax));
      const x=Math.exp(-Math.max(0,(now-nd.cs)/1000-.03-SW*(1-(nd.dn||0)))/(nd.tau*(1-.65*(nd.dn||0))*Tb/.73));
      if(x<=TH){nd.v=0;nd.s=0}else{const g=((x-TH)/(1-TH))**.75;nd.v=Math.max(d,nd.v0*g);nd.s=.6+.4*Math.sqrt(g)}}
    if(nd.v>nodeMax)nodeMax=nd.v;if(Math.abs(nd.v-pv)>.002||Math.abs((nd.s||0)-ps)>.002)nchg=true}
  /* nothing moved since the last frame: keep it and skip all the drawing */
  if(!changed&&!nchg&&!forceDraw)return;
  forceDraw=false;
  gctx.putImageData(gimg,0,0);
  const DW=cv.width,DH=cv.height,o=-cell*dpr,f=cell*dpr;
  /* the colored wires: the grid of colors stretched over the crisp line mask, laid over the navy lines */
  const ax=A.getContext('2d');ax.globalCompositeOperation='source-over';ax.clearRect(0,0,DW,DH);
  ax.imageSmoothingEnabled=true;ax.drawImage(gcv,o,o,cols*f,rows*f);ax.globalCompositeOperation='destination-in';ax.drawImage(litMask,0,0);
  ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1;ctx.clearRect(0,0,DW,DH);ctx.drawImage(base,0,0);ctx.drawImage(A,0,0);
  /* nodes: a disc of the theme color over each pad, cut to the pad's own drawn shape, so the pad itself is what
     changes color. It shrinks as the node cools, so the color draws in from the pad's edge before it goes */
  if(opt.nodes&&nodeMax>.02){const nx=Nd.getContext('2d');nx.globalCompositeOperation='source-over';nx.clearRect(0,0,DW,DH);
    nx.fillStyle=`rgb(${LC.join(',')})`;
    for(const nd of NODES){if(nd.v<.02||nd.s<.01)continue;const k=Math.min(1,nd.v/LEVEL/.5),r=(nd.pr+1.2)*dpr*(nd.s||1);
      nx.globalAlpha=k*k*(3-2*k);nx.beginPath();nx.arc(nd.x*dpr,nd.y*dpr,r,0,Math.PI*2);nx.fill()}
    nx.globalAlpha=1;nx.globalCompositeOperation='destination-in';nx.drawImage(litMask,0,0);
    ctx.drawImage(Nd,0,0)}
}

  /* ---------------------------------------------------------------------------------------
     Build: place each word where the browser laid it out, in the host's own font, draw the letters
     and their wiring, and sample the wiring into the grid the power spreads through
     --------------------------------------------------------------------------------------- */
  async function build(o) {
    const id = ++buildId;
    opt = o;
    const cs = getComputedStyle(host);
    const size = parseFloat(cs.fontSize) || 64;
    const font = `${cs.fontStyle} ${cs.fontWeight} ${size}px ${cs.fontFamily}`;
    const cased = cs.textTransform === 'uppercase' ? t => t.toUpperCase() : cs.textTransform === 'lowercase' ? t => t.toLowerCase()
      : cs.textTransform === 'capitalize' ? t => t.charAt(0).toUpperCase() + t.slice(1) : t => t;
    const text = cased((host.textContent || '').replace(/\s+/g, ' ').trim());
    try { await document.fonts.load(font, text || 'A'); } catch (e) { }
    if (id !== buildId || !alive) return false;
    fontOk = document.fonts.check(font, text || 'A');
    let source;
    try { source = await loadTile(o.tile, o.layers); }
    catch (e) { host.dispatchEvent(new CustomEvent('circuit-error', { detail: e })); console.warn('<circuit-title>:', e.message); return false; }
    if (id !== buildId || !alive) return false;
    tileSrc = source;

    /* colors: the letters take the element's CSS `color`. Dark letters glow; light letters change color */
    const letter = cssColor(cs.color) || [20, 28, 46];
    const add = o.effect === 'glow' ? true : o.effect === 'color' ? false : lum(letter) < .5;
    const prop = k => cs.getPropertyValue(k);
    pal = {
      letter, add,
      line: cssColor(prop('--circuit-line')) || (lum(letter) < .5 ? [238, 243, 255] : [20, 28, 46]),
      lines: num(prop('--circuit-line-opacity'), .4),
      glow: cssColor(prop('--circuit-glow')) || [255, 182, 39],
      color: cssColor(prop('--circuit-color')) || [30, 78, 140]
    };

    /* layout: each word is drawn where the browser laid it out, read here, after the waits above, so it is
       this moment's layout */
    dpr = Math.min(devicePixelRatio || 1, 2);
    const w = Math.max(20, host.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0));
    const mc = mk(1, 1).getContext('2d'); mc.font = font;
    const spacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing;
    const laidOut = laidOutWords(host);
    const lineCount = laidOut.length ? laidOut[laidOut.length - 1].line + 1 : 1;
    const m = mc.measureText('Hg');
    const fA = m.fontBoundingBoxAscent || m.actualBoundingBoxAscent || size * .8, fD = m.fontBoundingBoxDescent || m.actualBoundingBoxDescent || size * .2;
    const lh = cs.lineHeight === 'normal' ? (fA + fD) * 1.05 : parseFloat(cs.lineHeight) || size * 1.1;
    const pad = Math.ceil(size * .12) + 4; /* room around the text box for overhanging letters */
    /* each word goes on the canvas where its box is on the page: its left edge, and a baseline one ascent
       below its top. Both are snapped to whole device pixels, as the browser snaps the page's own text and
       the canvas's box, so the drawn letters land on the plain ones */
    const at = box.getBoundingClientRect(), snap = v => Math.round(v * dpr) / dpr;
    const words = laidOut.map(word => ({ text: cased(word.text), x: snap(word.left) - snap(at.left - pad), y: snap(word.top + fA) - snap(at.top - pad) }));
    LAY = { font, words, pad, spacing };
    box.style.height = lineCount * lh + 'px'; /* unrounded, as the plain text's own lines are */
    W = Math.ceil(w + pad * 2); H = Math.ceil(lineCount * lh + pad * 2);
    cv.style.left = cv.style.top = -pad + 'px'; cv.style.width = W + 'px'; cv.style.height = H + 'px';
    cell = W * H > 500000 ? 3 : 2;
    const tileCss = o.tileSize, L_ = o.layers;
    const dTile = tileSrc.bitmap(tileCss * dpr), gTile = tileSrc.bitmap(tileCss / cell),
      tTile = tileSrc.bitmap(tileCss / cell, L_.trunks), kTile = tileSrc.bitmap(tileCss / cell, [L_.chips], 5.3 * tileSrc.size / 1200);

    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const DW = cv.width, DH = cv.height;
    tm = mk(DW, DH); const tx = tm.getContext('2d'); tx.scale(dpr, dpr); drawTxt(tx);
    litMask = mk(DW, DH); const lx = litMask.getContext('2d'); lx.drawImage(tm, 0, 0); lx.globalCompositeOperation = 'source-in';
    const lp = lx.createPattern(dTile, 'repeat'), ls = tileCss * dpr / dTile.width; lp.setTransform(new DOMMatrix([ls, 0, 0, ls, 0, 0])); lx.fillStyle = lp; lx.fillRect(0, 0, DW, DH);
    const tint = mk(DW, DH), ix = tint.getContext('2d'); ix.drawImage(litMask, 0, 0); ix.globalCompositeOperation = 'source-in'; ix.fillStyle = css(pal.line); ix.fillRect(0, 0, DW, DH);
    base = mk(DW, DH); const bx = base.getContext('2d'); bx.drawImage(tm, 0, 0); bx.globalCompositeOperation = 'source-in'; bx.fillStyle = css(pal.letter); bx.fillRect(0, 0, DW, DH);
    bx.globalCompositeOperation = 'source-over'; bx.globalAlpha = pal.lines; bx.drawImage(tint, 0, 0);

    /* the grid: one cell per 2px (3px for very large titles); only cells on a line conduct */
    cols = Math.ceil(W / cell) + 2; rows = Math.ceil(H / cell) + 2;
    const gc = mk(cols, rows), gx = gc.getContext('2d', { willReadFrequently: true });
    gx.save(); gx.translate(1, 1); gx.scale(1 / cell, 1 / cell); drawTxt(gx); gx.restore();
    gx.globalCompositeOperation = 'source-in'; const gp = gx.createPattern(gTile, 'repeat'), gs = (tileCss / cell) / gTile.width;
    gp.setTransform(new DOMMatrix([gs, 0, 0, gs, 1, 1])); gx.fillStyle = gp; gx.fillRect(0, 0, cols, rows);
    const gd = gx.getImageData(0, 0, cols, rows).data;
    C = new Float32Array(cols * rows); E = new Float32Array(cols * rows); E2 = new Float32Array(cols * rows); const list = [];
    for (let y = 1; y < rows - 1; y++) for (let x = 1; x < cols - 1; x++) { const i = y * cols + x, a = gd[i * 4 + 3] / 255; if (a > .05) { C[i] = Math.min(1, a * 4); list.push(i); } }
    L = Int32Array.from(list); n = L.length;
    /* trunks: cells on the routed traces and their pads, and on the chips' thick outlines. Everything else,
       such as chip interiors and components, is detail that fills in from them */
    {
      const tsc = (tileCss / cell) / tTile.width, maskOf = tt => {
        const pc = mk(cols, rows), px2 = pc.getContext('2d'), tp = px2.createPattern(tt, 'repeat');
        tp.setTransform(new DOMMatrix([tsc, 0, 0, tsc, 1, 1])); px2.fillStyle = tp; px2.fillRect(0, 0, cols, rows);
        const tc = mk(cols, rows), tx2 = tc.getContext('2d', { willReadFrequently: true }); tx2.save(); tx2.translate(1, 1); tx2.scale(1 / cell, 1 / cell); drawTxt(tx2); tx2.restore();
        tx2.globalCompositeOperation = 'source-in'; tx2.drawImage(pc, 0, 0); return tx2.getImageData(0, 0, cols, rows).data;
      };
      const tdT = maskOf(tTile), tdK = maskOf(kTile); TK = new Uint8Array(cols * rows); KT = new Uint8Array(cols * rows); const tl = [];
      for (const i of L) { if (C[i] < .5) continue; const a = tdT[i * 4 + 3] > 12, b = tdK[i * 4 + 3] > 12; if (a || b) { TK[i] = 1; tl.push(i); } if (b) KT[i] = 1; }
      TL = Int32Array.from(tl);
    }
    Ls = new Int32Array(cols * rows).fill(-1e9);
    gcv = mk(cols, rows); gctx = gcv.getContext('2d'); gimg = gctx.createImageData(cols, rows);
    recolor();
    A = mk(DW, DH); Nd = mk(DW, DH);
    /* the halo and wire-glow layers are made only for dark letters with that option on; changing either
       option rebuilds, and until that build finishes render() skips a layer that is not there */
    h1 = h2 = Hc = Gw = tmH = B1 = B2 = B3 = null;
    if (pal.add && o.halo) { h1 = mk(Math.ceil(cols / 2), Math.ceil(rows / 2)); h2 = mk(Math.ceil(cols / 4), Math.ceil(rows / 4)); Hc = mk(DW, DH); }
    if (pal.add && o.wglow) {
      Gw = mk(Math.ceil(DW / 2), Math.ceil(DH / 2)); tmH = mk(Gw.width, Gw.height); tmH.getContext('2d').drawImage(tm, 0, 0, DW / 2, DH / 2);
      B1 = mk(Math.ceil(DW / 2), Math.ceil(DH / 2)); B2 = mk(Math.ceil(DW / 4), Math.ceil(DH / 4)); B3 = mk(Math.ceil(DW / 8), Math.ceil(DH / 8));
    }
    Ig = new Float32Array(cols * rows); RG = new Uint8Array(cols * rows); B0 = new Float32Array(cols * rows); D = new Float32Array(cols * rows);
    Src = new Float32Array(cols * rows); V = new Float32Array(cols * rows); V2 = new Float32Array(cols * rows);
    Tm = new Int32Array(cols * rows).fill(-9); Tm2 = new Int32Array(cols * rows).fill(-9); Fr = new Uint8Array(cols * rows); Fr2 = new Uint8Array(cols * rows);
    anyRG = false; sc = 0; feedT = 0; acc = 0; fadeSc = -1; fadeStart = -1; wasHolding = false; holding = false; holdUntil = 0; nodeMax = 0;
    srcList.length = 0; feeders.length = 0; glints.length = 0;
    buildJumps(tileCss);
    built = true; idle = false; maxE = 0; forceDraw = true;
    if (o.intro && !reduce && !host.__introDone) { host.__introDone = 1; intro = { t: 0 }; }
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.clearRect(0, 0, DW, DH); ctx.drawImage(base, 0, 0);
    host.dispatchEvent(new CustomEvent('circuit-ready'));
    wake();
    return true;
  }

  /* options that don't need a rebuild */
  function setOptions(o) { opt = o; forceDraw = true; wake(); }

  /* ---------------------------------------------------------------------------------------
     Loop: runs only while something is lit, moving or about to happen, then stops until the
     next touch
     --------------------------------------------------------------------------------------- */
  function wake() { idle = false; if (!raf && alive && built) raf = requestAnimationFrame(frame); }
  function frame(t) {
    raf = 0;
    /* dtK is this frame's length in 60ths of a second, capped at 4. The spread and every lifetime counted
       in frames are scaled by it, so they take the same time at any frame rate; cooling reads the clock
       directly */
    dtK = lastT ? Math.min(4, Math.max(0, (t - lastT) / 16.667)) : 1; lastT = t; now = t;
    if (!built || !onScreen || document.hidden || !alive) { lastT = 0; return; }
    if (intro) {
      const p = Math.min(1, intro.t / 80), x = LAY.pad + (W - LAY.pad * 2) * p, y = H * (.5 + .18 * Math.sin(p * Math.PI * 3));
      inject(x, y, 1, opt.radius); intro.t += dtK; if (p >= 1) intro = null;
    }
    glOn = opt.glints && !reduce; LEVEL = opt.level; Tb = opt.fadeSeconds;
    if (ptr.on) {
      const dx = ptr.x - ptr.px, dy = ptr.y - ptr.py, dist = Math.hypot(dx, dy), st = Math.max(1, Math.ceil(dist / (opt.radius * .4)));
      for (let s = 1; s <= st; s++) inject(ptr.px + dx * s / st, ptr.py + dy * s / st, 1, opt.radius); ptr.px = ptr.x; ptr.py = ptr.y;
    }
    for (let k = feeders.length - 1; k >= 0; k--) { const f = feeders[k]; inject(f.x, f.y, f.s, f.r); f.t -= dtK; if (f.t <= 0) feeders.splice(k, 1); }
    const sparks = opt.sparks && !reduce;
    if (sparks && t > nextSpark) { spark(.8, 6, 20); nextSpark = t + 500 + Math.random() * 900; }
    /* the power holds while the pointer is feeding wires, plus a short pause that bridges hops between letters */
    if (srcList.length || feeders.length || intro) holdUntil = t + opt.pause;
    holding = t < holdUntil; feedT = holding ? feedT + dtK / 60 : 0;
    /* coming back mid-fade: within 150ms it snaps back; after that, fading wires wait for the new spread */
    if (holding && !wasHolding && fadeStart >= 0 && t - fadeStart >= 150) { for (let j = 0; j < n; j++) { const i = L[j]; if (E[i] > .02) RG[i] = 1; } anyRG = true; }
    if (!holding && wasHolding) { fadeStart = t; RG.fill(0); } if (holding) fadeStart = -1; wasHolding = holding;
    if (maxE < .004 && nodeMax < .02 && !ptr.on && !holding && !intro && !glints.length && !feeders.length) {
      if (!idle) { E.fill(0); for (const nd of NODES) nd.v = 0; render(); idle = true; }
      if (!sparks) { lastT = 0; return; }
    } else { step(); render(); }
    raf = requestAnimationFrame(frame);
  }

  /* ---------------------------------------------------------------------------------------
     Input: a mouse feeds while it hovers; a finger feeds while it's down. Vertical swipes
     still scroll the page and a pinch still zooms it (the canvas's touch-action)
     --------------------------------------------------------------------------------------- */
  const pos = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * W / (r.width || W), (e.clientY - r.top) * H / (r.height || H)]; };
  const onMove = e => { const [x, y] = pos(e); if (!ptr.on) { ptr.px = x; ptr.py = y; } ptr.x = x; ptr.y = y; ptr.on = true; wake(); };
  const onDown = e => { const [x, y] = pos(e); ptr.px = ptr.x = x; ptr.py = ptr.y = y; ptr.on = true; wake(); };
  const onLeave = () => { ptr.on = false; };
  const onUp = e => { if (e.pointerType !== 'mouse') ptr.on = false; };
  cv.addEventListener('pointermove', onMove); cv.addEventListener('pointerdown', onDown);
  cv.addEventListener('pointerleave', onLeave); cv.addEventListener('pointercancel', onLeave); cv.addEventListener('pointerup', onUp);
  const io = new IntersectionObserver(es => { onScreen = es[es.length - 1].isIntersecting; forceDraw = true; if (onScreen) wake(); });
  io.observe(cv);
  const onVis = () => { if (!document.hidden) { forceDraw = true; wake(); } };
  document.addEventListener('visibilitychange', onVis);
  const onReduce = () => { reduce = reduceMQ.matches; };
  reduceMQ.addEventListener('change', onReduce);

  return {
    build, setOptions,
    get fontOk() { return fontOk; },
    /* light the wires at a point (CSS px from the element's top left), as if touched briefly */
    pulse(x, y, frames = 24) { if (!built) return; feeders.push({ x: x + LAY.pad, y: y + LAY.pad, s: 1, r: opt.radius, t: frames }); wake(); },
    /* light a few random spots */
    sparkle(count = 6) { if (!built) return; for (let i = 0; i < count; i++) spark(1, 10, 50); wake(); },
    destroy() {
      alive = false; if (raf) cancelAnimationFrame(raf); raf = 0; io.disconnect();
      document.removeEventListener('visibilitychange', onVis); reduceMQ.removeEventListener('change', onReduce);
      cv.removeEventListener('pointermove', onMove); cv.removeEventListener('pointerdown', onDown);
      cv.removeEventListener('pointerleave', onLeave); cv.removeEventListener('pointercancel', onLeave); cv.removeEventListener('pointerup', onUp);
    }
  };
}

/* ------------------------------------------------------------------------------------------
   The element
   ------------------------------------------------------------------------------------------ */
const DEFAULT_LAYERS = { trunks: ['L_traces', 'L_pads'], chips: 'L_chips', pads: 'L_pads' };
const REBUILD = new Set(['tile', 'tile-size', 'effect', 'halo', 'wire-glow', 'trunk-layers', 'chip-layer', 'pad-layer', 'class', 'style', 'intro']);

class CircuitTitle extends HTMLElement {
  static observedAttributes = ['tile', 'tile-size', 'effect', 'speed', 'fade', 'fade-sweep', 'pause', 'brightness', 'touch-size', 'nodes', 'wire-glow', 'joins', 'glints', 'halo', 'idle-sparks', 'intro', 'trunk-layers', 'chip-layer', 'pad-layer', 'class', 'style'];

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>
      :host{display:block;position:relative}
      :host([hidden]){display:none}
      .box{position:relative}
      canvas{position:absolute;display:block;touch-action:pan-y pinch-zoom;-webkit-tap-highlight-color:transparent}
      /* the real text stays in the page for screen readers and search engines, but is drawn by the canvas and cannot
         be selected */
      .text{position:absolute;inset:0;color:transparent;overflow:hidden;pointer-events:none;user-select:none}
      :host(:not([data-ready])) .text{position:static;color:inherit}
      :host(:not([data-ready])) canvas{visibility:hidden}
    </style><div class="box" part="box"><div class="text"><slot></slot></div><canvas part="canvas" aria-hidden="true"></canvas></div>`;
    this._cv = root.querySelector('canvas'); this._box = root.querySelector('.box');
    this._engine = null; this._key = ''; this._q = 0;
  }

  /* the tile's SVG as text, if you'd rather not load it from a URL */
  set tileSvg(text) { this._tileText = text; this._schedule(true); }
  get tileSvg() { return this._tileText || null; }

  _options() {
    const fadeS = num(this.getAttribute('fade'), Math.log(.05) / Math.log(.95) / 60 * .75);
    const list = (name, d) => { const v = this.getAttribute(name); return v ? v.trim().split(/[\s,]+/) : d; };
    const layers = { trunks: list('trunk-layers', DEFAULT_LAYERS.trunks), chips: this.getAttribute('chip-layer') || DEFAULT_LAYERS.chips, pads: this.getAttribute('pad-layer') || DEFAULT_LAYERS.pads };
    return {
      tile: this.getAttribute('tile') || '', layers,
      tileSize: Math.max(60, num(this.getAttribute('tile-size'), 360)),
      effect: (this.getAttribute('effect') || 'auto').toLowerCase(),
      speed: Math.max(.05, num(this.getAttribute('speed'), 49.5) / 66),
      fadeSeconds: Math.max(.05, fadeS),
      fade: Math.exp(Math.log(.05) * .75 / (60 * Math.max(.05, fadeS))),
      pause: Math.max(0, num(this.getAttribute('pause'), 400)),
      /* the longest the dark takes to travel back to the pointer's last position, in seconds */
      sweep: Math.max(0, num(this.getAttribute('fade-sweep'), 1.2)),
      level: Math.min(1, Math.max(.05, num(this.getAttribute('brightness'), .45))),
      radius: Math.max(2, num(this.getAttribute('touch-size'), 10)),
      nodes: flag(this, 'nodes', true), wglow: flag(this, 'wire-glow', true), jump: flag(this, 'joins', true), glints: flag(this, 'glints', true),
      halo: flag(this, 'halo', false), sparks: flag(this, 'idle-sparks', false), intro: flag(this, 'intro', false)
    };
  }
  /* the computed style, text and width the drawing most often depends on; after any other change, call refresh() */
  _styleKey() {
    const cs = getComputedStyle(this), p = k => cs.getPropertyValue(k);
    return [cs.color, cs.fontFamily, cs.fontSize, cs.fontWeight, cs.fontStyle, cs.lineHeight, cs.letterSpacing, cs.textAlign, cs.textTransform, cs.direction,
      p('--circuit-line'), p('--circuit-line-opacity'), p('--circuit-glow'), p('--circuit-color'), (this.textContent || '').replace(/\s+/g, ' ').trim(), this.clientWidth].join('|');
  }
  _schedule(force) {
    clearTimeout(this._q);
    this._q = setTimeout(() => {
      if (!this.isConnected || !this._engine) return;
      const key = this._styleKey();
      if (!force && key === this._key && this._engine.fontOk) return;
      this._key = key;
      const o = this._options();
      if (this._tileText) { loadTileText(o, this._tileText); }
      if (!o.tile) return;
      this._engine.build(o).then(ok => { if (ok) this.setAttribute('data-ready', ''); });
    }, force ? 0 : 60);
  }

  connectedCallback() {
    this._engine = createEngine(this, this._cv, this._box);
    this._schedule(true);
    setTimeout(() => { if (this.isConnected && !this.getAttribute('tile') && !this._tileText) console.warn('<circuit-title>: set the tile attribute to the URL of your circuit SVG'); }, 1500);
    let lastW = this.clientWidth;
    this._ro = new ResizeObserver(() => { const w = this.clientWidth; if (w && Math.abs(w - lastW) > 1) { lastW = w; this._schedule(); } });
    this._ro.observe(this);
    /* theme switches: a media query, or a class/attribute on <html> or <body> */
    this._check = () => this._schedule();
    darkMQ.addEventListener('change', this._check);
    this._mo = new MutationObserver(this._check);
    this._mo.observe(document.documentElement, { attributes: true });
    if (document.body) this._mo.observe(document.body, { attributes: true });
    /* text edits */
    this._to = new MutationObserver(this._check);
    this._to.observe(this, { childList: true, characterData: true, subtree: true });
    /* web fonts arriving after the first draw */
    this._fl = () => { if (this._engine && !this._engine.fontOk) this._schedule(true); };
    document.fonts.addEventListener('loadingdone', this._fl);
  }
  disconnectedCallback() {
    clearTimeout(this._q);
    this._engine?.destroy(); this._engine = null;
    this._ro?.disconnect(); this._mo?.disconnect(); this._to?.disconnect();
    darkMQ.removeEventListener('change', this._check);
    document.fonts.removeEventListener('loadingdone', this._fl);
    this.removeAttribute('data-ready');
  }
  attributeChangedCallback(name, a, b) {
    if (!this._engine || a === b) return;
    if (REBUILD.has(name)) this._schedule(name !== 'class' && name !== 'style');
    else this._engine.setOptions(this._options());
  }

  /** Light the wires at a point, given in CSS px from the element's top left corner. */
  pulse(x, y) { this._engine?.pulse(x, y); }
  /** Light a few random spots. */
  sparkle(count) { this._engine?.sparkle(count); }
  /** Redraw after changing something the element can't see, such as a font loaded another way. */
  refresh() { this._schedule(true); }
}

/* a tile given as text (the tileSvg property) is registered under a private URL-like key */
let inlineId = 0;
const inlineIds = new Map();
function loadTileText(o, text) {
  if (!inlineIds.has(text)) inlineIds.set(text, ++inlineId);
  o.tile = 'inline:' + inlineIds.get(text);
  const k = o.tile + '|' + JSON.stringify(o.layers);
  if (!TILES.has(k)) TILES.set(k, Promise.resolve().then(() => new TileSource(text, o.layers)));
}

if (!customElements.get('circuit-title')) customElements.define('circuit-title', CircuitTitle);
export { CircuitTitle };
