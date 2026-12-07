import {Kafka,logLevel} from 'kafkajs';
import pg from 'pg';
import {createClient} from 'redis';
export const symbols=[...new Set((process.env.SYMBOLS||'btcusdt,ethusdt,solusdt,bnbusdt,xrpusdt').toUpperCase().split(',').map(x=>x.trim()).filter(x=>/^[A-Z0-9]{4,20}$/.test(x)))];
export const frames={'1m':60000,'5m':300000,'15m':900000,'1h':3600000,'4h':14400000};
export const topics={trade:'market.trades.raw',depth:'market.depth.raw',candle:'market.candles.raw'};
export const kafka=new Kafka({clientId:process.env.HOSTNAME||'marketstream',brokers:(process.env.KAFKA_BROKERS||'kafka:9092').split(','),logLevel:logLevel.WARN,retry:{retries:8}});
export const db=new pg.Pool({connectionString:process.env.DATABASE_URL,max:5});
db.on('error',e=>console.error('postgres idle error',e.message));
export async function redis(){const r=createClient({url:process.env.REDIS_URL});r.on('error',e=>console.error('redis',e.message));await r.connect();return r;}
export const sleep=ms=>new Promise(r=>setTimeout(r,ms));
export async function pulse(r,name,extra={}){await r.set(`health:${name}`,JSON.stringify({at:Date.now(),...extra}),{EX:30});}
export function shutdown(fn){let ending=false;for(const s of ['SIGINT','SIGTERM'])process.on(s,async()=>{if(ending)return;ending=true;try{await fn();}finally{process.exit(0);}});}
export async function consume(group,ts,handler){const c=kafka.consumer({groupId:group,allowAutoTopicCreation:false});await c.connect();await c.subscribe({topics:ts,fromBeginning:true});await c.run({eachBatchAutoResolve:false,eachBatch:async({batch,resolveOffset,heartbeat,isRunning,isStale})=>{if(!isRunning()||isStale())return;const msgs=batch.messages;for(let i=0;i<msgs.length;i+=200){if(!isRunning()||isStale())return;const slice=msgs.slice(i,i+200);await handler(slice.map(m=>JSON.parse(m.value.toString())),batch.topic);resolveOffset(slice.at(-1).offset);await heartbeat();}}});return c;}
export async function saveCandles(rows){if(!rows.length)return;const unique=[...new Map(rows.map(x=>[`${x.symbol}:${x.interval}:${x.openTime}`,x])).values()];await db.query(`INSERT INTO candles(symbol,interval,open_time,open,high,low,close,volume,trades) SELECT x.symbol,x.interval,to_timestamp(x."openTime"/1000.0),x.open::numeric,x.high::numeric,x.low::numeric,x.close::numeric,x.volume::numeric,x.trades FROM jsonb_to_recordset($1::jsonb) AS x(symbol text,interval text,"openTime" bigint,open text,high text,low text,close text,volume text,trades bigint) ON CONFLICT(symbol,interval,open_time) DO UPDATE SET open=excluded.open,high=excluded.high,low=excluded.low,close=excluded.close,volume=excluded.volume,trades=excluded.trades`,[JSON.stringify(unique)]);}
