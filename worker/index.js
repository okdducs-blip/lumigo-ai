export default {
 async fetch(request,env){
  const origin=request.headers.get("Origin")||"",allowedOrigin=env.ALLOWED_ORIGIN||"";
  const cors={"Access-Control-Allow-Origin":origin===allowedOrigin?origin:"null","Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"Content-Type, Authorization","Vary":"Origin"};
  if(request.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
  const pathname=new URL(request.url).pathname;
  if(pathname==="/health"&&request.method==="GET")return json({status:"ok"},200,{"Cache-Control":"no-store"});
  if(pathname!=="/api/chat")return json({error:"Not found."},404,cors);
  if(request.method!=="POST")return json({error:"Method not allowed."},405,cors);
  if(!allowedOrigin||origin!==allowedOrigin)return json({error:"Origin not allowed."},403,cors);
  const supabasePublishableKey=env.SUPABASE_PUBLISHABLE_KEY||env.SUPABASE_ANON_KEY;
  const supabaseSecretKey=env.SUPABASE_SECRET_KEY||env.SUPABASE_SERVICE_ROLE_KEY;
  if(!env.OPENAI_API_KEY||!env.TURNSTILE_SECRET_KEY||!env.SUPABASE_URL||!supabasePublishableKey||!supabaseSecretKey)return json({error:"AI/account service is not fully configured."},503,cors);
  const auth=request.headers.get("Authorization")||"";
  if(!auth.startsWith("Bearer "))return json({error:"Please sign in first."},401,cors);
  const contentLength=Number(request.headers.get("Content-Length")||0);if(contentLength>6000000)return json({error:"Request body is too large. Images are limited to 4 MB."},413,cors);
   let rawBody,body;try{rawBody=await request.text();if(new TextEncoder().encode(rawBody).byteLength>6000000)return json({error:"Request body is too large. Images are limited to 4 MB."},413,cors);body=JSON.parse(rawBody)}catch{return json({error:"Invalid JSON body."},400,cors)}
   if(!body||typeof body!=="object"||Array.isArray(body))return json({error:"JSON body must be an object."},400,cors)
  const message=typeof body.message==="string"?body.message.trim():"",token=typeof body.turnstileToken==="string"?body.turnstileToken:"";
  const requestedModel=typeof body.model==="string"&&body.model.trim()?body.model.trim():(env.OPENAI_MODEL||"gpt-6-luna");
  const model=allowedModel(requestedModel);
  if(!model)return json({error:"Unsupported AI model."},400,cors);
  const mode=body.mode===undefined?"chat":body.mode;
  if(!["chat","agent_team"].includes(mode))return json({error:"Unsupported request mode."},400,cors);
  const locale=normalizeLocale(body.locale);
  const imageData=body.image===undefined?null:validateImage(body.image);
  if(body.image!==undefined&&!imageData)return json({error:"Invalid image. Use a PNG, JPEG or WebP image no larger than 4 MB."},400,cors);
  if(imageData&&!["gpt-6.1-terra","gpt-6.3-astra"].includes(model))return json({error:"Image analysis requires GPT-6.1 Terra or GPT-6.3 Astra. Select one of these models and try again."},400,cors);
  if(mode==="agent_team"&&imageData)return json({error:"Agent Team currently accepts text tasks only."},400,cors);
  if((!message&&!imageData)||message.length>4000)return json({error:"Message must contain 1–4000 characters."},400,cors);
  if(!token)return json({error:"Please complete the security check."},400,cors);
  if(body.history!==undefined&&!Array.isArray(body.history))return json({error:"Conversation history must be an array."},400,cors);
  const history=body.history||[];
  if(history.length>10||history.length%2!==0)return json({error:"Conversation is too long or malformed. Start a new chat."},400,cors);
  const safeHistory=[];let historyLength=0;
  for(let i=0;i<history.length;i++){const item=history[i],expectedRole=i%2===0?"user":"assistant";if(!item||item.role!==expectedRole||typeof item.content!=="string"||!item.content.trim()||item.content.length>4000)return json({error:"Invalid conversation history."},400,cors);historyLength+=item.content.length;safeHistory.push({role:item.role,content:item.content})}
  if(historyLength>12000)return json({error:"Conversation is too long. Start a new chat."},400,cors);
  let quotaReservation=null;
  let base="";
  let userId="";
  try{
   base=env.SUPABASE_URL.replace(/\/$/,"");
   const ur=await fetch(base+"/auth/v1/user",{headers:{"apikey":supabasePublishableKey,"Authorization":auth},signal:AbortSignal.timeout(5000)});
   if(!ur.ok)return json({error:"Your session is invalid or expired. Please sign in again."},401,cors);
   const user=await ur.json();if(!user.id)return json({error:"Could not verify account."},401,cors);
   userId=user.id;
   const vr=await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({secret:env.TURNSTILE_SECRET_KEY,response:token}),signal:AbortSignal.timeout(5000)});
   const verified=await vr.json();if(!verified.success)return json({error:"Security check failed. Try again."},403,cors);
   if(env.ALLOWED_HOSTNAME&&verified.hostname!==env.ALLOWED_HOSTNAME)return json({error:"Security check hostname mismatch."},403,cors);
   const qr=await fetch(base+"/rest/v1/rpc/consume_daily_quota",{method:"POST",headers:serviceRoleHeaders(supabaseSecretKey),body:JSON.stringify({p_user_id:user.id}),signal:AbortSignal.timeout(5000)});
   if(!qr.ok)return json({error:"Usage quota is not configured. Please try later."},503,cors);
   const q=await qr.json(),remaining=Number(q&&q.remaining);
   if(!q||q.allowed!==true)return json({error:"Bạn đã dùng hết 10 lượt miễn phí hôm nay. Hãy quay lại vào ngày mai.",remaining:0},429,cors);
   quotaReservation={userId,usageDate:q.usage_date};
   const baseInstructions="You are LumiGo AI. Reply in the user's language (locale: "+locale+"). Be concise, specific, honest about uncertainty, and do not claim external actions.";
   let answer="";
   const userContent=imageData?[{type:"input_text",text:message||"Describe this image."},{type:"input_image",image_url:imageData,detail:"auto"}]:message;
   if(mode==="agent_team"){
    const agents=[
     {name:"Research Agent",focus:"Research the task: clarify objective, audience, context, constraints, assumptions, and missing information."},
     {name:"Strategy Agent",focus:"Develop strategy: compare viable approaches, prioritize the highest-value path, and explain why."},
     {name:"Execution Agent",focus:"Create an executable plan: ordered steps, deliverables, owners/roles, realistic milestones, and measurable success criteria."},
     {name:"Reviewer Agent",focus:"Independently challenge the plan: identify factual gaps, risks, dependencies, costs, privacy/security/legal issues, and concrete corrections."}
    ];
    const outputs=await Promise.all(agents.map(async agent=>{
     const response=await fetch("https://api.openai.com/v1/responses",{method:"POST",headers:{"Authorization":"Bearer "+env.OPENAI_API_KEY,"Content-Type":"application/json"},body:JSON.stringify({model,instructions:baseInstructions+" You are the "+agent.name+". Work independently; do not pretend to have run tools or taken external actions. "+agent.focus+" Return a concise, evidence-aware analysis in the user's language.",input:[...safeHistory,{role:"user",content:userContent}],max_output_tokens:550}),signal:AbortSignal.timeout(25000)});
     const result=await response.json();
     if(!response.ok)throw new Error("An agent request failed");
     const text=typeof result.output_text==="string"?result.output_text:extractText(result.output);
     if(!text?.trim())throw new Error("An agent returned an empty result");
     return {name:agent.name,text:text.trim()};
    }));
    answer=outputs.map(agent=>"## "+agent.name+"\\n"+agent.text).join("\\n\\n")+"\\n\\n## LumiGo tổng hợp\\nBốn vai trò đã phân tích độc lập. Hãy đối chiếu các đề xuất và xác minh thông tin quan trọng trước khi thực hiện; LumiGo chưa thực hiện hành động bên ngoài.";
   }else{
    const ai=await fetch("https://api.openai.com/v1/responses",{method:"POST",headers:{"Authorization":"Bearer "+env.OPENAI_API_KEY,"Content-Type":"application/json"},body:JSON.stringify({model,instructions:baseInstructions,input:[...safeHistory,{role:"user",content:userContent}],max_output_tokens:700}),signal:AbortSignal.timeout(30000)});
    const data=await ai.json();
    if(!ai.ok)throw new Error("AI provider request failed");
    answer=typeof data.output_text==="string"?data.output_text:extractText(data.output);
    if(!answer)throw new Error("AI returned an empty response");
   }
   quotaReservation=null;
   return json({answer,remaining,mode},200,cors);
  }catch{
   const refunded=quotaReservation?await releaseQuota(base,env,quotaReservation):null;
   quotaReservation=null;
   const payload={error:"The AI service is temporarily unavailable. Your free use has been restored when possible."};
   if(typeof refunded?.remaining==="number")payload.remaining=refunded.remaining;
   return json(payload,502,cors)
  }
 }
};
function serviceRoleHeaders(key){
 const headers={"apikey":key,"Content-Type":"application/json"};
 // Supabase sb_secret_* values are opaque API keys, not JWTs. Keep them out of Authorization.
 // Legacy service_role keys are JWTs and still require the Bearer header.
 if(!key.startsWith("sb_secret_"))headers.Authorization="Bearer "+key;
 return headers;
}
async function releaseQuota(base,env,reservation){
 if(!reservation?.userId||!reservation?.usageDate)return null;
 try{
  const response=await fetch(base+"/rest/v1/rpc/release_daily_quota",{
   method:"POST",
   headers:serviceRoleHeaders(env.SUPABASE_SECRET_KEY||env.SUPABASE_SERVICE_ROLE_KEY),
   body:JSON.stringify({p_user_id:reservation.userId,p_usage_date:reservation.usageDate}),signal:AbortSignal.timeout(5000)
  });
  if(!response.ok)return null;
  const result=await response.json();
  return result?.refunded===true?result:null;
 }catch{return null}
}

function validateImage(value){
 if(!value||typeof value!=="object"||Array.isArray(value)||typeof value.dataUrl!=="string")return null;
 const match=value.dataUrl.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
 if(!match)return null;
 const payload=match[2];
 if(payload.length<4||payload.length%4!==0||Math.floor(payload.length*3/4)>4194304)return null;
 return value.dataUrl;
}
function allowedModel(value){return new Set(["gpt-6-luna","gpt-6.1-terra","gpt-6.2-sol","gpt-6.3-astra"]).has(value)?value:null;}
function normalizeLocale(value){return new Set(["vi","en","zh","ja","ko","th","es","fr"]).has(value)?value:"vi";}
function extractText(output){if(!Array.isArray(output))return"";return output.flatMap(x=>Array.isArray(x.content)?x.content:[]).filter(x=>x.type==="output_text"&&typeof x.text==="string").map(x=>x.text).join("\n").trim()}
function json(data,status,headers={}){return new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8",...headers}})}
