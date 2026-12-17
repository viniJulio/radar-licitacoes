# Radar de Licitações

Lê as compras públicas abertas no **PNCP** (Portal Nacional de Contratações Públicas), separa por **área** (alimentos, obras,
saúde, TI e outras), filtra por região e faixa de valor, e monta o resumo diário (e-mail, texto e Telegram) com o prazo de cada licitação,
em duas versões: **grátis** (com limites) e **completo**.

Estado: **motor pronto e testado contra dados reais, e página de captura pronta (todas as áreas · PR e SC); ainda não há entrega automática nem cobrança.**
A estratégia, os números de mercado e o plano de validação estão em [`PLANO.md`](PLANO.md).

## O que já funciona

| Peça | Arquivo | Observação |
|---|---|---|
| Cliente do PNCP | `src/pncp.js` | Compras abertas (`/contratacoes/proposta`), compras publicadas por dia e modalidade (`/contratacoes/publicacao`), itens de cada compra. Repete em 429/5xx, página máxima de 50. |
| Filtro por palavras | `src/match.js` | Sem acento, palavra inteira com plural, `radical*` por prefixo, exclusões, UF, faixa de valor, modalidade. |
| Áreas | `src/niches.js` | 15 áreas com listas de termos, mais "outros"; `classificar()` escolhe a área principal de cada compra. Calibradas olhando amostras reais (ver "Precisão"). |
| Planos | `src/planos.js` | Limites do grátis (5 por área, sem valor, sem itens e sem marca ME/EPP) e do completo (sem limite, com tudo). Uma fonte só: o resumo, o script e o teste da página seguem estes números. |
| Resumo | `src/digest.js` | Texto, HTML de e-mail e Telegram, planos ou por área (divide em mensagens de até 3.800 caracteres). Todo texto do PNCP é escapado. |
| Exclusivo ME/EPP | `src/pncp.js` | Lê `tipoBeneficioNome` dos itens para marcar compras com item exclusivo para micro e pequena empresa. |
| Gerador de amostra | `scripts/sample-digest.mjs` | Roda tudo contra o PNCP e grava `saida/`. |
| Página de captura | `public/` | `index.html`, `style.css`, `app.js`. Prévia real de todas as áreas, com alternância grátis/completo, filtros, cadastro em dois passos, sem terceiros nem cookies. |
| Cadastro e métricas | `functions/api/lead.js`, `event.js`, `schema.sql` | Cloudflare Pages Functions + D1. |
| Pré-venda | `pre-venda.md` | Checklist, mensagens, e-mails, roteiro de conversa. |

`exemplo/` tem o resumo real de 17/12/2026 (todas as áreas, PR e SC, 3 dias, 522 compras) nas duas versões: `resumo-gratis.html/.txt` (5 por área, sem valor, itens nem marca ME/EPP) e `resumo-completo.html/.txt` (aqui só com as áreas TI e Alimentos, como seria para um assinante que escolheu essas duas).

## Como rodar

Node 20 ou mais novo, sem dependências.

```bash
npm test                      # 76 testes, sem rede

# resumo real (NODE_USE_ENV_PROXY só é preciso atrás de proxy)
# todas as áreas, nos dois planos (grava resumo-gratis.* e resumo-completo.* em saida/)
node scripts/sample-digest.mjs --niche todas --uf PR,SC --dias 3 --enrich
node scripts/sample-digest.mjs --niche todas --uf PR,SC --areas obras,ti --enrich   # completo só com as áreas escolhidas

# uma área só
node scripts/sample-digest.mjs --niche ti --uf PR,SC --dias 3 --enrich --max 20
node scripts/sample-digest.mjs --niche alimentos --uf MG --dias 1 --me --max-valor 80000
node scripts/sample-digest.mjs --niche obras --incluir "creche,quadra" --excluir "projeto" --dias 2
```

Opções: `--niche` (`todas` ou uma área: alimentos, limpeza, escritorio, ti, saude, combustivel, veiculos, obras, uniformes, mobiliario, eventos, educacao, ambiente, manutencao, servicos), `--areas` (só com `todas`),
`--incluir`/`--excluir` (termos extras), `--uf`, `--dias`, `--modalidades` (padrão 6,8,4), `--min`, `--max-valor`,
`--enrich` (lê os itens), `--me` (só compras com item exclusivo ME/EPP), `--max`, `--out`.

## Página de captura

```
public/index.html        a página (sem estilo nem script embutidos: a CSP é estrita)
public/style.css, app.js
public/_headers          cabeçalhos de segurança e CSP
functions/api/lead.js    POST /api/lead   cadastro em dois passos (e-mail+consentimento; depois preferências)
functions/api/event.js   POST /api/event  contagem do funil, sem cookie e sem IP
schema.sql               tabelas leads e events
wrangler.toml            Cloudflare Pages + banco D1
scripts/gerar-exemplo-pagina.mjs   injeta compras reais na prévia
scripts/e2e-pagina.cjs   teste da página num Chromium real, com o backend simulado
```

**Testado:** `npm test` roda as duas funções contra um SQLite real com o `schema.sql` (gravação, atualização sem apagar preferências, consentimento, campo isca, origem, valores fora da lista, corpo grande, erro do banco). `node scripts/e2e-pagina.cjs` roda 13 verificações no navegador: sem requisição a terceiros, sem cookies, sem violação de CSP (conferi que a checagem pega inline de verdade), prévia (16 áreas, plano grátis com limite e sem valor/itens/ME-EPP, plano completo sem limite, filtros bloqueados no grátis), radar, contagem de prazo e compras encerradas, os dois passos do cadastro, erro do servidor, celular de 390 px e tema escuro.
**Não testado:** a publicação no Cloudflare (sem conta nem acesso à documentação deles aqui) e o envio de e-mail, que não existe ainda. Os comandos abaixo são os que espero que funcionem; confira com a documentação atual.

### Versão de teste pública (GitHub Pages, sem backend)

O repositório traz `.github/workflows/pages.yml`: a cada push na `main`, roda os testes e publica `public/` no GitHub Pages. É uma **demonstração**: o GitHub Pages só serve arquivos, então o cadastro não grava nada (a página detecta o 404 do `/api/lead` e avisa "versão de demonstração"; o resto do fluxo funciona). Serve para você e outras pessoas abrirem, mexerem na prévia e testarem o formulário no celular.

1. Crie o repositório no GitHub e envie o código (`git push -u origin main`).
2. No repositório: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Na aba **Actions**, espere o fluxo "Publicar demonstração" terminar. O endereço sai no fim: `https://SEU-USUARIO.github.io/NOME-DO-REPOSITORIO/`.

Não testei esse fluxo no GitHub (sem acesso ao Actions daqui); testei o YAML e simulei a hospedagem em subpasta com 404 em `/api`. A página está com `noindex` (fora dos buscadores): apague a meta `robots` do `public/index.html` quando for divulgar.

### Publicar com cadastro de verdade (Cloudflare)

1. Conta gratuita no Cloudflare; `npm install -g wrangler` e `wrangler login`.
2. `wrangler d1 create radarlicitacoes`, copie o `database_id` para o `wrangler.toml`.
3. `wrangler d1 execute radarlicitacoes --remote --file=schema.sql`
4. Preencha o `CONFIG` no topo de `public/app.js` (e-mail de contato, preço, quem faz) e atualize a prévia (`pre-venda.md`, seção 6).
5. `wrangler pages deploy public --project-name radarlicitacoes`
6. Se o cadastro não gravar, confira no painel se existe um binding D1 chamado `DB` apontando para o banco `radarlicitacoes`.

### O que a página promete (e você precisa cumprir)

Confirmação do e-mail antes do primeiro envio, link de cancelamento em todo resumo, revisão da lista do plano de fundador, e cobrança só depois do primeiro resumo ajustado. A lista completa está na seção 0 de `pre-venda.md`.

### Dados que a página guarda

E-mail, estados, ramo, termos, canal preferido, interesse no plano de fundador, origem do link e data do consentimento. Sem IP e sem cookies. A hospedagem pode registrar acessos técnicos; a página diz isso. O cadastro não verifica se o e-mail é de quem digitou: por isso a confirmação precisa ser feita no envio.

## O que a API do PNCP faz e não faz (medido, não presumido)

- Pública, sem chave. Base `https://pncp.gov.br/api/consulta/v1`, itens em `https://pncp.gov.br/api/pncp/v1/orgaos/{cnpj}/compras/{ano}/{seq}/itens`.
- **Não tem busca por texto nem filtro de valor.** Todo filtro por assunto é feito aqui, no objeto da compra. É isso que o produto entrega.
- Página máxima de 50 (100, 200 e 500 retornam 400). Em 15/12/2026 havia ~27 mil compras com propostas abertas até 30/06/2027.
- `/contratacoes/publicacao` exige a modalidade. Em 15/12/2026 foram publicados ~1.200 pregões eletrônicos no país (25 páginas). Esse é o caminho do envio diário.
- Datas vêm sem fuso: são horário de Brasília. Há registros com encerramento anterior à publicação, por isso `aindaAberta()` descarta essas compras.
- O objeto da compra é texto livre, às vezes com HTML (`<p>`, `&nbsp;`). `stripHtml()` limpa na entrada e `escapeHtml()` na saída.

## Precisão do filtro por palavras

Conferi à mão amostras de 14 compras por área, em 3.400 compras reais, nas 11 áreas originais (alimentos, limpeza, escritório, TI,
saúde, combustíveis, veículos, obras, uniformes, mobiliário e eventos). A primeira versão dos termos dava falso positivo em "mão de obra",
"monitoramento", "monitor de transporte escolar", "unidade móvel" e "bens móveis"; esses casos viraram exclusões e testes. Reconferi depois do ajuste:
em 14 linhas, TI e saúde tinham cerca de 2 de ruído e mobiliário e limpeza de 4 a 5 (julgamento meu, amostra pequena, sem medição formal). Ou seja,
**o filtro por palavras do objeto sozinho erra de 15% a 35%** conforme a área.

As 4 áreas acrescentadas depois (educação, água e ambiente, manutenção, serviços gerais) e a classificação da área principal conferi só por leitura
de amostras de 12 linhas, sem a mesma rigidez. Nos 3 dias medidos em PR e SC (522 compras), **23% não casaram com nenhuma área** e ficam em "Outros objetos".
Cada compra tem uma área principal (a primeira da lista de prioridade que casa); compras com palavras de duas áreas aparecem só em uma.
Isso não substitui calibrar com o cliente: a lista de termos de cada assinante é parte do produto.
Dois limites que sobram:

1. Muitos objetos são genéricos ("Aquisição de mobiliário"). O que a compra realmente traz só aparece nos itens, por isso `--enrich`.
2. Em PNCP, ~20% das compras abertas são **credenciamento** (clínicas, artistas, oficinas): outro público, que o filtro por modalidade separa.

## Próximos passos de engenharia (não feitos)

1. Agendar a execução diária (GitHub Actions cron ou Cloudflare Cron) e gravar o que já foi enviado (evitar repetir compra).
2. Envio: Telegram Bot API (grátis) e e-mail (Resend ou Brevo, ambos com plano grátis limitado; confirmar limites na hora de contratar).
3. Ligar o cadastro (`leads`) ao filtro: termos e UFs do assinante viram `filtroDoNicho(..., { include, ufs })`.
4. Cobrança. Só depois de a validação do `PLANO.md` passar.

Nada disso foi testado ainda. Cloudflare, Telegram e e-mail não foram acessados a partir deste ambiente.
