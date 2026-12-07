export async function initPaperSchema(db) {
  await db.query(`
    CREATE TABLE IF NOT EXISTS paper_accounts (
      id uuid PRIMARY KEY, balance_cents bigint NOT NULL CHECK(balance_cents>=0),
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS paper_ticks (
      symbol text NOT NULL, trade_id bigint NOT NULL, event_ms bigint NOT NULL,
      price numeric NOT NULL CHECK(price>0), PRIMARY KEY(symbol,trade_id)
    );
    CREATE INDEX IF NOT EXISTS paper_ticks_time_idx ON paper_ticks(symbol,event_ms,trade_id);
    CREATE INDEX IF NOT EXISTS paper_ticks_cleanup_idx ON paper_ticks(event_ms);
    CREATE TABLE IF NOT EXISTS paper_trades (
      id uuid PRIMARY KEY, account_id uuid NOT NULL REFERENCES paper_accounts(id),
      request_id uuid NOT NULL, symbol text NOT NULL,
      direction text NOT NULL CHECK(direction IN ('BUY','SELL')),
      stake_cents bigint NOT NULL CHECK(stake_cents>=100),
      entry_price numeric NOT NULL, entry_tick_id bigint NOT NULL, entry_tick_ms bigint NOT NULL,
      opened_ms bigint NOT NULL, expires_ms bigint NOT NULL,
      status text NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','WIN','LOSS','DRAW','VOID')),
      exit_price numeric, exit_tick_id bigint, exit_tick_ms bigint,
      settled_ms bigint, pnl_cents bigint, credit_cents bigint,
      UNIQUE(account_id,request_id)
    );
    CREATE INDEX IF NOT EXISTS paper_trades_due_idx ON paper_trades(expires_ms) WHERE status='OPEN';
    CREATE INDEX IF NOT EXISTS paper_trades_account_idx ON paper_trades(account_id,opened_ms DESC);
  `);
}
