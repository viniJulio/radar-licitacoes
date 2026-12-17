// Peças de segurança do servidor: senha, sessão, cookie, comparação em tempo constante.
// Só usa WebCrypto (crypto.subtle), que existe no Cloudflare Workers e no Node.
const enc = new TextEncoder();

const b64 = (bytes) => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s); };
const desb64 = (str) => Uint8Array.from(atob(str), (c) => c.charCodeAt(0));
const b64url = (bytes) => b64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export const bytesAleatorios = (n) => crypto.getRandomValues(new Uint8Array(n));
export const tokenAleatorio = (n = 32) => b64url(bytesAleatorios(n));
export const idAleatorio = () => [...bytesAleatorios(12)].map((b) => b.toString(16).padStart(2, '0')).join('');

export async function sha256Hex(texto) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(String(texto))));
  return [...h].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Compara dois textos sem parar no primeiro byte diferente. */
export function iguaisSeguro(a, b) {
  const x = enc.encode(String(a)), y = enc.encode(String(b));
  let d = x.length ^ y.length;
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) d |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return d === 0;
}

// Sem I, O, l, 0 e 1: a senha vai por e-mail e a pessoa vai digitar.
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

/** Senha aleatória de 12 caracteres (~70 bits), sorteada sem viés. */
export function senhaAleatoria(tamanho = 12) {
  const limite = 256 - (256 % ALFABETO.length);
  let out = '';
  while (out.length < tamanho) {
    for (const b of bytesAleatorios(tamanho * 2)) {
      if (b < limite && out.length < tamanho) out += ALFABETO[b % ALFABETO.length];
    }
  }
  return out;
}

// O Cloudflare Workers limita o PBKDF2 a 100.000 iterações. O valor fica gravado em cada hash,
// então dá para aumentar depois (em outro ambiente) sem invalidar as senhas já guardadas.
export const ITERACOES = 100000;

async function derivar(senha, sal, iter) {
  const chave = await crypto.subtle.importKey('raw', enc.encode(senha), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: iter }, chave, 256));
}

export async function hashSenha(senha, iter = ITERACOES) {
  const sal = bytesAleatorios(16);
  return `pbkdf2-sha256$${iter}$${b64(sal)}$${b64(await derivar(senha, sal, iter))}`;
}

export async function verificarSenha(senha, armazenado) {
  const [alg, iter, sal, hash] = String(armazenado ?? '').split('$');
  if (alg !== 'pbkdf2-sha256' || !iter || !sal || !hash) return false;
  const n = Number(iter);
  if (!Number.isInteger(n) || n < 1 || n > 1000000) return false;
  const esperado = b64(await derivar(String(senha), desb64(sal), n));
  return iguaisSeguro(esperado, hash);
}

// Hash de mentira, para gastar o mesmo tempo quando o e-mail não existe (não revela quem é assinante).
let falso = null;
export async function verificarFalso(senha, iter = ITERACOES) {
  falso ??= await hashSenha('x', iter);
  await verificarSenha(senha, falso);
  return false;
}

/** Regras da senha escolhida pela pessoa: 10 a 72 caracteres, com letra e número. */
export function senhaAceitavel(s) {
  const t = String(s ?? '');
  return t.length >= 10 && t.length <= 72 && /[A-Za-z]/.test(t) && /\d/.test(t);
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export function normalizarEmail(v) {
  const e = String(v ?? '').trim().toLowerCase();
  return e.length <= 254 && EMAIL_RE.test(e) ? e : null;
}

/** WhatsApp do Brasil: aceita com ou sem 55 e com pontuação. Devolve só dígitos, com o 55 na frente. */
export function normalizarWhatsapp(v) {
  let d = String(v ?? '').replace(/\D/g, '');
  if (d.length >= 12 && d.startsWith('55')) d = d.slice(2);
  if (!/^[1-9][0-9][0-9]{8,9}$/.test(d)) return null; // DDD + 8 ou 9 dígitos
  if (d.length === 11 && d[2] !== '9') return null;     // celular de 11 dígitos começa com 9
  return '55' + d;
}

/** Texto livre de uma linha: sem caracteres de controle, espaços normalizados. */
const CONTROLE = new RegExp('[\\x00-\\x1f\\x7f' + String.fromCharCode(0x2028, 0x2029) + ']+', 'g');
export function textoLinha(v, max) {
  return String(v ?? '').replace(CONTROLE, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

export function json(corpo, status = 200, extra = {}) {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra },
  });
}

/** Aceita só requisições do próprio site (quando o navegador manda Origin). */
export function mesmaOrigem(request) {
  const o = request.headers.get('Origin');
  if (!o) return true;
  try { return new URL(o).host === new URL(request.url).host; } catch { return false; }
}

export const NOME_COOKIE = 'radar_sessao';
export const DIAS_SESSAO = 7;

export function lerCookie(request, nome = NOME_COOKIE) {
  for (const par of (request.headers.get('Cookie') ?? '').split(';')) {
    const i = par.indexOf('=');
    if (i > 0 && par.slice(0, i).trim() === nome) return par.slice(i + 1).trim();
  }
  return null;
}
export const cookieSessao = (token) => `${NOME_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${DIAS_SESSAO * 86400}`;
export const cookieLimpar = () => `${NOME_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;

export const agora = () => new Date();
export const iso = (d = new Date()) => d.toISOString();
export const maisDias = (d, n) => new Date(d.getTime() + n * 86400000);
