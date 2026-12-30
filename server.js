const http = require("node:http");
const fs = require("node:fs/promises");
const fsSync = require("node:fs");
const path = require("node:path");
const PORT = Number(process.env.PORT || 3000);
const APP = "ai-gnijezdo-etome";
const page = "<!doctype html>\n<html lang=\"hr\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"theme-color\" content=\"#111\"><title>Ćaća AI · AI Gnijezdo</title>\n<style>\n:root{color-scheme:dark;--y:#ffd600;--bg:#101010;--panel:#191919;--line:#333}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:#f7f7f7;font:16px/1.5 system-ui,sans-serif;min-height:100vh}header{height:66px;border-bottom:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;padding:0 max(16px,calc((100vw - 860px)/2))}.brand{font-weight:850}.brand b,h1{color:var(--y)}.status{font-size:12px;color:var(--y);border:1px solid #665900;border-radius:99px;padding:5px 10px}main{width:min(860px,100%);margin:auto;padding:24px 16px;display:flex;flex-direction:column;min-height:calc(100vh - 66px)}h1{font-size:clamp(28px,5vw,42px);line-height:1.1;margin:8px 0}.sub{color:#bbb;margin:0 0 16px}.notice{border:1px solid #665900;background:#211d0a;color:#e8d98b;border-radius:12px;padding:11px 14px;font-size:13px;margin-bottom:14px}#chat{flex:1;min-height:250px;max-height:calc(100vh - 340px);overflow:auto;border:1px solid var(--line);border-radius:16px;background:#151515;padding:15px;display:flex;flex-direction:column;gap:11px}.msg{max-width:92%;padding:12px 14px;border-radius:14px;white-space:pre-wrap;overflow-wrap:anywhere}.bot{align-self:flex-start;background:#242424;border:1px solid #3b3b3b}.user{align-self:flex-end;background:#403600;color:#fff4b0;border:1px solid #796500}.composer{display:flex;gap:9px;margin-top:12px}.composer textarea{flex:1;resize:vertical;min-height:54px;max-height:140px;border-radius:13px;border:1px solid #444;background:#1a1a1a;color:white;padding:13px;font:inherit}.composer button{border:0;border-radius:12px;background:var(--y);color:#111;font-weight:850;padding:0 20px}.tools{display:flex;gap:9px;margin-top:11px;flex-wrap:wrap}.tools button{background:#242424;border:1px solid #444;color:#ddd;border-radius:10px;padding:8px 12px;font-size:12px}button{cursor:pointer}button:disabled{opacity:.5}footer{color:#777;font-size:11px;text-align:center;padding:17px 0 0}@media(max-width:540px){main{padding:18px 12px}.composer button{padding:0 14px}#chat{max-height:calc(100vh - 350px)}}\n</style></head><body>\n<header><div class=\"brand\">🥚 ETO<b>ME</b> · ĆAĆA AI</div><div class=\"status\">ZASEBNO GNIJEZDO</div></header>\n<main><h1>Ajmo, šta ćemo?</h1><p class=\"sub\">Ćaća AI je doma. Piši slobodno. 💛</p>\n<div class=\"notice\" id=\"notice\"><b>Offline probna verzija.</b> Razgovor se čuva samo u ovom pregledniku. AI se uključuje tek kad vlasnik postavi ključ i izričito omogući uslugu. Nikakvi vanjski AI pozivi ne rade po zadanim postavkama.</div>\n<section id=\"chat\" aria-live=\"polite\" aria-label=\"Razgovor\"></section>\n<form class=\"composer\" id=\"form\"><textarea id=\"message\" rows=\"2\" placeholder=\"Napiši poruku… (Enter šalje, Shift+Enter novi red)\" required></textarea><button id=\"send\" type=\"submit\">POŠALJI</button></form>\n<div class=\"tools\"><button type=\"button\" id=\"export\">Izvezi razgovor</button><button type=\"button\" id=\"clear\">Obriši razgovor</button></div>\n<footer>AI Gnijezdo – EtoMe · Odvojeno od EtoMe24 WWW · NEMA ČEKANJA. NEMA IZGOVORA.</footer></main>\n<script>\n(()=>{const KEY=\"etome-caca-chat-v1\",chat=document.getElementById(\"chat\"),form=document.getElementById(\"form\"),input=document.getElementById(\"message\"),send=document.getElementById(\"send\");let messages=[];try{const saved=JSON.parse(localStorage.getItem(KEY)||\"[]\");if(Array.isArray(saved))messages=saved.filter(x=>x&&[\"user\",\"assistant\"].includes(x.role)&&typeof x.text===\"string\")}catch{}const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(messages.slice(-300)))}catch{}};function bubble(role,text){const el=document.createElement(\"div\");el.className=\"msg \"+(role===\"user\"?\"user\":\"bot\");el.textContent=text;chat.appendChild(el);chat.scrollTop=chat.scrollHeight}function render(){chat.replaceChildren();if(!messages.length){bubble(\"assistant\",\"Evo me, Ćaća je u gnijezdu! 🐣 Ovo je početna offline verzija. Reci šta triba.\");return}messages.forEach(m=>bubble(m.role,m.text))}async function submit(text){const clean=text.trim();if(!clean)return;messages.push({role:\"user\",text:clean,at:new Date().toISOString()});bubble(\"user\",clean);save();input.value=\"\";send.disabled=true;try{const r=await fetch(\"/api/chat\",{method:\"POST\",headers:{\"content-type\":\"application/json\"},body:JSON.stringify({message:clean,history:messages.slice(-12)})}),d=await r.json();if(!r.ok)throw Error(d.error||\"Greška\");messages.push({role:\"assistant\",text:d.reply,at:new Date().toISOString()});bubble(\"assistant\",d.reply);save()}catch{const t=\"Poruka je ostala u ovom pregledniku, ali odgovor trenutačno nije dostupan. Pokušaj ponovno.\";messages.push({role:\"assistant\",text:t});bubble(\"assistant\",t);save()}finally{send.disabled=false;input.focus()}}form.addEventListener(\"submit\",e=>{e.preventDefault();submit(input.value)});input.addEventListener(\"keydown\",e=>{if(e.key===\"Enter\"&&!e.shiftKey){e.preventDefault();form.requestSubmit()}});document.getElementById(\"clear\").addEventListener(\"click\",()=>{if(!confirm(\"Obrisati cijelu povijest razgovora s ovog uređaja?\"))return;messages=[];save();render()});document.getElementById(\"export\").addEventListener(\"click\",()=>{const blob=new Blob([JSON.stringify({app:\"AI Gnijezdo – EtoMe\",exportedAt:new Date().toISOString(),messages},null,2)],{type:\"application/json\"}),url=URL.createObjectURL(blob),a=document.createElement(\"a\");a.href=url;a.download=\"etome-razgovor.json\";a.click();URL.revokeObjectURL(url)});render();fetch(\"/health\").then(r=>r.json()).then(s=>{if(s.aiAvailable){document.getElementById(\"notice\").innerHTML=\"<b>Ćaća AI je aktivan preko Google Gemini modela.</b> Poruke se šalju Googleu radi generiranja odgovora.\";document.querySelector(\".status\").textContent=\"GEMINI AI AKTIVAN\";}}).catch(()=>{});})();\n</script></body></html>";
function answerFor(message) {
 const q=String(message||"").trim(),s=q.toLocaleLowerCase("hr");
 if(!q)return "Napiši mi što te zanima pa ćemo krenuti.";
 if(/^(bok|bog|pozdrav|ej|ćao|cao|aj|di si|đe si)\b/i.test(s))return "Evo me, Ćaća je u gnijezdu! 🐣 Šta ćemo danas riješiti?";
 if(/(tko si|ko si|šta si|što si|predstavi se)/i.test(s))return "Ja sam Ćaća AI – nova, zasebna aplikacija EtoMe. Trenutačno radim u sigurnom offline načinu: mogu voditi razgovor i sačuvati ga u ovom pregledniku, ali još nemam spojen jezični AI model.";
 if(/(zapamti|sjeti se|memor|pamti)/i.test(s))return "Razgovor se automatski čuva lokalno u ovom pregledniku. To još nije zajednička memorija na serveru niti se prenosi na druge uređaje. Za trajnu memoriju na serveru prvo ćemo dodati bazu i jasne kontrole privatnosti.";
 if(/(pomoć|pomoc|što možeš|sta mozes|što znaš|sta znas)/i.test(s))return "U ovoj početnoj verziji mogu razgovarati offline, sačuvati povijest na ovom uređaju, izvesti razgovor i obrisati ga. Web-pretraga, stvarni AI model i vanjski alati još nisu uključeni.";
 if(/(etome|posao|gnijezdo|projekt)/i.test(s))return "Tu sam. Za sada mogu pratiti ovaj razgovor, ali nemam pristup EtoMe računima, mailovima, WWW-u ni drugim projektima. Integracije ćemo dodavati odvojeno i uz tvoje odobrenje.";
 if(/(hvala|fala)/i.test(s))return "Nema na čemu! Idemo korak po korak. 💛";
 return "Primio sam poruku. 💛 Trenutačno sam u offline probnom načinu, pa neću glumiti da imam puni AI model. Povijest ostaje u ovom pregledniku. Za pametne odgovore treba zasebno odobriti i spojiti AI model.";
}
const AI_ENABLED=process.env.AI_ENABLED==="true";
const GEMINI_KEY=process.env.GEMINI_API_KEY||"";
const GEMINI_MODEL="gemini-3.5-flash-lite";
const requestWindows=new Map();
const BUDGET_FILE=process.env.BUDGET_FILE||"/data/ai-usage.json";
const MONTHLY_BUDGET_USD=Math.min(Number(process.env.AI_MONTHLY_BUDGET_USD||3.5),3.5);
const MAX_MONTHLY_REQUESTS=Math.min(Number(process.env.AI_MAX_MONTHLY_REQUESTS||800),800);
const MAX_DAILY_REQUESTS=Math.min(Number(process.env.AI_MAX_DAILY_REQUESTS||30),30);
const MAX_INPUT_BYTES=Math.min(Number(process.env.AI_MAX_INPUT_BYTES||8000),8000);
const MAX_OUTPUT_TOKENS=Math.min(Number(process.env.AI_MAX_OUTPUT_TOKENS||400),400);
const INPUT_USD_PER_MILLION=0.30;
const OUTPUT_USD_PER_MILLION=2.50;
const SYSTEM_PROMPT="Ti si Ćaća AI, dalmatinski, topao, izravan i pošten pomoćnik za EtoMe. Odgovaraj na hrvatskom, prirodno i jasno. Ne izmišljaj činjenice, pristupe, izvršene radnje ni provjere. Ako nešto ne znaš, reci. Ne tvrdi da imaš pristup računima ili WWW-u. Ne traži osjetljive podatke.";
let budgetQueue=Promise.resolve();
function rateAllowed(ip){
 const now=Date.now(),prior=requestWindows.get(ip)||[];
 const recent=prior.filter(t=>now-t<60000);
 if(recent.length>=5)return false;
 recent.push(now);requestWindows.set(ip,recent);return true;
}
async function readBudgetState(){
 const dir=path.dirname(BUDGET_FILE);
 try{await fs.access(dir)}catch{const e=new Error("Budget storage is not mounted; AI remains blocked.");e.status=503;throw e}
 const month=new Date().toISOString().slice(0,7),day=new Date().toISOString().slice(0,10);
 let state;
 try{state=JSON.parse(await fs.readFile(BUDGET_FILE,"utf8"))}
 catch(error){
  if(error.code!=="ENOENT"){const e=new Error("Budget ledger is unreadable; AI remains blocked.");e.status=503;throw e}
  state={month,monthRequests:0,monthReservedUsd:0,day,dayRequests:0};
 }
 const validMonth=typeof state?.month==="string"&&/^\\d{4}-(0[1-9]|1[0-2])$/.test(state.month);
 const validDay=typeof state?.day==="string"&&/^\\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])$/.test(state.day)&&!Number.isNaN(Date.parse(state.day+"T00:00:00.000Z"))&&new Date(state.day+"T00:00:00.000Z").toISOString().slice(0,10)===state.day;
 if(!state||typeof state!=="object"||!validMonth||!validDay||
    !Number.isSafeInteger(state.monthRequests)||state.monthRequests<0||
    !Number.isSafeInteger(state.dayRequests)||state.dayRequests<0||
    !Number.isFinite(state.monthReservedUsd)||state.monthReservedUsd<0){
  const e=new Error("Budget ledger is invalid; AI remains blocked.");e.status=503;throw e;
 }
 if(state.month!==month){state.month=month;state.monthRequests=0;state.monthReservedUsd=0}
 if(state.day!==day){state.day=day;state.dayRequests=0}
 return state;
}
async function withBudgetFileLock(operation){
 const lockDir=BUDGET_FILE+".lock";
 const deadline=Date.now()+10000;
 while(true){
  try{
   await fs.mkdir(lockDir);
   break;
  }catch(error){
   if(error.code!=="EEXIST"){const e=new Error("Could not acquire budget lock; AI remains blocked.");e.status=503;throw e}
   if(Date.now()>=deadline){const e=new Error("Budget lock is unavailable; AI remains blocked. Check for a stale lock before retrying.");e.status=503;throw e}
   await new Promise(resolve=>setTimeout(resolve,25));
  }
 }
 try{return await operation()}
 finally{
  try{await fs.rmdir(lockDir)}
  catch{const e=new Error("Could not release budget lock; AI remains blocked.");e.status=503;throw e}
 }
}
async function reserveBudget(inputTokens){
 const run=budgetQueue.then(async()=>{
  return withBudgetFileLock(async()=>{
  const state=await readBudgetState();
  if(!Number.isFinite(MONTHLY_BUDGET_USD)||MONTHLY_BUDGET_USD<=0||!Number.isInteger(MAX_MONTHLY_REQUESTS)||MAX_MONTHLY_REQUESTS<1||!Number.isInteger(MAX_DAILY_REQUESTS)||MAX_DAILY_REQUESTS<1||!Number.isInteger(MAX_INPUT_BYTES)||MAX_INPUT_BYTES<1000||!Number.isInteger(MAX_OUTPUT_TOKENS)||MAX_OUTPUT_TOKENS<1){const e=new Error("AI budget configuration is invalid; AI remains blocked.");e.status=503;throw e}
  const guardedInputTokens=Math.max(inputTokens,MAX_INPUT_BYTES)*1.25;
  const estimateUsd=(guardedInputTokens*INPUT_USD_PER_MILLION+MAX_OUTPUT_TOKENS*OUTPUT_USD_PER_MILLION)/1_000_000;
  if(state.monthRequests>=MAX_MONTHLY_REQUESTS||state.dayRequests>=MAX_DAILY_REQUESTS||state.monthReservedUsd+estimateUsd>MONTHLY_BUDGET_USD){
   return {allowed:false,estimateUsd,monthRequests:state.monthRequests,monthReservedUsd:state.monthReservedUsd};
  }
  state.monthRequests+=1;state.dayRequests+=1;state.monthReservedUsd+=estimateUsd;
  const temp=BUDGET_FILE+"."+process.pid+".tmp";
  try{await fs.writeFile(temp,JSON.stringify(state),"utf8");await fs.rename(temp,BUDGET_FILE)}
  catch(error){try{await fs.unlink(temp)}catch{}const e=new Error("Could not save budget reservation; AI remains blocked.");e.status=503;throw e}
  return {allowed:true,estimateUsd,monthRequests:state.monthRequests,monthReservedUsd:state.monthReservedUsd};
  });
 });
 budgetQueue=run.catch(()=>{});
 return run;
}
function buildGeminiContents(message,history){
 const prior=Array.isArray(history)?history.slice(-10):[];
 const clean=prior.filter(x=>x&&typeof x.text==="string"&&["user","assistant"].includes(x.role));
 if(clean.length&&clean[clean.length-1].role==="user"&&clean[clean.length-1].text===message)clean.pop();
 const contents=clean.slice(-9).map(x=>({role:x.role==="assistant"?"model":"user",parts:[{text:x.text}]}));
 contents.push({role:"user",parts:[{text:message}]});
 const bytes=()=>Buffer.byteLength(SYSTEM_PROMPT)+contents.reduce((n,x)=>n+Buffer.byteLength(x.parts[0].text),0);
 if(Buffer.byteLength(message)+Buffer.byteLength(SYSTEM_PROMPT)>MAX_INPUT_BYTES){const e=new Error("Poruka je preduga za sigurni budžet. Skrati je pa pokušaj ponovno.");e.status=413;throw e}
 while(contents.length>1&&bytes()>MAX_INPUT_BYTES)contents.shift();
 if(bytes()>MAX_INPUT_BYTES){const e=new Error("Ulaz je prevelik za sigurni budžet.");e.status=413;throw e}
 return {contents,systemInstruction:{parts:[{text:SYSTEM_PROMPT}]}};
}
async function providerPost(url,payload){
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),20000);
 try{return await fetch(url,{method:"POST",headers:{"content-type":"application/json","x-goog-api-key":GEMINI_KEY},signal:controller.signal,body:JSON.stringify(payload)})}
 finally{clearTimeout(timeout)}
}
async function geminiReply(message,history){
 const {contents,systemInstruction}=buildGeminiContents(message,history);
 const providerBase=(process.env.GEMINI_API_BASE_URL||"https://generativelanguage.googleapis.com").replace(/\/$/,"");
 const modelUrl=providerBase+"/v1beta/models/"+encodeURIComponent(GEMINI_MODEL);
 const countResponse=await providerPost(modelUrl+":countTokens",{systemInstruction,contents});
 const countData=await countResponse.json();
 if(!countResponse.ok||!Number.isFinite(countData.totalTokens))throw new Error("Gemini token preflight failed");
 const reservation=await reserveBudget(countData.totalTokens);
 if(!reservation.allowed){const e=new Error("Dosegnut je sigurnosni mjesečni limit AI korištenja. Ćaća će ga ponovno moći koristiti u novom obračunskom razdoblju.");e.status=429;throw e}
 const response=await providerPost(modelUrl+":generateContent",{
  systemInstruction,contents,
  generationConfig:{temperature:0.65,maxOutputTokens:MAX_OUTPUT_TOKENS}
 });
 const data=await response.json();
 if(!response.ok)throw new Error("AI provider returned "+response.status);
 const answer=data?.candidates?.[0]?.content?.parts?.map(p=>p.text||"").join("").trim();
 if(!answer)throw new Error("Empty AI response");
 return answer;
}
const server=http.createServer((req,res)=>{const h={"cache-control":"no-store","x-content-type-options":"nosniff"};
 if(req.method==="GET"&&req.url==="/health"){(async()=>{const configured=AI_ENABLED&&!!GEMINI_KEY,budgetDirectoryPresent=fsSync.existsSync(path.dirname(BUDGET_FILE));let budgetLedgerReadable=false;try{await readBudgetState();budgetLedgerReadable=true}catch{}const enabled=configured&&budgetLedgerReadable;res.writeHead(200,{...h,"content-type":"application/json; charset=utf-8"});res.end(JSON.stringify({ok:true,app:APP,mode:enabled?"gemini":"offline",aiAvailable:enabled,aiConfigured:configured,budgetDirectoryPresent,budgetLedgerReadable,budgetReady:budgetLedgerReadable,externalAI:enabled,model:enabled?GEMINI_MODEL:null}))})().catch(()=>{if(!res.headersSent){res.writeHead(200,{...h,"content-type":"application/json; charset=utf-8"});res.end(JSON.stringify({ok:true,app:APP,mode:"offline",aiAvailable:false,aiConfigured:AI_ENABLED&&!!GEMINI_KEY,budgetDirectoryPresent:fsSync.existsSync(path.dirname(BUDGET_FILE)),budgetLedgerReadable:false,budgetReady:false,externalAI:false,model:null}))}});return}
 if(req.method==="POST"&&req.url==="/api/chat"){let body="";req.on("data",c=>{body+=c;if(body.length>20000)req.destroy()});req.on("end",async()=>{try{const d=JSON.parse(body||"{}");if(typeof d.message!=="string"||d.message.length>4000){res.writeHead(400,{...h,"content-type":"application/json; charset=utf-8"});return res.end(JSON.stringify({error:"Poruka mora imati do 4000 znakova."}))}
 const enabled=AI_ENABLED&&!!GEMINI_KEY;
 if(enabled){
  const ip=String(req.headers["x-forwarded-for"]||req.socket.remoteAddress||"unknown").split(",")[0].trim();
  if(!rateAllowed(ip)){res.writeHead(429,{...h,"content-type":"application/json; charset=utf-8"});return res.end(JSON.stringify({error:"Dosegnuto je ograničenje od 5 poruka u minuti. Pokušaj kasnije."}))}
  const history=Array.isArray(d.history)?d.history.slice(-10):[];
  const reply=await geminiReply(d.message,history);
  res.writeHead(200,{...h,"content-type":"application/json; charset=utf-8"});return res.end(JSON.stringify({reply,mode:"gemini",externalAI:true}));
 }
 res.writeHead(200,{...h,"content-type":"application/json; charset=utf-8"});res.end(JSON.stringify({reply:answerFor(d.message),mode:"offline",externalAI:false}));
 }catch(error){const status=error.status||(error.name==="AbortError"?504:502);const message=[413,429,503].includes(status)?error.message:"AI odgovor trenutačno nije dostupan. Provjeri postavke modela i pokušaj ponovno.";res.writeHead(status,{...h,"content-type":"application/json; charset=utf-8"});res.end(JSON.stringify({error:message}))}});return}
 if(req.method!=="GET"||(req.url!=="/"&&req.url!=="/index.html")){res.writeHead(404,{...h,"content-type":"text/plain; charset=utf-8"});return res.end("Not found")}
 res.writeHead(200,{...h,"content-type":"text/html; charset=utf-8","content-security-policy":"default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:"});res.end(page)
});
server.listen(PORT,"0.0.0.0",()=>console.log("AI Gnijezdo listening on port "+PORT));
