// AI는 '설명 글'만 쓴다. 숫자는 앱이 계산한 값을 그대로 쓰고, 한 번 만든 글은 data/cache에 저장해 다시 쓴다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { basicTip, basicBriefing } from '../public/js/core.js';

const require = createRequire(import.meta.url);
const TIMEOUT = 60_000, COOLDOWN = 60_000;

export function readEnv(files) {
  const out = {};
  for (const f of files) {
    let raw; try { raw = fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''); } catch { continue; }
    for (const line of raw.split(/\r?\n/)) {
      const m = line.match(/^\s*(?:export\s+)?([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/i);
      if (m && !line.trim().startsWith('#') && !(m[1] in out)) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  }
  return out;
}

const RULES = `너는 한국 초등학교 3~4학년 아이와 부모를 돕는 따뜻한 선생님이다.
- 한국어로, 짧고 쉬운 말로, 다정하게 격려하는 말투(~해요)로 쓴다.
- 꾸짖거나, 다른 아이와 비교하거나, 겁주거나, 실망을 표현하지 않는다.
- 폭력, 무서운 이야기, 연애, 술·담배, 정치, 종교, 상표 이름은 쓰지 않는다.
- 확실하지 않은 어원이나 지어낸 사실은 쓰지 않는다. 말장난 암기법은 뜻이나 발음을 틀리게 만들면 쓰지 않는다.`;

const SCHEMAS = {
  explain: ['hint', 'sound', 'example', 'exampleMeaning'],
  briefing: ['summary', 'confused', 'tip'],
};
const schemaOf = kind => ({ type: 'object', additionalProperties: false, required: SCHEMAS[kind], properties: Object.fromEntries(SCHEMAS[kind].map(k => [k, { type: 'string' }])) });

const BANNED = /바보|멍청|한심|게으르|실망|창피|혼나|혼내|꾸중|못난|다른 (친구|아이|학생)(들)?(보다|에 비해)|왜 이것도|죽[이여었]|살인|자살|시체|피를|칼로|총을|술을|맥주|담배|마약|섹스|야한|https?:|www\.|[<>{}]|\b(kill|killed|die|died|dead|death|blood|gun|knife|beer|wine|drunk|drug|drugs|sexy?|hate|stupid|idiot|ugly|hell|damn|cigarette)\b/i;

/** AI 글 검사. 하나라도 어긋나면 버리고 기본 설명을 쓴다. */
export function checkText(kind, o, item, subject) {
  if (!o || typeof o !== 'object') return null;
  const max = kind === 'explain' ? { hint: 130, sound: 110, example: 70, exampleMeaning: 70 } : { summary: 220, confused: 220, tip: 160 };
  const out = {};
  for (const k of SCHEMAS[kind]) {
    const v = typeof o[k] === 'string' ? o[k].trim() : null;
    if (v === null || v.length > max[k] || BANNED.test(v)) return null;
    out[k] = v;
  }
  if (kind === 'briefing') return out.summary && out.tip && !SCHEMAS.briefing.some(k => /\d/.test(out[k])) ? out : null;
  if (!out.hint || !out.example) return null;
  if (subject.speechLang.startsWith('en')) {
    if (!/^[A-Za-z][A-Za-z ,.'’!?-]*$/.test(out.example) || out.example.split(/\s+/).length > 9 || !out.exampleMeaning) return null;
    if (item.type === 'word' && !out.example.toLowerCase().includes(item.question.toLowerCase().slice(0, 4))) return null;
  }
  return out;
}

function explainPrompt(item, subject) {
  const en = subject.speechLang.startsWith('en');
  const facts = { 과목: subject.name, 종류: item.type, 문제: item.question, 정답: item.answer, 해설: item.meaning, 기존예문: item.example?.text, 비슷한소리: item.sound || undefined };
  return `아이가 아래 문제를 헷갈려했다. 다시 이해하도록 도와주는 글을 JSON으로 써라.
${JSON.stringify(facts, null, 1)}

- hint: 뜻을 쉽게 떠올리는 힌트나 기억 팁. 한두 문장, 100자 이내.
- sound: ${en ? '발음을 기억하는 방법. 입 모양이나 소리의 특징을 한 문장, 80자 이내로 쓴다. th, f, v, r, l 소리를 한글로 똑같이 적을 수 있다고 말하지 않는다.' : '소리 내어 읽을 때 도움말 한 문장. 필요 없으면 빈 문자열.'}
- example: 아이의 집이나 학교 생활에서 쓸 만한 ${en ? `새 영어 예문 하나. ${item.type === 'word' ? `"${item.question}"를 꼭 넣고, ` : '정답 문장과 비슷한 꼴로, '}초등 필수 단어만 써서 7단어 이내. 숫자는 쓰지 않는다.` : '짧은 예문 하나. 50자 이내.'}
- exampleMeaning: ${en ? '예문의 자연스러운 우리말 뜻.' : '빈 문자열.'}`;
}

function briefingPrompt(s, words) {
  return `부모님께 보여 줄 한 주 학습 이야기를 JSON으로 써라. 아래 숫자는 앱이 이미 계산해 화면에 따로 보여 준다.
${JSON.stringify({ 공부한날수: s.days, 학습시간_분: s.minutes, 푼문제수: s.solved, 정답률_퍼센트: s.accuracy, 헷갈려한내용: words }, null, 1)}

- 어떤 글에도 숫자(아라비아 숫자)를 쓰지 않는다. 계산하거나 추측한 통계도 쓰지 않는다. 자료에 없는 사실을 지어내지 않는다.
- summary: 이번 주 학습이 어땠는지 두세 문장. 아이가 노력한 점을 먼저 말한다. 180자 이내.
- confused: 헷갈려한 내용의 공통점이나 돕는 방법 한두 문장. 헷갈려한 내용이 없으면 빈 문자열. 180자 이내.
- tip: 다음 주에 집에서 가볍게 해 볼 복습 한 줄. 120자 이내.`;
}

function parseJson(text) {
  const a = text.indexOf('{'), b = text.lastIndexOf('}');
  return a < 0 || b < a ? null : JSON.parse(text.slice(a, b + 1));
}

export class AI {
  constructor({ env = {}, cacheDir, log = () => {} }) {
    this.cacheDir = cacheDir; this.log = log; this.running = new Map(); this.pausedUntil = 0;
    const want = (env.AI_MODE || 'auto').toLowerCase();
    this.key = env.ANTHROPIC_API_KEY || ''; this.model = env.AI_MODEL || ''; this.baseURL = env.AI_BASE_URL || undefined;
    this.command = env.CLAUDE_COMMAND || 'claude';
    this.mode = want === 'off' ? 'off' : want === 'api' ? (this.key ? 'api' : 'off') : want === 'claude' ? 'claude' : this.key ? 'api' : 'claude';
  }

  async callApi(kind, prompt) {
    const { Anthropic } = require('./vendor/anthropic.cjs');
    this.client ||= new Anthropic({ apiKey: this.key, baseURL: this.baseURL, timeout: TIMEOUT, maxRetries: 1 });
    const r = await this.client.beta.messages.create({
      model: this.model || 'claude-opus-5-6', max_tokens: 8000, system: RULES,
      betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema', schema: schemaOf(kind) } },
      messages: [{ role: 'user', content: prompt }],
    });
    if (r.stop_reason !== 'end_turn') throw new Error('stop: ' + r.stop_reason);
    return parseJson(r.content.filter(b => b.type === 'text').map(b => b.text).join(''));
  }

  callClaude(kind, prompt, simple = false) {
    const win = process.platform === 'win32';
    // 도구를 모두 끄고 글만 받는다. 내용은 명령줄이 아니라 표준 입력으로 넘긴다.
    const args = ['-p', '--output-format', 'json', ...(simple ? [] : ['--no-session-persistence', '--strict-mcp-config', '--tools', win ? '""' : '']), ...(/^[\w.-]+$/.test(this.model) ? ['--model', this.model] : [])];
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'study-room-'));
    return new Promise((ok, no) => {
      const p = win ? spawn([this.command, ...args].join(' '), { cwd, shell: true, windowsHide: true }) : spawn(this.command, args, { cwd });
      let out = '', done = false;
      const end = (f, v) => { if (done) return; done = true; clearTimeout(timer); fs.rm(cwd, { recursive: true, force: true }, () => {}); f(v); };
      const timer = setTimeout(() => {
        if (win) spawn('taskkill', ['/pid', String(p.pid), '/t', '/f'], { windowsHide: true }).on('error', () => {}); else p.kill('SIGKILL');
        end(no, new Error('timeout'));
      }, TIMEOUT);
      p.stdout.setEncoding('utf8').on('data', d => { out += d; });
      p.stderr.resume();
      p.stdin.on('error', () => {});
      p.on('error', e => end(no, new Error(e.code || 'spawn')));
      p.on('close', code => {
        if (done) return;
        if (code !== 0 && !out && !simple) return end(ok, this.callClaude(kind, prompt, true)); // 예전 버전 claude
        try { const r = JSON.parse(out); if (r.is_error) throw new Error('claude error'); end(ok, parseJson(r.result)); }
        catch { end(no, new Error('claude exit ' + code)); }
      });
      p.stdin.end(`${RULES}\n\n${prompt}\n\nJSON 객체 하나만 출력하고 다른 말은 쓰지 마라. 열쇠: ${SCHEMAS[kind].join(', ')} (모두 문자열)`, 'utf8');
    });
  }

  /** 저장된 글 → 없으면 AI → 안 되면 null */
  async get(kind, name, hash, prompt, check, { refresh = false } = {}) {
    const file = path.join(this.cacheDir, kind, name.replace(/[^\w.-]/g, '_') + '.json');
    let old = null; try { old = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* 아직 없음 */ }
    if (old && (old.hash === hash || (kind === 'briefing' && !refresh))) return { ...old, source: 'saved' };
    if (this.mode === 'off' || Date.now() < this.pausedUntil) return old && { ...old, source: 'saved' };
    if (this.running.has(file)) return this.running.get(file);
    if (this.running.size >= 2) return old && { ...old, source: 'saved' };
    const job = (async () => {
      try {
        const text = check(await (this.mode === 'api' ? this.callApi(kind, prompt) : this.callClaude(kind, prompt)));
        if (!text) { this.log('AI 글이 안전 기준에 맞지 않아 기본 설명을 씁니다'); return old && { ...old, source: 'saved' }; }
        const saved = { hash, madeAt: new Date().toISOString(), text };
        fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(saved, null, 2));
        this.lastOk = true;
        return { ...saved, source: 'ai' };
      } catch (e) {
        this.pausedUntil = Date.now() + COOLDOWN; this.lastOk = false;
        this.log('AI 연결이 안 되어 기본 설명을 씁니다 (' + (e.status || e.name) + ')'); // 키나 자세한 내용은 남기지 않는다
        return old && { ...old, source: 'saved' };
      } finally { this.running.delete(file); }
    })();
    this.running.set(file, job);
    return job;
  }

  async explain(subject, item) {
    const hash = crypto.createHash('sha256').update(JSON.stringify([item.question, item.answer, item.meaning])).digest('hex').slice(0, 16);
    const r = await this.get('explain', `${subject.id}-${item.id}`, hash, explainPrompt(item, subject), o => checkText('explain', o, item, subject));
    return r ? { ...r.text, source: r.source } : basicTip(item);
  }

  async briefing(s, words, refresh) {
    const stats = { days: s.days, minutes: s.minutes, solved: s.solved, accuracy: s.accuracy, cards: s.cards };
    if (!s.solved && !s.cards) return { ...basicBriefing(s), stats, words };
    const hash = crypto.createHash('sha256').update(JSON.stringify([stats, words])).digest('hex').slice(0, 16);
    const r = await this.get('briefing', s.from, hash, briefingPrompt(s, words), o => checkText('briefing', o), { refresh });
    return r ? { ...r.text, madeAt: r.madeAt, stale: r.hash !== hash, source: r.source, stats, words } : { ...basicBriefing(s), stats, words };
  }
}
