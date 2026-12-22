// Public Supabase project settings only. Never put service_role or secret keys here.
const LUMIGO_API_URL="https://lumigo-ai-api.okdducs.workers.dev";
const TURNSTILE_SITE_KEY="0x4AAAAAAGzq3puagJKTQQHT";
const SUPABASE_URL="https://gauuyudeklmpextbmqzz.supabase.co";
const SUPABASE_ANON_KEY="sb_publishable_-peyA5QXy8P9C7Q1PryODA_QPdRe5ja";
const $=id=>document.getElementById(id);
const form=$("chat-form"),input=$("chat-input"),send=$("chat-send"),messages=$("chat-messages"),status=$("chat-status"),turnstileContainer=$("turnstile-container"),chatImageInput=$("chat-image"),chatImageStatus=$("chat-image-status");
const accountStatus=$("account-status"),email=$("auth-email"),password=$("auth-password"),passwordConfirm=$("auth-password-confirm"),modelSelect=$("model-select"),passkeyAuthButton=$("passkey-auth-button"),registerPasskeyButton=$("register-passkey-button");
let authMode="login";

/* Bind email auth controls immediately so later optional UI initialization cannot leave them inert. */
$("signup-button").addEventListener("click",async()=>{
 if(authMode!=="signup"){authMode="signup";passwordConfirm.hidden=false;passwordConfirm.required=true;$("auth-password").setAttribute("autocomplete","new-password");passwordConfirm.focus();accountStatus.textContent="Tạo tài khoản: nhập lại mật khẩu ở ô xác nhận rồi bấm Tạo tài khoản lần nữa.";return}
 if(!supabaseClient){accountStatus.textContent=supabaseInitError||"Chưa kết nối được Supabase.";return}
 const e=email.value.trim(),p=password.value,pc=passwordConfirm.value;
 if(!e||!email.checkValidity()||p.length<8){accountStatus.textContent="Nhập email hợp lệ và mật khẩu ít nhất 8 ký tự.";return}
 if(p!==pc){accountStatus.textContent="Hai mật khẩu chưa khớp. Hãy kiểm tra lại.";passwordConfirm.focus();return}
 const b=$("signup-button"),l=$("login-button");b.disabled=true;l.disabled=true;accountStatus.textContent="Đang tạo tài khoản...";
 try{const r=await supabaseClient.auth.signUp({email:e,password:p});if(r.error)throw r.error;setSession(r.data.session||null);remainingToday=null;authMode="login";passwordConfirm.hidden=true;passwordConfirm.required=false;passwordConfirm.value="";accountStatus.textContent=session?"Tạo tài khoản thành công. Bạn đã đăng nhập.":"Đã gửi yêu cầu đăng ký. Hãy mở email để xác nhận, rồi quay lại đăng nhập.";updateUI()}
 catch(error){accountStatus.textContent="Không tạo được tài khoản: "+(error.message||"Lỗi không xác định")}
 finally{b.disabled=false;l.disabled=false}
});
$("login-button").addEventListener("click",async()=>{
 authMode="login";passwordConfirm.hidden=true;passwordConfirm.required=false;passwordConfirm.value="";
 $("auth-password").setAttribute("autocomplete","current-password");
 if(!supabaseClient){accountStatus.textContent=supabaseInitError||"Chưa kết nối được Supabase.";return}
 const e=email.value.trim(),p=password.value;
 if(!e||!email.checkValidity()||!p){accountStatus.textContent="Để đăng nhập: nhập email hợp lệ và mật khẩu.";return}
 const b=$("signup-button"),l=$("login-button");b.disabled=true;l.disabled=true;accountStatus.textContent="Đang đăng nhập...";
 try{const r=await supabaseClient.auth.signInWithPassword({email:e,password:p});if(r.error)throw r.error;setSession(r.data.session);remainingToday=null;accountStatus.textContent="Đăng nhập thành công.";updateUI()}
 catch(error){accountStatus.textContent="Không đăng nhập được: "+(error.message||"Lỗi không xác định")}
 finally{b.disabled=false;l.disabled=false}
});
const passkeySupported=!!(window.isSecureContext&&window.PublicKeyCredential&&navigator.credentials&&typeof navigator.credentials.get==="function"&&typeof navigator.credentials.create==="function");
const PASSKEY_ENABLED=false; // Enable only after Supabase Auth WebAuthn settings are verified.
// Keep OAuth disabled until each provider is enabled and its credentials/callbacks are verified in Supabase.
const OAUTH_PROVIDER_ENABLED={google:false,apple:false};
let turnstileToken="",turnstileWidgetId=null,busy=false,session=null,activeUserId=null,sessionEpoch=0,remainingToday=null,passwordRecoveryMode=false,selectedImageFile=null;
const MODEL_IDS=["gpt-6-luna","gpt-6.1-terra","gpt-6.2-sol","gpt-6.3-astra"];
try{const savedModel=localStorage.getItem("lumigo-model");if(MODEL_IDS.includes(savedModel))modelSelect.value=savedModel}catch{}
modelSelect.addEventListener("change",()=>{try{localStorage.setItem("lumigo-model",modelSelect.value)}catch{}});
const conversation=[];
const voiceInputButton=$("voice-input-button"),voiceReadButton=$("voice-read-button"),voiceStatus=$("voice-status");
let voiceRecognition=null,lastAssistantAnswer="";
const configured=()=>SUPABASE_URL.startsWith("https://")&&!SUPABASE_URL.includes("PASTE_")&&SUPABASE_ANON_KEY.length>20&&!SUPABASE_ANON_KEY.includes("PASTE_");
let supabaseClient=null,supabaseInitError="";try{if(configured()&&window.supabase&&typeof window.supabase.createClient==="function"){supabaseClient=window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY)}else if(!window.supabase){supabaseInitError="Không tải được thư viện Supabase từ CDN."}else{supabaseInitError="Thư viện Supabase không tương thích."}}catch(error){supabaseInitError=error.message||"Không khởi tạo được Supabase."}
async function readApiResponse(response){const raw=await response.text();let data;try{data=JSON.parse(raw)}catch{throw new Error("Máy chủ trả về dữ liệu không hợp lệ (HTTP "+response.status+"). Hãy thử lại sau.")}if(!data||typeof data!=="object"||Array.isArray(data))throw new Error("Máy chủ trả về dữ liệu không hợp lệ (HTTP "+response.status+"). Hãy thử lại sau.");if(!response.ok){const error=new Error(typeof data.error==="string"&&data.error?data.error:"Yêu cầu thất bại (HTTP "+response.status+").");if(typeof data.remaining==="number"&&Number.isFinite(data.remaining))error.remaining=data.remaining;throw error}if(typeof data.answer!=="string"||!data.answer.trim())throw new Error("Máy chủ chưa trả về nội dung câu trả lời hợp lệ. Hãy thử lại.");return data}
async function sendChatRequest(payload,authSession=session){if(!authSession?.access_token)throw new Error("Phiên đăng nhập đã thay đổi. Hãy gửi lại yêu cầu.");const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),55000);try{return await fetch(LUMIGO_API_URL+"/api/chat",{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+authSession.access_token},body:JSON.stringify(payload),signal:controller.signal})}catch(error){if(error.name==="AbortError")throw new Error("Yêu cầu mất quá nhiều thời gian. Hãy thử lại; lượt miễn phí sẽ được hoàn lại nếu máy chủ xác nhận hoàn lượt.");if(error instanceof TypeError)throw new Error("Không thể kết nối máy chủ LumiGo. Kiểm tra mạng rồi thử lại.");throw error}finally{clearTimeout(timeout)}}
function clearConversation(){conversation.length=0;lastAssistantAnswer="";if(window.speechSynthesis)window.speechSynthesis.cancel();if(voiceRecognition){try{voiceRecognition.stop()}catch{}}selectedImageFile=null;if(chatImageInput)chatImageInput.value="";if(chatImageStatus)chatImageStatus.textContent="Ảnh chỉ được gửi tới nhà cung cấp AI khi bạn bấm Gửi. Chọn GPT-6.1 Terra hoặc GPT-6.3 Astra · tối đa 4 MB.";const agentOutput=document.getElementById("agent-result");if(agentOutput){agentOutput.textContent="";agentOutput.hidden=true}while(messages&&messages.children.length>1)messages.removeChild(messages.lastElementChild)}
function setSession(next){const nextUserId=next?.user?.id||null;if(activeUserId!==nextUserId){sessionEpoch++;busy=false;turnstileToken="";if(activeUserId!==null)clearConversation();remainingToday=null;if(window.turnstile&&turnstileWidgetId!==null)window.turnstile.reset(turnstileWidgetId)}activeUserId=nextUserId;session=next}
async function refreshQuotaForSession(snapshot=session){const userId=snapshot?.user?.id;if(!supabaseClient||!userId)return;const epoch=sessionEpoch;try{const usageDate=new Date().toISOString().slice(0,10);const result=await supabaseClient.from("daily_usage").select("used").eq("user_id",userId).eq("usage_date",usageDate).maybeSingle();if(result.error)throw result.error;if(epoch!==sessionEpoch||session?.user?.id!==userId)return;const used=result.data?.used??0;if(Number.isInteger(used)&&used>=0)remainingToday=Math.max(0,10-used);updateUI()}catch(error){console.warn("LumiGo daily quota could not be refreshed:",error?.message||error)}}
function addMessage(text,who){if(who!=="user")lastAssistantAnswer=text;const row=document.createElement("div");row.className=who==="user"?"message user-message":"message assistant-message";if(who!=="user"){const avatar=document.createElement("span");avatar.className="message-avatar";avatar.textContent="∞";row.appendChild(avatar)}const bubble=document.createElement("p");bubble.textContent=text;row.appendChild(bubble);messages.appendChild(row);messages.scrollTop=messages.scrollHeight}
function updateUI(){const signedIn=!!session,recovery=passwordRecoveryMode;if(chatImageInput)chatImageInput.disabled=!signedIn||busy||recovery;$("social-auth").hidden=signedIn||recovery;input.disabled=!signedIn||busy||recovery;send.disabled=!signedIn||busy||recovery||!turnstileToken;if(!signedIn)status.textContent="Đăng nhập để trò chuyện";else if(!turnstileToken)status.textContent="Đang chờ xác minh bảo mật";else status.textContent=busy?"LumiGo đang trả lời...":typeof remainingToday==="number"?"Còn "+remainingToday+" lượt hôm nay.":"Sẵn sàng gửi yêu cầu · tối đa 10 lượt/ngày";$("logout-button").hidden=!signedIn;$("signup-button").hidden=signedIn||recovery;$("login-button").hidden=signedIn||recovery;$("forgot-password-button").hidden=signedIn||recovery;$("save-new-password-button").hidden=!recovery;passwordConfirm.hidden=!(recovery||authMode==="signup");passwordConfirm.previousElementSibling.hidden=!(recovery||authMode==="signup");passwordConfirm.required=recovery||authMode==="signup";passwordConfirm.placeholder=recovery?"Nhập lại mật khẩu mới":"Nhập lại mật khẩu";$("auth-password").setAttribute("autocomplete",recovery?"new-password":"current-password");$("auth-password").placeholder=recovery?"Mật khẩu mới · ít nhất 8 ký tự":"Ít nhất 8 ký tự";if(voiceReadButton)voiceReadButton.disabled=!lastAssistantAnswer||busy||recovery||!(window.speechSynthesis&&typeof SpeechSynthesisUtterance==="function");if(voiceInputButton)voiceInputButton.disabled=!signedIn||busy||recovery||!voiceRecognition;const agentButton=document.getElementById("agent-run");if(agentButton)agentButton.disabled=!signedIn||busy||recovery;if(passkeyAuthButton)passkeyAuthButton.disabled=busy||!passkeySupported||!PASSKEY_ENABLED;const appleOAuthButton=$("apple-auth-button"),googleOAuthButton=$("google-auth-button");if(appleOAuthButton)appleOAuthButton.disabled=busy||!OAUTH_PROVIDER_ENABLED.apple;if(googleOAuthButton)googleOAuthButton.disabled=busy||!OAUTH_PROVIDER_ENABLED.google;if(registerPasskeyButton){registerPasskeyButton.hidden=!signedIn||recovery;registerPasskeyButton.disabled=busy||!passkeySupported||!PASSKEY_ENABLED}}

const voiceLocale=()=>({vi:"vi-VN",en:"en-US",zh:"zh-CN",ja:"ja-JP",ko:"ko-KR",th:"th-TH",es:"es-ES",fr:"fr-FR"}[document.documentElement.lang]||"vi-VN");
if(window.speechSynthesis&&typeof SpeechSynthesisUtterance==="function"){
 voiceReadButton.disabled=true;
 voiceReadButton.addEventListener("click",()=>{
  if(!lastAssistantAnswer)return;
  if(window.speechSynthesis.speaking){window.speechSynthesis.cancel();voiceStatus.textContent="Đã dừng đọc câu trả lời.";return}
  const utterance=new SpeechSynthesisUtterance(lastAssistantAnswer);
  utterance.lang=voiceLocale();
  utterance.onstart=()=>{voiceStatus.textContent="Đang đọc câu trả lời...";};
  utterance.onend=()=>{voiceStatus.textContent="Đã đọc xong câu trả lời.";};
  utterance.onerror=()=>{voiceStatus.textContent="Không thể phát giọng nói trên thiết bị này.";};
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
 });
}else{
 voiceReadButton.disabled=true;
 voiceStatus.textContent="Trình duyệt này chưa hỗ trợ đọc câu trả lời bằng giọng nói.";
}
const SpeechRecognitionAPI=window.SpeechRecognition||window.webkitSpeechRecognition;
if(SpeechRecognitionAPI){
 voiceRecognition=new SpeechRecognitionAPI();
 voiceRecognition.continuous=false;
 voiceRecognition.interimResults=false;
 voiceRecognition.maxAlternatives=1;
 voiceRecognition.onstart=()=>{voiceStatus.textContent="Đang nghe. Hãy nói nội dung bạn muốn gửi.";};
 voiceRecognition.onresult=event=>{
  const transcript=event.results?.[0]?.[0]?.transcript||"";
  if(transcript){input.value=transcript;input.dispatchEvent(new Event("input",{bubbles:true}));voiceStatus.textContent="Đã nhận giọng nói. Hãy kiểm tra nội dung trước khi gửi.";}
 };
 voiceRecognition.onerror=event=>{
  voiceStatus.textContent=event.error==="not-allowed"?"Bạn chưa cấp quyền microphone. Hãy cho phép trong cài đặt trình duyệt.":"Không nhận diện được giọng nói. Hãy thử lại hoặc nhập bằng bàn phím.";
 };
 voiceRecognition.onend=()=>updateUI();
 voiceInputButton.addEventListener("click",()=>{
  if(!voiceRecognition)return;
  voiceRecognition.lang=voiceLocale();
  try{voiceRecognition.start()}catch{voiceStatus.textContent="Microphone đang bận. Hãy thử lại sau."}
 });
}else{
 voiceInputButton.disabled=true;
 voiceStatus.textContent="Trình duyệt chưa hỗ trợ nhập giọng nói. Bạn vẫn có thể nghe câu trả lời nếu thiết bị hỗ trợ.";
}
async function refreshSession(){if(!supabaseClient){accountStatus.textContent=supabaseInitError||"Chưa khởi tạo được Supabase. Kiểm tra cấu hình và kết nối mạng.";updateUI();return}accountStatus.textContent="Đang kết nối Supabase...";let timeoutId;try{const result=await Promise.race([supabaseClient.auth.getSession(),new Promise((_,reject)=>{timeoutId=setTimeout(()=>reject(new Error("Kết nối Supabase quá thời gian chờ.")),12000)})]);if(result.error)throw result.error;setSession(result.data.session);if(result.data.session)refreshQuotaForSession(result.data.session);accountStatus.textContent=session?"Đã đăng nhập: "+session.user.email:"Chưa đăng nhập. Tạo tài khoản hoặc đăng nhập."}catch(error){accountStatus.textContent="Không kiểm tra được tài khoản: "+(error.message||"Lỗi kết nối")+". Hãy tải lại trang và thử lại."}finally{clearTimeout(timeoutId)}updateUI()}
async function signInWithProvider(provider){
  const providerName=provider==="apple"?"Apple":"Google";
  if(!Object.prototype.hasOwnProperty.call(OAUTH_PROVIDER_ENABLED,provider)||!OAUTH_PROVIDER_ENABLED[provider]){
   accountStatus.textContent="Đăng nhập bằng "+providerName+" hiện đang tắt vì nhà cung cấp chưa được xác nhận đã bật và cấu hình trong Supabase. Bạn vẫn có thể đăng nhập bằng email và mật khẩu.";
   updateUI();
   return;
  }
  if(!supabaseClient){accountStatus.textContent=supabaseInitError||"Chưa kết nối được Supabase. Bạn có thể thử lại hoặc đăng nhập sau.";return}
  const appleButton=$("apple-auth-button"),googleButton=$("google-auth-button");
  appleButton.disabled=true;googleButton.disabled=true;
  accountStatus.textContent="Đang kết nối đăng nhập "+providerName+"...";
  try{
   const options={redirectTo:window.location.origin+window.location.pathname+"#account"};
   if(provider==="google")options.scopes="email profile";
   if(provider==="apple")options.scopes="name email";
   const result=await supabaseClient.auth.signInWithOAuth({provider,options});
   if(result.error)throw result.error;
  }catch(error){
   const detail=String(error?.message||"");
   accountStatus.textContent=/Unsupported provider|provider is not enabled/i.test(detail)
    ?"Đăng nhập bằng "+providerName+" chưa được bật trong Supabase. Hãy dùng email và mật khẩu; OAuth đã được dừng an toàn."
    :"Không thể đăng nhập bằng "+providerName+". "+(detail||"Đã xảy ra lỗi không xác định.")+" Bạn có thể đăng nhập bằng email.";
   updateUI();
  }
}
$("apple-auth-button").addEventListener("click",()=>signInWithProvider("apple"));
$("google-auth-button").addEventListener("click",()=>signInWithProvider("google"));
updateUI();

$("passkey-auth-button").addEventListener("click",async()=>{
 if(!supabaseClient){accountStatus.textContent=supabaseInitError||"Chưa kết nối được Supabase.";return}
 if(!passkeySupported){accountStatus.textContent="Thiết bị hoặc trình duyệt này chưa hỗ trợ Passkey. Hãy dùng Safari mới trên HTTPS.";return}
 passkeyAuthButton.disabled=true;accountStatus.textContent="Đang chờ xác thực Passkey...";
 try{
  const result=await supabaseClient.auth.signInWithPasskey();
  if(result.error)throw result.error;
  setSession(result.data.session||null);accountStatus.textContent="Đăng nhập bằng Passkey thành công.";updateUI();
 }catch(error){
  const detail=String(error.message||"");
  accountStatus.textContent=detail.includes("passkey_disabled")?"Passkey chưa được bật trong cấu hình Supabase.":"Không thể đăng nhập bằng Passkey: "+(detail||"Lỗi không xác định");
 }finally{updateUI()}
});
$("register-passkey-button").addEventListener("click",async()=>{
 if(!supabaseClient||!session){accountStatus.textContent="Hãy đăng nhập và xác nhận email trước khi tạo Passkey.";return}
 if(!passkeySupported){accountStatus.textContent="Thiết bị hoặc trình duyệt này chưa hỗ trợ Passkey. Hãy dùng Safari mới trên HTTPS.";return}
 registerPasskeyButton.disabled=true;accountStatus.textContent="Đang tạo Passkey...";
 try{
  const result=await supabaseClient.auth.registerPasskey();
  if(result.error)throw result.error;
  accountStatus.textContent="Passkey đã được tạo thành công trên thiết bị này.";
 }catch(error){
  const detail=String(error.message||"");
  accountStatus.textContent=detail.includes("passkey_disabled")?"Passkey chưa được bật trong cấu hình Supabase.":"Không thể tạo Passkey: "+(detail||"Lỗi không xác định");
 }finally{updateUI()}
});



$("logout-button").addEventListener("click",async()=>{if(!supabaseClient)return;const button=$("logout-button");button.disabled=true;accountStatus.textContent="Đang đăng xuất...";try{const result=await supabaseClient.auth.signOut();if(result.error)throw result.error;setSession(null);remainingToday=null;passwordRecoveryMode=false;clearConversation();accountStatus.textContent="Đã đăng xuất."}catch(error){accountStatus.textContent="Không đăng xuất được: "+(error.message||"Lỗi kết nối")+". Hãy thử lại."}finally{button.disabled=false;updateUI()}});
$("forgot-password-button").addEventListener("click",async()=>{if(!supabaseClient){accountStatus.textContent=supabaseInitError||"Chưa kết nối được Supabase.";return}const e=email.value.trim();if(!e||!email.checkValidity()){accountStatus.textContent="Nhập email hợp lệ để nhận liên kết đặt lại mật khẩu.";email.focus();return}const button=$("forgot-password-button");button.disabled=true;accountStatus.textContent="Đang gửi email đặt lại mật khẩu...";try{const result=await supabaseClient.auth.resetPasswordForEmail(e,{redirectTo:window.location.origin+window.location.pathname+"#account"});if(result.error)throw result.error;accountStatus.textContent="Nếu email tồn tại, liên kết khôi phục đã được gửi. Hãy kiểm tra hộp thư và thư rác."}catch(error){accountStatus.textContent="Không gửi được email khôi phục: "+(error.message||"Lỗi không xác định")}finally{button.disabled=false}});
$("save-new-password-button").addEventListener("click",async()=>{if(!supabaseClient||!passwordRecoveryMode)return;const p=password.value,pc=passwordConfirm.value;if(p.length<8){accountStatus.textContent="Mật khẩu mới cần ít nhất 8 ký tự.";password.focus();return}if(p!==pc){accountStatus.textContent="Hai mật khẩu chưa khớp. Hãy nhập lại mật khẩu mới.";passwordConfirm.focus();return}const button=$("save-new-password-button");button.disabled=true;accountStatus.textContent="Đang cập nhật mật khẩu...";try{const result=await supabaseClient.auth.updateUser({password:p});if(result.error)throw result.error;passwordRecoveryMode=false;password.value="";accountStatus.textContent="Mật khẩu đã được cập nhật thành công.";updateUI()}catch(error){accountStatus.textContent="Không cập nhật được mật khẩu: "+(error.message||"Lỗi không xác định")}finally{button.disabled=false}});
if(supabaseClient)supabaseClient.auth.onAuthStateChange((event,s)=>{setSession(s);if(s)refreshQuotaForSession(s);if(event==="PASSWORD_RECOVERY"){passwordRecoveryMode=true;accountStatus.textContent="Nhập mật khẩu mới để hoàn tất khôi phục."}else if(event==="SIGNED_IN"&&s?.user?.email)accountStatus.textContent="Đã đăng nhập: "+s.user.email;else if(event==="SIGNED_OUT"){passwordRecoveryMode=false;clearConversation();accountStatus.textContent="Đã đăng xuất."}updateUI()});
async function initTurnstile(){if(!window.turnstile){status.textContent="Không tải được xác minh bảo mật. Hãy tải lại trang.";return}turnstileWidgetId=window.turnstile.render(turnstileContainer,{sitekey:TURNSTILE_SITE_KEY,callback:t=>{turnstileToken=t;updateUI()},"expired-callback":()=>{turnstileToken="";updateUI()},"error-callback":()=>{turnstileToken="";updateUI()}});updateUI()}
const ts=document.createElement("script");ts.src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";ts.async=true;ts.defer=true;ts.onload=initTurnstile;ts.onerror=()=>{status.textContent="Không tải được xác minh bảo mật."};document.head.appendChild(ts);
// Video AI input preview: accept a reference image locally, but never upload it until a video provider is connected.
const videoImageInput=$("video-image"),videoStatus=$("video-status");
document.querySelectorAll('input[name="video-mode"]').forEach(radio=>radio.addEventListener("change",()=>{
 const imageMode=document.querySelector('input[name="video-mode"]:checked')?.value==="image";
 videoImageInput.disabled=!imageMode;
 videoStatus.textContent=imageMode?"Chọn ảnh tham chiếu trên thiết bị. Ảnh chỉ được chọn trong giao diện; chưa tải lên máy chủ và chưa thể tạo video thật.":"Bản xem trước giao diện. Chưa kết nối nhà cung cấp tạo video nên chưa phát sinh phí hoặc tạo video thật.";
}));
videoImageInput?.addEventListener("change",()=>{
 const file=videoImageInput.files?.[0];
 if(file)videoStatus.textContent="Đã chọn ảnh: "+file.name+". Ảnh hiện chỉ nằm trong phiên trình duyệt; chưa tải lên hoặc gửi đi.";
});
// Context-aware tool suggestions: recommend the next useful LumiGo tool without forcing a mode.
const smartSuggest=$("smart-suggest"),smartSuggestTitle=$("smart-suggest-title"),smartSuggestCopy=$("smart-suggest-copy"),smartSuggestAction=$("smart-suggest-action");
let activeSuggestion=null;
function detectToolSuggestion(raw){
 const q=raw.toLowerCase();
 if(/video|clip|reel|tiktok|youtube|quảng cáo.*(ảnh|video)|tạo.*(phim|clip)/i.test(q))return {kind:"video",title:"Gợi ý: Video AI",copy:"Yêu cầu này phù hợp với Video AI. Công cụ đang trong giai đoạn tích hợp, chưa tạo video thật.",action:"Xem Video AI"};
 if(/marketing|tiếp thị|bán hàng|khách hàng|doanh thu|quảng bá|kinh doanh|chiến dịch|nội dung.*bán/i.test(q))return {kind:"agent",title:"Gợi ý: Agent Team",copy:"Đội AI có thể chia việc nghiên cứu, marketing, bán hàng và kiểm tra kế hoạch.",action:"Mở Agent Team"};
 if(/dịch|translate|translation|ngôn ngữ/i.test(q))return {kind:"chat",title:"Gợi ý: Dịch thuật",copy:"LumiGo có thể dịch và giữ đúng giọng điệu. Hãy gửi đoạn văn cùng ngôn ngữ đích.",action:"Dùng gợi ý"};
 if(/học|giải thích|bài tập|ôn thi|learn|study/i.test(q))return {kind:"chat",title:"Gợi ý: Gia sư AI",copy:"LumiGo có thể giải thích từng bước, đưa ví dụ và câu hỏi luyện tập.",action:"Dùng gợi ý"};
 if(/viết|email|bài đăng|caption|nội dung|write|draft/i.test(q))return {kind:"chat",title:"Gợi ý: Trợ lý viết",copy:"LumiGo có thể lên dàn ý, viết bản nháp và chỉnh giọng văn theo đối tượng.",action:"Dùng gợi ý"};
 if(/nghiên cứu|phân tích|so sánh|research|analyze/i.test(q))return {kind:"agent",title:"Gợi ý: Agent Team",copy:"Có thể chia nhiệm vụ thành nghiên cứu, phân tích và kiểm tra kết quả.",action:"Mở Agent Team"};
 return null;
}
function refreshSmartSuggestion(){
 if(!smartSuggest)return;
 const suggestion=detectToolSuggestion(input.value.trim());
 activeSuggestion=suggestion;
 smartSuggest.hidden=!suggestion;
 if(suggestion){smartSuggestTitle.textContent=suggestion.title;smartSuggestCopy.textContent=suggestion.copy;smartSuggestAction.textContent=suggestion.action;}
}
input.addEventListener("input",refreshSmartSuggestion);
smartSuggestAction?.addEventListener("click",()=>{
 if(!activeSuggestion)return;
 if(activeSuggestion.kind==="video"){document.getElementById("ai-studio")?.scrollIntoView({behavior:"smooth"});document.getElementById("video-prompt").value=input.value.trim();document.querySelector('input[name="video-mode"][value="text"]').checked=true;return;}
 if(activeSuggestion.kind==="agent"){document.getElementById("ai-studio")?.scrollIntoView({behavior:"smooth"});agentTaskInput.value=input.value.trim();agentTaskInput.focus();return;}
 input.focus();
});
document.querySelectorAll("[data-prompt]").forEach(button=>button.addEventListener("click",()=>{input.value=button.dataset.prompt;input.focus();refreshSmartSuggestion();document.getElementById("chat-input").scrollIntoView({behavior:"smooth",block:"center"});}));

function readImageAsDataUrl(file){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>typeof reader.result==="string"?resolve(reader.result):reject(new Error("Không đọc được ảnh."));reader.onerror=()=>reject(new Error("Không đọc được ảnh trên thiết bị."));reader.readAsDataURL(file)})}
chatImageInput?.addEventListener("change",()=>{const file=chatImageInput.files?.[0]||null;if(!file){selectedImageFile=null;chatImageStatus.textContent="Ảnh chỉ được gửi tới nhà cung cấp AI khi bạn bấm Gửi. Chọn GPT-6.1 Terra hoặc GPT-6.3 Astra · tối đa 4 MB.";return}if(!["image/jpeg","image/png","image/webp"].includes(file.type)){selectedImageFile=null;chatImageInput.value="";chatImageStatus.textContent="Ảnh chỉ hỗ trợ JPG, PNG hoặc WebP. Ảnh HEIC cần chuyển sang JPG trước.";return}if(file.size>4194304){selectedImageFile=null;chatImageInput.value="";chatImageStatus.textContent="Ảnh quá lớn. Hãy chọn ảnh tối đa 4 MB.";return}selectedImageFile=file;chatImageStatus.textContent="Ảnh đã được chọn. Ảnh sẽ được gửi tới nhà cung cấp AI khi bạn bấm Gửi.";});
form.addEventListener("submit",async event=>{event.preventDefault();const message=input.value.trim(),file=selectedImageFile;if((!message&&!file)||busy||!session||!turnstileToken)return;if(file&&!["gpt-6.1-terra","gpt-6.3-astra"].includes(modelSelect.value)){chatImageStatus.textContent="Phân tích ảnh cần chọn GPT-6.1 Terra hoặc GPT-6.3 Astra.";modelSelect.focus();return}const requestSession=session,requestEpoch=sessionEpoch;if(!requestSession?.access_token)return;addMessage(message||(file?"Đã gửi một hình ảnh.":"Không có nội dung"),"user");input.value="";busy=true;updateUI();try{const image=file?{dataUrl:await readImageAsDataUrl(file)}:undefined;if(requestEpoch!==sessionEpoch||requestSession.user?.id!==session?.user?.id)return;const response=await sendChatRequest({message,history:conversation.slice(-10),turnstileToken,locale:document.documentElement.lang||"vi",model:modelSelect.value,...(image?{image}:{})},requestSession);const data=await readApiResponse(response);if(requestEpoch!==sessionEpoch||requestSession.user?.id!==session?.user?.id)return;if(typeof data.remaining==="number")remainingToday=data.remaining;addMessage(data.answer||"LumiGo chưa có câu trả lời.","assistant");conversation.push({role:"user",content:message||(file?"Người dùng đã gửi một ảnh ở lượt trước; ảnh không được lưu trong lịch sử.":"")},{role:"assistant",content:data.answer||""});if(conversation.length>10)conversation.splice(0,conversation.length-10)}catch(error){if(requestEpoch!==sessionEpoch||requestSession.user?.id!==session?.user?.id)return;if(typeof error.remaining==="number")remainingToday=error.remaining;addMessage(error.message||"Có lỗi kết nối.","assistant")}finally{if(requestEpoch===sessionEpoch&&requestSession.user?.id===session?.user?.id){busy=false;turnstileToken="";selectedImageFile=null;if(chatImageInput)chatImageInput.value="";if(chatImageStatus)chatImageStatus.textContent="Ảnh chỉ được gửi tới nhà cung cấp AI khi bạn bấm Gửi. Chọn GPT-6.1 Terra hoặc GPT-6.3 Astra · tối đa 4 MB.";if(window.turnstile&&turnstileWidgetId!==null)window.turnstile.reset(turnstileWidgetId);updateUI()}}});
window.addEventListener("error",event=>{if(accountStatus&&accountStatus.textContent.includes("Đang"))accountStatus.textContent="Lỗi JavaScript: "+(event.message||"Không xác định")});window.addEventListener("unhandledrejection",event=>{if(accountStatus)accountStatus.textContent="Lỗi khởi tạo: "+(event.reason?.message||"Yêu cầu bị từ chối")});refreshSession();
if ("serviceWorker" in navigator && location.protocol === "https:") {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(error => {
      console.warn("LumiGo offline support unavailable:", error);
    });
  });
}


// LumiGo Agent Team: four independent specialist requests coordinated by the Worker.
 // Each agent returns its own analysis; no external action is executed.
const agentRunButton=$("agent-run"),agentTaskInput=$("agent-task"),agentResult=$("agent-result");
if(agentRunButton&&agentTaskInput&&agentResult){
 agentRunButton.addEventListener("click",async()=>{
  const task=agentTaskInput.value.trim();
  if(!task){agentResult.hidden=false;agentResult.textContent="Hãy mô tả nhiệm vụ trước.";return}
  if(!session){agentResult.hidden=false;agentResult.textContent="Hãy đăng nhập để sử dụng Agent Team.";return}
  if(!turnstileToken){agentResult.hidden=false;agentResult.textContent="Đang chờ xác minh bảo mật. Hoàn thành xác minh ở khu vực trò chuyện rồi thử lại.";turnstileContainer?.scrollIntoView({behavior:"smooth",block:"center"});return}
  if(busy)return;
  const requestSession=session,requestEpoch=sessionEpoch;if(!requestSession?.access_token){agentResult.hidden=false;agentResult.textContent="Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.";return}
  busy=true;agentRunButton.disabled=true;agentResult.hidden=false;agentResult.textContent="Đội Agent đang phân tích nhiệm vụ...";
  updateUI();
  try{
   const response=await sendChatRequest({mode:"agent_team",message:task,history:[],turnstileToken,locale:document.documentElement.lang||"vi",model:modelSelect.value},requestSession);
   const data=await readApiResponse(response);
   if(requestEpoch!==sessionEpoch||requestSession.user?.id!==session?.user?.id)return;
   if(typeof data.remaining==="number")remainingToday=data.remaining;
   agentResult.textContent=data.answer||"Chưa nhận được kết quả.";
  }catch(error){if(requestEpoch!==sessionEpoch||requestSession.user?.id!==session?.user?.id)return;if(typeof error.remaining==="number")remainingToday=error.remaining;agentResult.textContent=error.message||"Có lỗi khi chạy Agent Team."}
  finally{if(requestEpoch===sessionEpoch&&requestSession.user?.id===session?.user?.id){busy=false;turnstileToken="";if(window.turnstile&&turnstileWidgetId!==null)window.turnstile.reset(turnstileWidgetId);agentRunButton.disabled=false;updateUI()}}
 });
}
