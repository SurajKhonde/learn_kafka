import { kafka, topic } from './common.js';
const groupId=process.env.GROUP_ID || 'demo';
const consumer=kafka.consumer({groupId,allowAutoTopicCreation:false});
const state=new Map();
let count=0;
await consumer.connect();
await consumer.subscribe({topic,fromBeginning:true});
await consumer.run({eachMessage:async({partition,message})=>{
 const event=JSON.parse(message.value.toString());
 count++;
 if(process.env.MODE==='prices')state.set(event.symbol,{price:event.price,partition,offset:message.offset,tradeId:event.tradeId});
 else {const s=state.get(event.symbol)||{trades:0,volume:0};s.trades++;s.volume+=Number(event.quantity);state.set(event.symbol,s);}
}});
const timer=setInterval(()=>{console.log(JSON.stringify({groupId,eventsInInterval:count,values:Object.fromEntries(state)}));count=0;if(process.env.MODE!=='prices')state.clear();},5000);
async function stop(){clearInterval(timer);await consumer.disconnect();process.exit(0);}
process.on('SIGTERM',stop);process.on('SIGINT',stop);
