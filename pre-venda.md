# Radar de Licitações · TI · PR e SC: pré-venda e primeiros 30 fornecedores

Tudo entre [colchetes] é você quem preenche. Nenhum número aqui é promessa de resultado.

## 0. Antes de publicar a página

1. **Preencha o `CONFIG` no topo de `public/app.js`.** O `contactEmail` é obrigatório na prática: a LGPD pede um canal para o titular pedir exclusão. `priceFounder` é o preço que a página mostra (R$ 29 é a hipótese do `PLANO.md`; esvazie para não mostrar preço). `about` abre a pergunta "Quem faz isso?"; quem compra de desconhecido quer saber quem é.
2. **A página faz promessas. Cumpra todas ou apague:**
   - "Antes do primeiro envio peço que você confirme o e-mail" → o cadastro não confirma nada sozinho. A coluna `confirmed_at` existe para isso; envie o e-mail de confirmação (modelo na seção 3) e só mande resumo a quem confirmou.
   - "Todo resumo vai ter um link para cancelar" → use uma ferramenta de e-mail que ponha o descadastro sozinha.
   - "Eu reviso a lista com você nas primeiras semanas" e "a cobrança só começa depois que você receber o primeiro resumo ajustado" → são seu compromisso de atendimento.
   - "Não cobra nada agora" → não cobre ninguém antes de ter entregue.
3. **Não existe envio automático.** O que existe é o gerador (`scripts/sample-digest.mjs`) e o texto/HTML do resumo. Para os primeiros 30 inscritos, gere o resumo do dia e envie por uma ferramenta de e-mail com plano grátis (confira o limite atual na página dela). Não mande para todos copiando endereços no campo "Cco": é spam em potencial e não tem descadastro.
4. **Leia os termos de uso do PNCP.** Não li. Os dados são públicos, mas confirme as condições antes de cobrar por um produto feito em cima da consulta.
5. **A prévia envelhece.** Regenere antes de divulgar e de tempos em tempos (comandos na seção 6). Troque a data dos números ("15 e 16/12/2026") em `public/index.html` quando refizer a medição.
6. **Nunca escreva** "oficial", "do governo", "todas as licitações", "você não perde nenhuma", "garantimos que você ganha". Escreva "TI no PR e em SC" e "o que está no PNCP".
7. **Antes de cobrar**: converse 30 minutos com um contador sobre como emitir nota nos primeiros meses (a pesquisa anterior indicou que MEI não cobre atividade de software; confirme).
8. **A página está com `noindex`** (fora do Google) enquanto é piloto. Para divulgar abertamente, apague a meta `robots` do `public/index.html`. Link compartilhado em grupo funciona de qualquer forma.
9. **Proteção contra robô**: a função tem campo isca e checagem de origem, mas não limita a quantidade de cadastros por IP. Se virar problema, ative a limitação de taxa do Cloudflare (confirme na documentação o que o plano grátis permite).

## 1. Onde achar os primeiros 30 fornecedores

Não verifiquei quais grupos existem nem as regras de cada um. Procure e leia as regras antes de postar.

- Associações comerciais e industriais (ACIs) das cidades do PR e de SC, e núcleos de TI ou de tecnologia dessas associações.
- Grupos de Facebook, WhatsApp, Telegram ou LinkedIn de "fornecedores para governo", "licitações" e "TI no PR/SC".
- Eventos e cursos do Sebrae sobre vender para o governo: pergunte ao organizador se pode divulgar.
- Contadores que atendem empresas de informática.
- Fornecedores que aparecem **nas próprias licitações de TI** da prévia: são as pessoas que o resumo ajudaria.

Use um link diferente por canal para saber o que funciona: `https://[seu-endereço]/?o=acicuritiba`, `?o=grupo-ti-sc`. O parâmetro `o` fica salvo como origem do primeiro contato.

## 2. Mensagens prontas

**Conversa direta (WhatsApp ou LinkedIn):**
> Oi, [nome]. Vi que você [vende/atende] TI para órgãos públicos. Estou montando um resumo diário e grátis com as licitações de informática abertas no PR e em SC: valor, prazo, link do edital e quando a compra é exclusiva para ME/EPP. Posso te mandar uma prévia real e ouvir o que está faltando? [link com ?o=]

**Post para grupo:**
> Quem vende informática, redes ou assistência técnica para prefeituras: estou testando um resumo diário e grátis das licitações de TI do PR e de SC, lidas direto do PNCP. Cada linha traz órgão, valor, prazo e o link do edital, e marca as compras exclusivas para ME/EPP. É piloto e ainda tem erros (às vezes entra uma compra que não é de TI). Quero ouvir de quem usa. A prévia está aqui: [link com ?o=]

**E-mail para associação (pedindo para divulgar):**
> Assunto: Resumo gratuito de licitações de TI para associados no PR/SC
>
> [Nome], estou testando um serviço gratuito que lista, todo dia, as licitações de informática abertas no PR e em SC (dados do PNCP), com valor, prazo e a indicação de quando a compra é exclusiva para ME/EPP. Posso mostrar uma prévia real em 10 minutos? Se fizer sentido para os associados, divulgo no canal de vocês ou apresento numa reunião. Sem custo.

## 3. E-mails do serviço

**Confirmação (enviar logo após o cadastro):**
> Assunto: Confirme seu e-mail para receber o Radar de Licitações de TI
>
> Você pediu o resumo diário de licitações de TI do [PR/SC]. Para começar, confirme seu e-mail: [link de confirmação]
> Se não foi você, ignore esta mensagem. Seus dados serão apagados se você não confirmar em [7] dias.

**Boas-vindas (após confirmar):**
> Assunto: Primeiro resumo do Radar de TI
>
> Obrigado por confirmar. O resumo sai [todo dia útil, às 7h]. Duas coisas: (1) se uma linha não for do seu ramo, responda esta mensagem com a palavra que atrapalhou; (2) conta para mim, em uma linha, o que você vende, para eu ajustar a lista para você. Cancelar é só clicar no link no fim de qualquer resumo.

**Pergunta da semana 3:**
> Assunto: Uma pergunta de 30 segundos
>
> Em algum resumo apareceu uma licitação em que você participou, ou pensou em participar? Qual? Se nenhuma, o que faltou?

## 4. Conversa de 10 minutos com quem se inscreveu

1. Como você descobre licitações hoje? (site do órgão, PNCP, outro serviço, grupo)
2. Quanto tempo por dia isso leva?
3. Já perdeu uma licitação por ter visto tarde? O que aconteceu?
4. Você usa algum serviço pago ou grátis de licitações? Qual e o que falta nele?
5. Se o resumo trouxesse só o seu ramo, com os seus termos, você pagaria? Quanto parece justo por mês?

Anote as respostas literais. A quinta pergunta é intenção, não pagamento: só vale como evidência quando virar pagamento.

## 5. Objeções comuns

- **"Já uso outro serviço."** Boa notícia: você já sabe o que quer. Compare uma semana de resumos e me diga o que o seu serviço deixou passar ou trouxe a mais. Eu só cubro TI no PR e em SC.
- **"O PNCP é de graça."** É, e este resumo também. O que eu faço é ler tudo, filtrar o seu ramo e ordenar pelo prazo para você não abrir o portal todo dia.
- **"Vou receber lixo."** Pode vir alguma linha fora do ramo (a página avisa). Me diga a palavra que atrapalhou e eu tiro.
- **"Preferia WhatsApp."** Anotado. Se muita gente pedir, eu monto.

## 6. Comandos úteis

```bash
# regenerar a prévia da página (dados reais dos últimos 5 dias)
NODE_USE_ENV_PROXY=1 node scripts/sample-digest.mjs --niche ti --uf PR,SC --dias 5 --enrich --max 60 --out saida
node scripts/gerar-exemplo-pagina.mjs saida/compras.json

# resumo do dia para enviar (texto e HTML prontos em saida/)
node scripts/sample-digest.mjs --niche ti --uf PR,SC --dias 1 --enrich --out saida

# ler os cadastros e o funil (veja o README para publicar e criar o banco)
wrangler d1 execute radarlicitacoes --remote --command "select email, ufs, area, termos, canal, fundador, origem, confirmed_at from leads order by id desc"
wrangler d1 execute radarlicitacoes --remote --command "select type, tag, count(*) n from events group by type, tag"
wrangler d1 execute radarlicitacoes --remote --command "select origem, count(*) n, sum(fundador) fundadores from leads group by origem order by n desc"
```

## 7. O que medir (e a regra de parada)

Do `PLANO.md`, semanas 2 a 4: 30 inscritos que você não conhecia → 5 respostas com caso concreto → 5 pagantes do plano de fundador.
No banco: inscritos por `origem`, quantos marcaram `fundador`, canal preferido (`whatsapp` alto muda o plano) e o funil em `events` (visita → filtro usado → cadastro → detalhes).
**Interesse marcado no formulário não é demanda; pagamento é.** Os critérios de parada são meus e você pode mudar, mas decida o número antes de ver os resultados.

## 8. Checklist

- [ ] `CONFIG` preenchido (e-mail de contato, preço, quem faz)
- [ ] Termos de uso do PNCP lidos
- [ ] Ferramenta de e-mail escolhida, com confirmação e descadastro
- [ ] Prévia e datas dos números atualizadas
- [ ] Banco criado e página publicada (README)
- [ ] Teste de ponta a ponta: cadastrar um e-mail seu, conferir no banco, receber a confirmação
- [ ] Links com `?o=` por canal
- [ ] Primeiros 10 contatos diretos feitos
