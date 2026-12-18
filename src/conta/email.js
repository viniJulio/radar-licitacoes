// E-mail transacional (senha de acesso). Dois provedores por API REST, escolhidos pela variável EMAIL_PROVIDER:
//   "resend" (padrão): https://api.resend.com/emails, cabeçalho Authorization: Bearer <chave>.
//        O Resend só envia para qualquer endereço depois que você verifica um domínio seu.
//   "brevo": https://api.brevo.com/v3/smtp/email, cabeçalho api-key: <chave>. Aceita verificar só o endereço do remetente.
// A documentação dos dois não pôde ser consultada daqui: os endereços e formatos vêm da memória. Teste com um envio real
// para o seu próprio e-mail antes de abrir a assinatura (README, seção do lançamento).
import { escapeHtml } from '../text.js';

export const API_RESEND = 'https://api.resend.com/emails';
export const API_BREVO = 'https://api.brevo.com/v3/smtp/email';
export const API_EMAIL = API_RESEND; // nome antigo, mantido

/** "Radar <radar@exemplo.com.br>" → { nome, email }. Sem o nome entre < >, o texto todo é o e-mail. */
export function separarRemetente(de) {
  const t = String(de ?? '').trim();
  const m = /^(.*)<([^<>@\s]+@[^<>@\s]+)>$/.exec(t);
  if (m) return { nome: m[1].trim().replace(/^"|"$/g, ''), email: m[2] };
  return { nome: '', email: t };
}

/** Devolve { ok } ou { ok:false, motivo }. Sem chave configurada, não tenta enviar. */
export async function enviarEmail(env, { para, assunto, texto, html }) {
  if (!env.EMAIL_API_KEY || !env.EMAIL_FROM) return { ok: false, motivo: 'nao_configurado' };
  const provedor = String(env.EMAIL_PROVIDER || 'resend').toLowerCase();
  let url, headers, corpo;
  if (provedor === 'resend') {
    url = API_RESEND;
    headers = { Authorization: `Bearer ${env.EMAIL_API_KEY}`, 'Content-Type': 'application/json' };
    corpo = { from: env.EMAIL_FROM, to: [para], subject: assunto, text: texto, html };
  } else if (provedor === 'brevo') {
    const de = separarRemetente(env.EMAIL_FROM);
    url = API_BREVO;
    headers = { 'api-key': env.EMAIL_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' };
    corpo = { sender: de.nome ? { name: de.nome, email: de.email } : { email: de.email }, to: [{ email: para }], subject: assunto, htmlContent: html, textContent: texto };
  } else {
    return { ok: false, motivo: 'provedor_desconhecido' };
  }
  try {
    const r = await fetch(url, { method: 'POST', headers, body: JSON.stringify(corpo) });
    return r.ok ? { ok: true } : { ok: false, motivo: `http_${r.status}` };
  } catch {
    return { ok: false, motivo: 'rede' };
  }
}

const urlEntrada = (env) => `${String(env.SITE_URL ?? '').replace(/\/+$/, '')}/entrar.html`;

/** E-mail com a senha gerada. "motivo": 'novo' (primeiro acesso) ou 'nova_senha' (pedido de "esqueci"). */
export function montarEmailAcesso(env, { nome, email, senha, motivo = 'novo' }) {
  const url = urlEntrada(env);
  const primeiro = String(nome ?? '').split(' ')[0] || 'olá';
  const abertura = motivo === 'novo'
    ? `Seu pagamento foi confirmado. Este é o seu acesso à área do assinante do Radar de Licitações.`
    : `Você pediu uma nova senha. Ela só passa a valer quando você entrar com ela; a senha antiga continua valendo até lá.`;
  const texto = `Olá, ${primeiro}.\n\n${abertura}\n\nEndereço: ${url}\nE-mail: ${email}\nSenha: ${senha}\n\nTroque a senha no primeiro acesso, na própria área do assinante. Não compartilhe este e-mail.\nSe você não pediu isto, ignore a mensagem.`;
  const html = `<!doctype html><html lang="pt-BR"><body style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#111827;line-height:1.5">
<p>Olá, ${escapeHtml(primeiro)}.</p>
<p>${escapeHtml(abertura)}</p>
<table role="presentation" style="border:1px solid #e5e7eb;border-radius:8px;padding:12px 16px;margin:16px 0"><tr><td style="padding:2px 12px 2px 0;color:#6b7280">Endereço</td><td><a href="${escapeHtml(url)}">${escapeHtml(url)}</a></td></tr>
<tr><td style="padding:2px 12px 2px 0;color:#6b7280">E-mail</td><td>${escapeHtml(email)}</td></tr>
<tr><td style="padding:2px 12px 2px 0;color:#6b7280">Senha</td><td><code style="font-size:16px;font-weight:600">${escapeHtml(senha)}</code></td></tr></table>
<p>Troque a senha no primeiro acesso, na própria área do assinante. Não compartilhe este e-mail.</p>
<p style="color:#6b7280;font-size:13px">Se você não pediu isto, ignore a mensagem.</p></body></html>`;
  return { para: email, assunto: motivo === 'novo' ? 'Seu acesso ao Radar de Licitações' : 'Nova senha do Radar de Licitações', texto, html };
}
