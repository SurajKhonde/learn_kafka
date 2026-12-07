import {consume,topics,db,redis,pulse,shutdown,symbols} from './common.js';
import {validPrice,outcome,EXIT_WINDOW_MS,EXIT_GRACE_MS,REFUND_AFTER_MS} from './paper-rules.js';
const r=await redis();let processed=0,settled=0,busy=false,cleaning=false,ending=false;
const KEEP_MS=2*60*60*1000;
// Independent consumer: persist raw Binance trades before acknowledging the batch.
const consumer=await consume('paper-ticks-v3',[topics.trade],async events=>{
  const now=Date.now();const rows=events.filter(x=>symbols.includes(x.symbol)&&typeof x.tradeId==='string'&&/^\d{1,18}$/.test(x.tradeId)&&Number.isSafeInteger(x.time)&&x.time>=now-KEEP_MS&&x.time<=now+5000&&validPrice(x.price));
  if(rows.length)await db.query(`INSERT INTO paper_ticks(symbol,trade_id,event_ms,price) SELECT x.symbol,x."tradeId"::bigint,x.time,x.price::numeric FROM jsonb_to_recordset($1::jsonb) AS x(symbol text,"tradeId" text,time bigint,price text) ON CONFLICT(symbol,trade_id) DO NOTHING`,[JSON.stringify(rows)]);
  processed+=events.length;
});
async function settleOne(){
  const c=await db.connect();try{
    await c.query('BEGIN');const now=Date.now();
    // Skip waiting trades that have no qualifying exit tick until the refund deadline.
    const t=(await c.query(`SELECT t.* FROM paper_trades t WHERE t.status='OPEN' AND t.expires_ms <= $1 AND (t.expires_ms <= $2 OR EXISTS (SELECT 1 FROM paper_ticks p WHERE p.symbol=t.symbol AND p.event_ms BETWEEN t.expires_ms AND t.expires_ms+$3)) ORDER BY t.expires_ms LIMIT 1 FOR UPDATE OF t SKIP LOCKED`,[now-EXIT_GRACE_MS,now-REFUND_AFTER_MS,EXIT_WINDOW_MS])).rows[0];
    if(!t){await c.query('COMMIT');return false;}
    const exit=(await c.query('SELECT * FROM paper_ticks WHERE symbol=$1 AND event_ms BETWEEN $2 AND $3 AND event_ms<=$4 ORDER BY event_ms,trade_id LIMIT 1',[t.symbol,t.expires_ms,Number(t.expires_ms)+EXIT_WINDOW_MS,now])).rows[0];
    if(!exit&&now-Number(t.expires_ms)<REFUND_AFTER_MS){await c.query('COMMIT');return false;}
    const result=outcome(t.direction,t.entry_price,exit?.price??null,Number(t.stake_cents));
    await c.query(`UPDATE paper_trades SET status=$2,exit_price=$3,exit_tick_id=$4,exit_tick_ms=$5,settled_ms=$6,pnl_cents=$7,credit_cents=$8 WHERE id=$1`,[t.id,result.status,exit?.price??null,exit?.trade_id??null,exit?.event_ms??null,now,result.pnlCents,result.creditCents]);
    await c.query('UPDATE paper_accounts SET balance_cents=balance_cents+$2 WHERE id=$1',[t.account_id,result.creditCents]);
    await c.query('COMMIT');settled++;return true;
  }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}
async function sweep(){if(busy||ending)return;busy=true;try{for(let i=0;i<100&&!ending;i++){if(!await settleOne())break;}}catch(e){console.error('settlement',e);}finally{busy=false;}}
async function cleanup(){if(cleaning||ending)return;cleaning=true;try{await db.query(`DELETE FROM paper_ticks WHERE ctid IN (SELECT ctid FROM paper_ticks p WHERE p.event_ms<$1 AND NOT EXISTS(SELECT 1 FROM paper_trades t WHERE t.status='OPEN' AND t.symbol=p.symbol AND p.event_ms BETWEEN t.expires_ms AND t.expires_ms+$2) LIMIT 20000)`,[Date.now()-KEEP_MS,EXIT_WINDOW_MS]);}catch(e){console.error('tick cleanup',e);}finally{cleaning=false;}}
const timer=setInterval(sweep,250),gc=setInterval(cleanup,30000),health=setInterval(()=>pulse(r,'paper-engine',{processed,settled}).catch(console.error),5000);sweep();
shutdown(async()=>{ending=true;clearInterval(timer);clearInterval(gc);clearInterval(health);await consumer.disconnect();while(busy||cleaning)await new Promise(r=>setTimeout(r,50));await db.end();await r.quit();});
