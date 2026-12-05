# MarketStream V2
Local, read-only Binance Spot market data and Kafka learning platform. No exchange credentials or trading endpoints. Single Docker Compose project.

## Run from Ubuntu WSL 2
Start Docker Desktop and enable WSL integration for Ubuntu (Settings > Resources > WSL Integration). Check `docker info` and `docker compose version`. Extract the archive into your Linux home directory, then:

```bash
cd ~/marketstream-v2
cp .env.example .env
docker compose up -d --build
docker compose ps -a
docker compose logs -f ingestion history
```

Open http://localhost:8080 in Windows. The Market tab shows actual Binance trade prices, top 20 bid/ask levels, volume and candlestick charts. Infrastructure shows Kafka partition offsets/group lag, PostgreSQL size/connections/transaction counters/cache hit and candle counts, Redis memory/ops/client/eviction counters, and service heartbeats. History takes time to backfill; charts reload history every 30 seconds. Missing data stays blank. `init` exiting 0 is expected. If 8080 is occupied, set WEB_PORT=8081 in .env. Kafka uses localhost:19092 externally and kafka:9092 internally; native Kafka on 9092 can coexist.

## Architecture
Binance combined WebSocket -> ingestion -> three Kafka topics (five partitions each, symbol key). Independent consumer groups: candles-v2 persists closed klines to PostgreSQL and caches current candles in Redis; live-v2 caches latest trades and partial depth snapshots; analytics-v2 computes approximate current processing-minute trade counts/volume. History service pages Binance REST klines, reconciles recent candles and periodically resweeps 48 hours, and deletes old rows. Gateway serves React, historical REST, live WS subscription snapshots every 250ms and metrics sampled every 10s. Kafka and PostgreSQL have persistent named volumes. Redis is disposable, key TTLs bound state; no permanent raw ticks or depth in PostgreSQL.

**Design scope:** exactly 1m, 5m, 15m, 1h, 4h candles; rolling 48 hours by candle open time. Binance native kline streams are used for authoritative OHLCV, rather than implementing custom trade-derived candles in this version. Depth is exchange top-20 snapshots, not a reconstructed full order book. Trades remain useful for live price and independent analytics. Five symbols by default to fit a laptop; set SYMBOLS in .env (comma-separated lowercase pairs, up to 100 recommended). Increasing symbols increases CPU, network and backfill time. Kafka retention targets six hours (trades/candles), one hour (depth), with per-partition size limits 256 MiB / 64 MiB respectively; deletion is segment-based and not a hard disk quota. Approximate total configured topic size 2.8 GiB before overhead/internal topics. No ZooKeeper. Local single broker, replication 1, not high availability.

## Commands
```bash
docker compose logs -f candles live-state analytics
docker compose exec kafka /opt/kafka/bin/kafka-topics.sh --bootstrap-server kafka:9092 --describe
docker compose exec kafka /opt/kafka/bin/kafka-consumer-groups.sh --bootstrap-server kafka:9092 --describe --all-groups
docker compose exec postgres psql -U marketstream -d marketstream -c 'SELECT interval,count(*) FROM candles GROUP BY interval;'
docker compose exec redis redis-cli INFO memory
docker compose stats
```
Stop analytics after it has committed offsets; observe lag in Infrastructure, then restart it:
```bash
docker compose stop analytics
docker compose start analytics
```
`docker compose down` stops services and retains Kafka/Postgres data. `docker compose down -v` deletes historical data and Kafka logs; do not use unless deliberately resetting.

## Troubleshooting
`docker compose logs --tail=100 kafka init ingestion history gateway` is the first diagnostic. If REST or WebSocket is unavailable, check host internet/DNS and Binance regional access rules; do not bypass restrictions. Try the public endpoint from WSL: `curl -I --connect-timeout 10 https://data-api.binance.vision/api/v3/ping`. Docker must also have outbound HTTPS. A connected gateway is not proof Binance is connected: see ingestion heartbeat. Password is local-only default; do not expose this app to the internet. Password values with URL special characters require URL encoding in DATABASE_URL. If changing Postgres credentials after volume initialization, update database credentials deliberately.

## Limits and verification
Node source syntax and YAML structure checked. Docker engine unavailable in authoring environment; npm registry DNS failed, so dependencies, frontend bundle, live endpoints and integration runtime could not be tested here. No claim of production readiness. KafkaJS compatibility with Kafka 4.4 must be verified at runtime. Ingestion memory buffering can lose events across failures; reconnect can miss trades. Analytics is approximate and can double count on replay. REST reconciliation repairs candle history subject to API availability; raw trade gaps are not backfilled. Monitoring is an application dashboard, not full Prometheus/Grafana/JMX/host CPU-disk telemetry; use docker compose stats for container CPU/memory. Dashboard uses actual counters and does not fabricate metrics. Single-instance local services, no authentication/TLS beyond Binance HTTPS/WSS.
