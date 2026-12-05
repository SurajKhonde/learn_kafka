# MarketStream V1
Local learning lab: Binance public spot trades -> Node.js ingestion -> Kafka 4.4.0 (KRaft) -> two independent consumer groups. No API keys, orders, ZooKeeper or host Java required. Start Docker Desktop and enable WSL integration for Ubuntu. Extract this folder under your Linux home directory.

```bash
docker info
docker compose up -d --build
docker compose ps -a
docker compose logs -f ingestion live-prices analytics
```
The init service exits 0 after creating the topic. Ctrl+C exits log following only. Host broker is localhost:19092, container broker kafka:9092 (avoids conflict with native Kafka on 9092).

```bash
docker compose exec kafka /opt/kafka/bin/kafka-topics.sh --bootstrap-server kafka:9092 --describe --topic market.trades.raw
docker compose exec kafka /opt/kafka/bin/kafka-consumer-groups.sh --bootstrap-server kafka:9092 --describe --all-groups
docker compose stop analytics
# Observe live-prices still running and analytics lag increasing.
docker compose start analytics
# Observe catch-up.
docker compose exec kafka /opt/kafka/bin/kafka-console-consumer.sh --bootstrap-server kafka:9092 --topic market.trades.raw --from-beginning --max-messages 10 --property print.key=true --property print.partition=true --property print.offset=true
```
Replay with a new group: `docker compose run --rm -e GROUP_ID=replay-demo-1 analytics` (Ctrl+C to stop). Change group ID for another full retained replay. Scale with `docker compose up -d --scale analytics=2` and inspect group assignments. Five partitions, three symbols: not all partitions necessarily receive data. Ordering is per partition, not global.

`docker compose down` stops services and preserves named data volume; `docker compose down -v` deletes data (only if intentional). Retention is 24h or approximately 256 MiB per partition, whichever limit removes old segments first; segment cleanup is asynchronous. Single broker, plaintext on private Compose network and loopback host port, not production HA. Analytics are approximate in-memory processing-time counters, not durable or event-time candles. Producer batches and uses idempotence within its session; source disconnects, buffer overflow and process failures can cause gaps, and cross-session duplicates are possible. No REST recovery yet. Logs report disconnects and publish failures. KafkaJS compatibility and live Binance access must be verified on your machine. Dependencies are pinned directly, but a generated lockfile is not included. No dashboard, database or Redis in V1.
