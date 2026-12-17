// LumiGo local-first defensive tools. Source text is never transmitted.
export function scanSource(source){
 if(typeof source!=="string")throw new TypeError("Source must be text");
 if(source.length>50000)throw new RangeError("Maximum scan size is 50 KB");
 const rules=[
  {id:"private-key",severity:"high",title:"Private key material",re:/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/i,fix:"Remove the private key from source control; rotate it if it was exposed."},
  {id:"aws-key",severity:"high",title:"Possible AWS access key",re:/\bAKIA[0-9A-Z]{16}\b/,fix:"Revoke or rotate the key and move credentials to a server-side secret store."},
  {id:"service-role",severity:"high",title:"Supabase service-role credential",re:/\bservice_role\b.{0,80}(?:eyJ|sb_secret_)[A-Za-z0-9._-]+|(?:eyJ[A-Za-z0-9_-]{10,}\.){2}[A-Za-z0-9_-]+/i,fix:"Never expose service-role credentials or privileged JWTs in browser code."},
  {id:"hardcoded-secret",severity:"high",title:"Possible hard-coded secret",re:/\b(?:api[_-]?key|client[_-]?secret|access[_-]?token|password)\b\s*[:=]\s*["'][^"'\s]{12,}["']/i,fix:"Load secrets from a protected server-side environment; rotate real exposed credentials."},
  {id:"wildcard-cors",severity:"medium",title:"Wildcard CORS policy",re:/Access-Control-Allow-Origin\s*[:=]\s*["']?\*|cors\s*\(\s*\{[^}]*origin\s*:\s*["']\*["']/i,fix:"Allow only trusted application origins, especially on authenticated APIs."},
  {id:"dynamic-code",severity:"medium",title:"Dynamic code execution",re:/\beval\s*\(|new\s+Function\s*\(/,fix:"Avoid evaluating untrusted strings as code; use explicit parsers and allowlists."},
  {id:"unsafe-html",severity:"medium",title:"Potential unsafe HTML injection",re:/\.innerHTML\s*=/,fix:"Prefer textContent or sanitize untrusted HTML with a vetted sanitizer."},
  {id:"cleartext-http",severity:"medium",title:"Non-TLS HTTP URL",re:/https?:\/\/(?!localhost\b|127\.0\.0\.1\b)[^\s"'<>]+/i,fix:"Use HTTPS for production API endpoints and sensitive data."},
  {id:"tls-disabled",severity:"high",title:"TLS certificate verification disabled",re:/rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED\s*=?\s*["']?0/i,fix:"Restore TLS certificate verification; do not bypass certificate checks."}
 ];
 const lines=source.split(/\r?\n/),findings=[];
 for(let i=0;i<lines.length;i++)for(const rule of rules)if(rule.re.test(lines[i]))findings.push({line:i+1,id:rule.id,severity:rule.severity,title:rule.title,fix:rule.fix});
 const unique=[...new Map(findings.map(f=>[f.line+"|"+f.id,f])).values()];
 return {scannedLines:lines.length,findings:unique,counts:{high:unique.filter(x=>x.severity==="high").length,medium:unique.filter(x=>x.severity==="medium").length,info:0}};
}
export function optimizeSchedule(raw,capacity){
 if(typeof raw!=="string"||raw.length>6000)throw new RangeError("Task input must be at most 6 KB");
 const daily=Number(capacity);
 if(!Number.isFinite(daily)||daily<0.01||daily>24||Math.abs(daily*100-Math.round(daily*100))>1e-7)throw new RangeError("Daily capacity must be between 0.01 and 24 hours, with at most 2 decimal places");
 const dailyUnits=Math.round(daily*100);
 const tasks=raw.split(/\r?\n/).map((line,index)=>{
  if(!line.trim())return null;
  const parts=line.split("|").map(x=>x.trim());
  if(parts.length!==3)throw new Error("Line "+(index+1)+": use Name | hours | priority");
  const hours=Number(parts[1]),priority=Number(parts[2]);
  if(!parts[0]||!Number.isFinite(hours)||hours<0.01||hours>500||Math.abs(hours*100-Math.round(hours*100))>1e-7||!Number.isInteger(priority)||priority<1||priority>5)throw new Error("Line "+(index+1)+": invalid name, hours (use up to 2 decimal places), or priority");
  return {name:parts[0],units:Math.round(hours*100),priority,index};
 }).filter(Boolean);
 if(!tasks.length)throw new Error("Add at least one task");
 tasks.sort((a,b)=>b.priority-a.priority||a.index-b.index);
 const days=[];
 for(const task of tasks){
  let remaining=task.units;
  while(remaining>0){
   let day=days[days.length-1];
   if(!day||day.usedUnits>=dailyUnits){day={number:days.length+1,used:0,usedUnits:0,items:[]};days.push(day)}
   const allocated=Math.min(remaining,dailyUnits-day.usedUnits);
   day.items.push({name:task.name,hours:allocated/100,priority:task.priority});
   day.usedUnits+=allocated;
   day.used=day.usedUnits/100;
   remaining-=allocated;
  }
 }
 return {days,totalHours:tasks.reduce((sum,t)=>sum+t.units,0)/100,taskCount:tasks.length,method:"priority-first greedy scheduling"};
}
if(typeof document!=="undefined"){
 const show=(id,text)=>{const el=document.getElementById(id);if(el){el.hidden=false;el.textContent=text}};
 document.getElementById("security-scan")?.addEventListener("click",()=>{
  const source=document.getElementById("security-source").value;
  try{
   const result=scanSource(source);
   if(!source.trim()){show("security-results","Hãy dán mã nguồn hoặc cấu hình để quét.");return}
   const header="Đã quét "+result.scannedLines+" dòng · Nguy cơ cao: "+result.counts.high+" · Cần xem xét: "+result.counts.medium;
   const detail=result.findings.length?result.findings.map(f=>"["+f.severity.toUpperCase()+"] Dòng "+f.line+" — "+f.title+"\\nKhuyến nghị: "+f.fix).join("\\n\\n"):"Không phát hiện mẫu rủi ro trong danh sách kiểm tra cơ bản.";
   show("security-results",header+"\\n\\n"+detail+"\\n\\nLưu ý: kết quả chỉ là dấu hiệu tĩnh, cần người có chuyên môn xác minh.");
  }catch(error){show("security-results",error.message)}
 });
 document.getElementById("optimizer-run")?.addEventListener("click",()=>{
  try{
   const result=optimizeSchedule(document.getElementById("optimizer-tasks").value,document.getElementById("optimizer-capacity").value);
   const detail=result.days.map(day=>"Ngày "+day.number+" ("+day.used+" giờ)\\n"+day.items.map(item=>"• "+item.name+" — "+item.hours+" giờ · ưu tiên "+item.priority).join("\\n")).join("\\n\\n");
   show("optimizer-results","Đã sắp xếp "+result.taskCount+" công việc · Tổng "+result.totalHours+" giờ · "+result.days.length+" ngày\\nPhương pháp: heuristic ưu tiên cao trước.\\n\\n"+detail);
  }catch(error){show("optimizer-results",error.message)}
 });
}
