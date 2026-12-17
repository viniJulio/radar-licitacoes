-- Banco D1 "radarlicitacoes". Rode uma vez (veja o README).

CREATE TABLE IF NOT EXISTS leads (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  email        TEXT NOT NULL UNIQUE,
  ufs          TEXT,               -- 'PR', 'SC' ou 'PR,SC'
  areas        TEXT,               -- áreas de interesse, separadas por vírgula (chaves de src/niches.js); vazio = todas
  termos       TEXT,               -- palavras que quer acompanhar (texto livre, até 200)
  canal        TEXT,               -- email | whatsapp | telegram: só mede interesse, hoje o envio é por e-mail
  fundador     INTEGER,            -- 1 = marcou interesse no plano de fundador
  origem       TEXT NOT NULL DEFAULT '',   -- de qual link veio (?o=grupo-x), primeiro contato
  consent_at   TEXT NOT NULL,      -- primeiro consentimento
  confirmed_at TEXT,               -- preencha quando a pessoa confirmar o e-mail (double opt-in)
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  type       TEXT NOT NULL,
  tag        TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_events_type_day ON events (type, created_at);

-- ---- assinatura do plano completo e área do assinante ----

-- Pedido de assinatura: criado na página de assinatura, antes do pagamento.
CREATE TABLE IF NOT EXISTS pedidos (
  id            TEXT PRIMARY KEY,           -- aleatório; é o que vai ao provedor de pagamento como referência
  email         TEXT NOT NULL,
  nome          TEXT NOT NULL,
  whatsapp      TEXT NOT NULL,              -- só dígitos, com 55
  empresa       TEXT NOT NULL,
  origem        TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'pendente',   -- pendente | pago
  provedor      TEXT,
  pagamento_ref TEXT,                       -- id do pagamento no provedor
  conta_id      INTEGER,
  criado_em     TEXT NOT NULL,
  pago_em       TEXT
);
CREATE INDEX IF NOT EXISTS idx_pedidos_email ON pedidos (email, criado_em);

-- Conta do assinante: nasce quando o pagamento é confirmado. A senha nunca é guardada, só o hash.
CREATE TABLE IF NOT EXISTS contas (
  id                      INTEGER PRIMARY KEY AUTOINCREMENT,
  email                   TEXT NOT NULL UNIQUE,
  nome                    TEXT NOT NULL,
  whatsapp                TEXT NOT NULL,
  empresa                 TEXT NOT NULL,
  senha_hash              TEXT NOT NULL,
  senha_pendente_hash     TEXT,             -- senha enviada por "esqueci": só vale depois do primeiro login com ela
  senha_pendente_em       TEXT,
  senha_trocada           INTEGER NOT NULL DEFAULT 0,   -- 0 = ainda usa a senha gerada
  plano_ate               TEXT NOT NULL,    -- fim do período pago (ISO, UTC)
  areas                   TEXT NOT NULL DEFAULT '',     -- chaves separadas por vírgula; vazio = todas
  ufs                     TEXT NOT NULL DEFAULT 'PR,SC',
  termos                  TEXT NOT NULL DEFAULT '',
  email_senha_enviado_em  TEXT,             -- vazio = o e-mail com a senha não saiu: reenviar
  criado_em               TEXT NOT NULL,
  atualizado_em           TEXT NOT NULL
);

-- Sessões: só o hash do token fica no banco; o token vai no cookie.
CREATE TABLE IF NOT EXISTS sessoes (
  token_hash TEXT PRIMARY KEY,
  conta_id   INTEGER NOT NULL,
  criado_em  TEXT NOT NULL,
  expira_em  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessoes_conta ON sessoes (conta_id);

-- Tentativas de login erradas, por e-mail (existindo conta ou não, para não revelar quem é assinante).
CREATE TABLE IF NOT EXISTS tentativas (
  chave         TEXT PRIMARY KEY,           -- sha256 do e-mail
  falhas        INTEGER NOT NULL DEFAULT 0,
  bloqueado_ate TEXT
);

-- Resumo do dia para a área do assinante. Publicado por scripts/publicar-resumo.mjs.
CREATE TABLE IF NOT EXISTS resumos (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  gerado_em  TEXT NOT NULL,
  periodo    TEXT NOT NULL DEFAULT '',
  json       TEXT NOT NULL                  -- lista compacta de compras, cada uma com a sua área
);
