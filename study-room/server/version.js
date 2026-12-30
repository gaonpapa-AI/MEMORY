// 이 폴더 프로그램의 버전 표시. 파일이 바뀌거나 폴더가 다르면 값이 달라진다.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export function programVersion() {
  const h = crypto.createHash('sha256').update(path.resolve(ROOT).toLowerCase());
  const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else h.update(e.name).update(fs.readFileSync(p)); } };
  walk(path.join(ROOT, 'server')); walk(path.join(ROOT, 'public'));
  return h.digest('hex').slice(0, 16);
}
