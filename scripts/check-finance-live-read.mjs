// Opt-in local candidate against the verified live stores. No production login
// cookie, financial POST, seed/startup routine or business mutation is used.
// Maintenance generation/rate-limit/unlock security state is exercised normally.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{build}=require('../backend/node_modules/esbuild');
const output=process.argv[2];
if(process.env.ZUNION_TARGET_ENV!=='production'||!output||!path.isAbsolute(output)||path.resolve(output).startsWith(process.cwd()+path.sep))throw Error('Requires explicit production target and a private output file outside the checkout.');
for(const key of ['DATABASE_URL','SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','FINANCE_MAINTENANCE_VERIFIER','ZUNION_MAINTENANCE_PASSWORD'])if(!process.env[key]||process.env[key]==='[SENSITIVE]')throw Error('Protected live-read configuration is incomplete.');
const url=new URL(process.env.DATABASE_URL);for(const key of ['ssl','sslmode','sslrootcert','uselibpqcompat'])url.searchParams.delete(key);
Object.assign(process.env,{DATABASE_URL:url.toString(),DATABASE_SSL:'true',NODE_ENV:'production',COOKIE_SECRET:crypto.randomBytes(32).toString('hex'),FINANCE_MAINTENANCE_ENABLED:'true',FINANCE_MAINTENANCE_VERSION:'local-live-read-'+crypto.randomUUID()});
const source=fs.readFileSync('backend/src/server.ts','utf8').replace('void start();','export {app,signAppSession};');
if(source.includes('void start();'))throw Error('Refusing production startup/seed execution.');
const bundle=await build({stdin:{contents:source,resolveDir:path.resolve('backend/src'),loader:'ts'},bundle:true,platform:'node',format:'cjs',write:false,packages:'external',logLevel:'error'});
const file=path.resolve('backend/node_modules/.finance-live-read.cjs');fs.writeFileSync(file,bundle.outputFiles[0].text);
let server,failed=true;
try{
 const {app,signAppSession}=require(file);server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));const origin='http://127.0.0.1:'+server.address().port;
 const response=await fetch(process.env.SUPABASE_URL+'/rest/v1/users_profile?select=id,email,username,role,is_active,token_version',{headers:{apikey:process.env.SUPABASE_SERVICE_ROLE_KEY,Authorization:'Bearer '+process.env.SUPABASE_SERVICE_ROLE_KEY},signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('Live profile inventory unavailable');const profiles=await response.json();
 const master=profiles.find(p=>p.role==='Master'&&p.is_active),restricted=profiles.find(p=>p.role==='Operator'&&p.is_active);if(!master||!restricted)throw Error('Existing validation principals are unavailable.');
 const cookie=profile=>'zunion_app_session='+signAppSession({userId:profile.id,authSource:'supabase',email:profile.email,username:profile.username,role:profile.role,tokenVersion:profile.token_version??0,sessionId:crypto.randomUUID(),permissions:['dailyAccounts.view','expenses.create'],expiresAt:new Date(Date.now()+900000).toISOString()});
 const admin=cookie(master),unauthorized=cookie(restricted),results=[];
 async function check(route,expected,session='',body){
  const result=await fetch(origin+route,{method:body?'POST':'GET',headers:{...(session?{Cookie:session}:{}),'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(30000)});
  results.push({route,status:result.status,expected,passed:result.status===expected});return result;
 }
 const transactions='/api/finance/transactions?from=2026-11-01&to=2026-12-01';
 await check(transactions,401);await check(transactions,403,unauthorized);await check(transactions,423,admin);
 await check('/api/finance/maintenance/unlock',403,admin,{password:'incorrect-'+crypto.randomUUID()});
 const unlock=await check('/api/finance/maintenance/unlock',200,admin,{password:process.env.ZUNION_MAINTENANCE_PASSWORD});
 const unlocked=admin+'; '+(unlock.headers.get('set-cookie')??'').split(';')[0];
 for(const route of [transactions,'/api/finance/suppliers','/api/finance/payment-sources','/api/finance/years','/api/finance/periods','/api/finance/report?year=2026'])await check(route,200,unlocked);
 failed=results.some(result=>!result.passed);
 fs.writeFileSync(output,JSON.stringify({at:new Date().toISOString(),localCandidateOnly:true,noBusinessWrites:true,results},null,2),{mode:0o600});
 console.log(JSON.stringify({checks:results.length,passed:results.filter(result=>result.passed).length,failed:results.filter(result=>!result.passed)}));
}catch(error){console.error('Live-read candidate verification failed:',error.code||error.message);}
finally{if(server)await new Promise(resolve=>server.close(resolve));fs.unlinkSync(file);setTimeout(()=>process.exit(failed?1:0),100);}
