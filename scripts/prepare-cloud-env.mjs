import {readFile,writeFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {parseEnv} from 'node:util';

const file=new URL('../.env',import.meta.url);
const old=await readFile(file,'utf8').catch(error=>{
  if(error.code==='ENOENT') return '';
  throw error;
});
const defaults={GOOGLE_CLIENT_ID:'',GOOGLE_CLIENT_SECRET:'',
  GOOGLE_REDIRECT_URI:'http://127.0.0.1:4000/api/cloud/callback',GOOGLE_PICKER_API_KEY:'',
  GOOGLE_PICKER_APP_ID:'',TOKEN_ENCRYPTION_KEY:'',APP_BASE_URL:'http://127.0.0.1:4000'};
const newline=old.includes('\r\n')?'\r\n':'\n';
const values=parseEnv(old);
let next=old;
const append=[];
for(const [key,value] of Object.entries(defaults)) {
  if(key==='TOKEN_ENCRYPTION_KEY'&&!values[key]) {
    const line=key+'='+randomBytes(32).toString('hex');
    if(Object.hasOwn(values,key)) {
      const lines=next.split(/\r?\n/);
      const index=lines.findLastIndex(item=>/^\s*(?:export\s+)?TOKEN_ENCRYPTION_KEY\s*=/.test(item));
      lines[index]=line;
      next=lines.join(newline);
    } else append.push(line);
  } else if(!Object.hasOwn(values,key)) append.push(key+'='+value);
}
if(append.length) next+=(next&&!next.endsWith('\n')?newline:'')+append.join(newline)+newline;
if(next!==old) await writeFile(file,next,{mode:0o600});
const configured=parseEnv(next);
const googleKeys=['GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','GOOGLE_PICKER_API_KEY','GOOGLE_PICKER_APP_ID'];
console.log('Local cloud settings prepared. Missing Google fields:',googleKeys.filter(key=>!configured[key]).join(', ')||'none');
if(configured.GOOGLE_PICKER_APP_ID&&!/^\d+$/.test(configured.GOOGLE_PICKER_APP_ID))
  console.warn('GOOGLE_PICKER_APP_ID must be the numeric Google Cloud project number.');
if(configured.APP_BASE_URL!==defaults.APP_BASE_URL||configured.GOOGLE_REDIRECT_URI!==defaults.GOOGLE_REDIRECT_URI)
  console.warn('For the requested local URL, verify APP_BASE_URL and GOOGLE_REDIRECT_URI in .env.');
