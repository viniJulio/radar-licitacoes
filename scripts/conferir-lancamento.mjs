#!/usr/bin/env node
// Trava do lançamento (no mesmo espírito do Dia Zero): `npm run deploy:completo` só segue se isto passar.
// O que dá para conferir em arquivo é conferido aqui. O resto (segredos no Cloudflare, provedor de pagamento e de e-mail)
// está na lista do README, porque não dá para ver daqui de dentro.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Lista o que impede o lançamento (bloqueios) e o que merece atenção (avisos). */
export function conferir({ configJs, wranglerJsonc, indexHtml = '' }) {
  const bloqueios = [], avisos = [];
  const contato = /contactEmail:\s*'([^']*)'/.exec(configJs)?.[1] ?? '';
  if (!EMAIL.test(contato)) bloqueios.push('public/config.js: contactEmail vazio ou inválido. A LGPD pede um canal público para pedidos de exclusão; a página de privacidade o mostra.');
  const preco = /priceFounder:\s*'([^']*)'/.exec(configJs)?.[1] ?? '';
  if (!preco) bloqueios.push('public/config.js: priceFounder vazio. A página de assinatura precisa mostrar o preço antes do pagamento.');
  const id = /"database_id":\s*"([^"]*)"/.exec(wranglerJsonc)?.[1] ?? '';
  if (!UUID.test(id)) bloqueios.push('wrangler.completo.jsonc: database_id ainda é o texto de exemplo. Rode `wrangler d1 create radarlicitacoes` e cole o id.');
  if (!/"name":\s*"radar-licitacoes"/.test(wranglerJsonc)) bloqueios.push('wrangler.completo.jsonc: o nome do Worker mudou; confira que não vai sobrescrever outro projeto.');
  if (/"DEMO_MODE"/.test(wranglerJsonc)) bloqueios.push('wrangler.completo.jsonc: tem DEMO_MODE, que desliga a API.');
  if (/<meta name="robots" content="noindex/.test(indexHtml)) avisos.push('A página ainda pede aos buscadores para não indexar (meta robots noindex). Apague quando for divulgar abertamente.');
  if (!/about:\s*'[^']+'/.test(configJs)) avisos.push('public/config.js: about vazio. Quem compra de desconhecido quer saber quem faz o serviço.');
  return { bloqueios, avisos };
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  const raiz = fileURLToPath(new URL('..', import.meta.url));
  const ler = (f) => fs.readFileSync(raiz + f, 'utf8');
  const { bloqueios, avisos } = conferir({ configJs: ler('public/config.js'), wranglerJsonc: ler('wrangler.completo.jsonc'), indexHtml: ler('public/index.html') });
  for (const a of avisos) console.log('Aviso: ' + a);
  if (bloqueios.length) { console.error('\nO lançamento está bloqueado:\n' + bloqueios.map((b) => ' - ' + b).join('\n')); process.exit(1); }
  console.log('Arquivos prontos para o lançamento. Confira a lista do README sobre segredos, pagamento e e-mail antes de divulgar.');
}
