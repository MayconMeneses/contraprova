-- Avisos recebidos do GitHub. O identificador da entrega impede processar o mesmo aviso duas vezes.
CREATE TABLE entregas (
  id          text PRIMARY KEY,
  evento      text NOT NULL,
  recebida_em timestamptz NOT NULL DEFAULT now()
);

-- Uma análise por versão do PR e por risco.
CREATE TABLE analises (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ordem        bigint GENERATED ALWAYS AS IDENTITY,
  repositorio  text NOT NULL,
  pr           integer NOT NULL,
  base_sha     text NOT NULL,
  head_sha     text NOT NULL,
  risco        text NOT NULL,
  -- Execução do GitHub Actions autorizada a enviar o resultado desta análise.
  execucao_id  bigint UNIQUE,
  veredito     text CHECK (veredito IN ('aprovado', 'reprovado', 'bloqueado', 'nao_executado')),
  motivo       text,
  prova        jsonb,
  criada_em    timestamptz NOT NULL DEFAULT now(),
  decidida_em  timestamptz,
  UNIQUE (repositorio, pr, base_sha, head_sha, risco),
  CHECK ((veredito IS NULL) = (decidida_em IS NULL))
);

-- Caixa de saída: a mensagem é gravada junto com a mudança e publicada depois.
CREATE TABLE mensagens_saida (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tipo         text NOT NULL,
  analise_id   uuid NOT NULL REFERENCES analises (id),
  publicada_em timestamptz,
  criada_em    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX mensagens_saida_pendentes ON mensagens_saida (id) WHERE publicada_em IS NULL;

-- Um comentário por PR, atualizado a cada nova versão.
CREATE TABLE comentarios (
  repositorio   text NOT NULL,
  pr            integer NOT NULL,
  comentario_id bigint,
  PRIMARY KEY (repositorio, pr)
);
