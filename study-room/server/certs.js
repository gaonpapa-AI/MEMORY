// 태블릿은 https 주소에서만 '앱 설치'와 '인터넷 없이 쓰기'를 허락한다.
// 그래서 이 PC만의 인증서를 만든다. 이 인증서는 집 안 주소(192.168.x.x 등)에만 쓸 수 있게 제한되어 있다.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
const { forge } = createRequire(import.meta.url)('./vendor/forge.cjs');
const { asn1, pki } = forge;

const newKey = () => crypto.generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const serial = () => '01' + crypto.randomBytes(15).toString('hex');
const ip4 = s => String.fromCharCode(...s.split('.').map(Number));

// 인증서가 허락하는 집 안 주소만 넣는다. 다른 주소가 하나라도 섞이면 기기가 인증서 전체를 거부한다.
export const isHomeIp = ip => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);

function nameConstraints() {
  const ctx = (n, v) => asn1.create(asn1.Class.CONTEXT_SPECIFIC, n, false, v);
  const seq = v => asn1.create(asn1.Class.UNIVERSAL, asn1.Type.SEQUENCE, true, v);
  const nets = [['10.0.0.0', '255.0.0.0'], ['172.16.0.0', '255.240.0.0'], ['192.168.0.0', '255.255.0.0'], ['127.0.0.0', '255.0.0.0']];
  const trees = [...nets.map(([a, m]) => ctx(7, ip4(a) + ip4(m))), ctx(2, 'local')].map(x => seq([x]));
  return seq([asn1.create(asn1.Class.CONTEXT_SPECIFIC, 0, true, trees)]);
}

function build(subject, pubPem, issuer, signKeyPem, days, exts) {
  const c = pki.createCertificate();
  c.publicKey = pki.publicKeyFromPem(pubPem); c.serialNumber = serial();
  c.validity.notBefore = new Date(Date.now() - 2 * 864e5); c.validity.notAfter = new Date(Date.now() + days * 864e5);
  // 한글 이름은 기기마다 깨질 수 있어 영문으로 쓴다
  c.setSubject([{ name: 'commonName', value: subject }]); c.setIssuer(issuer || c.subject.attributes);
  c.setExtensions(exts); c.sign(pki.privateKeyFromPem(signKeyPem), forge.md.sha256.create());
  return pki.certificateToPem(c);
}

export function getCerts(dir, ips, hostname) {
  fs.mkdirSync(dir, { recursive: true });
  const f = n => path.join(dir, n), read = n => fs.readFileSync(f(n), 'utf8');
  let caKey, caPem;
  try { caKey = read('ca.key'); caPem = read('ca.crt'); if (new crypto.X509Certificate(caPem).validToDate < new Date(Date.now() + 30 * 864e5)) throw 0; }
  catch {
    const k = newKey(); caKey = k.privateKey;
    caPem = build('My Study Room ' + crypto.randomBytes(2).toString('hex').toUpperCase(), k.publicKey, null, caKey, 3650, [
      { name: 'basicConstraints', cA: true, pathLenConstraint: 0, critical: true }, { name: 'keyUsage', keyCertSign: true, cRLSign: true, critical: true },
      { name: 'subjectKeyIdentifier' }, { id: '2.5.29.30', name: 'nameConstraints', critical: true, value: nameConstraints() }]);
    fs.writeFileSync(f('ca.key'), caKey, { mode: 0o600 }); fs.writeFileSync(f('ca.crt'), caPem);
  }
  const ca = pki.certificateFromPem(caPem), k = newKey();
  const host = /^[a-z0-9-]+$/i.test(hostname) ? [{ type: 2, value: hostname.toLowerCase() + '.local' }] : [];
  const cert = build('study-room', k.publicKey, ca.subject.attributes, caKey, 397, [
    { name: 'basicConstraints', cA: false, critical: true }, { name: 'keyUsage', digitalSignature: true, keyEncipherment: true, critical: true },
    { name: 'extKeyUsage', serverAuth: true }, { name: 'authorityKeyIdentifier', keyIdentifier: ca.generateSubjectKeyIdentifier().getBytes() },
    { name: 'subjectAltName', altNames: ['127.0.0.1', ...ips.filter(isHomeIp)].map(ip => ({ type: 7, ip })).concat(host) }]);
  return { key: k.privateKey, cert: cert + caPem, ca: caPem };
}
