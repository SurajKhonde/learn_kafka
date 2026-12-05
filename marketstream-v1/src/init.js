import { kafka, topic } from './common.js';
const admin = kafka.admin();
try {
 await admin.connect();
 await admin.createTopics({waitForLeaders:true, topics:[{topic,numPartitions:5,replicationFactor:1,configEntries:[{name:'retention.ms',value:'86400000'},{name:'retention.bytes',value:'268435456'},{name:'segment.bytes',value:'67108864'}]}]});
 console.log('Topic ready:', topic);
} finally { await admin.disconnect(); }
