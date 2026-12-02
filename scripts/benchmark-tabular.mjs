import assert from 'node:assert/strict';
import {arch,platform,cpus} from 'node:os';
import {analyzeTable,csvRows} from '../public/analysis/tabular-engine.js';

const rowCount=120000,groups=20;
const parts=['id,region,count,notes\n'];
const note='Benchmark sample for streaming statistics and filtered pagination. '.repeat(process.argv.includes('--large')?8:2);
for(let start=0;start<rowCount;start+=1000) {
  let chunk='';
  for(let index=start;index<Math.min(start+1000,rowCount);index++) {
    chunk+=index+',region-'+index%groups+','+index%100+','+note+'\n';
  }
  parts.push(chunk);
}
const blob=new Blob(parts);
parts.length=0;
let bytesRead=0,peakHeap=0;
const start=performance.now();
const result=await analyzeTable(csvRows(blob.stream(),',',bytes=>{bytesRead=bytes;peakHeap=Math.max(peakHeap,process.memoryUsage().heapUsed);}),
  {columns:['id','region','count'],filter:{column:'count',operator:'gte',value:'50'},group:'region',value:'count',duplicate:'id',page:38});
const durationMs=Math.round(performance.now()-start);
assert.equal(bytesRead,blob.size);
assert.equal(result.total,rowCount);
assert.equal(result.matched,rowCount/2);
assert.equal(result.groups.length,groups);
assert.equal(result.rows.length,50);
assert.equal(result.sum,4470000);
console.log(JSON.stringify({bytes:blob.size,rows:rowCount,matched:result.matched,groups:result.groups.length,sampledPeakHeapBytes:peakHeap,
  durationMs,node:process.version,os:platform(),arch:arch(),cpu:cpus()[0]?.model}));
