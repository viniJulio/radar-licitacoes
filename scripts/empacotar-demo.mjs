#!/usr/bin/env node
// Gera uma cópia de DEMONSTRAÇÃO de public/ que não faz nenhuma chamada de rede (cadastro, pedido, login e métricas desligados)
// e junta as quatro páginas numa só, trocando de "tela" pela âncora da URL. Serve para hospedagens que só mostram uma página,
// como um artifact. O site de verdade (Cloudflare) não usa isto.
//   node scripts/empacotar-demo.mjs /caminho/da/pasta-de-saida
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const out = process.argv[2];
if (!out) { console.error('Uso: node scripts/empacotar-demo.mjs <pasta-de-saida>'); process.exit(1); }
const pub = fileURLToPath(new URL('../public/', import.meta.url));
fs.mkdirSync(out, { recursive: true });
for (const f of ['style.css', 'config.js', 'comum.js', 'app.js', 'assinar.js', 'entrar.js', 'conta.js', 'demo-resumo.json']) fs.copyFileSync(path.join(pub, f), path.join(out, f));
fs.copyFileSync(fileURLToPath(new URL('./demo-router.js', import.meta.url)), path.join(out, 'router.js'));

// Restaura os campos digitados quando uma nova versão recarrega a página aberta (exigência da hospedagem de artifacts).
const RESTAURA = `<script type="module">const h=self.claude?.hot,$=i=>document.getElementById(i),v=e=>/checkbox|radio/.test(e.type)?e.checked:e.value,was={},t={},L=new Promise(r=>addEventListener('DOMContentLoaded',r)).then(()=>document.querySelectorAll('input,textarea,select').forEach(e=>{if(/^[cr]|-o/.test(e.type)||!/[^a-z](file|select-m.*|pass(wd|words?|code|phrase|port)?|pwd|[a-z]*(secret|token)|(api|private)[\\W_]*keys?|cc(n.*)?|(credit|debit)?card(n.*)?|cv[vc]|security[\\W_]*(code|num.*)|ssn|iban|pin(code)?|t?otp|(account|routing)[\\W_]*n(um(ber)?|o)|one-time)[^a-z]/i.test(['',e.type,e.id,e.name,e.autocomplete,e.ariaLabel,e.placeholder,e.labels?.[0]?.textContent,''].join().replace(/[A-Z]+/g,c=>' '+c)))was[e.id]=v(e)}));let n=0;for(const x of['keydown','pointerdown'])addEventListener(x,e=>e.isTrusted&&(n=0),true);addEventListener('input',e=>{t[e.target.id]=1;h?.snapshot(()=>({_:Object.keys(t).filter(i=>i in was&&$(i)).map(i=>[i,was[i],v($(i))]),n:n+1}))},true);h?.ready(async d=>{await L;if((n=d.n|0)<9)d._?.forEach(([i,a,b])=>{const e=$(i),c=e&&v(e);if(e&&was[i]===a&&c!==b)if(b===!!b)e.click();else if(e.value=b,e.value!==b)e.value=c;else for(const x of['input','change'])e.dispatchEvent(new Event(x,{bubbles:true}))})})</script>`;

const ler = (f) => fs.readFileSync(path.join(pub, f), 'utf8');
const principal = (html, nome) => {
  const m = new RegExp(`<main data-pagina="${nome}">[\\s\\S]*?</main>`).exec(html);
  if (!m) throw new Error(`<main data-pagina="${nome}"> não encontrado`);
  return m[0];
};

let html = ler('index.html');
const troca = (de, para) => { if (!html.includes(de)) throw new Error('Trecho não encontrado: ' + de.slice(0, 50)); html = html.replace(de, para); };

// as outras três páginas entram escondidas, logo depois da inicial
const outras = ['assinar', 'entrar', 'conta'].map((n) => principal(ler(`${n}.html`), n).replace('<main ', '<main hidden '));
troca('</main>\n\n<footer>', `</main>\n\n${outras.join('\n\n')}\n\n<footer>`);

// links entre páginas viram trocas de tela
html = html
  .replace(/href="(assinar|entrar|conta)\.html"/g, 'href="#$1"')
  .replace(/href="index\.html#([a-z-]+)"/g, 'href="#$1"')
  .replace(/href="index\.html"/g, 'href="#inicio"');

troca('<meta name="robots" content="noindex, nofollow">', '<meta name="robots" content="noindex, nofollow">\n<meta name="radar-demo" content="1">\n<meta name="radar-router" content="1">');
troca('</head>', '<style>.demofaixa{margin:0;padding:10px 24px;background:var(--warn-soft);color:var(--ink);text-align:center;font-size:14px;max-width:none}</style>\n</head>');
troca('<header class="top">', '<p class="demofaixa"><strong>Versão de demonstração para validar o layout e o fluxo.</strong> Nada é gravado, nenhum pagamento é feito e nenhum e-mail é enviado. Na entrada, qualquer e-mail e senha servem.</p>\n<header class="top">');
troca('<script src="config.js"></script>\n<script src="app.js" defer></script>',
  '<script src="config.js"></script>\n<script src="comum.js"></script>\n<script src="app.js" defer></script>\n<script src="assinar.js" defer></script>\n<script src="entrar.js" defer></script>\n<script src="conta.js" defer></script>\n<script src="router.js" defer></script>\n' + RESTAURA);
fs.writeFileSync(path.join(out, 'index.html'), html);
console.log('Demonstração em', out);
