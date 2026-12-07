import {randomUUID} from 'node:crypto';
import {requireRole} from './auth.js';
import {db,symbols} from './common.js';
import {START_BALANCE,MIN_STAKE,EXPIRY_MS,PAYOUT_PERCENT,MAX_QUOTE_AGE,stakeCents} from './paper-rules.js';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
class HttpError extends Error { constructor(status,message){super(message);this.status=status;} }
const handle=fn=>async(req,res)=>{res.set('Cache-Control','no-store');try{await fn(req,res);}catch(e){if(!e.status)console.error('trading API',e);res.status(e.status||503).json({error:e.status?e.message:'Trading service temporarily unavailable.'});}};
function account(req){return {id:req.auth.account_id};}
function symbolCheck(s){if(typeof s!=='string'||!symbols.includes(s))throw new HttpError(400,'Unknown trading pair.');}
function trade(row){return {id:row.id,symbol:row.symbol,direction:row.direction,stakeCents:Number(row.stake_cents),entryPrice:row.entry_price,entryTickMs:Number(row.entry_tick_ms),openedMs:Number(row.opened_ms),expiresMs:Number(row.expires_ms),status:row.status,exitPrice:row.exit_price,exitTickMs:row.exit_tick_ms==null?null:Number(row.exit_tick_ms),settledMs:row.settled_ms==null?null:Number(row.settled_ms),pnlCents:row.pnl_cents==null?null:Number(row.pnl_cents)};}
async function state(id){const q=await db.query(`SELECT a.balance_cents,COALESCE((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.opened_ms DESC) FROM (SELECT id,symbol,direction,stake_cents,entry_price::text,entry_tick_ms,opened_ms,expires_ms,status,exit_price::text,exit_tick_ms,settled_ms,pnl_cents FROM paper_trades WHERE account_id=a.id AND status='OPEN' ORDER BY opened_ms DESC) t),'[]'::jsonb) AS open,COALESCE((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.opened_ms DESC) FROM (SELECT id,symbol,direction,stake_cents,entry_price::text,entry_tick_ms,opened_ms,expires_ms,status,exit_price::text,exit_tick_ms,settled_ms,pnl_cents FROM paper_trades WHERE account_id=a.id AND status<>'OPEN' ORDER BY opened_ms DESC LIMIT 50) t),'[]'::jsonb) AS history FROM paper_accounts a WHERE a.id=$1`,[id]);const a=q.rows[0];return {balanceCents:Number(a.balance_cents),open:a.open.map(trade),history:a.history.map(trade),serverTime:Date.now(),minStakeCents:MIN_STAKE,expiryMs:EXPIRY_MS,payoutPercent:PAYOUT_PERCENT};}
export function registerPaperRoutes(app){
  app.get('/api/paper/state',requireRole('user'),handle(async(req,res)=>{const a=await account(req,res,true);res.json(await state(a.id));}));
  app.get('/api/paper/quote',requireRole('user'),handle(async(req,res)=>{
    const symbol=req.query.symbol;symbolCheck(symbol);const now=Date.now();
    const last=await db.query('SELECT price::text,event_ms FROM paper_ticks WHERE symbol=$1 AND event_ms<=$2 ORDER BY event_ms DESC,trade_id DESC LIMIT 1',[symbol,now]);const tick=last.rows[0];
    res.json({symbol,serverTime:now,quote:tick?{price:tick.price,time:Number(tick.event_ms),fresh:now-Number(tick.event_ms)<=MAX_QUOTE_AGE}:null});
  }));
  app.post('/api/paper/trades',requireRole('user'),handle(async(req,res)=>{
    const a=await account(req,res);const {symbol,direction,amount,requestId,interval}=req.body||{};symbolCheck(symbol);
    if(interval!=='1m')throw new HttpError(400,'Trades must be submitted from the 1m timeframe.');
    if(!['BUY','SELL'].includes(direction)||typeof requestId!=='string'||!UUID.test(requestId))throw new HttpError(400,'Invalid trade request.');
    let cents;try{cents=stakeCents(amount);}catch(e){throw new HttpError(400,e.message);}
    const c=await db.connect();let row;
    try{
      await c.query('BEGIN');const locked=(await c.query('SELECT balance_cents FROM paper_accounts WHERE id=$1 FOR UPDATE',[a.id])).rows[0];
      const prior=(await c.query('SELECT * FROM paper_trades WHERE account_id=$1 AND request_id=$2',[a.id,requestId])).rows[0];
      if(prior){if(prior.symbol!==symbol||prior.direction!==direction||Number(prior.stake_cents)!==cents)throw new HttpError(409,'Request ID already used for a different trade.');row=prior;}
      else {
        if(Number(locked.balance_cents)<cents)throw new HttpError(409,'Insufficient virtual balance.');
        const now=Date.now();const tick=(await c.query('SELECT * FROM paper_ticks WHERE symbol=$1 AND event_ms BETWEEN $2 AND $3 ORDER BY event_ms DESC,trade_id DESC LIMIT 1',[symbol,now-MAX_QUOTE_AGE,now])).rows[0];
        if(!tick)throw new HttpError(409,'Market feed is stale. Wait for fresh Binance data.');
        row=(await c.query(`INSERT INTO paper_trades(id,account_id,request_id,symbol,direction,stake_cents,entry_price,entry_tick_id,entry_tick_ms,opened_ms,expires_ms) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,[randomUUID(),a.id,requestId,symbol,direction,cents,tick.price,tick.trade_id,tick.event_ms,now,now+EXPIRY_MS])).rows[0];
        await c.query('UPDATE paper_accounts SET balance_cents=balance_cents-$2 WHERE id=$1',[a.id,cents]);
      }
      await c.query('COMMIT');
    }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
    res.json({trade:trade(row),state:await state(a.id)});
  }));
}
