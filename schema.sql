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
