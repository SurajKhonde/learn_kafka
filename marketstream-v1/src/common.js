import { Kafka, logLevel } from 'kafkajs';
export const topic = process.env.KAFKA_TOPIC || 'market.trades.raw';
export const kafka = new Kafka({clientId: process.env.GROUP_ID || 'marketstream', brokers: (process.env.KAFKA_BROKERS || 'kafka:9092').split(','), logLevel: logLevel.WARN, retry: { retries: 8 }});
