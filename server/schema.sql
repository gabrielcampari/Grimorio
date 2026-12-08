CREATE TABLE IF NOT EXISTS grimorio_state (
  id smallint PRIMARY KEY CHECK (id = 1),
  revision bigint NOT NULL DEFAULT 0,
  data jsonb NOT NULL
);
