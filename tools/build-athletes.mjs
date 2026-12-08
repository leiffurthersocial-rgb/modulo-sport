/**
 * Builds the athlete character assets from the Quaternius CC0 sources in assets-src/:
 *   public/assets/models/characters/athlete_m.glb      body + hair/beard variants (webp textures, meshopt)
 *   public/assets/models/characters/athlete_m_kit.png  sports-kit mask (R shirt, G shorts, B 0.5 socks / 1 shoes)
 *   public/assets/models/characters/athlete_anims.glb  curated UAL1 + UAL2 clips (rotation keys + hips translation)
 *
 * The kit mask is generated from the body's rest pose: each texel of the UV
 * layout is classified by its 3D position and bone weights (torso, upper arm,
 * thigh, foot…), so no hand painting is needed.
 *
 * Usage (from the repo root):
 *   npm i --no-save @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer sharp
 *   node tools/build-athletes.mjs [body|anim|all]
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { mergeDocuments, prune, dedup, resample, meshopt, textureCompress, unpartition } from "@gltf-transform/functions";
import { MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";

await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder });
const SRC = path.resolve("assets-src");
const OUT = path.resolve("public/assets/models/characters");

// The exported glTF references a few "*_png.png" normal maps that ship under
// their plain names; stage the sources in a temp dir with those aliases.
const W = fs.mkdtempSync(path.join(os.tmpdir(), "athletes-"));
for (const sub of ["base", "hair"]) {
  fs.mkdirSync(path.join(W, sub));
  for (const f of fs.readdirSync(path.join(SRC, "quaternius-ubc", sub))) fs.copyFileSync(path.join(SRC, "quaternius-ubc", sub, f), path.join(W, sub, f));
}
for (const f of ["T_Hair_1_Normal", "T_Eye_Normal"]) fs.copyFileSync(path.join(W, "base", f + ".png"), path.join(W, "base", f + "_png.png"));

// ---------- matrix helpers (column-major 4x4)
function inv(m) {
  const [a00,a01,a02,a03,a10,a11,a12,a13,a20,a21,a22,a23,a30,a31,a32,a33] = m;
  const b00=a00*a11-a01*a10,b01=a00*a12-a02*a10,b02=a00*a13-a03*a10,b03=a01*a12-a02*a11,b04=a01*a13-a03*a11,b05=a02*a13-a03*a12,
        b06=a20*a31-a21*a30,b07=a20*a32-a22*a30,b08=a20*a33-a23*a30,b09=a21*a32-a22*a31,b10=a21*a33-a23*a31,b11=a22*a33-a23*a32;
  const d = 1/(b00*b11-b01*b10+b02*b09+b03*b08-b04*b07+b05*b06);
  return [(a11*b11-a12*b10+a13*b09)*d,(a02*b10-a01*b11-a03*b09)*d,(a31*b05-a32*b04+a33*b03)*d,(a22*b04-a21*b05-a23*b03)*d,
    (a12*b08-a10*b11-a13*b07)*d,(a00*b11-a02*b08+a03*b07)*d,(a32*b02-a30*b05-a33*b01)*d,(a20*b05-a22*b02+a23*b01)*d,
    (a10*b10-a11*b08+a13*b06)*d,(a01*b08-a00*b10-a03*b06)*d,(a30*b04-a31*b02+a33*b00)*d,(a21*b02-a20*b04-a23*b00)*d,
    (a11*b07-a10*b09-a12*b06)*d,(a00*b09-a01*b07+a02*b06)*d,(a31*b01-a30*b03-a32*b00)*d,(a20*b03-a21*b01+a22*b00)*d];
}

// ---------- kit mask: R = shirt, G = shorts, B = shoes
async function kitMask(doc, bodyNodeName, outFile, opts = {}) {
  const node = doc.getRoot().listNodes().find(n => n.getName() === bodyNodeName);
  const skin = node.getSkin(); const joints = skin.listJoints().map(j => j.getName());
  const ibm = skin.getInverseBindMatrices().getArray();
  const J = {}; joints.forEach((n, i) => { const w = inv(Array.from(ibm.slice(i*16, i*16+16))); J[n] = [w[12], w[13], w[14]]; });
  const armSet = new Set(joints.map((n,i)=>[n,i]).filter(([n]) => /^(upperarm|lowerarm|hand|index|middle|ring|pinky|thumb)/.test(n)).map(([,i])=>i));
  const legSet = new Set(joints.map((n,i)=>[n,i]).filter(([n]) => /^(thigh|calf|foot|ball)/.test(n)).map(([,i])=>i));
  const prim = node.getMesh().listPrimitives()[0];
  const P = prim.getAttribute('POSITION').getArray(), UV = prim.getAttribute('TEXCOORD_0').getArray();
  const JO = prim.getAttribute('JOINTS_0').getArray(), WE = prim.getAttribute('WEIGHTS_0');
  const we = WE.getArray(); const wNorm = WE.getNormalized() ? (WE.getComponentType() === 5121 ? 255 : 65535) : 1;
  const idx = prim.getIndices().getArray();
  const nv = P.length / 3; const arm = new Float32Array(nv), leg = new Float32Array(nv);
  for (let v = 0; v < nv; v++) for (let k = 0; k < 4; k++) { const j = JO[v*4+k], w = we[v*4+k] / wNorm; if (armSet.has(j)) arm[v] += w; if (legSet.has(j)) leg[v] += w; }
  const ys = []; for (let v = 0; v < nv; v++) ys.push(P[v*3+1]);
  console.log(bodyNodeName, 'height', Math.min(...ys).toFixed(3), Math.max(...ys).toFixed(3), 'pelvis', J.pelvis.map(x=>x.toFixed(3)), 'neck', J.neck_01.map(x=>x.toFixed(3)), 'foot', J.foot_l.map(x=>x.toFixed(3)), 'upperarm', J.upperarm_l.map(x=>x.toFixed(3)), 'lowerarm', J.lowerarm_l.map(x=>x.toFixed(3)), 'thigh', J.thigh_l.map(x=>x.toFixed(3)), 'calf', J.calf_l.map(x=>x.toFixed(3)));
  const R = 2048; const img = new Uint8Array(R*R*3); const filled = new Uint8Array(R*R);
  const tParam = (p, a, b) => { const d=[b[0]-a[0],b[1]-a[1],b[2]-a[2]]; return ((p[0]-a[0])*d[0]+(p[1]-a[1])*d[1]+(p[2]-a[2])*d[2])/(d[0]*d[0]+d[1]*d[1]+d[2]*d[2]); };
  const waistY = J.pelvis[1] + (opts.waist ?? 0.03), neckY = J.neck_01[1] - (opts.collar ?? 0.035);
  const classify = (p, a, l) => {
    const side = p[0] >= 0 ? 'l' : 'r';
    if (l > 0.5) {
      if (p[1] < J['foot_' + side][1] + 0.045) return 2;
      if (p[1] < J['foot_' + side][1] + 0.14) return 3;
      if (tParam(p, J['thigh_' + side], J['calf_' + side]) < (opts.shorts ?? 0.5)) return 1;
      return -1;
    }
    if (a > 0.5) return tParam(p, J['upperarm_' + side], J['lowerarm_' + side]) < (opts.sleeve ?? 0.42) ? 0 : -1;
    const nk = J.neck_01, dn = Math.hypot(p[0] - nk[0], (p[2] - nk[2]) * 0.9);
    if (p[1] > nk[1] + 0.02) return -1;
    if (p[1] > nk[1] - 0.075 && dn < 0.082) return -1;
    return p[1] > waistY ? 0 : 1;
  };
  for (let t = 0; t < idx.length; t += 3) {
    const vs = [idx[t], idx[t+1], idx[t+2]];
    const u = vs.map(v => UV[v*2] * R), w = vs.map(v => UV[v*2+1] * R);
    const minx = Math.max(0, Math.floor(Math.min(...u))), maxx = Math.min(R-1, Math.ceil(Math.max(...u)));
    const miny = Math.max(0, Math.floor(Math.min(...w))), maxy = Math.min(R-1, Math.ceil(Math.max(...w)));
    const den = (w[1]-w[2])*(u[0]-u[2]) + (u[2]-u[1])*(w[0]-w[2]); if (Math.abs(den) < 1e-12) continue;
    for (let y = miny; y <= maxy; y++) for (let x = minx; x <= maxx; x++) {
      const px = x + 0.5, py = y + 0.5;
      let b0 = ((w[1]-w[2])*(px-u[2]) + (u[2]-u[1])*(py-w[2])) / den, b1 = ((w[2]-w[0])*(px-u[2]) + (u[0]-u[2])*(py-w[2])) / den, b2 = 1 - b0 - b1;
      if (b0 < -0.01 || b1 < -0.01 || b2 < -0.01) continue;
      const p = [0,1,2].map(c => b0*P[vs[0]*3+c] + b1*P[vs[1]*3+c] + b2*P[vs[2]*3+c]);
      const c = classify(p, b0*arm[vs[0]]+b1*arm[vs[1]]+b2*arm[vs[2]], b0*leg[vs[0]]+b1*leg[vs[1]]+b2*leg[vs[2]]);
      const o = (y*R + x); filled[o] = 1; if (c === 3) img[o*3 + 2] = 128; else if (c >= 0) img[o*3 + c] = 255;
    }
  }
  // Dilate into unfilled texels so filtering never bleeds skin into kit at UV seams.
  for (let pass = 0; pass < 12; pass++) {
    const nf = filled.slice();
    for (let y = 0; y < R; y++) for (let x = 0; x < R; x++) { const o = y*R+x; if (filled[o]) continue;
      for (const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]) { const xx=x+dx, yy=y+dy; if (xx<0||yy<0||xx>=R||yy>=R) continue; const q=yy*R+xx; if (filled[q]) { img[o*3]=img[q*3]; img[o*3+1]=img[q*3+1]; img[o*3+2]=img[q*3+2]; nf[o]=1; break; } } }
    filled.set(nf);
  }
  await sharp(Buffer.from(img), { raw: { width: R, height: R, channels: 3 } }).resize(512, 512, { kernel: 'lanczos3' }).png({ compressionLevel: 9, palette: false }).toFile(outFile);
  console.log('mask ->', outFile);
  // Per-vertex class too (0 shirt, 1 shorts, ...), for loosening the kit.
  const cls = new Int8Array(nv);
  for (let v = 0; v < nv; v++) cls[v] = classify([P[v*3], P[v*3+1], P[v*3+2]], arm[v], leg[v]);
  return { prim, cls, J };
}

// ---------- loose kit: the kit is painted on a muscular body, so the shirt (and
// shorts) would show every ab. Smooth those regions (filling the grooves, never
// shrinking) and push them a little off the body so they read as fabric.
function loosenKit(prim, cls, J) {
  const posA = prim.getAttribute('POSITION'); const P = posA.getArray();
  const nv = P.length / 3; const idx = prim.getIndices().getArray();
  // Weld UV-seam duplicates so the surface stays closed.
  const key = new Map(); const canon = new Int32Array(nv);
  for (let v = 0; v < nv; v++) { const k = `${Math.round(P[v*3]*1e5)},${Math.round(P[v*3+1]*1e5)},${Math.round(P[v*3+2]*1e5)}`; let c = key.get(k); if (c === undefined) { c = v; key.set(k, v); } canon[v] = c; }
  const nb = Array.from({ length: nv }, () => new Set());
  for (let t = 0; t < idx.length; t += 3) for (let i = 0; i < 3; i++) { const a = canon[idx[t+i]], b = canon[idx[t+(i+1)%3]]; nb[a].add(b); nb[b].add(a); }
  // Kit weight per canonical vertex (1 shirt/shorts), softened at the hems.
  let w = new Float32Array(nv);
  for (let v = 0; v < nv; v++) if (cls[v] === 0 || cls[v] === 1) w[canon[v]] = 1;
  for (let it = 0; it < 2; it++) { const n = w.slice(); for (let v = 0; v < nv; v++) { if (canon[v] !== v || !nb[v].size) continue; let s = w[v]; for (const u of nb[v]) s += w[u]; n[v] = s / (nb[v].size + 1); } w = n; }
  // Vertex normals (area weighted) of the original surface.
  const normals = (pos) => { const N = new Float32Array(nv*3);
    for (let t = 0; t < idx.length; t += 3) { const [a,b,c] = [canon[idx[t]], canon[idx[t+1]], canon[idx[t+2]]];
      const e1 = [0,1,2].map(k => pos[b*3+k]-pos[a*3+k]), e2 = [0,1,2].map(k => pos[c*3+k]-pos[a*3+k]);
      const n = [e1[1]*e2[2]-e1[2]*e2[1], e1[2]*e2[0]-e1[0]*e2[2], e1[0]*e2[1]-e1[1]*e2[0]];
      for (const v of [a,b,c]) for (let k = 0; k < 3; k++) N[v*3+k] += n[k]; }
    for (let v = 0; v < nv; v++) { const l = Math.hypot(N[v*3],N[v*3+1],N[v*3+2]) || 1; for (let k = 0; k < 3; k++) N[v*3+k] /= l; } return N; };
  const N0 = normals(P);
  let S = Float32Array.from(P);
  for (let it = 0; it < 14; it++) { const n = S.slice();
    for (let v = 0; v < nv; v++) { if (canon[v] !== v || w[v] <= 0 || !nb[v].size) continue;
      const m = [0,0,0]; for (const u of nb[v]) for (let k = 0; k < 3; k++) m[k] += S[u*3+k];
      for (let k = 0; k < 3; k++) n[v*3+k] = S[v*3+k] + 0.6 * (m[k] / nb[v].size - S[v*3+k]); }
    S = n; }
  let moved = 0;
  const Q = Float32Array.from(P);
  for (let v = 0; v < nv; v++) { const c = canon[v]; const wv = w[c]; if (wv <= 0) continue;
    const d = [0,1,2].map(k => S[c*3+k] - P[c*3+k]); const n = [N0[c*3], N0[c*3+1], N0[c*3+2]];
    const dn = Math.max(0, d[0]*n[0] + d[1]*n[1] + d[2]*n[2]); // fill grooves, never shrink
    // Torso gets more room than the sleeves / shorts legs.
    const y = P[c*3+1]; const torso = y > J.pelvis[1] - 0.02 && Math.abs(P[c*3]) < 0.2 ? 1 : 0.6;
    const off = (dn + 0.009 * torso + 0.004) * wv;
    for (let k = 0; k < 3; k++) Q[v*3+k] = P[c*3+k] + n[k] * off;
    moved++; }
  posA.setArray(Q);
  // Fresh normals for the loosened surface, copied to every seam duplicate.
  const N1 = normals(Q); const nA = prim.getAttribute('NORMAL'); const NA = nA.getArray();
  for (let v = 0; v < nv; v++) { const c = canon[v]; if (w[c] <= 0) continue; for (let k = 0; k < 3; k++) NA[v*3+k] = N1[c*3+k]; }
  nA.setArray(NA);
  console.log('loosened kit vertices:', moved);
}

async function buildBody(key, baseFile, bodyNode, hairs, maskOpts) {
  const doc = await io.read(`${W}/base/${baseFile}`);
  const root = doc.getRoot(); const skin = root.listSkins()[0]; const armature = root.listScenes()[0].listChildren()[0];
  const baseJoints = skin.listJoints().map(j => j.getName());
  const km = await kitMask(doc, bodyNode, `${OUT}/athlete_${key}_kit.png`, maskOpts);
  loosenKit(km.prim, km.cls, km.J);
  for (const h of hairs) {
    const hd = await io.read(`${W}/hair/${h}.gltf`);
    const hj = hd.getRoot().listSkins()[0].listJoints().map(j => j.getName());
    if (hj.join() !== baseJoints.join()) throw new Error('joint order differs for ' + h);
    const before = new Set(root.listNodes());
    mergeDocuments(doc, hd);
    const added = root.listNodes().filter(n => !before.has(n));
    const meshNode = added.find(n => n.getMesh());
    meshNode.setName(h); meshNode.setSkin(skin);
    armature.addChild(meshNode);
    // drop the merged scenes/armatures
    for (const sc of root.listScenes().slice(1)) sc.dispose();
  }
  for (const s of root.listSkins()) if (s !== skin) s.dispose();
  // remove orphaned hair joint hierarchies (nodes not reachable from the main scene)
  const reach = new Set(); const walk = n => { reach.add(n); n.listChildren().forEach(walk); }; root.listScenes()[0].listChildren().forEach(walk);
  for (const n of root.listNodes()) if (!reach.has(n)) n.dispose();
  await doc.transform(
    dedup(), prune(),
    textureCompress({ encoder: sharp, targetFormat: 'webp', slots: /^(baseColor|normal)/, pattern: /Superhero/i, resize: [1024, 1024], quality: 85 }),
    textureCompress({ encoder: sharp, targetFormat: 'webp', slots: /metallicRoughness/, resize: [512, 512], quality: 80 }),
    textureCompress({ encoder: sharp, targetFormat: 'webp', pattern: /Hair|Eye/i, resize: [512, 512], quality: 82 }),
    unpartition(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  );
  console.log(key, 'nodes with mesh:', root.listNodes().filter(n=>n.getMesh()).map(n=>n.getName()+':'+n.getMesh().listPrimitives().map(p=>p.getMaterial()?.getName()).join('/')).join(' '));
  await io.write(`${OUT}/athlete_${key}.glb`, doc);
}

async function buildAnims() {
  const keep1 = ['Idle_Loop','Walk_Loop','Jog_Fwd_Loop','Sprint_Loop','Spell_Simple_Shoot','Pistol_Aim_Neutral','Pistol_Aim_Up','Pistol_Aim_Down','Jump_Start','Jump_Loop','Jump_Land','Dance_Loop','Sword_Idle','Hit_Chest','Roll','Crouch_Idle_Loop','Punch_Jab','Punch_Cross','Hit_Head','Death01','Interact'];
  const keep2 = ['OverhandThrow','Hit_Knockback','Idle_FoldArms_Loop','Yes','NinjaJump_Start','NinjaJump_Idle_Loop','NinjaJump_Land','Slide_Start','Slide_Loop','Slide_Exit','LayToIdle','Shield_Dash','Idle_No_Loop','Melee_Hook','Sword_Block','Idle_Shield_Loop'];
  const doc = await io.read(path.join(SRC, 'quaternius-ual/UAL1_Standard.glb'));
  const src2 = await io.read(path.join(SRC, 'quaternius-ual2/UAL2_Standard.glb'));
  const root = doc.getRoot(); const buf = root.listBuffers()[0];
  const byName = Object.fromEntries(root.listNodes().map(n => [n.getName(), n]));
  for (const a of root.listAnimations()) if (!keep1.includes(a.getName())) a.dispose();
  const copyAcc = acc => doc.createAccessor().setType(acc.getType()).setArray(acc.getArray().slice()).setBuffer(buf).setNormalized(acc.getNormalized());
  for (const a of src2.getRoot().listAnimations()) {
    if (!keep2.includes(a.getName())) continue;
    const na = doc.createAnimation(a.getName());
    for (const ch of a.listChannels()) {
      const s = ch.getSampler(); const target = byName[ch.getTargetNode().getName()]; if (!target) continue;
      const ns = doc.createAnimationSampler().setInput(copyAcc(s.getInput())).setOutput(copyAcc(s.getOutput())).setInterpolation(s.getInterpolation());
      na.addSampler(ns).addChannel(doc.createAnimationChannel().setTargetNode(target).setTargetPath(ch.getTargetPath()).setSampler(ns));
    }
  }
  // Retarget-friendly: rotations everywhere, translation only on the hips; no scale keys.
  for (const a of root.listAnimations()) for (const ch of a.listChannels()) {
    const p = ch.getTargetPath(), n = ch.getTargetNode().getName();
    if (p === 'scale' || (p === 'translation' && n !== 'pelvis')) { const s = ch.getSampler(); ch.dispose(); s.dispose(); }
  }
  for (const m of root.listMeshes()) m.dispose();
  for (const n of root.listNodes()) if (n.getSkin()) n.dispose();
  await doc.transform(resample({ tolerance: 1e-3 }), prune({ keepLeaves: true }), dedup(), meshopt({ encoder: MeshoptEncoder, level: 'high' }));
  console.log('anims', root.listAnimations().length, root.listAnimations().map(a => a.getName() + ':' + a.listChannels()[0].getSampler().getInput().getMax([])[0].toFixed(2)).join(' '));
  await io.write(`${OUT}/athlete_anims.glb`, doc);
}

const what = process.argv[2] ?? 'all';
if (what === 'all' || what === 'body') {
  await buildBody('m', 'Superhero_Male_FullBody.gltf', 'SuperHero_Male', ['Hair_SimpleParted', 'Hair_Buzzed', 'Hair_Beard'], {});
}
if (what === 'all' || what === 'anim') await buildAnims();
fs.rmSync(W, { recursive: true, force: true });
