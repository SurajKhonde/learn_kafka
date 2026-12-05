import WebSocket from 'ws';
import { kafka, topic } from './common.js';
const producer = kafka.producer({idempotent:true,maxInFlightRequests:1,allowAutoTopicCreation:false});
await producer.connect();
const symbols = (process.env.SYMBOLS || 'btcusdt,ethusdt,solusdt').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean);
const url = `${process.env.BINANCE_WS || 'wss://data-stream.binance.vision'}/stream?streams=${symbols.map(s=>s+'@trade').join('/')}`;
let ws, timer, watchdog, stopping=false, queue=[], inFlight=null, sent=0, lastSeen=0, retry=1000;
const limit=10000;
function connect(){
 if(stopping)return;
 ws=new WebSocket(url,{handshakeTimeout:15000});
 ws.on('open',()=>{lastSeen=Date.now(); console.log('Binance connected',symbols);});
 ws.on('ping',()=>{lastSeen=Date.now();}); // ws automatically replies with pong
 ws.on('message',raw=>{
  lastSeen=Date.now(); retry=1000;
  try {
   const d=JSON.parse(raw.toString()).data;
   if(d?.e!=='trade'||!d.s||!Number.isSafeInteger(d.t)||!Number.isFinite(d.T)||!Number.isFinite(Number(d.p))||!Number.isFinite(Number(d.q)))return;
   if(queue.length>=limit){console.error('Buffer full; source gap possible. Closing socket.');ws.terminate();return;}
   queue.push({key:d.s,value:JSON.stringify({schemaVersion:1,source:'binance',symbol:d.s,tradeId:String(d.t),price:d.p,quantity:d.q,eventTime:d.E,tradeTime:d.T,buyerIsMaker:d.m,receivedAt:Date.now()}),timestamp:String(d.T)});
  }catch(e){console.error('Invalid event',e.message);}
 });
 ws.on('error',e=>console.error('WebSocket error:',e.message));
 ws.on('close',()=>{if(!stopping){console.warn('Disconnected; source gap possible. Reconnecting.');timer=setTimeout(connect,retry);retry=Math.min(retry*2,30000);}});
}
async function flush(){
 if(inFlight||!queue.length)return;
 const batch=queue.splice(0,500);
 inFlight=(async()=>{try{await producer.send({topic,acks:-1,messages:batch});sent+=batch.length;}catch(e){console.error('Publish failed; exiting to avoid silent loss:',e.message);process.exit(1);}})();
 try{await inFlight;}finally{inFlight=null;}
}
connect();
const ticker=setInterval(flush,100);
watchdog=setInterval(()=>{if(ws?.readyState===WebSocket.OPEN&&Date.now()-lastSeen>60000)ws.terminate();},10000);
const stats=setInterval(()=>{console.log(JSON.stringify({sent,buffered:queue.length,connected:ws?.readyState===WebSocket.OPEN}));},5000);
async function stop(){if(stopping)return;stopping=true;clearTimeout(timer);clearInterval(ticker);clearInterval(watchdog);clearInterval(stats);ws?.terminate();if(inFlight)await inFlight;while(queue.length)await flush();await producer.disconnect();process.exit(0);}
process.on('SIGTERM',stop);process.on('SIGINT',stop);
