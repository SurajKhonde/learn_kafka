# MarketStream Backend

Independent Node.js ESM API and Kafka services. No frontend dependencies, Vite, or static frontend hosting. `npm install` installs backend dependencies. `npm test` runs trade rule tests. `npm start` runs the API on port 8080 inside its environment. Root Compose maps it to localhost:8000. Other scripts start each worker separately; initialize schema/topics with `npm run init` before starting workers. For standalone execution supply the environment in `.env.example` via your shell or Node's `--env-file` option, and provide reachable Kafka, PostgreSQL and Redis. Root Compose is the recommended local infrastructure setup; it does not publish PostgreSQL or Redis ports.

`PUBLIC_ORIGIN` accepts a comma-separated explicit list of frontend origins for HTTPS deployments. An empty value uses the incoming HTTP Host for same-origin requests. Do not use default credentials in public deployments. Virtual funds only.
