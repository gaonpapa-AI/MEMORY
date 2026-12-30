// 집 안 http 주소에서는 브라우저의 암호 기능(crypto.subtle)을 쓸 수 없어 직접 계산한다.
const K = [], H0 = [];
for (let n = 2, c = 0; c < 64; n++) { let p = true; for (let d = 2; d * d <= n; d++) if (n % d === 0) { p = false; break; } if (p) { const f = x => ((x - Math.floor(x)) * 2 ** 32) | 0; if (c < 8) H0.push(f(Math.sqrt(n))); K.push(f(Math.cbrt(n))); c++; } }
export function sha256(text) {
  const m = [...new TextEncoder().encode(text)], bits = m.length * 8; m.push(128);
  while (m.length % 64 !== 56) m.push(0);
  m.push(0, 0, 0, 0, bits >>> 24, bits >>> 16 & 255, bits >>> 8 & 255, bits & 255);
  const h = [...H0], w = new Int32Array(64), r = (x, n) => x >>> n | x << 32 - n;
  for (let o = 0; o < m.length; o += 64) {
    for (let i = 0; i < 64; i++) w[i] = i < 16 ? m[o + i * 4] << 24 | m[o + i * 4 + 1] << 16 | m[o + i * 4 + 2] << 8 | m[o + i * 4 + 3]
      : w[i - 16] + (r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ w[i - 15] >>> 3) + w[i - 7] + (r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ w[i - 2] >>> 10) | 0;
    let [a, b, c, d, e, f, g, x] = h;
    for (let i = 0; i < 64; i++) {
      const t = x + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + (e & f ^ ~e & g) + K[i] + w[i] | 0, u = (r(a, 2) ^ r(a, 13) ^ r(a, 22)) + (a & b ^ a & c ^ b & c) | 0;
      x = g; g = f; f = e; e = d + t | 0; d = c; c = b; b = a; a = t + u | 0;
    }
    [a, b, c, d, e, f, g, x].forEach((v, i) => { h[i] = h[i] + v | 0; });
  }
  return h.map(v => (v >>> 0).toString(16).padStart(8, '0')).join('');
}
