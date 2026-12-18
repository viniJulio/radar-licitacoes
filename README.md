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
| Site | `public/` | Página inicial (prévia real, planos, cadastro grátis), assinatura, entrada e área do assinante. Sem terceiros. |
| Cadastro, assinatura e login | `functions/api/*`, `src/conta/`, `schema.sql` | Cloudflare Pages Functions + D1: lista gratuita, pedido, webhook de pagamento, senha gerada por e-mail, sessão, resumo do assinante. |
| Pré-venda | `pre-venda.md` | Checklist, mensagens, e-mails, roteiro de conversa. |

`exemplo/` tem o resumo real de 17/12/2026 (todas as áreas, PR e SC, 3 dias, 522 compras) nas duas versões: `resumo-gratis.html/.txt` (5 por área, sem valor, itens nem marca ME/EPP) e `resumo-completo.html/.txt` (aqui só com as áreas TI e Alimentos, como seria para um assinante que escolheu essas duas).

## Como rodar

Node 20 ou mais novo, sem dependências.

```bash
npm test                      # 125 testes, sem rede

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

## Site: página inicial, assinatura, entrada e área do assinante

```
public/index.html        página inicial: prévia real, planos, cadastro gratuito (a página inicial e os cabeçalhos seguem a CSP estrita: sem estilo nem script embutidos)
public/assinar.html      assinatura do plano completo: dados de contato obrigatórios, condições, caminho para o pagamento
public/entrar.html       login (e-mail e senha) e "esqueci a senha"
public/conta.html        área do assinante: plano, resumo completo, preferências, troca de senha, sair
public/config.js         e-mail de contato, preço, limite do grátis: o único arquivo para editar antes de publicar
public/style.css, app.js, comum.js, assinar.js, entrar.js, conta.js, _headers, demo-resumo.json
functions/api/lead.js, event.js          cadastro gratuito e contagem do funil
functions/api/pedido.js                  POST /api/pedido: grava o pedido e devolve o endereço de pagamento
functions/api/webhook-pagamento.js       POST: o provedor de pagamento avisa que o pedido foi pago
functions/api/conta/[acao].js            login, sair, me, senha, esqueci, preferencias, resumo
functions/api/admin/[acao].js            só o dono: publicar o resumo, liberar um pedido à mão, reenviar a senha
src/conta/                               senha, sessão, e-mail e regras da assinatura (usados pelas funções acima)
scripts/publicar-resumo.mjs              publica o resumo do dia para os assinantes
scripts/e2e-pagina.cjs, e2e-completo.cjs testes no navegador
schema.sql, wrangler.toml
```

### O radar em forma de mapa

O radar da página inicial tem o formato de Paraná e Santa Catarina: a tela escura é o mapa, os anéis e o feixe são recortados nele, e as 14 cidades (Curitiba, Londrina, Florianópolis, Joinville...) acendem quando o feixe passa por cima delas. O markup e os tempos são gerados por `scripts/gerar-mapa-radar.mjs` (não edite à mão o trecho entre `<!-- radar:inicio -->` e `<!-- radar:fim -->` nem o bloco `radar-mapa` do CSS). Para regerar: `npm pack @svg-maps/brazil@2.0.0`, descompacte e rode `node scripts/gerar-mapa-radar.mjs package/brazil.svg`. O script confere que cada cidade cai dentro do contorno; as da costa são puxadas poucas unidades para dentro e o script avisa.

**Crédito obrigatório:** os contornos de PR e SC são adaptados do mapa do Brasil de [MapSVG](https://mapsvg.com/maps/brazil), licença [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (via `@svg-maps/brazil`). O crédito está no rodapé da página inicial; não o remova. A posição das cidades é aproximada (projeção simples calibrada pela caixa geográfica dos dois estados), boa para ilustração, não para medir distância.

### O caminho do assinante

1. **Assinar** (`assinar.html`): nome completo, e-mail, WhatsApp com DDD, empresa ou nome profissional e o aceite das condições. Todos obrigatórios, validados na página e de novo no servidor. O pedido fica gravado (`pedidos`) antes do pagamento.
2. **Pagar**: a página leva ao endereço do processador de pagamentos (variável `CHECKOUT_URL`). Cartão, Pix e documento nunca passam por este site. Sem `CHECKOUT_URL`, a página diz que o pagamento ainda não está liberado e que o pedido ficou registrado.
3. **Pagamento confirmado**: o processador chama `/api/webhook-pagamento`. O sistema marca o pedido como pago, cria a conta, **gera uma senha aleatória de 12 caracteres** (~70 bits, sem letras ambíguas) e a **envia para o e-mail do pedido**. Se o e-mail não sair, o webhook responde erro (o provedor tenta de novo) e a repetição reenvia com senha nova.
4. **Entrar** (`entrar.html`) com o e-mail e a senha recebida. Na área do assinante a página avisa que a senha ainda é a gerada e oferece trocá-la.
5. **Renovação**: cada pagamento confirmado soma 31 dias a partir do fim do período. Com o plano vencido a pessoa ainda entra, mas não vê o resumo e recebe o aviso de renovar.
6. **Esqueci a senha**: a resposta é a mesma exista a conta ou não. Se existir, uma senha nova vai para o e-mail da conta e só passa a valer quando a pessoa entrar com ela; até lá a antiga continua valendo, então quem não pediu não perde o acesso. No máximo um e-mail a cada 10 minutos por conta.

### Segurança, do jeito que está construída

- **Senha**: nunca guardada, só o hash PBKDF2-SHA256 com sal. O Cloudflare Workers limita o PBKDF2 a 100.000 iterações, abaixo do que se recomenda hoje (centenas de milhares); o número fica gravado em cada hash, então dá para subir depois. A senha gerada é aleatória e longa, o que compensa em parte.
- **Sessão**: cookie `radar_sessao` com `HttpOnly`, `Secure` e `SameSite=Strict`, 7 dias. No banco só fica o hash do token. Sair apaga a sessão no servidor; trocar a senha derruba as outras sessões.
- **Força bruta**: 5 erros seguidos por e-mail travam o login por 15 minutos, com e-mail cadastrado ou não, e a mensagem de erro é igual para "e-mail errado" e "senha errada". Não há limite por IP; se virar problema, ative a limitação de taxa do Cloudflare (confirme na documentação o que o plano grátis permite).
- **Origem**: toda requisição POST do navegador precisa vir do próprio site. O webhook exige o segredo `WEBHOOK_TOKEN` num cabeçalho; as rotas de administração exigem `ADMIN_TOKEN` (`Authorization: Bearer`). Ambos comparados em tempo constante.
- **Acesso ao resumo completo** é decidido no servidor: sem sessão, 401; plano vencido, 402. O bloqueio da prévia da página inicial é só visual (os dados da prévia são públicos).

### Variáveis e segredos (no painel do Cloudflare, nunca no código)

| Nome | Para quê |
|---|---|
| `WEBHOOK_TOKEN` | segredo combinado com o provedor de pagamento, enviado no cabeçalho `x-webhook-token` (ou `asaas-access-token`) |
| `ADMIN_TOKEN` | segredo das rotas `/api/admin/*` e do `publicar-resumo.mjs` |
| `EMAIL_API_KEY`, `EMAIL_FROM` | envio da senha por e-mail (API REST do Resend; só esta função muda se trocar de provedor) |
| `SITE_URL` | endereço do site, usado no e-mail da senha (ex.: `https://radarlicitacoes.pages.dev`) |
| `CHECKOUT_URL` | modelo do endereço de pagamento, com `{pedido}`, `{email}` e `{nome}`, que são trocados (e codificados) em cada pedido. Precisa começar com `https://` |

Para ligar o provedor de pagamento: crie o link de pagamento no processador, ponha nele o campo que repassa a referência do pedido (no Asaas é o `externalReference`; confira a documentação atual), cadastre a URL do webhook (`https://SEU-SITE/api/webhook-pagamento`) com o `WEBHOOK_TOKEN` e use `{pedido}` no `CHECKOUT_URL` para a referência chegar ao pagamento. O webhook aceita o formato próprio (`{"evento":"pago","pedido":"..."}`) e um formato no estilo do Asaas, **que não pude conferir na documentação oficial**: teste com um pagamento real de valor baixo antes de divulgar.

Sem processador de pagamento (cobrando por Pix à mão, por exemplo): `POST /api/admin/liberar` com `{"pedido":"<id>"}` faz o mesmo que o webhook e envia a senha. `POST /api/admin/reenviar` com `{"email":"..."}` gera uma senha nova.

### Publicar o resumo do dia

```bash
node scripts/sample-digest.mjs --niche todas --uf PR,SC --dias 3 --enrich --out saida
SITE_URL=https://SEU-SITE ADMIN_TOKEN=... node scripts/publicar-resumo.mjs saida/compras.json   # --simular só confere
```

A área do assinante mostra o último resumo publicado, já filtrado pelas áreas, estados e termos de cada pessoa. Por enquanto você roda isso à mão (ou agenda); não há agendamento automático nem envio do resumo por e-mail.

### O que foi testado

- `npm test` (125 testes, sem rede): as funções reais contra um SQLite real com o `schema.sql`. Cobre o pedido (cada campo obrigatório, pedido repetido, isca de robô, origem), o webhook (segredo, formatos, aviso repetido e simultâneo, e-mail que falha e reenvio, renovação), o login (cookie, bloqueio de 5 erros, e-mail que não existe, sessão vencida), troca de senha, "esqueci", preferências, resumo filtrado, plano vencido e as rotas de administração.
- `node scripts/e2e-pagina.cjs` (20 verificações): as páginas num Chromium real com o servidor simulado: assinatura campo a campo, entrada, área do assinante, o modo sem servidor, a demonstração de página única, celular de 390 px, sem terceiros nem violação de CSP.
- `node scripts/e2e-completo.cjs` (11 verificações): **o caminho inteiro com as funções reais**: assinar, "pagar" (a chamada do webhook), receber a senha no e-mail capturado, entrar, filtrar, trocar a senha, sair, travar por força bruta, plano vencido. Confere também que o cookie é `HttpOnly`/`Secure`/`SameSite=Strict` e que a API recusa depois de sair.
- **Não testado**: o processador de pagamento de verdade, o envio de e-mail de verdade (as duas pontas são simuladas), a publicação no Cloudflare e o formato exato do webhook do Asaas.

### Demonstrações públicas

- **Artifact** (uma página só, quatro telas pela âncora, sem nenhuma chamada de rede): `node scripts/empacotar-demo.mjs <pasta>` e publicar a pasta. Na entrada, qualquer e-mail e senha servem.
- **GitHub Pages** (`.github/workflows/pages.yml`): publica `public/` depois dos testes. Sem servidor, as páginas detectam o 404 de `/api/*` e viram demonstração navegável.

### Publicar como Worker, no mesmo molde do Dia Zero

**No ar (demonstração):** https://radar-licitacoes.diazero.workers.dev. Publicado em 17/12/2026 com `npm run deploy:demo`: API desligada, faixa de demonstração, fora dos buscadores. Os 12 arquivos no ar conferem byte a byte com os de `public/`.

O site inteiro roda como um único Worker da Cloudflare: `worker/roteador.js` entrega os arquivos de `public/` (embutidos no próprio Worker por `scripts/gerar-ativos.mjs`) e encaminha `/api/*` para as mesmas funções de `functions/api/*`. É o caminho que funciona deste ambiente em nuvem, onde o envio de arquivos estáticos da Cloudflare falha porque um proxy troca a credencial.

```bash
npm install
export CLOUDFLARE_API_TOKEN=...  CLOUDFLARE_ACCOUNT_ID=...
npm run deploy:demo        # demonstração: API desligada (DEMO_MODE=1), faixa no topo, fora dos buscadores, sem banco nem segredo
npm run deploy:completo    # lançamento: usa wrangler.completo.jsonc, com banco D1 e os segredos (veja abaixo)
```

- **Demonstração** (`wrangler.worker.jsonc`): nenhuma rota `/api/*` funciona (responde 404), e por isso as páginas viram uma demonstração navegável que não grava nada. Fica em `https://radar-licitacoes.<seu-subdomínio>.workers.dev`. Token necessário: modelo **Edit Cloudflare Workers** (política de conta com *Workers Scripts: Edit*).
- **Lançamento** (`wrangler.completo.jsonc`): precisa de `wrangler d1 create radarlicitacoes` (troque o `database_id`), `wrangler d1 execute radarlicitacoes --remote --file=schema.sql`, os segredos `WEBHOOK_TOKEN`, `ADMIN_TOKEN` e `EMAIL_API_KEY` (`wrangler secret put`) e as variáveis `EMAIL_FROM`, `SITE_URL` e `CHECKOUT_URL`. O token da Cloudflare precisa também de *Account → D1 → Edit*.
- **Aviso de CPU:** no plano gratuito cada requisição tem 10 ms de CPU. O login faz um hash PBKDF2 de 100 mil iterações, que pode estourar esse limite. Meça no painel (Observability) antes de divulgar; se estourar, o plano pago do Workers resolve. Não pude medir isso daqui.
- **Testado:** `test/worker.test.js` (arquivos idênticos aos do disco, cabeçalhos, rotas, demonstração, tentativas de sair da pasta), `scripts/e2e-completo.cjs` (o caminho completo passando pelo Worker, mais o modo demonstração) e o Worker rodando no ambiente local da Cloudflare (`wrangler dev`). O deploy de verdade depende do token e do ambiente.

### Lançamento completo: passo a passo

`npm run deploy:completo` roda antes a trava `scripts/conferir-lancamento.mjs` e **não publica** enquanto faltar o e-mail público de contato (`public/config.js`), o preço ou o id do banco. Depois da trava, na ordem:

1. **Token da Cloudflare** com a permissão `Account → D1 → Edit` além de `Workers Scripts → Edit` (https://dash.cloudflare.com/profile/api-tokens, editar o token). A permissão de banco é a única nova em relação à demonstração.
2. **`public/config.js`**: `contactEmail` (e-mail público para pedidos de exclusão; é o que a página de privacidade mostra), `about` (quem faz o serviço) e `priceFounder`.
3. **Banco**: `wrangler d1 create radarlicitacoes`, cole o `database_id` em `wrangler.completo.jsonc` e rode `wrangler d1 execute radarlicitacoes --remote --file=schema.sql`.
4. **Segredos**: `openssl rand -hex 32 | wrangler secret put WEBHOOK_TOKEN -c wrangler.completo.jsonc` (idem `ADMIN_TOKEN`) e `wrangler secret put EMAIL_API_KEY -c wrangler.completo.jsonc` com a chave do provedor de e-mail. **Guarde o `ADMIN_TOKEN` só com você**: ele publica o resumo e libera pedidos.
5. **Variáveis** em `wrangler.completo.jsonc` (seção `vars`): `EMAIL_PROVIDER`, `EMAIL_FROM` e `CHECKOUT_URL` (o `SITE_URL` já está preenchido).
   - **Resend** (`EMAIL_PROVIDER: "resend"`): só envia para qualquer endereço depois que você verifica um domínio seu. Sem domínio, só envia para o dono da conta.
   - **Brevo** (`"brevo"`): aceita verificar só o endereço do remetente, o que serve a quem não tem domínio. A entrega pode ir mais para o spam sem domínio verificado.
   - Os dois formatos de API foram escritos de memória (a documentação não abre daqui). **Teste um envio real para o seu e-mail** antes de abrir a assinatura.
6. **Pagamento**: com processador, use o `CHECKOUT_URL` e o webhook (seção "Variáveis e segredos"). Sem processador, cobre por Pix e libere cada pedido com `POST /api/admin/liberar` (a senha segue por e-mail).
7. `npm run deploy:completo`.
8. **Teste de ponta a ponta com você como cliente**: faça um pedido em `/assinar`, libere pelo admin, confira que a senha chegou, entre, troque a senha e saia.
9. **Primeiro resumo**: `SITE_URL=... ADMIN_TOKEN=... node scripts/publicar-resumo.mjs saida/compras.json`.
10. Apague a meta `robots` do `public/index.html` só quando for divulgar abertamente.

Os comandos são os que espero que funcionem, sem acesso à documentação atual do Cloudflare daqui: confira com ela. No plano gratuito o login pode estourar os 10 ms de CPU por requisição (hash de senha): meça no painel antes de divulgar.

### O que o site promete (e você precisa cumprir)

Confirmação do e-mail antes do primeiro envio gratuito, link de cancelamento em todo resumo, cancelamento a qualquer momento, 31 dias de acesso por pagamento e a análise caso a caso dos pedidos de reembolso. A lista completa está na seção 0 de `pre-venda.md`. **Peça a um contador e a um advogado que revisem as condições do plano** (cobrança recorrente, cancelamento, direito de arrependimento para pessoa física) antes de cobrar.

### Dados que o site guarda

Cadastro gratuito: e-mail, estados, áreas, termos, canal preferido, interesse no plano completo, origem do link e data do consentimento. Assinante: nome, WhatsApp, empresa, e-mail, hash da senha, preferências, datas do plano e sessões. Sem IP. Cartão e documento ficam só com o processador de pagamentos. O cadastro gratuito não verifica se o e-mail é de quem digitou: por isso a confirmação precisa ser feita no envio.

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
3. Enviar o resumo por e-mail (hoje o assinante só o vê na área do assinante) e agendar a publicação diária.
4. Cobrança. Só depois de a validação do `PLANO.md` passar.

Nada disso foi testado ainda. Cloudflare, Telegram e e-mail não foram acessados a partir deste ambiente.
