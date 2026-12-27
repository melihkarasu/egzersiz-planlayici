/**
 * TalktoFitPlayer3D — Sıfır Bağımlılıklı Saf WebGL2 + Vanilla JS 3D Egzersiz Oynatıcısı
 * Format: TTF1 (talktofit-3d-exercises, MIT License; gym3d equipment MIT License)
 * Hiçbir harici kütüphane (Three.js vb.) kullanılmaz.
 */
(function (global) {
  'use strict';

  const TTF1_MAGIC = 0x54544631; // "TTF1"
  const MAX_CLIP_BYTES = 12 * 1024 * 1024;
  const MAX_RIG_BYTES = 8 * 1024 * 1024;
  const MAX_FRAMES = 3600;
  const FOV_DEG = 6;
  const GOOD_COLOR = [0x03 / 255, 0xd1 / 255, 0x73 / 255];
  const BAD_COLOR = [0xff / 255, 0x24 / 255, 0x17 / 255];
  const STEEL_COLORS = new Set([0xd4dcde, 0xbac1c2]);

  function easeSmooth(t) {
    return t * t * (3 - 2 * t);
  }

  function prefersReducedMotion() {
    try {
      return Boolean(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (_) {
      return false;
    }
  }

  function hexToRgb(hex) {
    if (Array.isArray(hex) && hex.length >= 3) return [hex[0], hex[1], hex[2]];
    let n = 0xff5a4e;
    if (typeof hex === 'number') {
      n = hex;
    } else if (typeof hex === 'string') {
      const cleaned = hex.replace(/^#/, '');
      if (/^[0-9a-fA-F]{6}$/.test(cleaned)) n = parseInt(cleaned, 16);
    }
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }

  // -----------------------------------------------------------
  // Minimal Vec3 / Quat / Mat4 Yardımcıları
  // -----------------------------------------------------------

  function v3Norm(out, x, y, z) {
    const l = Math.hypot(x, y, z) || 1;
    out[0] = x / l; out[1] = y / l; out[2] = z / l;
    return out;
  }

  function v3Cross(out, a, b) {
    const ax = a[0], ay = a[1], az = a[2];
    const bx = b[0], by = b[1], bz = b[2];
    out[0] = ay * bz - az * by;
    out[1] = az * bx - ax * bz;
    out[2] = ax * by - ay * bx;
    return out;
  }

  function qNorm(out) {
    const l = Math.hypot(out[0], out[1], out[2], out[3]) || 1;
    out[0] /= l; out[1] /= l; out[2] /= l; out[3] /= l;
    return out;
  }

  function qMul(out, a, b) {
    const ax = a[0], ay = a[1], az = a[2], aw = a[3];
    const bx = b[0], by = b[1], bz = b[2], bw = b[3];
    out[0] = ax * bw + aw * bx + ay * bz - az * by;
    out[1] = ay * bw + aw * by + az * bx - ax * bz;
    out[2] = az * bw + aw * bz + ax * by - ay * bx;
    out[3] = aw * bw - ax * bx - ay * by - az * bz;
    return out;
  }

  function qSlerp(out, a, b, t) {
    let bx = b[0], by = b[1], bz = b[2], bw = b[3];
    let cosHalf = a[0] * bx + a[1] * by + a[2] * bz + a[3] * bw;
    if (cosHalf < 0) {
      cosHalf = -cosHalf;
      bx = -bx; by = -by; bz = -bz; bw = -bw;
    }
    if (cosHalf >= 0.99995) {
      out[0] = a[0] + t * (bx - a[0]);
      out[1] = a[1] + t * (by - a[1]);
      out[2] = a[2] + t * (bz - a[2]);
      out[3] = a[3] + t * (bw - a[3]);
      return qNorm(out);
    }
    const half = Math.acos(Math.min(1, cosHalf));
    const sinHalf = Math.sqrt(1 - cosHalf * cosHalf);
    const wa = Math.sin((1 - t) * half) / sinHalf;
    const wb = Math.sin(t * half) / sinHalf;
    out[0] = a[0] * wa + bx * wb;
    out[1] = a[1] * wa + by * wb;
    out[2] = a[2] * wa + bz * wb;
    out[3] = a[3] * wa + bw * wb;
    return out;
  }

  function qApplyV3(out, vx, vy, vz, q) {
    const qx = q[0], qy = q[1], qz = q[2], qw = q[3];
    const ix = qw * vx + qy * vz - qz * vy;
    const iy = qw * vy + qz * vx - qx * vz;
    const iz = qw * vz + qx * vy - qy * vx;
    const iw = -qx * vx - qy * vy - qz * vz;
    out[0] = ix * qw + iw * -qx + iy * -qz - iz * -qy;
    out[1] = iy * qw + iw * -qy + iz * -qx - ix * -qz;
    out[2] = iz * qw + iw * -qz + ix * -qy - iy * -qx;
    return out;
  }

  // Row-major 3x4 -> quaternion
  function qFromRowMajor3x4(m, k, out) {
    const m00 = m[k], m01 = m[k + 1], m02 = m[k + 2];
    const m10 = m[k + 4], m11 = m[k + 5], m12 = m[k + 6];
    const m20 = m[k + 8], m21 = m[k + 9], m22 = m[k + 10];
    const tr = m00 + m11 + m22;
    if (tr > 0) {
      const s = 0.5 / Math.sqrt(tr + 1.0);
      out[3] = 0.25 / s;
      out[0] = (m21 - m12) * s;
      out[1] = (m02 - m20) * s;
      out[2] = (m10 - m01) * s;
    } else if (m00 > m11 && m00 > m22) {
      const s = 2.0 * Math.sqrt(1.0 + m00 - m11 - m22);
      out[3] = (m21 - m12) / s;
      out[0] = 0.25 * s;
      out[1] = (m01 + m10) / s;
      out[2] = (m02 + m20) / s;
    } else if (m11 > m22) {
      const s = 2.0 * Math.sqrt(1.0 + m11 - m00 - m22);
      out[3] = (m02 - m20) / s;
      out[0] = (m01 + m10) / s;
      out[1] = 0.25 * s;
      out[2] = (m12 + m21) / s;
    } else {
      const s = 2.0 * Math.sqrt(1.0 + m22 - m00 - m11);
      out[3] = (m10 - m01) / s;
      out[0] = (m02 + m20) / s;
      out[1] = (m12 + m21) / s;
      out[2] = 0.25 * s;
    }
    return qNorm(out);
  }

  function qFromBasis(xAxis, yAxis, zAxis, out) {
    const m = [
      xAxis[0], yAxis[0], zAxis[0], 0,
      xAxis[1], yAxis[1], zAxis[1], 0,
      xAxis[2], yAxis[2], zAxis[2], 0
    ];
    return qFromRowMajor3x4(m, 0, out);
  }

  function qFromUnitVectors(from, to, out) {
    let r = from[0] * to[0] + from[1] * to[1] + from[2] * to[2] + 1;
    if (r < 1e-6) {
      r = 0;
      if (Math.abs(from[0]) > Math.abs(from[2])) {
        out[0] = -from[1]; out[1] = from[0]; out[2] = 0; out[3] = r;
      } else {
        out[0] = 0; out[1] = -from[2]; out[2] = from[1]; out[3] = r;
      }
    } else {
      out[0] = from[1] * to[2] - from[2] * to[1];
      out[1] = from[2] * to[0] - from[0] * to[2];
      out[2] = from[0] * to[1] - from[1] * to[0];
      out[3] = r;
    }
    return qNorm(out);
  }

  // Column-major 4x4 TRS matrix
  function m4FromTRS(out, tx, ty, tz, qx, qy, qz, qw, sx, sy, sz) {
    const x2 = qx + qx, y2 = qy + qy, z2 = qz + qz;
    const xx = qx * x2, xy = qx * y2, xz = qx * z2;
    const yy = qy * y2, yz = qy * z2, zz = qz * z2;
    const wx = qw * x2, wy = qw * y2, wz = qw * z2;
    out[0] = (1 - (yy + zz)) * sx;
    out[1] = (xy + wz) * sx;
    out[2] = (xz - wy) * sx;
    out[3] = 0;
    out[4] = (xy - wz) * sy;
    out[5] = (1 - (xx + zz)) * sy;
    out[6] = (yz + wx) * sy;
    out[7] = 0;
    out[8] = (xz + wy) * sz;
    out[9] = (yz - wx) * sz;
    out[10] = (1 - (xx + yy)) * sz;
    out[11] = 0;
    out[12] = tx;
    out[13] = ty;
    out[14] = tz;
    out[15] = 1;
    return out;
  }

  function m4Identity(out) {
    out.fill(0);
    out[0] = out[5] = out[10] = out[15] = 1;
    return out;
  }

  function m4Perspective(out, fovDeg, aspect, near, far) {
    const f = 1.0 / Math.tan((fovDeg * Math.PI) / 360);
    const nf = 1 / (near - far);
    out.fill(0);
    out[0] = f / (aspect || 1);
    out[5] = f;
    out[10] = (far + near) * nf;
    out[11] = -1;
    out[14] = 2 * far * near * nf;
    return out;
  }

  function m4LookAt(out, eye, target, up) {
    let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
    let len = Math.hypot(zx, zy, zz) || 1;
    zx /= len; zy /= len; zz /= len;
    let xx = up[1] * zz - up[2] * zy;
    let xy = up[2] * zx - up[0] * zz;
    let xz = up[0] * zy - up[1] * zx;
    len = Math.hypot(xx, xy, xz);
    if (len < 1e-6) {
      xx = 1; xy = 0; xz = 0;
    } else {
      xx /= len; xy /= len; xz /= len;
    }
    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;
    out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
    out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
    out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
    out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
    out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
    out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
    out[15] = 1;
    return out;
  }

  function m4Mul(out, a, b) {
    for (let c = 0; c < 4; c++) {
      const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
      out[c * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
      out[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
      out[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
      out[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
    return out;
  }

  // -----------------------------------------------------------
  // TTF1 Asset Reader & Library
  // -----------------------------------------------------------

  class Asset {
    constructor(header, bytes, start) {
      this.header = header || {};
      this.bytes = bytes;
      this.start = start || 0;
    }
    has(key) {
      return Boolean(this.header.layout && Object.prototype.hasOwnProperty.call(this.header.layout, key));
    }
    array(key, Type) {
      if (!this.has(key)) throw new Error('Eksik bölüm: ' + key);
      const span = this.header.layout[key];
      const offset = span[0];
      const size = span[1];
      const from = this.start + offset;
      if (offset < 0 || size < 0 || from + size > this.bytes.byteLength || size % Type.BYTES_PER_ELEMENT !== 0) {
        throw new Error('Bozuk bölüm: ' + key);
      }
      return new Type(this.bytes, from, size / Type.BYTES_PER_ELEMENT);
    }
    floats(key) {
      return this.array(key, Float32Array);
    }
  }

  function readClip(bytes) {
    if (!bytes || bytes.byteLength < 16 || bytes.byteLength > MAX_CLIP_BYTES) {
      throw new Error('Geçersiz TTF1 klip boyutu.');
    }
    const view = new DataView(bytes);
    if (view.getUint32(0, false) !== TTF1_MAGIC) {
      throw new Error('Geçerli bir TTF1 klibi değil.');
    }
    const start = view.getUint32(4, true);
    if (start < 16 || start % 16 !== 0 || start >= bytes.byteLength) {
      throw new Error('Bozuk TTF1 başlık konumu.');
    }
    const headerText = new TextDecoder().decode(new Uint8Array(bytes, 8, start - 8));
    const header = JSON.parse(headerText);
    if (!header || typeof header !== 'object' || !header.layout || !header.paths) {
      throw new Error('Eksik TTF1 başlık verisi.');
    }
    return new Asset(header, bytes, start);
  }

  async function fetchChecked(url, signal, maxBytes) {
    const res = await fetch(url, { signal });
    if (!res.ok) throw new Error('HTTP ' + res.status + ' (' + url + ')');
    if (maxBytes) {
      const len = Number(res.headers.get('content-length') || 0);
      if (len > maxBytes) throw new Error('Dosya boyut sınırı aşıldı.');
    }
    return res;
  }

  class Library {
    constructor(base) {
      this.base = String(base || '').replace(/\/$/, '');
      this.shared = new Map();
    }
    async clip(id, sex, signal) {
      if (!/^[a-z0-9-]+$/.test(id) || (sex !== 'male' && sex !== 'female')) {
        throw new Error('Geçersiz egzersiz kimliği.');
      }
      const res = await fetchChecked(this.base + '/clips/' + id + '-' + sex + '.bin', signal, MAX_CLIP_BYTES);
      return readClip(await res.arrayBuffer());
    }
    rig(name) {
      return this.pair('rigs', name, MAX_RIG_BYTES);
    }
    equipment(name) {
      return this.pair('equipment', name, MAX_RIG_BYTES);
    }
    skin(sex) {
      return this.base + '/skins/' + (sex === 'female' ? 'female' : 'male') + '.jpg';
    }
    pair(folder, name, maxBytes) {
      if (!/^[a-z0-9-]+$/.test(name)) {
        return Promise.reject(new Error('Geçersiz varlık adı: ' + name));
      }
      const path = this.base + '/' + folder + '/' + name;
      let p = this.shared.get(path);
      if (!p) {
        p = Promise.all([
          fetchChecked(path + '.json', undefined, 512 * 1024).then(r => r.json()),
          fetchChecked(path + '.bin', undefined, maxBytes).then(r => r.arrayBuffer())
        ]).then(([header, bytes]) => new Asset(header, bytes));
        p.catch(() => this.shared.delete(path));
        this.shared.set(path, p);
      }
      return p;
    }
  }

  // -----------------------------------------------------------
  // Skinning Motoru (Dual-Quaternion + Linear Blend)
  // -----------------------------------------------------------

  function makeJoint(name, rig, torso) {
    const female = rig.endsWith('-female');
    const open = rig.includes('-palm-');
    const height = female ? 1.71 : 1.82;
    const s = name.endsWith('L') ? -1 : 1;
    const at = (x, y, z) => [s * x * height, y * height, z * height];
    const joint = { name, pivot: null, rest: [0, 0, 0, 1], origin: [0, 0, 0] };
    if (name.startsWith('upper')) joint.pivot = female ? at(0.081, 0.795, -0.039) : at(0.106, 0.782, -0.029);
    if (name.startsWith('fore')) joint.pivot = female ? at(0.132, 0.646, -0.035) : at(0.162, 0.641, -0.032);
    if (name.startsWith('grip')) {
      const along = v3Norm([0, 0, 0], s * (open ? 0.38 : female ? 0.43 : 0.35), -1, open ? 0.12 : 0.1);
      const refZ = [0, 0, open ? -1 : 1];
      const side = v3Cross([0, 0, 0], along, refZ);
      v3Norm(side, side[0], side[1], side[2]);
      const third = v3Cross([0, 0, 0], side, along);
      qFromBasis(side, along, third, joint.rest);
      const baseOrigin = female ? at(0.184, 0.541, 0) : at(0.212, 0.52, -0.004);
      const offset = qApplyV3([0, 0, 0], 0, 0.09, open ? 0 : 0.015, joint.rest);
      joint.origin = [baseOrigin[0] + offset[0], baseOrigin[1] + offset[1], baseOrigin[2] + offset[2]];
      joint.pivot = [0, 0, 0];
    }
    if (torso && (name === 'spine' || name === 'pelvis')) joint.origin[1] = 0.6 * height;
    return joint;
  }

  function applyRow3x4(m, k, p, out) {
    out[0] = m[k] * p[0] + m[k + 1] * p[1] + m[k + 2] * p[2] + m[k + 3];
    out[1] = m[k + 4] * p[0] + m[k + 5] * p[1] + m[k + 6] * p[2] + m[k + 7];
    out[2] = m[k + 8] * p[0] + m[k + 9] * p[1] + m[k + 10] * p[2] + m[k + 11];
    return out;
  }

  function writeRow3x4FromQuatTrans(out, k, q, t) {
    const x = q[0], y = q[1], z = q[2], w = q[3];
    const x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2;
    const yy = y * y2, yz = y * z2, zz = z * z2;
    const wx = w * x2, wy = w * y2, wz = w * z2;
    out[k] = 1 - (yy + zz); out[k + 1] = xy - wz; out[k + 2] = xz + wy; out[k + 3] = t[0];
    out[k + 4] = xy + wz; out[k + 5] = 1 - (xx + zz); out[k + 6] = yz - wx; out[k + 7] = t[1];
    out[k + 8] = xz - wy; out[k + 9] = yz + wx; out[k + 10] = 1 - (xx + yy); out[k + 11] = t[2];
  }

  const _qa = [0, 0, 0, 1], _qb = [0, 0, 0, 1], _qc = [0, 0, 0, 1];
  const _va = [0, 0, 0], _vb = [0, 0, 0];
  const _scratch = new Float64Array(12);

  function blendJoint(a, i, b, j, t, pivot, out, k) {
    if (t <= 0 || t >= 1) {
      const from = t <= 0 ? a : b;
      const at = t <= 0 ? i : j;
      for (let c = 0; c < 12; c++) out[k + c] = from[at + c];
      return;
    }
    qFromRowMajor3x4(a, i, _qa);
    qFromRowMajor3x4(b, j, _qb);
    applyRow3x4(a, i, pivot, _va);
    applyRow3x4(b, j, pivot, _vb);
    qSlerp(_qa, _qa, _qb, t);
    const lx = _va[0] + t * (_vb[0] - _va[0]);
    const ly = _va[1] + t * (_vb[1] - _va[1]);
    const lz = _va[2] + t * (_vb[2] - _va[2]);
    qApplyV3(_vb, pivot[0], pivot[1], pivot[2], _qa);
    _va[0] = lx - _vb[0]; _va[1] = ly - _vb[1]; _va[2] = lz - _vb[2];
    writeRow3x4FromQuatTrans(out, k, _qa, _va);
  }

  class Skin {
    constructor(clip, rig) {
      this.clip = clip;
      const h = clip.header;
      const names = rig.header.joints || [];
      const n = names.length;
      const hasSpine = names.indexOf('spine') >= 0;
      this.joints = names.map(name => makeJoint(name, h.rig, hasSpine));
      this.propJoints = (h.propJoints || []).map(name => {
        const idx = names.indexOf(name);
        if (idx < 0) throw new Error('Bilinmeyen eklem: ' + name);
        if (!this.joints[idx].pivot) this.joints[idx].pivot = [0, 0, 0];
        return idx;
      });
      this.now = new Float64Array(n * 12);
      this.real = new Float64Array(n * 4);
      this.dual = new Float64Array(n * 4);

      this.depth = clip.floats('depth');
      this.frames = this.depth.length;
      if (this.frames < 1 || this.frames > MAX_FRAMES) throw new Error('Geçersiz kare sayısı.');

      this.timings = new Map();
      const timingsObj = h.timings || {};
      for (const mode of Object.keys(timingsObj)) {
        this.timings.set(mode, clip.floats(timingsObj[mode]));
      }

      const movingCount = (h.parts || []).filter(p => p.length === 4).length;
      this.ends = new Float32Array(movingCount * 6);
      this.places = new Float32Array((h.rigid || []).length * 7);
      this.bar = [0, 0, 0];

      this.paths = new Map();
      for (const mode of Object.keys(h.paths)) {
        const key = h.paths[mode];
        const samples = clip.floats(key);
        const keys = samples.length / (12 * n);
        if (!Number.isInteger(keys) || keys < 2) throw new Error('Bozuk hareket yolu: ' + key);
        this.paths.set(mode, {
          samples,
          keys,
          bar: h.prop && !h.propJoints && clip.has(key + 'Bar') ? clip.floats(key + 'Bar') : null,
          parts: movingCount && clip.has(key + 'Parts') ? clip.floats(key + 'Parts') : null,
          rigid: h.rigid && clip.has(key + 'Rigid') ? clip.floats(key + 'Rigid') : null
        });
      }

      this.ramps = new Map();
      for (const mode of h.offsets || []) {
        const middle = clip.has(mode + 'Ramp') ? clip.floats(mode + 'Ramp') : new Float32Array(0);
        const end = clip.floats(mode);
        const ramp = new Float32Array(end.length + middle.length + end.length);
        ramp.set(middle, end.length);
        ramp.set(end, end.length + middle.length);
        this.ramps.set(mode, ramp);
      }

      this.spans = rig.array('spans', Uint8Array);
      this.bones = rig.array('bones', Uint8Array);
      this.bind = rig.floats('bind');
      this.weld = rig.array('weld', Uint16Array);
      this.points = new Float32Array(this.spans.length * 3);
      this.normals = new Float32Array(this.spans.length * 3);
      this.arm = new Uint8Array(this.spans.length);
      this.rest = new Float32Array(this.spans.length * 3);
      this.restMinY = Infinity;
      this.restMaxY = -Infinity;

      for (let i = 0, c = 0; i < this.spans.length; i++) {
        let rx = 0, ry = 0, rz = 0;
        const span = this.spans[i];
        for (let j = 0; j < span; j++, c++) {
          const joint = this.joints[this.bones[c]];
          const w = this.bind[4 * c + 3];
          qApplyV3(_vb, this.bind[4 * c], this.bind[4 * c + 1], this.bind[4 * c + 2], joint.rest);
          rx += _vb[0] + joint.origin[0] * w;
          ry += _vb[1] + joint.origin[1] * w;
          rz += _vb[2] + joint.origin[2] * w;
          if (span > 1 && w > 0 && /^(upper|fore)/.test(joint.name)) this.arm[i] = 1;
        }
        this.rest[3 * i] = rx;
        this.rest[3 * i + 1] = ry;
        this.rest[3 * i + 2] = rz;
        if (ry < this.restMinY) this.restMinY = ry;
        if (ry > this.restMaxY) this.restMaxY = ry;
      }

      const source = rig.array('indices', Uint16Array);
      const faces = clip.array('faces', Uint16Array);
      const used = new Uint8Array(source.length / 3);
      for (let i = 0; i < faces.length; i++) used[faces[i]] = 1;
      const order = new Uint32Array(source.length / 3);
      let cursor = 0;
      for (let f = 0; f < used.length; f++) {
        if (!used[f]) order[cursor++] = f;
      }
      for (let i = 0; i < faces.length; i++) {
        order[cursor++] = faces[i];
      }
      this.indices = new Uint16Array(source.length);
      for (let i = 0; i < order.length; i++) {
        const f = order[i];
        this.indices[3 * i] = source[3 * f];
        this.indices[3 * i + 1] = source[3 * f + 1];
        this.indices[3 * i + 2] = source[3 * f + 2];
      }
      this.triangles = new Uint16Array(this.indices.length);
      for (let i = 0; i < this.indices.length; i++) {
        this.triangles[i] = this.weld[this.indices[i]];
      }

      // Ölçüm pinleri için rest-pose'da anatomik nokta örnekleri
      this.anchorSamples = this.buildAnchorSamples(h.rig.endsWith('-female'));
    }

    get rushes() {
      return this.paths.has('tempo') && !this.timings.has('tempo');
    }

    depthAt(mode, frame, weights) {
      const arr = this.timings.get(mode) || this.depth;
      const value = arr[Math.max(0, Math.min(arr.length - 1, frame))];
      const swKey = this.clip.header.overheadSwitch || '';
      const amount = swKey ? (weights[swKey] || 0) : 0;
      if (amount <= 0 || amount >= 1) return value;
      const t = Math.min(1, Math.min(amount, 1 - amount) / 0.29);
      return value * (1 - t * t * (3 - 2 * t));
    }

    pose(frame, weights) {
      const wMap = weights || { good: 1 };
      const joints = this.joints;
      const n = joints.length;
      const now = this.now;
      const ends = this.ends;
      const places = this.places;
      now.fill(0);
      ends.fill(0);
      places.fill(0);
      this.bar[0] = this.bar[1] = this.bar[2] = 0;
      let total = 0;

      const modes = Object.keys(wMap);
      for (let mi = 0; mi < modes.length; mi++) {
        const mode = modes[mi];
        const weight = wMap[mode];
        if (!(weight > 0)) continue;
        const path = this.paths.get(mode) || this.paths.get('good');
        if (!path) continue;
        const x = this.depthAt(mode, frame, wMap) * (path.keys - 1);
        const key = Math.max(0, Math.min(Math.floor(x), path.keys - 2));
        const t = x - key;

        for (let i = 0; i < n; i++) {
          const a = 12 * (n * key + i);
          const b = a + 12 * n;
          const k = 12 * i;
          const pivot = joints[i].pivot;
          if (pivot && total === 0) {
            blendJoint(path.samples, a, path.samples, b, t, pivot, now, k);
          } else if (pivot) {
            blendJoint(path.samples, a, path.samples, b, t, pivot, _scratch, 0);
            blendJoint(now, k, _scratch, 0, weight / (total + weight), pivot, now, k);
          } else {
            for (let c = 0; c < 12; c++) {
              now[k + c] += weight * (path.samples[a + c] + t * (path.samples[b + c] - path.samples[a + c]));
            }
          }
        }
        total += weight;

        if (path.bar) {
          const bi = 3 * key;
          this.bar[0] += weight * (path.bar[bi] + t * (path.bar[bi + 3] - path.bar[bi]));
          this.bar[1] += weight * (path.bar[bi + 1] + t * (path.bar[bi + 4] - path.bar[bi + 1]));
          this.bar[2] += weight * (path.bar[bi + 2] + t * (path.bar[bi + 5] - path.bar[bi + 2]));
        }
        if (path.parts) {
          const start = ends.length * key;
          for (let c = 0; c < ends.length; c++) {
            const av = path.parts[start + c];
            ends[c] += weight * (av + t * (path.parts[start + ends.length + c] - av));
          }
        }
        if (path.rigid) {
          const start = places.length * key;
          for (let c = 0; c < places.length; c++) {
            const av = path.rigid[start + c];
            places[c] += weight * (av + t * (path.rigid[start + places.length + c] - av));
          }
        }
        const ramp = this.ramps.get(mode);
        if (ramp) {
          const size = 12 * n;
          const steps = ramp.length / size;
          const progress = Math.max(0, Math.min(steps - 1, weight * (steps - 1)));
          const step = Math.min(Math.floor(progress), steps - 2);
          const rt = progress - step;
          for (let c = 0; c < size; c++) {
            const av = ramp[step * size + c];
            now[c] += av + rt * (ramp[(step + 1) * size + c] - av);
          }
        }
      }

      this.bend();
      this.shade();
    }

    hold(joint, outPos, outQuat) {
      const k = 12 * joint;
      outPos[0] = this.now[k + 3];
      outPos[1] = this.now[k + 7];
      outPos[2] = this.now[k + 11];
      qFromRowMajor3x4(this.now, k, outQuat);
    }

    bend() {
      const { joints, now, real, dual, spans, bones, bind, arm, rest, points } = this;
      for (let i = 0; i < joints.length; i++) {
        const k = 12 * i;
        qFromRowMajor3x4(now, k, _qa);
        const jr = joints[i].rest;
        _qb[0] = -jr[0]; _qb[1] = -jr[1]; _qb[2] = -jr[2]; _qb[3] = jr[3];
        qMul(_qa, _qa, _qb);
        qApplyV3(_vb, joints[i].origin[0], joints[i].origin[1], joints[i].origin[2], _qa);
        const vx = now[k + 3] - _vb[0];
        const vy = now[k + 7] - _vb[1];
        const vz = now[k + 11] - _vb[2];
        real[4 * i] = _qa[0]; real[4 * i + 1] = _qa[1]; real[4 * i + 2] = _qa[2]; real[4 * i + 3] = _qa[3];
        _qb[0] = vx * 0.5; _qb[1] = vy * 0.5; _qb[2] = vz * 0.5; _qb[3] = 0;
        qMul(_qc, _qb, _qa);
        dual[4 * i] = _qc[0]; dual[4 * i + 1] = _qc[1]; dual[4 * i + 2] = _qc[2]; dual[4 * i + 3] = _qc[3];
      }

      for (let i = 0, c = 0; i < spans.length; i++) {
        const end = c + spans[i];
        let x = 0, y = 0, z = 0;
        if (arm[i]) {
          let rx = 0, ry = 0, rz = 0, rw = 0, dx = 0, dy = 0, dz = 0, dw = 0;
          for (; c < end; c++) {
            const b = 4 * bones[c];
            let w = bind[4 * c + 3];
            if (rx * real[b] + ry * real[b + 1] + rz * real[b + 2] + rw * real[b + 3] < 0) w = -w;
            rx += w * real[b]; ry += w * real[b + 1]; rz += w * real[b + 2]; rw += w * real[b + 3];
            dx += w * dual[b]; dy += w * dual[b + 1]; dz += w * dual[b + 2]; dw += w * dual[b + 3];
          }
          const len = Math.hypot(rx, ry, rz, rw) || 1;
          _qa[0] = rx / len; _qa[1] = ry / len; _qa[2] = rz / len; _qa[3] = rw / len;
          qApplyV3(_va, rest[3 * i], rest[3 * i + 1], rest[3 * i + 2], _qa);
          _qb[0] = dx / len; _qb[1] = dy / len; _qb[2] = dz / len; _qb[3] = dw / len;
          _qc[0] = -_qa[0]; _qc[1] = -_qa[1]; _qc[2] = -_qa[2]; _qc[3] = _qa[3];
          qMul(_qb, _qb, _qc);
          x = _va[0] + 2 * _qb[0];
          y = _va[1] + 2 * _qb[1];
          z = _va[2] + 2 * _qb[2];
        } else {
          for (; c < end; c++) {
            const k = 12 * bones[c];
            const bx = bind[4 * c], by = bind[4 * c + 1], bz = bind[4 * c + 2], w = bind[4 * c + 3];
            x += now[k] * bx + now[k + 1] * by + now[k + 2] * bz + now[k + 3] * w;
            y += now[k + 4] * bx + now[k + 5] * by + now[k + 6] * bz + now[k + 7] * w;
            z += now[k + 8] * bx + now[k + 9] * by + now[k + 10] * bz + now[k + 11] * w;
          }
        }
        points[3 * i] = x;
        points[3 * i + 1] = y;
        points[3 * i + 2] = z;
      }
    }

    shade() {
      const p = this.points, n = this.normals, tri = this.triangles;
      n.fill(0);
      for (let i = 0; i < tri.length; i += 3) {
        const a = 3 * tri[i], b = 3 * tri[i + 1], c = 3 * tri[i + 2];
        const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
        const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
        const nx = uy * vz - uz * vy;
        const ny = uz * vx - ux * vz;
        const nz = ux * vy - uy * vx;
        n[a] += nx; n[a + 1] += ny; n[a + 2] += nz;
        n[b] += nx; n[b + 1] += ny; n[b + 2] += nz;
        n[c] += nx; n[c + 1] += ny; n[c + 2] += nz;
      }
      for (let i = 0; i < n.length; i += 3) {
        const len = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
        n[i] /= len; n[i + 1] /= len; n[i + 2] /= len;
      }
    }

    buildAnchorSamples(isFemale) {
      const h = isFemale ? 1.71 : 1.82;
      const targets = {
        neck: [0, 0.855 * h, 0.02],
        shoulders: [0, 0.805 * h, -0.02],
        chest: [0, 0.725 * h, 0.11],
        waist: [0, 0.60 * h, 0.095],
        hips: [0, 0.515 * h, 0.09],
        armR: [-0.145 * h, 0.715 * h, 0.0],
        armL: [0.145 * h, 0.715 * h, 0.0],
        forearm: [0.18 * h, 0.58 * h, 0.02],
        thighR: [-0.08 * h, 0.38 * h, 0.06],
        thighL: [0.08 * h, 0.38 * h, 0.06],
        calf: [0.085 * h, 0.175 * h, -0.03]
      };
      const out = {};
      const rest = this.rest;
      const vCount = this.spans.length;
      for (const key of Object.keys(targets)) {
        const t = targets[key];
        let bestIdx = 0;
        let bestD2 = Infinity;
        for (let i = 0; i < vCount; i++) {
          const dx = rest[3 * i] - t[0];
          const dy = rest[3 * i + 1] - t[1];
          const dz = rest[3 * i + 2] - t[2];
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < bestD2) { bestD2 = d2; bestIdx = i; }
        }
        out[key] = bestIdx;
      }
      return out;
    }

    getAnatomicalAnchors() {
      const anchors = {};
      const p = this.points;
      const s = this.anchorSamples;
      for (const key of Object.keys(s)) {
        const vi = s[key];
        anchors[key] = [p[3 * vi], p[3 * vi + 1], p[3 * vi + 2]];
      }
      // Ağırlık etiketi başın hemen üzerinde
      const neck = anchors.neck || [0, 1.5, 0];
      anchors.weight = [neck[0], neck[1] + 0.34, neck[2]];
      return anchors;
    }
  }

  // -----------------------------------------------------------
  // Kas ve Hata Bölgesi Boyama
  // -----------------------------------------------------------

  function paintMuscles(skin, opacity, selected) {
    const tri = skin.triangles;
    const count = skin.points.length / 3;
    const weights = new Float32Array(count);
    const share = new Float32Array(count);
    let start = 0;
    const counts = skin.clip.header.counts || [];
    for (let group = 0; group < counts.length; group++) {
      const size = counts[group];
      const visible = group > 0 && (selected === 0 || selected === group);
      const rawOp = visible ? (opacity[group - 1] || 0) : 0;
      const t = Math.min(1, Math.max(0, rawOp / 0.8));
      const level = t === 0 ? 0 : 0.5 - Math.sin(Math.asin(1 - 2 * t) / 3);
      for (let i = start; i < start + size; i++) {
        weights[tri[i]] += level;
        share[tri[i]] += 1;
      }
      start += size;
    }
    for (let i = 0; i < count; i++) {
      share[i] = 1 / Math.max(1, share[i]);
      weights[i] *= share[i];
    }
    const next = new Float32Array(count);
    for (let pass = 0; pass < 6; pass++) {
      for (let i = 0; i < tri.length; i += 3) {
        const a = tri[i], b = tri[i + 1], c = tri[i + 2];
        const sum = (weights[a] + weights[b] + weights[c]) / 3;
        next[a] += sum; next[b] += sum; next[c] += sum;
      }
      for (let i = 0; i < count; i++) weights[i] = next[i] * share[i];
      next.fill(0);
    }
    return weights;
  }

  function paintSpot(skin, region, radius) {
    const p = skin.points;
    const tri = skin.triangles;
    const clip = skin.clip;
    const count = p.length / 3;
    const distance = new Float32Array(count);
    distance.fill(Infinity);
    let frontier = [];
    for (const side of ['L', 'R']) {
      if (clip.has(region + side)) {
        const arr = clip.array(region + side, Uint16Array);
        for (let i = 0; i < arr.length; i++) frontier.push(arr[i]);
      }
    }
    if (!frontier.length) return null;
    for (let i = 0; i < frontier.length; i++) distance[frontier[i]] = 0;
    const edges = new Array(count);
    for (let i = 0; i < count; i++) edges[i] = [];
    for (let i = 0; i < tri.length; i += 3) {
      const a = tri[i], b = tri[i + 1], c = tri[i + 2];
      edges[a].push(b); edges[b].push(c); edges[c].push(a);
    }
    while (frontier.length) {
      const next = [];
      for (let fi = 0; fi < frontier.length; fi++) {
        const a = frontier[fi];
        const list = edges[a];
        for (let li = 0; li < list.length; li++) {
          const b = list[li];
          const d = distance[a] + Math.hypot(p[3 * a] - p[3 * b], p[3 * a + 1] - p[3 * b + 1], p[3 * a + 2] - p[3 * b + 2]);
          if (d < radius && d < distance[b]) {
            distance[b] = d;
            next.push(b);
          }
        }
      }
      frontier = next;
    }
    const out = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const d = distance[i];
      out[i] = d < radius ? Math.max(0, 1 - d / radius) : 0;
    }
    return out;
  }

  // -----------------------------------------------------------
  // Prosedürel Geometri Üreticileri (Ekipman Primitifleri)
  // -----------------------------------------------------------

  function createBoxGeo() {
    const p = [
      // +Z
      -0.5,-0.5,0.5,  0.5,-0.5,0.5,  0.5,0.5,0.5,  -0.5,0.5,0.5,
      // -Z
      0.5,-0.5,-0.5, -0.5,-0.5,-0.5, -0.5,0.5,-0.5, 0.5,0.5,-0.5,
      // +X
      0.5,-0.5,0.5,  0.5,-0.5,-0.5,  0.5,0.5,-0.5,  0.5,0.5,0.5,
      // -X
      -0.5,-0.5,-0.5, -0.5,-0.5,0.5, -0.5,0.5,0.5, -0.5,0.5,-0.5,
      // +Y
      -0.5,0.5,0.5,  0.5,0.5,0.5,  0.5,0.5,-0.5,  -0.5,0.5,-0.5,
      // -Y
      -0.5,-0.5,-0.5, 0.5,-0.5,-0.5, 0.5,-0.5,0.5, -0.5,-0.5,0.5
    ];
    const n = [
      0,0,1, 0,0,1, 0,0,1, 0,0,1,
      0,0,-1, 0,0,-1, 0,0,-1, 0,0,-1,
      1,0,0, 1,0,0, 1,0,0, 1,0,0,
      -1,0,0, -1,0,0, -1,0,0, -1,0,0,
      0,1,0, 0,1,0, 0,1,0, 0,1,0,
      0,-1,0, 0,-1,0, 0,-1,0, 0,-1,0
    ];
    const idx = [];
    for (let f = 0; f < 6; f++) {
      const o = f * 4;
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    return { positions: new Float32Array(p), normals: new Float32Array(n), indices: new Uint16Array(idx) };
  }

  function createCylinderGeo(segs) {
    const pos = [], nrm = [], idx = [];
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const cx = Math.cos(a), cz = Math.sin(a);
      pos.push(cx * 0.5, -0.5, cz * 0.5, cx * 0.5, 0.5, cz * 0.5);
      nrm.push(cx, 0, cz, cx, 0, cz);
    }
    for (let i = 0; i < segs; i++) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    const baseTop = pos.length / 3;
    pos.push(0, 0.5, 0); nrm.push(0, 1, 0);
    const baseBot = pos.length / 3;
    pos.push(0, -0.5, 0); nrm.push(0, -1, 0);
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const b = ((i + 1) / segs) * Math.PI * 2;
      const vt = pos.length / 3;
      pos.push(Math.cos(a) * 0.5, 0.5, Math.sin(a) * 0.5, Math.cos(b) * 0.5, 0.5, Math.sin(b) * 0.5);
      nrm.push(0, 1, 0, 0, 1, 0);
      idx.push(baseTop, vt + 1, vt);
      const vb = pos.length / 3;
      pos.push(Math.cos(a) * 0.5, -0.5, Math.sin(a) * 0.5, Math.cos(b) * 0.5, -0.5, Math.sin(b) * 0.5);
      nrm.push(0, -1, 0, 0, -1, 0);
      idx.push(baseBot, vb, vb + 1);
    }
    return { positions: new Float32Array(pos), normals: new Float32Array(nrm), indices: new Uint16Array(idx) };
  }

  function createSphereGeo(wSegs, hSegs) {
    const pos = [], nrm = [], idx = [];
    for (let y = 0; y <= hSegs; y++) {
      const v = y / hSegs;
      const phi = v * Math.PI;
      for (let x = 0; x <= wSegs; x++) {
        const u = x / wSegs;
        const theta = u * Math.PI * 2;
        const nx = -Math.cos(theta) * Math.sin(phi);
        const ny = Math.cos(phi);
        const nz = Math.sin(theta) * Math.sin(phi);
        pos.push(nx * 0.5, ny * 0.5, nz * 0.5);
        nrm.push(nx, ny, nz);
      }
    }
    for (let y = 0; y < hSegs; y++) {
      for (let x = 0; x < wSegs; x++) {
        const a = y * (wSegs + 1) + x;
        const b = a + wSegs + 1;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    return { positions: new Float32Array(pos), normals: new Float32Array(nrm), indices: new Uint16Array(idx) };
  }

  // -----------------------------------------------------------
  // WebGL2 Shader Kaynakları
  // -----------------------------------------------------------

  const BODY_VS = `#version 300 es
  precision highp float;
  layout(location=0) in vec3 aPos;
  layout(location=1) in vec3 aNorm;
  layout(location=2) in vec2 aUv;
  layout(location=3) in float aPaint;
  uniform mat4 uVP;
  out vec3 vNorm;
  out vec2 vUv;
  out float vPaint;
  out vec3 vWorldPos;
  void main() {
    vNorm = aNorm;
    vUv = aUv;
    vPaint = aPaint;
    vWorldPos = aPos;
    gl_Position = uVP * vec4(aPos, 1.0);
  }`;

  const BODY_FS = `#version 300 es
  precision highp float;
  in vec3 vNorm;
  in vec2 vUv;
  in float vPaint;
  in vec3 vWorldPos;
  uniform sampler2D uMap;
  uniform vec3 uBaseColor;
  uniform vec3 uTint;
  uniform float uBias;
  uniform float uGain;
  uniform float uMost;
  uniform vec3 uCamPos;
  out vec4 fragColor;

  vec3 srgbToLinear(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }
  vec3 linearToSrgb(vec3 c) { return pow(max(c, vec3(0.0)), vec3(1.0/2.2)); }

  void main() {
    vec3 n = normalize(vNorm);
    if (!gl_FrontFacing) n = -n;
    vec3 texCol = srgbToLinear(texture(uMap, vUv).rgb) * srgbToLinear(uBaseColor);
    float mark = smoothstep(0.0, 1.0, clamp(uBias + vPaint * uGain, 0.0, 1.0));
    vec3 albedo = mix(texCol, srgbToLinear(uTint), uMost * mark);

    vec3 v = normalize(uCamPos - vWorldPos);
    // Hemisphere light
    float hemi = n.y * 0.5 + 0.5;
    vec3 light = mix(vec3(0.725, 0.765, 0.812), vec3(1.0), hemi) * 0.62;
    // 3 directional lights
    vec3 l1 = normalize(vec3(-2.5, 5.0, 3.5));
    vec3 l2 = normalize(vec3(2.0, 2.0, -3.0));
    vec3 l3 = normalize(vec3(1.0, 0.0, 2.0));
    float d1 = max(dot(n, l1), 0.0);
    float d2 = max(dot(n, l2), 0.0);
    float d3 = max(dot(n, l3), 0.0);
    light += vec3(d1 * 0.85 + d2 * 0.36 + d3 * 0.22);

    // Subtle specular highlight
    vec3 h1 = normalize(l1 + v);
    float spec = pow(max(dot(n, h1), 0.0), 28.0) * 0.14;
    vec3 col = albedo * light + vec3(spec);
    // Gentle tone mapping
    col = col / (col + vec3(0.18));
    col *= 1.12;
    fragColor = vec4(clamp(linearToSrgb(col), 0.0, 1.0), 1.0);
  }`;

  const SOLID_VS = `#version 300 es
  precision highp float;
  layout(location=0) in vec3 aPos;
  layout(location=1) in vec3 aNorm;
  uniform mat4 uVP;
  uniform mat4 uModel;
  out vec3 vNorm;
  out vec3 vWorldPos;
  void main() {
    vec4 wp = uModel * vec4(aPos, 1.0);
    vWorldPos = wp.xyz;
    vNorm = mat3(uModel) * aNorm;
    gl_Position = uVP * wp;
  }`;

  const SOLID_FS = `#version 300 es
  precision highp float;
  in vec3 vNorm;
  in vec3 vWorldPos;
  uniform vec3 uColor;
  uniform float uRoughness;
  uniform float uAlpha;
  uniform vec3 uCamPos;
  out vec4 fragColor;

  vec3 srgbToLinear(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }
  vec3 linearToSrgb(vec3 c) { return pow(max(c, vec3(0.0)), vec3(1.0/2.2)); }

  void main() {
    vec3 n = normalize(vNorm);
    if (!gl_FrontFacing) n = -n;
    vec3 albedo = srgbToLinear(uColor);
    vec3 v = normalize(uCamPos - vWorldPos);
    float hemi = n.y * 0.5 + 0.5;
    vec3 light = mix(vec3(0.725, 0.765, 0.812), vec3(1.0), hemi) * 0.58;
    vec3 l1 = normalize(vec3(-2.5, 5.0, 3.5));
    vec3 l2 = normalize(vec3(2.0, 2.0, -3.0));
    vec3 l3 = normalize(vec3(1.0, 0.0, 2.0));
    light += vec3(max(dot(n, l1), 0.0) * 0.82 + max(dot(n, l2), 0.0) * 0.34 + max(dot(n, l3), 0.0) * 0.2);
    float shin = mix(96.0, 18.0, clamp(uRoughness, 0.0, 1.0));
    float specAmt = mix(0.45, 0.08, clamp(uRoughness, 0.0, 1.0));
    vec3 h1 = normalize(l1 + v);
    float spec = pow(max(dot(n, h1), 0.0), shin) * specAmt;
    vec3 col = albedo * light + vec3(spec);
    col = (col / (col + vec3(0.18))) * 1.1;
    fragColor = vec4(clamp(linearToSrgb(col), 0.0, 1.0), uAlpha);
  }`;

  const SHADOW_VS = `#version 300 es
  precision highp float;
  layout(location=0) in vec2 aPos;
  layout(location=1) in vec2 aUv;
  uniform mat4 uVP;
  out vec2 vUv;
  void main() {
    vUv = aUv;
    gl_Position = uVP * vec4(aPos.x, 0.001, aPos.y, 1.0);
  }`;

  const SHADOW_FS = `#version 300 es
  precision highp float;
  in vec2 vUv;
  uniform sampler2D uMap;
  out vec4 fragColor;
  void main() {
    fragColor = texture(uMap, vUv);
  }`;

  function compileProgram(gl, vsSrc, fsSrc) {
    const vs = gl.createShader(gl.VERTEX_SHADER);
    gl.shaderSource(vs, vsSrc);
    gl.compileShader(vs);
    if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) {
      throw new Error('VS hatası: ' + gl.getShaderInfoLog(vs));
    }
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(fs, fsSrc);
    gl.compileShader(fs);
    if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
      throw new Error('FS hatası: ' + gl.getShaderInfoLog(fs));
    }
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error('Shader link hatası: ' + gl.getProgramInfoLog(prog));
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return prog;
  }

  // -----------------------------------------------------------
  // ExercisePlayer3D Sınıfı
  // -----------------------------------------------------------

  class ExercisePlayer3D {
    constructor(canvas, options) {
      this.canvas = canvas;
      this.options = options || {};
      this.library = new Library(this.options.data || '');

      const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: false });
      if (!gl) {
        throw new Error('WebGL2 desteklenmiyor.');
      }
      this.gl = gl;
      this.bodyProg = compileProgram(gl, BODY_VS, BODY_FS);
      this.solidProg = compileProgram(gl, SOLID_VS, SOLID_FS);
      this.shadowProg = compileProgram(gl, SHADOW_VS, SHADOW_FS);

      this.bodyU = {
        vp: gl.getUniformLocation(this.bodyProg, 'uVP'),
        map: gl.getUniformLocation(this.bodyProg, 'uMap'),
        baseColor: gl.getUniformLocation(this.bodyProg, 'uBaseColor'),
        tint: gl.getUniformLocation(this.bodyProg, 'uTint'),
        bias: gl.getUniformLocation(this.bodyProg, 'uBias'),
        gain: gl.getUniformLocation(this.bodyProg, 'uGain'),
        most: gl.getUniformLocation(this.bodyProg, 'uMost'),
        camPos: gl.getUniformLocation(this.bodyProg, 'uCamPos')
      };
      this.solidU = {
        vp: gl.getUniformLocation(this.solidProg, 'uVP'),
        model: gl.getUniformLocation(this.solidProg, 'uModel'),
        color: gl.getUniformLocation(this.solidProg, 'uColor'),
        roughness: gl.getUniformLocation(this.solidProg, 'uRoughness'),
        alpha: gl.getUniformLocation(this.solidProg, 'uAlpha'),
        camPos: gl.getUniformLocation(this.solidProg, 'uCamPos')
      };
      this.shadowU = {
        vp: gl.getUniformLocation(this.shadowProg, 'uVP'),
        map: gl.getUniformLocation(this.shadowProg, 'uMap')
      };

      // Paylaşımlı primitif VAO'lar
      this.primCache = {
        0: this.createSolidMesh(createCylinderGeo(20)),
        1: this.createSolidMesh(createBoxGeo()),
        2: this.createSolidMesh(createSphereGeo(18, 12))
      };

      // Durum
      this.accent = hexToRgb(this.options.accent || '#fa520f');
      this.paintParams = { tint: this.accent.slice(), bias: 0, gain: 1, most: 0.8 };
      this.skinTexPromises = new Map();
      this.skinTexObjs = new Map();
      this.loaded = null;
      this.request = null;
      this.raf = 0;
      this.last = 0;
      this.clock = 0;
      this.running = true;
      this.speed = 1;
      this.weights = { good: 1 };
      this.change = null;
      this.move = null;
      this.home = null;
      this.opacity = [];
      this.muscle = 0;
      this.mistake = null;
      this.wrong = false;
      this.autoRotate = !prefersReducedMotion();

      // Kamera
      this.camTarget = [0, 0.9, 0];
      this.camFrom = [0, 0.15, 0.988];
      this.camDistance = 24;
      this.eye = [0, 1, 24];
      this.projMat = new Float32Array(16);
      this.viewMat = new Float32Array(16);
      this.vpMat = new Float32Array(16);
      this.tmpMat = new Float32Array(16);
      this.aspect = 1;
      this.cssWidth = 400;
      this.cssHeight = 400;

      // Etkileşim (Mouse + Touch)
      this.dragging = false;
      this.lastPtr = [0, 0];
      this.downPtr = [0, 0];
      this.activePointers = new Map();
      this.lastPinchDist = 0;

      this.bindEvents();
      this.sizeObserver = new ResizeObserver(() => this.resize());
      this.sizeObserver.observe(canvas);
      this.resize();
    }

    get playing() { return this.running; }
    get frame() { return Math.floor(this.clock); }
    get frames() { return this.loaded ? this.loaded.skin.frames : 0; }
    get fps() { return this.loaded ? (this.loaded.skin.clip.header.fps || 30) : 30; }

    bindEvents() {
      const c = this.canvas;
      this.onPtrDown = (e) => {
        c.setPointerCapture(e.pointerId);
        this.activePointers.set(e.pointerId, [e.clientX, e.clientY]);
        if (this.activePointers.size === 1) {
          this.dragging = true;
          this.downPtr = [e.clientX, e.clientY];
          this.lastPtr = [e.clientX, e.clientY];
        } else if (this.activePointers.size === 2) {
          const pts = Array.from(this.activePointers.values());
          this.lastPinchDist = Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]);
        }
      };
      this.onPtrMove = (e) => {
        if (!this.activePointers.has(e.pointerId)) return;
        this.activePointers.set(e.pointerId, [e.clientX, e.clientY]);
        if (this.activePointers.size === 2) {
          const pts = Array.from(this.activePointers.values());
          const d = Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]);
          if (this.lastPinchDist > 5 && d > 5) {
            this.autoRotate = false;
            this.move = null;
            this.camDistance = Math.max(4, Math.min(80, this.camDistance * (this.lastPinchDist / d)));
            this.updateCameraMatrices();
            this.wake();
          }
          this.lastPinchDist = d;
          return;
        }
        if (!this.dragging) return;
        const dx = e.clientX - this.lastPtr[0];
        const dy = e.clientY - this.lastPtr[1];
        this.lastPtr = [e.clientX, e.clientY];
        if (Math.abs(dx) + Math.abs(dy) > 0) {
          this.autoRotate = false;
          this.move = null;
          this.orbitBy(-dx * 0.009, dy * 0.009);
        }
      };
      this.onPtrUp = (e) => {
        this.activePointers.delete(e.pointerId);
        if (this.activePointers.size === 0) {
          const dist = Math.hypot(e.clientX - this.downPtr[0], e.clientY - this.downPtr[1]);
          this.dragging = false;
          if (dist < 5) this.pick(e);
        }
      };
      this.onWheel = (e) => {
        e.preventDefault();
        this.autoRotate = false;
        this.move = null;
        const factor = e.deltaY > 0 ? 1.1 : 0.91;
        this.camDistance = Math.max(4, Math.min(80, this.camDistance * factor));
        this.updateCameraMatrices();
        this.wake();
      };
      c.addEventListener('pointerdown', this.onPtrDown);
      c.addEventListener('pointermove', this.onPtrMove);
      c.addEventListener('pointerup', this.onPtrUp);
      c.addEventListener('pointercancel', this.onPtrUp);
      c.addEventListener('wheel', this.onWheel, { passive: false });
    }

    orbitBy(dAzimuth, dPolar) {
      const f = this.camFrom;
      let az = Math.atan2(f[0], f[2]) + dAzimuth;
      let pol = Math.acos(Math.max(-1, Math.min(1, f[1]))) - dPolar;
      pol = Math.max(0.08, Math.min(Math.PI - 0.08, pol));
      f[0] = Math.sin(pol) * Math.sin(az);
      f[1] = Math.cos(pol);
      f[2] = Math.sin(pol) * Math.cos(az);
      this.updateCameraMatrices();
      this.wake();
    }

    createSolidMesh(geo) {
      const gl = this.gl;
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const pBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, pBuf);
      gl.bufferData(gl.ARRAY_BUFFER, geo.positions, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      const nBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, nBuf);
      gl.bufferData(gl.ARRAY_BUFFER, geo.normals, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
      const iBuf = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, iBuf);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geo.indices, gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      return { vao, pBuf, nBuf, iBuf, count: geo.indices.length };
    }

    createEquipmentMesh(asset) {
      const geo = this.createSolidMesh({
        positions: asset.floats('positions'),
        normals: asset.floats('normals'),
        indices: asset.array('indices', Uint16Array)
      });
      const groups = [];
      let start = 0;
      const colors = asset.header.colors || [];
      const counts = asset.header.counts || [];
      for (let i = 0; i < colors.length; i++) {
        groups.push({ start, count: counts[i], color: hexToRgb(colors[i]), roughness: STEEL_COLORS.has(colors[i]) ? 0.35 : 0.62 });
        start += counts[i];
      }
      const model = new Float32Array(16);
      m4Identity(model);
      return { geo, groups, model };
    }

    createShadowPlane(spots) {
      const gl = this.gl;
      const cv = document.createElement('canvas');
      cv.width = cv.height = 256;
      const ctx = cv.getContext('2d');
      for (const s of spots) {
        const cx = (s[0] + 1.25) * 102.4;
        const cy = (s[1] + 1.25) * 102.4;
        const r = s[2] * 102.4;
        const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
        grad.addColorStop(0, 'rgba(0,0,0,' + Math.min(0.45, s[3]) + ')');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 256, 256);
      }
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const pBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, pBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1.25,-1.25, 1.25,-1.25, 1.25,1.25, -1.25,1.25]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      const uvBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0,0, 1,0, 1,1, 0,1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
      const iBuf = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, iBuf);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 0, 2, 3]), gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      return { vao, pBuf, uvBuf, iBuf, tex };
    }

    loadSkinTexture(sex) {
      let p = this.skinTexPromises.get(sex);
      if (!p) {
        p = new Promise((resolve, reject) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => {
            const gl = this.gl;
            const tex = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
            gl.generateMipmap(gl.TEXTURE_2D);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            this.skinTexObjs.set(sex, tex);
            resolve(tex);
          };
          img.onerror = () => {
            this.skinTexPromises.delete(sex);
            reject(new Error('Doku yüklenemedi: ' + sex));
          };
          img.src = this.library.skin(sex);
        });
        this.skinTexPromises.set(sex, p);
      }
      return p;
    }

    async load(id, sex, opacity) {
      if (this.request) this.request.abort();
      const request = new AbortController();
      this.request = request;

      const clip = await this.library.clip(id, sex, request.signal);
      const h = clip.header;
      const pieces = h.pieces || [];
      const rigid = h.rigid || [];
      const [bones, moving, fixed, skinTex, ...machine] = await Promise.all([
        this.library.rig(h.rig),
        h.prop ? this.library.equipment(h.prop) : Promise.resolve(null),
        h.stationary ? this.library.equipment(h.stationary) : Promise.resolve(null),
        this.loadSkinTexture(sex),
        ...pieces.map(p => this.library.equipment(p[0])),
        ...rigid.map(name => this.library.equipment(name))
      ]);
      if (request.signal.aborted) return false;

      const skin = new Skin(clip, bones);
      this.clearLoaded();

      const gl = this.gl;
      const count = skin.weld.length;
      const posArr = new Float32Array(count * 3);
      const normArr = new Float32Array(count * 3);
      const paintArr = new Float32Array(count);
      const uvArr = bones.array('uv', Uint16Array);

      const bodyVao = gl.createVertexArray();
      gl.bindVertexArray(bodyVao);
      const posBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.bufferData(gl.ARRAY_BUFFER, posArr, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

      const normBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
      gl.bufferData(gl.ARRAY_BUFFER, normArr, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

      const uvBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
      gl.bufferData(gl.ARRAY_BUFFER, uvArr, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 2, gl.UNSIGNED_SHORT, true, 0, 0);

      const paintBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, paintBuf);
      gl.bufferData(gl.ARRAY_BUFFER, paintArr, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 0, 0);

      const idxBuf = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, skin.indices, gl.STATIC_DRAW);
      gl.bindVertexArray(null);

      const fixedMesh = fixed ? this.createEquipmentMesh(fixed) : null;
      const props = [];
      if (moving) {
        const joints = skin.propJoints.length ? skin.propJoints : [null];
        for (let i = 0; i < joints.length; i++) {
          props.push({ joint: joints[i], mesh: this.createEquipmentMesh(moving) });
        }
      }

      const movingParts = [];
      const staticParts = [];
      for (const part of h.parts || []) {
        const item = {
          shape: part[0],
          width: part[1],
          depth: part[2],
          color: hexToRgb(part[3]),
          roughness: STEEL_COLORS.has(part[3]) ? 0.35 : 0.72,
          model: new Float32Array(16),
          visible: true
        };
        if (part.length === 4) {
          movingParts.push(item);
        } else {
          this.stretchPart(item, part, 4);
          staticParts.push(item);
        }
      }

      const staticMachines = [];
      const rigidMachines = [];
      machine.forEach((asset, i) => {
        const mesh = this.createEquipmentMesh(asset);
        if (i < pieces.length) {
          const p = pieces[i];
          m4FromTRS(mesh.model, p[1], p[2], p[3], p[4], p[5], p[6], p[7], 1, 1, 1);
          staticMachines.push(mesh);
        } else {
          rigidMachines.push(mesh);
        }
      });

      const waterHeight = typeof h.water === 'number' ? h.water : null;
      const shadow = h.shadows && !waterHeight ? this.createShadowPlane(h.shadows) : null;

      this.loaded = {
        skin, skinTex, bodyVao, posBuf, normBuf, uvBuf, paintBuf, idxBuf,
        posArr, normArr, paintArr, indexCount: skin.indices.length,
        fixedMesh, props, movingParts, staticParts, staticMachines, rigidMachines,
        waterHeight, shadow
      };

      this.clock = 0;
      this.last = 0;
      this.weights = { good: 1 };
      this.change = null;
      this.move = null;
      this.mistake = null;
      this.wrong = false;
      this.muscle = 0;
      this.opacity = (opacity || []).map(o => 0.8 * o);
      this.home = this.computeView(h.camera);
      this.autoRotate = !prefersReducedMotion();
      this.applyView(this.home);
      this.drawPose();
      this.repaint();
      this.wake();
      return true;
    }

    clearLoaded() {
      if (!this.loaded) return;
      const gl = this.gl;
      const l = this.loaded;
      gl.deleteVertexArray(l.bodyVao);
      gl.deleteBuffer(l.posBuf);
      gl.deleteBuffer(l.normBuf);
      gl.deleteBuffer(l.uvBuf);
      gl.deleteBuffer(l.paintBuf);
      gl.deleteBuffer(l.idxBuf);
      const delEq = (m) => {
        if (!m) return;
        gl.deleteVertexArray(m.geo.vao);
        gl.deleteBuffer(m.geo.pBuf);
        gl.deleteBuffer(m.geo.nBuf);
        gl.deleteBuffer(m.geo.iBuf);
      };
      delEq(l.fixedMesh);
      l.props.forEach(p => delEq(p.mesh));
      l.staticMachines.forEach(delEq);
      l.rigidMachines.forEach(delEq);
      if (l.shadow) {
        gl.deleteVertexArray(l.shadow.vao);
        gl.deleteBuffer(l.shadow.pBuf);
        gl.deleteBuffer(l.shadow.uvBuf);
        gl.deleteBuffer(l.shadow.iBuf);
        gl.deleteTexture(l.shadow.tex);
      }
      this.loaded = null;
    }

    computeView(framing) {
      const f = framing || { center: [0, 0.9, 0], from: [0, 0.15, 1], height: 2.0, width: 1.5 };
      const target = f.center.slice();
      const from = v3Norm([0, 0, 0], f.from[0], f.from[1], f.from[2]);
      const tanHalf = Math.tan((FOV_DEG * Math.PI) / 360);
      const hDist = (f.height * 0.55) / tanHalf;
      const wDist = (f.width * 0.55) / (tanHalf * Math.max(0.4, this.aspect));
      const distance = Math.max(hDist, wDist, 6);
      return { target, from, distance };
    }

    applyView(view) {
      this.camTarget = view.target.slice();
      this.camFrom = view.from.slice();
      this.camDistance = view.distance;
      this.updateCameraMatrices();
    }

    resetCamera() {
      if (this.home) {
        this.mistake = null;
        this.wrong = false;
        this.goToView(this.home);
        this.repaint();
        this.wake();
      }
    }

    goToView(view) {
      if (prefersReducedMotion()) {
        this.move = null;
        this.applyView(view);
        return;
      }
      this.move = {
        from: { target: this.camTarget.slice(), from: this.camFrom.slice(), distance: this.camDistance },
        to: view,
        time: 0
      };
    }

    updateCameraMatrices() {
      this.eye[0] = this.camTarget[0] + this.camFrom[0] * this.camDistance;
      this.eye[1] = this.camTarget[1] + this.camFrom[1] * this.camDistance;
      this.eye[2] = this.camTarget[2] + this.camFrom[2] * this.camDistance;
      m4Perspective(this.projMat, FOV_DEG, this.aspect, 0.1, 200);
      m4LookAt(this.viewMat, this.eye, this.camTarget, [0, 1, 0]);
      m4Mul(this.vpMat, this.projMat, this.viewMat);
    }

    projectWorldPoint(x, y, z) {
      const m = this.vpMat;
      const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
      const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
      const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
      if (cw <= 0.0001) return { x: 0, y: 0, visible: false };
      const nx = cx / cw;
      const ny = cy / cw;
      return {
        x: (nx * 0.5 + 0.5) * this.cssWidth,
        y: (1 - (ny * 0.5 + 0.5)) * this.cssHeight,
        visible: nx >= -1.15 && nx <= 1.15 && ny >= -1.15 && ny <= 1.15
      };
    }

    getAnatomicalAnchors() {
      return this.loaded ? this.loaded.skin.getAnatomicalAnchors() : null;
    }

    play() {
      this.running = true;
      this.wake();
    }

    pause() {
      this.running = false;
      this.wake();
    }

    seek(frame) {
      if (!this.frames) return;
      this.clock = ((Math.round(frame) % this.frames) + this.frames) % this.frames;
      this.drawPose();
      this.wake();
    }

    selectMuscle(muscleGroupIndex) {
      this.muscle = muscleGroupIndex || 0;
      this.repaint();
      this.wake();
    }

    compare(mistake, wrong) {
      if (!this.loaded) return;
      const isWrong = wrong === undefined ? true : Boolean(wrong);
      const changedPlace = (mistake ? mistake.id : null) !== (this.mistake ? this.mistake.id : null);
      this.mistake = mistake || null;
      this.wrong = Boolean(this.mistake) && isWrong;
      const to = this.wrong ? this.mistake.id : 'good';
      if (prefersReducedMotion()) {
        this.change = null;
        this.weights = { [to]: 1 };
        this.drawPose();
      } else if (this.weights[to] !== 1) {
        this.change = { from: Object.assign({}, this.weights), to, time: 0 };
      } else {
        this.change = null;
      }
      if (changedPlace) {
        const guide = this.mistake && this.loaded.skin.clip.header.guides && this.loaded.skin.clip.header.guides[this.mistake.id];
        const view = guide ? this.computeView(guide) : this.home;
        if (view) this.goToView(view);
      }
      this.repaint();
      this.wake();
    }

    repaint() {
      if (!this.loaded) return;
      const { skin, paintBuf, paintArr } = this.loaded;
      const guides = skin.clip.header.guides || {};
      const radius = this.mistake && guides[this.mistake.id] ? guides[this.mistake.id].radius : 0;
      const spot = this.mistake && radius ? paintSpot(skin, this.mistake.region, radius) : null;
      const weights = spot || paintMuscles(skin, this.opacity, this.muscle);
      if (spot) {
        this.paintParams.tint = (this.wrong ? BAD_COLOR : GOOD_COLOR).slice();
        this.paintParams.most = 0.9;
        this.paintParams.bias = 0;
        this.paintParams.gain = 1.2;
      } else {
        this.paintParams.tint = this.accent.slice();
        this.paintParams.most = 0.82;
        this.paintParams.bias = 0;
        this.paintParams.gain = 1.0;
      }
      const weld = skin.weld;
      for (let i = 0; i < weld.length; i++) paintArr[i] = weights[weld[i]];
      const gl = this.gl;
      gl.bindBuffer(gl.ARRAY_BUFFER, paintBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, paintArr);
    }

    stretchPart(item, ends, at) {
      const tx = ends[at], ty = ends[at + 1], tz = ends[at + 2];
      const hx = ends[at + 3], hy = ends[at + 4], hz = ends[at + 5];
      const dx = hx - tx, dy = hy - ty, dz = hz - tz;
      const len = Math.hypot(dx, dy, dz);
      item.visible = len > 0.0001;
      if (!item.visible) return;
      const dir = [dx / len, dy / len, dz / len];
      const q = qFromUnitVectors([0, 1, 0], dir, [0, 0, 0, 1]);
      m4FromTRS(item.model, (tx + hx) * 0.5, (ty + hy) * 0.5, (tz + hz) * 0.5, q[0], q[1], q[2], q[3], item.width, len, item.depth);
    }

    drawPose() {
      if (!this.loaded) return;
      const { skin, posBuf, normBuf, posArr, normArr, props, movingParts, rigidMachines } = this.loaded;
      skin.pose(this.frame, this.weights);
      const weld = skin.weld;
      const pts = skin.points;
      const nrm = skin.normals;
      for (let i = 0; i < weld.length; i++) {
        const k = 3 * weld[i];
        const o = 3 * i;
        posArr[o] = pts[k]; posArr[o + 1] = pts[k + 1]; posArr[o + 2] = pts[k + 2];
        normArr[o] = nrm[k]; normArr[o + 1] = nrm[k + 1]; normArr[o + 2] = nrm[k + 2];
      }
      const gl = this.gl;
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, posArr);
      gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, normArr);

      const pos = [0, 0, 0], quat = [0, 0, 0, 1];
      for (let i = 0; i < props.length; i++) {
        const pr = props[i];
        if (pr.joint === null) {
          m4FromTRS(pr.mesh.model, skin.bar[0], skin.bar[1], skin.bar[2], 0, 0, 0, 1, 1, 1, 1);
        } else {
          skin.hold(pr.joint, pos, quat);
          m4FromTRS(pr.mesh.model, pos[0], pos[1], pos[2], quat[0], quat[1], quat[2], quat[3], 1, 1, 1);
        }
      }
      for (let i = 0; i < movingParts.length; i++) {
        this.stretchPart(movingParts[i], skin.ends, 6 * i);
      }
      for (let i = 0; i < rigidMachines.length; i++) {
        const o = 7 * i;
        const pl = skin.places;
        m4FromTRS(rigidMachines[i].model, pl[o], pl[o + 1], pl[o + 2], pl[o + 3], pl[o + 4], pl[o + 5], pl[o + 6], 1, 1, 1);
      }

      if (typeof this.options.onFrame === 'function') this.options.onFrame(this.frame);
    }

    render() {
      const gl = this.gl;
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      if (!this.loaded) return;

      const l = this.loaded;
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE);

      // 1) Floor shadow (transparent pass under solid)
      if (l.shadow) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        gl.useProgram(this.shadowProg);
        gl.uniformMatrix4fv(this.shadowU.vp, false, this.vpMat);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, l.shadow.tex);
        gl.uniform1i(this.shadowU.map, 0);
        gl.bindVertexArray(l.shadow.vao);
        gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      }

      // 2) Body mesh
      gl.useProgram(this.bodyProg);
      gl.uniformMatrix4fv(this.bodyU.vp, false, this.vpMat);
      gl.uniform3f(this.bodyU.baseColor, 0xca / 255, 0xd5 / 255, 0xe1 / 255);
      gl.uniform3fv(this.bodyU.tint, this.paintParams.tint);
      gl.uniform1f(this.bodyU.bias, this.paintParams.bias);
      gl.uniform1f(this.bodyU.gain, this.paintParams.gain);
      gl.uniform1f(this.bodyU.most, this.paintParams.most);
      gl.uniform3fv(this.bodyU.camPos, this.eye);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, l.skinTex);
      gl.uniform1i(this.bodyU.map, 0);
      gl.bindVertexArray(l.bodyVao);
      gl.drawElements(gl.TRIANGLES, l.indexCount, gl.UNSIGNED_SHORT, 0);

      // 3) Equipment & primitives
      gl.useProgram(this.solidProg);
      gl.uniformMatrix4fv(this.solidU.vp, false, this.vpMat);
      gl.uniform3fv(this.solidU.camPos, this.eye);
      gl.uniform1f(this.solidU.alpha, 1.0);

      const drawEq = (m) => {
        if (!m) return;
        gl.uniformMatrix4fv(this.solidU.model, false, m.model);
        gl.bindVertexArray(m.geo.vao);
        for (let i = 0; i < m.groups.length; i++) {
          const g = m.groups[i];
          gl.uniform3fv(this.solidU.color, g.color);
          gl.uniform1f(this.solidU.roughness, g.roughness);
          gl.drawElements(gl.TRIANGLES, g.count, gl.UNSIGNED_SHORT, g.start * 2);
        }
      };

      drawEq(l.fixedMesh);
      l.props.forEach(p => drawEq(p.mesh));
      l.staticMachines.forEach(drawEq);
      l.rigidMachines.forEach(drawEq);

      const drawPart = (pt) => {
        if (!pt.visible) return;
        const geo = this.primCache[pt.shape] || this.primCache[1];
        gl.uniformMatrix4fv(this.solidU.model, false, pt.model);
        gl.uniform3fv(this.solidU.color, pt.color);
        gl.uniform1f(this.solidU.roughness, pt.roughness);
        gl.bindVertexArray(geo.vao);
        gl.drawElements(gl.TRIANGLES, geo.count, gl.UNSIGNED_SHORT, 0);
      };
      l.staticParts.forEach(drawPart);
      l.movingParts.forEach(drawPart);

      // 4) Pool water plane
      if (l.waterHeight !== null) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        m4FromTRS(this.tmpMat, 0, l.waterHeight, 0, 0, 0, 0, 1, 1.6, 0.01, 3.3);
        gl.uniformMatrix4fv(this.solidU.model, false, this.tmpMat);
        gl.uniform3f(this.solidU.color, 0x4a / 255, 0xa3 / 255, 0xd8 / 255);
        gl.uniform1f(this.solidU.roughness, 0.15);
        gl.uniform1f(this.solidU.alpha, 0.32);
        gl.bindVertexArray(this.primCache[1].vao);
        gl.drawElements(gl.TRIANGLES, this.primCache[1].count, gl.UNSIGNED_SHORT, 0);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      }

      gl.bindVertexArray(null);
      if (typeof this.options.onCameraFrame === 'function') this.options.onCameraFrame();
    }

    wake() {
      if (!this.raf) {
        this.raf = requestAnimationFrame((t) => this.tick(t));
      }
    }

    tick(time) {
      this.raf = 0;
      const dt = Math.min(1 / 12, this.last ? (time - this.last) / 1000 : 0);
      this.last = time;
      let stale = false;
      if (this.loaded) {
        if (this.change) {
          const ch = this.change;
          ch.time += dt;
          const t = Math.min(1, ch.time / 0.6);
          const e = easeSmooth(t);
          const nextW = {};
          for (const k of Object.keys(ch.from)) nextW[k] = ch.from[k] * (1 - e);
          nextW[ch.to] = (nextW[ch.to] || 0) + e;
          this.weights = nextW;
          if (t === 1) {
            this.weights = { [ch.to]: 1 };
            this.change = null;
          }
          stale = true;
        }
        if (this.move) {
          const mv = this.move;
          mv.time += dt;
          const t = easeSmooth(Math.min(1, mv.time / 0.44));
          const target = [
            mv.from.target[0] + (mv.to.target[0] - mv.from.target[0]) * t,
            mv.from.target[1] + (mv.to.target[1] - mv.from.target[1]) * t,
            mv.from.target[2] + (mv.to.target[2] - mv.from.target[2]) * t
          ];
          const from = v3Norm([0, 0, 0],
            mv.from.from[0] + (mv.to.from[0] - mv.from.from[0]) * t,
            mv.from.from[1] + (mv.to.from[1] - mv.from.from[1]) * t,
            mv.from.from[2] + (mv.to.from[2] - mv.from.from[2]) * t
          );
          const distance = mv.from.distance + (mv.to.distance - mv.from.distance) * t;
          this.applyView({ target, from, distance });
          if (t === 1) this.move = null;
        }
        if (this.running) {
          const before = this.frame;
          const rush = this.loaded.skin.rushes ? (this.weights.tempo || 0) : 0;
          this.clock = (this.clock + dt * this.fps * this.speed * (1 + rush)) % this.frames;
          if (before !== this.frame) stale = true;
          if (this.autoRotate && !this.mistake && !this.move && !this.dragging) {
            this.orbitBy(dt * 0.25, 0);
          }
        }
        if (stale) this.drawPose();
      }
      this.render();
      if (this.loaded && (this.running || this.change || this.move)) {
        this.wake();
      } else {
        this.last = 0;
      }
    }

    pick(event) {
      if (!this.loaded || typeof this.options.onMuscle !== 'function') return;
      const box = this.canvas.getBoundingClientRect();
      const ndcX = ((event.clientX - box.left) / box.width) * 2 - 1;
      const ndcY = 1 - ((event.clientY - box.top) / box.height) * 2;
      // Ray direction from camera
      const forward = v3Norm([0, 0, 0], this.camTarget[0] - this.eye[0], this.camTarget[1] - this.eye[1], this.camTarget[2] - this.eye[2]);
      const right = v3Norm([0, 0, 0], forward[1] * 0 - forward[2] * 1, forward[2] * 0 - forward[0] * 0, forward[0] * 1 - forward[1] * 0);
      const up = v3Cross([0, 0, 0], right, forward);
      const tanHalf = Math.tan((FOV_DEG * Math.PI) / 360);
      const rx = forward[0] + right[0] * ndcX * tanHalf * this.aspect + up[0] * ndcY * tanHalf;
      const ry = forward[1] + right[1] * ndcX * tanHalf * this.aspect + up[1] * ndcY * tanHalf;
      const rz = forward[2] + right[2] * ndcX * tanHalf * this.aspect + up[2] * ndcY * tanHalf;
      const dir = v3Norm([0, 0, 0], rx, ry, rz);
      const orig = this.eye;

      const { points: p, triangles: tri, clip } = this.loaded.skin;
      const counts = clip.header.counts || [];
      let nearest = Infinity;
      let muscle = 0;
      let start = 0;

      for (let group = 0; group < counts.length; group++) {
        const size = counts[group];
        for (let i = start; i < start + size; i += 3) {
          const ia = 3 * tri[i], ib = 3 * tri[i + 1], ic = 3 * tri[i + 2];
          const e1x = p[ib] - p[ia], e1y = p[ib + 1] - p[ia + 1], e1z = p[ib + 2] - p[ia + 2];
          const e2x = p[ic] - p[ia], e2y = p[ic + 1] - p[ia + 1], e2z = p[ic + 2] - p[ia + 2];
          const px = dir[1] * e2z - dir[2] * e2y;
          const py = dir[2] * e2x - dir[0] * e2z;
          const pz = dir[0] * e2y - dir[1] * e2x;
          const det = e1x * px + e1y * py + e1z * pz;
          if (det > -1e-6 && det < 1e-6) continue;
          const invDet = 1 / det;
          const tx = orig[0] - p[ia], ty = orig[1] - p[ia + 1], tz = orig[2] - p[ia + 2];
          const u = (tx * px + ty * py + tz * pz) * invDet;
          if (u < 0 || u > 1) continue;
          const qx = ty * e1z - tz * e1y;
          const qy = tz * e1x - tx * e1z;
          const qz = tx * e1y - ty * e1x;
          const v = (dir[0] * qx + dir[1] * qy + dir[2] * qz) * invDet;
          if (v < 0 || u + v > 1) continue;
          const t = (e2x * qx + e2y * qy + e2z * qz) * invDet;
          if (t > 0.01 && t < nearest) {
            nearest = t;
            muscle = group;
          }
        }
        start += size;
      }
      this.options.onMuscle(muscle);
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      const w = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.floor(rect.height));
      const dpr = Math.min(2, global.devicePixelRatio || 1);
      this.cssWidth = w;
      this.cssHeight = h;
      this.canvas.width = Math.floor(w * dpr);
      this.canvas.height = Math.floor(h * dpr);
      this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      this.aspect = w / h;
      if (this.loaded) {
        const hdr = this.loaded.skin.clip.header;
        this.home = this.computeView(hdr.camera);
        const guide = this.mistake && hdr.guides && hdr.guides[this.mistake.id];
        this.move = null;
        this.applyView(guide ? this.computeView(guide) : this.home);
      } else {
        this.updateCameraMatrices();
      }
      this.wake();
    }

    dispose() {
      if (this.request) this.request.abort();
      if (this.raf) cancelAnimationFrame(this.raf);
      this.sizeObserver.disconnect();
      const c = this.canvas;
      c.removeEventListener('pointerdown', this.onPtrDown);
      c.removeEventListener('pointermove', this.onPtrMove);
      c.removeEventListener('pointerup', this.onPtrUp);
      c.removeEventListener('pointercancel', this.onPtrUp);
      c.removeEventListener('wheel', this.onWheel);
      this.clearLoaded();
      const gl = this.gl;
      for (const tex of this.skinTexObjs.values()) gl.deleteTexture(tex);
      this.skinTexObjs.clear();
      this.skinTexPromises.clear();
      for (const k of [0, 1, 2]) {
        const pm = this.primCache[k];
        gl.deleteVertexArray(pm.vao);
        gl.deleteBuffer(pm.pBuf);
        gl.deleteBuffer(pm.nBuf);
        gl.deleteBuffer(pm.iBuf);
      }
      gl.deleteProgram(this.bodyProg);
      gl.deleteProgram(this.solidProg);
      gl.deleteProgram(this.shadowProg);
    }
  }

  global.TalktoFitPlayer3D = Object.freeze({
    ExercisePlayer3D,
    Library,
    readClip
  });
})(window);
