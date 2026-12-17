# Radar de Licitações — plano e números

Data da medição: 15 e 16/12/2026. Fonte: API pública do PNCP, lida por este código.
O que é **medido** está marcado como tal. O que é **estimativa minha** ou **hipótese** também.

## 1. Veredito curto

- **Tecnicamente viável, e já provado**: a API é pública, sem chave, e traz objeto, órgão, UF, valor, prazo, link e itens de cada compra.
- **Comercialmente incerto.** Alerta Licitação cobra R$ 44,90/mês, e a Effecti tem plano gratuito (preços e planos vistos em
  pesquisa na web, não testei os produtos). Um robô que filtra por palavra-chave é fácil de copiar. O que pode sobrar como
  vantagem: **curadoria de um nicho e de uma região, com termos bem calibrados, entregue onde o fornecedor já está**.
  Isso é hipótese, ainda sem nenhum cliente.
- A ideia ficou em 4º lugar (6,66) no meu ranking de oportunidades, atrás do NR-1 Fácil (7,37).
  Os pontos fracos que apontei no relatório: concorrência com plano grátis e cancelamento alto.

## 1b. Atualização de 17/12/2026: todas as áreas, com plano grátis limitado

**Decisão do dono do projeto**, que muda o desenho original: em vez de um nicho (TI), o site cobre **todas as áreas** de licitação em PR e SC.
O grátis mostra tudo com limites; o plano completo tira os limites. Os números abaixo são medidos em 3 dias (15 a 17/12/2026, PR e SC,
pregão eletrônico, dispensa e concorrência eletrônica, 522 compras com propostas abertas); o que não é medido está marcado como hipótese.

| | |
|---|---|
| Compras novas com propostas abertas | ~174 por dia (todas as áreas) |
| Áreas (15 mais "outros") | Obras 20%, Saúde 10%, TI e telecom 8%, Alimentos 7%, Veículos 6%, Eventos 4%, Água e ambiente 4%, Educação 4%, Manutenção 4%, Combustíveis 3%, Limpeza 2%, Serviços 2%, Mobiliário 2%, Uniformes 1%, Escritório 1% |
| Sem nenhuma área ("Outros objetos") | 23% |
| Compras com valor informado até R$ 80 mil | 27% (obras: só 5%; eventos: 50%) |
| Com ao menos um item exclusivo ME/EPP | 26%; nas de até R$ 80 mil, 51% |

**Limites do plano grátis (hipóteses, todos em `src/planos.js`):** até 5 licitações por área em cada resumo; sem valor estimado; sem lista de itens e sem
a marca ME/EPP; sem escolher áreas, termos ou faixa de valor. **Plano completo:** sem corte, com tudo, nas áreas escolhidas; R$ 29/mês de partida (também hipótese).
Para o resumo grátis isso dá no máximo 80 linhas (16 áreas × 5) por envio, de ~174 novas por dia.

**O que esta mudança custa, sem enfeite:**

1. **Diferenciação mais fraca.** A tese original era "nicho + região bem calibrados". Com todas as áreas, o produto compete no terreno dos serviços completos
   (a Effecti tem plano grátis; o Alerta Licitação cobra R$ 44,90/mês; ambos vistos só em pesquisa, não testei). O que sobra de diferente é a marca de exclusividade
   ME/EPP por item, o foco regional e o preço, e nenhum dos três está validado.
2. **Mais ruído.** O filtro por palavras erra de 15% a 35% nas áreas que conferi à mão; as 4 áreas novas (educação, água e ambiente, manutenção, serviços gerais)
   foram conferidas só por leitura rápida. Com 16 áreas, o ruído aparece mais.
3. **O limite do grátis esconde dado público.** O valor e os itens estão no PNCP, de graça, dentro de cada edital. O plano vende conveniência, não informação exclusiva.
   Isso pode parecer artificial. A página diz isso na pergunta frequente.
4. **A validação fica menos nítida.** Antes: "um nicho paga?". Agora precisa separar "quem se inscreve no grátis" de "quem paga para tirar o limite". Mantém-se a regra de
   parada (pagantes, não inscritos), mas o grátis pode juntar muitos inscritos sem ninguém converter.

**Como testar com pouco gasto:** divulgar a mesma página em dois ou três segmentos (ex.: um grupo de fornecedores de alimentos, um de TI, um de obras), usar `?o=` por
canal e olhar, por origem, quem marca "plano de fundador". Se uma área converter muito mais do que as outras, volta-se ao nicho com dado na mão.

Nota: as seções 2 a 7 abaixo são do desenho original (TI em PR e SC) e seguem valendo como histórico e para as áreas citadas.

## 2. Números medidos

Base: 3.400 compras com propostas abertas, amostra de uma a cada 8 páginas do universo de **27.015** compras abertas até 30/06/2027
(fator de ampliação ≈ 7,9). A amostra é espalhada ao longo dos prazos, então os totais abaixo valem como ordem de grandeza.

**Universo (medido na amostra)**

| | |
|---|---|
| Compras abertas (encerram até 30/06/2027) | 27.015 |
| Pregão eletrônico / credenciamento / concorrência eletrônica / dispensa | 55% / 20% / 14% / 8% |
| Prazo mediano para encerrar | 12 dias (p90: 70 dias) |
| Esfera municipal | 76% |
| Maiores UFs | MG 17%, SP 17%, RS 9%, PR 9%, SC 8%, BA 7% |
| Pregões eletrônicos publicados num dia (15/12/2026) | 1.203 |

**Por nicho** (termos de `src/niches.js`; "≤ 80 mil" = parte das compras com valor informado até R$ 80 mil)

| Nicho | % das compras | Mediana do valor | ≤ 80 mil | Órgãos distintos na amostra |
|---|---|---|---|---|
| Obras e engenharia | 13,5% | R$ 1,02 mi | 8% | 400 |
| Alimentos e merenda | 5,9% | R$ 650 mil | 16% | 169 |
| Saúde (medicamentos, material) | 5,2% | R$ 590 mil | 18% | 135 |
| Eventos, gráfica | 4,4% | R$ 280 mil | 26% | 138 |
| Combustíveis | 2,9% | R$ 2,2 mi | 12% | 91 |
| Informática e TI | 2,5% | R$ 163 mil | **36%** | 82 |
| Mobiliário | 2,3% | R$ 198 mil | **34%** | 76 |
| Uniformes e EPI | 1,9% | R$ 255 mil | 21% | 61 |
| Veículos e peças | 1,6% | R$ 900 mil | 22% | 54 |
| Limpeza e higiene | 1,5% | R$ 526 mil | 28% | 46 |
| Escritório e papelaria | 0,7% | R$ 398 mil | 28% | 24 |

Os 11 nichos juntos cobrem **40%** das compras. Os outros 60% são serviços diversos, saúde por credenciamento, locações etc.
Parte dos nichos tem ruído: ver "Precisão" no `README.md` (15% a 35% de falso positivo conforme o nicho, pelo meu julgamento em 14 linhas por nicho).

**Exclusividade para ME/EPP** (400 compras sorteadas da amostra, sem credenciamento, inexigibilidade, leilão, concurso e pré-qualificação):

- 27% têm pelo menos 1 item exclusivo para ME/EPP; 17% têm todos os itens exclusivos; 4% têm cota reservada.
- Nas compras de até R$ 80 mil: **53%** têm item exclusivo. Acima de R$ 1 mi: 14%.
- O item mediano vale R$ 4 mil e 90% dos itens ficam abaixo de R$ 80 mil. Como o limite de exclusividade da LC 123 é por item, a maior parte dos itens cabe em ME/EPP, mesmo em compras grandes.

**Fluxo de um nicho regional** (medido, 3 dias): TI em PR e SC, pregão eletrônico + dispensa + concorrência eletrônica:
911 compras publicadas, 440 ainda abertas, **13 de TI** (~4 por dia). Para um resumo diário, isso é pouco, mas suficiente para alguém que vive disso.

## 3. Qual nicho (decisão original; ver 1b)

Os dados separam duas famílias:

- **Perfil de pequeno fornecedor** (valor baixo, muita exclusividade ME/EPP): TI, mobiliário, limpeza, escritório, eventos.
- **Volume** (mais compras, mais órgãos): obras, alimentos, saúde. Obras tem pouca compra pequena; alimentos e saúde têm mediana alta.

Os números não escolhem sozinhos. **O que decide é onde você consegue chegar aos fornecedores** (um grupo, uma associação comercial,
uma comunidade, alguém que já venda para prefeitura). Sem isso, o nicho é um palpite. Minha sugestão provisória para o piloto,
só pelos dados: **TI ou mobiliário numa região de 2 a 3 estados**. Se você conhecer gente de alimentos, merenda ou obras, vale mais o acesso do que os números.

## 4. Produto e preço (hipóteses)

1. **Resumo diário grátis e público** do nicho/região. Serve para juntar assinantes e provar que a lista é boa.
2. **Plano pago por assinante**: termos próprios, UFs, faixa de valor, "só exclusivo ME/EPP", aviso de prazo. A calibragem por cliente é onde o filtro por palavra deixa de errar tanto.
3. Depois: checklist de documentos de habilitação por edital com IA, cobrado por uso. Não está validado nem desenhado.
4. Preço inicial a testar: **R$ 29 a R$ 39 por mês**, abaixo do Alerta Licitação. Número chutado; a pré-venda é o teste.
   100 pagantes a R$ 35 dão R$ 3.500 brutos por mês, antes de taxa de pagamento e imposto. Esse é um cenário, não uma previsão.

## 5. Plano de 30 dias para validar (sem gastar)

| Semana | Entrega | Como saber se deu certo |
|---|---|---|
| 1 | Escolher nicho e região. Rodar o resumo à mão por 5 dias e conferir cada linha. Meta de ruído: no máximo 1 em 5. | Você mesmo aprovaria a lista como fornecedor |
| 2 | Abrir o canal grátis (Telegram e e-mail) e levar a 30 fornecedores reais, conversando com eles um a um | 30 inscritos, de pessoas que você não conhecia antes ou que não são amigos |
| 3 | Mandar o resumo todo dia. Perguntar a cada inscrito: "o que você já ganhou ou quase ganhou por esse aviso?" | Pelo menos 5 respostas com caso concreto |
| 4 | Oferecer o plano pago de fundador (pré-venda, com garantia de devolução) | Pelo menos 5 pagantes entre os 30 a 100 inscritos |

Critério de parada, que **eu mesmo estipulei e você pode mudar**: menos de 3 pagantes até o dia 30, ou ruído acima de 1 em 3 depois
de calibrar com os clientes → parar e escolher outra ideia. Mantém-se R$ 0 de investimento.

## 6. Riscos e custos escondidos

- **Concorrência com plano grátis** (Effecti) e preço baixo (Alerta). Não testei esses produtos; precisa conferir de perto antes de lançar.
- **Canal**: fornecedor pequeno vive no WhatsApp. Telegram pode ter adesão baixa; e-mail tem abertura incerta. WhatsApp Business API cobra por mensagem entregue. Teste de canal faz parte da semana 2.
- **Calibragem manual** por cliente consome tempo e é o oposto de "baixo esforço". Se cada cliente exigir 1 hora de ajuste, o modelo não fecha.
- **CNPJ**: MEI, pelo que vi, não pode exercer atividade de programação de software; recorrente B2B pede ME/SLU e contador (custo mensal). Fonte parcial; confirmar com um contador. (Informação da pesquisa anterior, não repetida agora.)
- **Termos de uso do PNCP**: não li. Os dados são públicos, mas é preciso ler as condições antes de cobrar por um produto feito em cima da API.
- **Dados de cliente**: e-mail e termos de busca são dados pessoais ou comerciais; LGPD vale. Guardar o mínimo.
- **Limites dos planos grátis** (e-mail, hospedagem): vistos em pesquisa, não confirmados na página oficial. Conferir antes de depender.
- **Dependência da API**: o PNCP pode mudar campos, limitar acesso ou cair. O código trata 429/5xx; mudança de formato quebraria o filtro.
- **Qualidade do dado**: compras com encerramento antes da publicação, objetos genéricos, valores zerados. Tratados parcialmente.

- **Conta, senha e pagamento (adicionado em 17/12/2026).** Quem assina informa nome, WhatsApp e empresa, e passa a ter senha: são dados pessoais e uma superfície de ataque que o plano grátis não tinha. O sistema foi construído com cuidado (hash de senha, sessão em cookie protegido, bloqueio por força bruta, 109 testes e um teste de ponta a ponta), mas **não passou por revisão de segurança independente**. Pede também: provedor de pagamento (taxa por cobrança; as taxas que li em pesquisa eram conflitantes), provedor de e-mail com boa entrega (a senha cai no spam?), suporte para "não recebi a senha" e CNPJ/nota fiscal. O Cloudflare limita o PBKDF2 a 100 mil iterações, abaixo do que hoje se recomenda.
- **Pagamento adiantado muda a promessa.** A versão anterior da página dizia que a cobrança só começaria depois do primeiro resumo ajustado. Agora o assinante paga antes de ver o plano completo; por isso a página mostra a prévia nos dois planos e as condições de cancelamento antes do pagamento.

## 7. O que não foi verificado

- Nenhuma demanda real: zero inscritos, zero conversas com fornecedores.
- Preços e planos dos concorrentes vêm de páginas e buscas, sem teste dos produtos.
- Estimativas de ruído: 14 linhas por nicho, julgamento meu.
- Envio do resumo por Telegram ou e-mail e agendamento diário: não construídos. Assinatura, senha por e-mail, login e área do assinante: construídos e testados com pagamento e e-mail simulados; o provedor de pagamento e o de e-mail de verdade não foram testados.
- Estimativas de escala usam uma amostra de 12,6% do universo.
