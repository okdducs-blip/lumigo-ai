import test from "node:test";
import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const app = await readFile(new URL("../app.js", import.meta.url), "utf8");
const worker = await readFile(new URL("../worker/index.js", import.meta.url), "utf8");
const i18n = await readFile(new URL("../i18n.js", import.meta.url), "utf8");
const sw = await readFile(new URL("../sw.js", import.meta.url), "utf8");
const passkeyWorkflow = await readFile(new URL("../.github/workflows/configure-passkeys.yml", import.meta.url), "utf8");

test("HTML has unique IDs and every app.js ID lookup exists", () => {
  const ids = [...html.matchAll(/\bid=["']([^"']+)["']/g)].map(match => match[1]);
  const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
  assert.deepEqual([...new Set(duplicates)], [], "HTML must not contain duplicate IDs");
  const idSet = new Set(ids);
  const lookups = [...app.matchAll(/\$\(["']([^"']+)["']\)/g)].map(match => match[1]);
  const missing = [...new Set(lookups.filter(id => !idSet.has(id)))];
  assert.deepEqual(missing, [], "app.js must only look up IDs present in index.html");
});

test("all local script, stylesheet, manifest and service-worker assets exist", async () => {
  const refs = [
    ...html.matchAll(/(?:src|href)=["']([^"']+)["']/g),
    ...sw.matchAll(/["']\.\/([^"'?]+)(?:\?[^"']*)?["']/g)
  ].map(match => match[1]).filter(value =>
    !/^(?:https?:|#|mailto:|tel:|data:)/i.test(value)
  );
  const paths = [...new Set(refs.map(value => value.split("?")[0].replace(/^\.\//, "").replace(/^\//, "")))];
  for (const path of paths) {
    if (!path || path.includes(":")) continue;
    await access(new URL("../" + path, import.meta.url));
  }
});

test("frontend model options and Worker allowlist stay aligned", () => {
  const frontend = [...html.matchAll(/<option value="(gpt-[^"]+)"/g)].map(match => match[1]).sort();
  const backendBlock = worker.match(/function allowedModel\(value\)\{return new Set\(\[([^\]]+)\]\)/);
  assert.ok(backendBlock, "Worker model allowlist must exist");
  const backend = [...backendBlock[1].matchAll(/"([^"]+)"/g)].map(match => match[1]).sort();
  assert.deepEqual(frontend, backend);
});

test("the language selector and translation dictionaries cover every advertised locale", () => {
  const advertised = [...html.matchAll(/<option value="(vi|en|zh|ja|ko|th|es|fr)"/g)].map(match => match[1]);
  for (const locale of advertised) {
    if (locale === "vi") continue;
    assert.match(i18n, new RegExp(locale + ":\\{"), "Missing translation dictionary for " + locale);
    const currentCopy = i18n.slice(i18n.indexOf("const CURRENT_COPY="));
    const localeSection = currentCopy.slice(currentCopy.indexOf(locale + ":{"));
    assert.ok(localeSection.includes("\"Một trợ lý AI.\":"), "Missing current-page translation for " + locale);
  }
});

test("every visible Vietnamese label and accessibility attribute has translations for all 7 other locales", () => {
  const visibleHtml = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "");
  const textNodes = [...visibleHtml.matchAll(/>([^<>]+)</g)]
    .map(match => match[1].replace(/&nbsp;/g, " ").trim())
    .filter(value => value && /[À-ỹ]/.test(value) && value !== "∞"
      && !/^(?:🇻🇳|🇬🇧|🇨🇳|🇯🇵|🇰🇷|🇹🇭|🇪🇸|🇫🇷|×)/.test(value));
  const attributes = [...visibleHtml.matchAll(/(?:placeholder|aria-label|title)="([^"]+)"/g)]
    .map(match => match[1]).filter(value => /[À-ỹ]/.test(value));
  const source = i18n;
  const missing = [...new Set([...textNodes, ...attributes])]
    .filter(value => value !== "LumiGo AI — Ý tưởng bắt đầu chuyển động")
    .filter(value => source.split("\"" + value.replaceAll("\"", "\\\"") + "\":").length - 1 < 7);
  assert.deepEqual(missing, [], "Visible Vietnamese text must have a translation in every supported language");
});

test("account controls have distinct actions and iPhone-friendly input semantics", () => {
  assert.match(html, /id="auth-email" type="email" autocomplete="email"/);
  assert.match(html, /id="auth-password" type="password"[^>]*minlength="8"/);
  assert.match(html, /id="signup-button"[^>]*>Tạo tài khoản miễn phí<\/button>/);
  assert.match(html, /id="login-button"[^>]*>Đăng nhập<\/button>/);
  assert.match(app, /auth\.signUp\(\{email:e,password:p\}\)/);
  assert.match(app, /auth\.signInWithPassword\(\{email:e,password:p\}\)/);
  assert.match(app, /auth-password"\)\.setAttribute\("autocomplete","new-password"\)/);
  assert.match(app, /auth-password"\)\.setAttribute\("autocomplete","current-password"\)/);
  assert.match(app, /onAuthStateChange\(\(event,s\)=>\{setSession\(s\);if\(s\)refreshQuotaForSession\(s\);if\(event==="PASSWORD_RECOVERY"/);
  assert.match(app, /else if\(event==="SIGNED_IN"/);
  assert.match(html, /id="auth-email"[^>]*required/);
  assert.match(html, /id="auth-password"[^>]*required/);
});


test("frontend handles non-JSON API responses without exposing a raw JSON parse error", () => {
  assert.match(app, /async function readApiResponse\(response\)/);
  assert.match(app, /Máy chủ trả về dữ liệu không hợp lệ/);
  assert.ok(app.includes("Sẵn sàng gửi yêu cầu · tối đa 10 lượt/ngày"));
  assert.match(app, /if\(!data\|\|typeof data!=="object"\|\|Array\.isArray\(data\)\)/);
  assert.match(app, /typeof data\.answer!=="string"\|\|!data\.answer\.trim\(\)/);
  assert.equal((app.match(/readApiResponse\(response\)/g)||[]).length, 3);
});

 
test("API error responses preserve server-provided quota information", () => {
  assert.match(app, /if\(!response\.ok\)\{const error=new Error\(typeof data\.error==="string"/);
  assert.match(app, /if\(typeof data\.remaining==="number"&&Number\.isFinite\(data\.remaining\)\)error\.remaining=data\.remaining/);
  assert.match(app, /if\(typeof error\.remaining==="number"\)remainingToday=error\.remaining/);
});

 
test("Worker includes restored quota in unexpected failure responses", () => {
  assert.match(worker, /const refunded=quotaReservation\?await releaseQuota\(base,env,quotaReservation\):null/);
  assert.match(worker, /if\(typeof refunded\?\.remaining==="number"\)payload\.remaining=refunded\.remaining/);
});


test("AI chat and Agent Team share a bounded request timeout", () => {
  assert.match(app, /async function sendChatRequest\(payload,authSession=session\)/);
  assert.match(app, /setTimeout\(\(\)=>controller\.abort\(\),55000\)/);
  assert.match(app, /finally\{clearTimeout\(timeout\)\}/);
  assert.equal((app.match(/await sendChatRequest\(/g)||[]).length, 2);
});


test("session refresh always clears its timeout and logout reports Supabase failures", () => {
  assert.match(app, /let timeoutId;try\{const result=await Promise\.race\(/);
  assert.match(app, /finally\{clearTimeout\(timeoutId\)\}updateUI\(\)\}/);
  assert.match(app, /const result=await supabaseClient\.auth\.signOut\(\);if\(result\.error\)throw result\.error/);
  assert.match(app, /Không đăng xuất được:/);
});


test("clears private in-memory conversation when the authenticated user changes", () => {
  assert.match(app, /let turnstileToken="",turnstileWidgetId=null,busy=false,session=null,activeUserId=null,sessionEpoch=0,remainingToday=null/);
  assert.match(app, /function setSession\(next\).*if\(activeUserId!==nextUserId\).*clearConversation\(\)/);
  assert.match(app, /onAuthStateChange\(\(event,s\)=>\{setSession\(s\)/);
  assert.match(app, /setSession\(result\.data\.session\)/);
  assert.match(app, /setSession\(r\.data\.session\)/);
});
test("clears the previous account chat when signing out", () => {
  assert.match(app,/function clearConversation\(\)\{conversation\.length=0;lastAssistantAnswer="";[\s\S]*?selectedImageFile=null/);
  assert.ok(app.includes('setSession(null);remainingToday=null;passwordRecoveryMode=false;clearConversation();accountStatus.textContent="Đã đăng xuất."'));
  assert.ok(app.includes('else if(event==="SIGNED_OUT"){passwordRecoveryMode=false;clearConversation();accountStatus.textContent="Đã đăng xuất."}'));
});

test("Advanced Intelligence section presents all six pillars with honest rollout labels", () => {
  assert.match(html, /id="advanced-ai"/);
  for (const pillar of ["AI Tác Nhân · Multi-Agent Hub","Safe AI & Security Scanner","Non-Textual AI · Giọng nói & Thị giác","Sovereign Cloud \/ Local AI","Quantum Optimizer","Bio-Tech & Neural API"]) {
    assert.ok(html.includes(pillar), "Missing advanced pillar: " + pillar);
  }
  assert.match(html, /BẢN THỬ NGHIỆM/);
  assert.match(html, /LỘ TRÌNH PHÁT TRIỂN/);
  assert.match(html, /NGHIÊN CỨU & ĐỊNH HƯỚNG/);
  assert.match(html, /LumiGo không đưa ra chẩn đoán y khoa/);
  const htmlAssets = [...html.matchAll(/(?:src|href)="([^"]+\?v=[^"]+)"/g)].map(match => match[1]);
  const shellAssets = [...sw.matchAll(/"\.\/([^"]+\?v=[^"]+)"/g)].map(match => match[1]);
  for (const asset of ["styles.css","i18n.js","app.js"]) {
    const htmlRef = htmlAssets.find(value => value.startsWith(asset + "?v="));
    assert.ok(htmlRef, "Missing cache-busted HTML asset " + asset);
    assert.ok(shellAssets.includes(htmlRef), "Service worker must cache the exact HTML asset " + htmlRef);
  }
  assert.match(sw, /const CACHE_NAME = "lumigo-shell-v\d+"/);
});
test("chat-ready status has translations in every supported locale", () => {
  const block = i18n.slice(i18n.indexOf("const READY_STATUS_TRANSLATIONS="), i18n.indexOf("for(const [lang,dict] of Object.entries(READY_STATUS_TRANSLATIONS))"));
  const source = "Sẵn sàng gửi yêu cầu · tối đa 10 lượt/ngày";
  for (const locale of ["en","zh","ja","ko","th","es","fr"]) {
    assert.ok(block.includes(locale + ":{" + JSON.stringify(source) + ":"), "Missing ready-status translation for " + locale);
  }
});
test("Advanced Intelligence copy is translated for all supported languages", () => {
  const copy = i18n.slice(i18n.indexOf("const CURRENT_COPY="));
  for (const locale of ["en","zh","ja","ko","th","es","fr"]) {
    const start = copy.indexOf(locale + ":{");
    assert.ok(start >= 0, "Missing current copy locale " + locale);
    const end = copy.indexOf("\n},", start);
    const block = copy.slice(start, end < 0 ? undefined : end);
    for (const phrase of ["AI Tác Nhân · Multi-Agent Hub","Safe AI & Security Scanner","Non-Textual AI · Giọng nói & Thị giác","Sovereign Cloud / Local AI","Quantum Optimizer","Bio-Tech & Neural API"]) {
      assert.ok(block.includes(JSON.stringify(phrase)), "Missing " + phrase + " in " + locale);
    }
  }
});

test("local security scanner and quantum-inspired optimizer are wired without remote source upload", async () => {
  assert.match(html, /id="security-scan"/);
  assert.match(html, /id="optimizer-run"/);
  assert.match(html, /type="module" src="advanced-tools\.mjs\?v=1"/);
  assert.match(sw, /advanced-tools\.mjs\?v=1/);
  const tools = await readFile(new URL("../advanced-tools.mjs", import.meta.url), "utf8");
  assert.match(tools, /export function scanSource/);
  assert.match(tools, /export function optimizeSchedule/);
  assert.doesNotMatch(tools, /fetch\s*\(/, "local tools must not upload source or task data");
});

test("account password recovery has request, recovery-session and password-update paths", () => {
  assert.match(html, /id="forgot-password-button"/);
  assert.match(html, /id="save-new-password-button"/);
  assert.match(app, /auth\.resetPasswordForEmail\(e,\{redirectTo:/);
  assert.match(app, /event==="PASSWORD_RECOVERY"/);
  assert.match(app, /auth\.updateUser\(\{password:p\}\)/);
  assert.match(app, /passwordRecoveryMode=true/);
  assert.match(app, /passwordRecoveryMode=false/);
  assert.match(app, /forgot-password-button/);
  assert.match(app, /save-new-password-button/);
});
test("password recovery messages are translated for all seven non-Vietnamese locales", () => {
  const start = i18n.indexOf("const PASSWORD_RECOVERY_TRANSLATIONS=");
  const end = i18n.indexOf("function translateValue", start);
  assert.ok(start >= 0 && end > start);
  const block = i18n.slice(start, end);
  const locales = ["en","zh","ja","ko","th","es","fr"];
  for (let index=0;index<locales.length;index++) {
    const locale=locales[index];
    const localeStart=block.indexOf(locale+":{");
    assert.ok(localeStart>=0,"Missing translations for "+locale);
    const nextLocale=index+1<locales.length?block.indexOf(locales[index+1]+":{",localeStart+locale.length+2):-1;
    const localeBlock=block.slice(localeStart,nextLocale<0?undefined:nextLocale);
    for(const phrase of ["Quên mật khẩu?","Đặt lại mật khẩu","Mật khẩu mới · ít nhất 8 ký tự","Đang cập nhật mật khẩu..."])assert.ok(localeBlock.includes(JSON.stringify(phrase)),"Missing "+phrase+" in "+locale);
  }
});

test("chat voice controls use browser speech APIs without sending audio to LumiGo servers", () => {
  assert.match(html, /id="voice-input-button"/);
  assert.match(html, /id="voice-read-button"/);
  assert.match(html, /id="voice-status"/);
  assert.match(app, /window\.speechSynthesis\.speak\(utterance\)/);
  assert.match(app, /window\.speechSynthesis\.cancel\(\)/);
  assert.match(app, /window\.SpeechRecognition\|\|window\.webkitSpeechRecognition/);
  assert.match(app, /voiceRecognition\.start\(\)/);
  assert.match(app, /input\.dispatchEvent\(new Event\("input"/);
  assert.match(app, /function addMessage\(text,who\)\{if\(who!=="user"\)lastAssistantAnswer=text/);
});
test("voice controls and status messages have translations in all seven non-Vietnamese locales", () => {
  const start = i18n.indexOf("const VOICE_UI_TRANSLATIONS=");
  const end = i18n.indexOf("function translateValue", start);
  assert.ok(start >= 0 && end > start);
  const block = i18n.slice(start, end);
  const locales = ["en","zh","ja","ko","th","es","fr"];
  for (let index=0;index<locales.length;index++) {
    const locale=locales[index];
    const localeStart=block.indexOf(locale+":{");
    assert.ok(localeStart>=0,"Missing translations for "+locale);
    const nextLocale=index+1<locales.length?block.indexOf(locales[index+1]+":{",localeStart+locale.length+2):-1;
    const localeBlock=block.slice(localeStart,nextLocale<0?undefined:nextLocale);
    for(const phrase of ["Nhập bằng giọng nói","Đọc câu trả lời","Đang đọc câu trả lời...","Đã đọc xong câu trả lời."])assert.ok(localeBlock.includes(JSON.stringify(phrase)),"Missing "+phrase+" in "+locale);
  }
});

test("chat image attachments are bounded and routed only to vision-capable models", () => {
  assert.match(html, /id="chat-image" type="file" accept="image\/jpeg,image\/png,image\/webp"/);
  assert.match(app, /function readImageAsDataUrl\(file\)/);
  assert.match(app, /file\.size>4194304/);
  assert.match(app, /selectedImageFile/);
  assert.match(app, /GPT-6\.1 Terra hoặc GPT-6\.3 Astra/);
  assert.match(worker, /function validateImage\(value\)/);
  assert.match(worker, /input_image/);
  assert.match(worker, /gpt-6\.1-terra","gpt-6\.3-astra/);
  assert.match(worker, /6000000/);
});
test("image attachment instructions are translated for every supported non-Vietnamese locale", () => {
  const start = i18n.indexOf("const IMAGE_CHAT_TRANSLATIONS=");
  const end = i18n.indexOf("function translateValue", start);
  assert.ok(start >= 0 && end > start);
  const block = i18n.slice(start, end);
  for (const locale of ["en","zh","ja","ko","th","es","fr"]) {
    const localeStart = block.indexOf(locale + ":{");
    assert.ok(localeStart >= 0, "Missing image chat translations for " + locale);
    const localeEnd = block.indexOf("\n},", localeStart);
    const localeBlock = block.slice(localeStart, localeEnd < 0 ? undefined : localeEnd);
    for (const phrase of ["＋ Thêm ảnh","Phân tích ảnh: chọn GPT-6.1 Terra hoặc GPT-6.3 Astra · tối đa 4 MB.","Ảnh quá lớn. Hãy chọn ảnh tối đa 4 MB."]) {
      assert.ok(localeBlock.includes(JSON.stringify(phrase)), "Missing " + phrase + " in " + locale);
    }
  }
});

test("voice controls are translated for every supported non-Vietnamese locale", () => {
  const start = i18n.indexOf("const VOICE_UI_TRANSLATIONS=");
  const end = i18n.indexOf("function translateValue", start);
  assert.ok(start >= 0 && end > start);
  const block = i18n.slice(start, end);
  for (const locale of ["en","zh","ja","ko","th","es","fr"]) {
    const localeStart = block.indexOf(locale + ":{");
    assert.ok(localeStart >= 0, "Missing voice translations for " + locale);
    const localeEnd = block.indexOf("\n},", localeStart);
    const localeBlock = block.slice(localeStart, localeEnd < 0 ? undefined : localeEnd);
    assert.ok(localeBlock.includes(JSON.stringify("🎙️ Nhập bằng giọng nói")));
    assert.ok(localeBlock.includes(JSON.stringify("🔊 Đọc câu trả lời")));
  }
});
test("image privacy notice is translated in all supported languages", () => {
  const start = i18n.indexOf("const IMAGE_CHAT_RESET_TRANSLATIONS=");
  const end = i18n.indexOf("function translateValue", start);
  assert.ok(start >= 0 && end > start);
  const block = i18n.slice(start, end);
  for (const locale of ["en","zh","ja","ko","th","es","fr"]) {
    const localeStart = block.indexOf(locale + ":{");
    assert.ok(localeStart >= 0, "Missing image privacy translation for " + locale);
    const localeEnd = block.indexOf("\n},", localeStart);
    const localeBlock = block.slice(localeStart, localeEnd < 0 ? undefined : localeEnd);
    assert.ok(localeBlock.includes(JSON.stringify("Ảnh chỉ được gửi tới nhà cung cấp AI khi bạn bấm Gửi. Chọn GPT-6.1 Terra hoặc GPT-6.3 Astra · tối đa 4 MB.")));
  }
});

test("Non-Textual AI card accurately distinguishes shipped voice and vision from roadmap features", () => {
  const start = html.indexOf("Non-Textual AI · Giọng nói & Thị giác");
  assert.ok(start >= 0);
  const card = html.slice(start - 180, start + 650);
  assert.match(card, /advanced-status beta/);
  assert.match(card, /đã hỗ trợ nhập giọng nói/i);
  assert.match(card, /GPT-6\.1 Terra hoặc GPT-6\.3 Astra/);
  assert.match(card, /Tạo video và xử lý âm thanh nâng cao vẫn đang phát triển/);
  const translationsStart = i18n.indexOf("const NON_TEXTUAL_BETA_TRANSLATIONS=");
  const translationsEnd = i18n.indexOf("function translateValue", translationsStart);
  assert.ok(translationsStart >= 0 && translationsEnd > translationsStart);
  const block = i18n.slice(translationsStart, translationsEnd);
  for (const locale of ["en","zh","ja","ko","th","es","fr"]) assert.ok(block.includes(locale + ":{"));
});

test("browser voice processing privacy is disclosed and translated in all locales", () => {
  const notice = "Nhận diện giọng nói dùng dịch vụ của trình duyệt; âm thanh không gửi tới máy chủ LumiGo.";
  assert.ok(html.includes(notice));
  const start = i18n.indexOf("const VOICE_PRIVACY_TRANSLATIONS=");
  const end = i18n.indexOf("function translateValue", start);
  assert.ok(start >= 0 && end > start);
  const block = i18n.slice(start, end);
  for (const locale of ["en","zh","ja","ko","th","es","fr"]) {
    const localeStart = block.indexOf(locale + ":{");
    assert.ok(localeStart >= 0, "Missing voice privacy translation for " + locale);
    const localeEnd = block.indexOf("\n},", localeStart);
    assert.ok(block.slice(localeStart, localeEnd < 0 ? undefined : localeEnd).includes(JSON.stringify(notice)));
  }
});

test("passkey sign-in and iCloud Keychain registration are wired through Supabase Auth", () => {
  assert.match(html, /id="passkey-auth-button"/);
  assert.match(html, /id="register-passkey-button"/);
  assert.match(html, /supabase-js@2\.120\.0/);
  assert.doesNotMatch(app, /experimental:\{passkey:true\}/);
  assert.match(app, /auth\.signInWithPasskey\(\)/);
  assert.match(app, /auth\.registerPasskey\(\)/);
  assert.match(app, /window\.isSecureContext&&window\.PublicKeyCredential/);
  assert.match(app, /registerPasskeyButton\.hidden=!signedIn\|\|recovery/);
});
test("passkey configuration is guarded by a Supabase management token and uses the exact GitHub Pages RP", () => {
  assert.match(passkeyWorkflow, /secrets\.SUPABASE_ACCESS_TOKEN/);
  assert.match(passkeyWorkflow, /passkey_enabled/);
  assert.match(passkeyWorkflow, /webauthn_rp_id/);
  assert.match(passkeyWorkflow, /okdducs-blip\.github\.io/);
  assert.match(passkeyWorkflow, /https:\/\/okdducs-blip\.github\.io/);
});
test("passkey UI and status messages are translated in every supported non-Vietnamese locale", () => {
  const start=i18n.indexOf("const PASSKEY_TRANSLATIONS=");
  const end=i18n.indexOf("function translateValue",start);
  assert.ok(start>=0&&end>start);
  const block=i18n.slice(start,end);
  const locales=["en","zh","ja","ko","th","es","fr"];
  for(let index=0;index<locales.length;index++){
    const locale=locales[index],localeStart=block.indexOf(locale+":{");
    assert.ok(localeStart>=0,"Missing passkey translations for "+locale);
    const next=index+1<locales.length?block.indexOf(locales[index+1]+":{",localeStart+locale.length+2):-1;
    const localeBlock=block.slice(localeStart,next<0?undefined:next);
    for(const phrase of ["Passkey · iCloud Keychain · Sắp hỗ trợ","Tạo Passkey trên thiết bị này","Đang tạo Passkey...","Passkey chưa được bật trong cấu hình Supabase."])assert.ok(localeBlock.includes(JSON.stringify(phrase)),"Missing "+phrase+" in "+locale);
  }
});

test("Passkey actions remain disabled until Supabase WebAuthn configuration is verified", () => {
  assert.match(app, /const PASSKEY_ENABLED=false/);
  assert.match(app, /passkeyAuthButton\.disabled=busy\|\|!passkeySupported\|\|!PASSKEY_ENABLED/);
  assert.match(app, /registerPasskeyButton\.disabled=busy\|\|!passkeySupported\|\|!PASSKEY_ENABLED/);
  assert.match(html, /Passkey · iCloud Keychain · Sắp hỗ trợ/);
});

test("Agent Team uses the captured account session and ignores stale results after an account switch", () => {
  assert.match(app, /const requestSession=session,requestEpoch=sessionEpoch/);
  assert.match(app, /sendChatRequest\(\{mode:"agent_team",message:task[\s\S]*?\},requestSession\)/);
  assert.match(app, /if\(requestEpoch!==sessionEpoch\|\|requestSession\.user\?\.id!==session\?\.user\?\.id\)return/);
  assert.match(app, /if\(!requestSession\?\.access_token\)\{agentResult\.hidden=false/);
});

test("chat requests bind to the initiating account and ignore stale responses after account switches", () => {
  assert.match(app, /sessionEpoch=0/);
  assert.match(app, /sessionEpoch\+\+/);
  assert.match(app, /sendChatRequest\(payload,authSession=session\)/);
  assert.match(app, /Authorization":"Bearer "\+authSession\.access_token/);
  assert.match(app, /requestEpoch!==sessionEpoch\|\|requestSession\.user\?\.id!==session\?\.user\?\.id/);
});
test("image requests are rejected in the UI before submission when a non-vision model is selected", () => {
  assert.match(app, /file&&!\["gpt-6\.1-terra","gpt-6\.3-astra"\]\.includes\(modelSelect\.value\)/);
  assert.match(app, /Phân tích ảnh cần chọn GPT-6\.1 Terra hoặc GPT-6\.3 Astra\./);
  assert.match(worker, /Image analysis requires GPT-6\.1 Terra or GPT-6\.3 Astra/);
});
test("homepage exposes canonical, crawler and social preview metadata", () => {
  assert.match(html, /<title>LumiGo AI — Ý tưởng bắt đầu chuyển động<\/title>/);
  assert.match(html, /name="description"/);
  assert.match(html, /name="robots" content="index,follow/);
  assert.match(html, /rel="canonical" href="https:\/\/okdducs-blip\.github\.io\/lumigo-ai\//);
  assert.match(html, /property="og:title"/);
  assert.match(html, /name="twitter:card"/);
});

test("daily quota display is refreshed from the signed-in user's RLS-protected usage row", () => {
  assert.match(app, /async function refreshQuotaForSession\(snapshot=session\)/);
  assert.match(app, /from\("daily_usage"\)\.select\("used"\)/);
  assert.match(app, /eq\("user_id",userId\)\.eq\("usage_date",usageDate\)/);
  assert.match(app, /maybeSingle\(\)/);
  assert.match(app, /epoch!==sessionEpoch\|\|session\?\.user\?\.id!==userId/);
  assert.match(app, /refreshQuotaForSession\(result\.data\.session\)/);
  assert.match(app, /if\(s\)refreshQuotaForSession\(s\)/);
});

test("image model preflight warning is localized in every supported language", () => {
  const start=i18n.indexOf("const IMAGE_MODEL_GUARD_TRANSLATIONS=");
  const end=i18n.indexOf("function translateValue",start);
  assert.ok(start>=0&&end>start);
  const block=i18n.slice(start,end);
  const phrase="Phân tích ảnh cần chọn GPT-6.1 Terra hoặc GPT-6.3 Astra.";
  for(const locale of ["en","zh","ja","ko","th","es","fr"]){
    const localeStart=block.indexOf(locale+":{" + JSON.stringify(phrase) + ":");
    assert.ok(localeStart>=0,"Missing image model warning translation for "+locale);
  }
});

test("network failures produce actionable localized feedback instead of raw browser errors", () => {
  assert.match(app, /error instanceof TypeError\)throw new Error\("Không thể kết nối máy chủ LumiGo\. Kiểm tra mạng rồi thử lại\."/);
  const start=i18n.indexOf("const NETWORK_ERROR_TRANSLATIONS=");
  const end=i18n.indexOf("function translateValue",start);
  assert.ok(start>=0&&end>start);
  const block=i18n.slice(start,end);
  const phrase="Không thể kết nối máy chủ LumiGo. Kiểm tra mạng rồi thử lại.";
  for(const locale of ["en","zh","ja","ko","th","es","fr"]){
    const localeStart=block.indexOf(locale+":{" + JSON.stringify(phrase) + ":");
    assert.ok(localeStart>=0,"Missing network error translation for "+locale);
  }
});

test("session changes invalidate pending chat and Agent cleanup", () => {
  assert.match(app, /sessionEpoch\+\+;busy=false;turnstileToken=""/);
  assert.match(app, /const requestSession=session,requestEpoch=sessionEpoch/);
  assert.equal((app.match(/finally\{if\(requestEpoch===sessionEpoch&&requestSession\.user\?\.id===session\?\.user\?\.id\)/g)||[]).length, 2);
});
test("Worker distinguishes opaque Supabase secret keys from legacy JWT service-role keys", () => {
  assert.match(worker, /function serviceRoleHeaders\(key\)/);
  assert.match(worker, /if\(!key\.startsWith\("sb_secret_"\)\)headers\.Authorization=/);
  assert.match(worker, /headers:serviceRoleHeaders\(supabaseSecretKey\)/);
  assert.match(worker, /headers:serviceRoleHeaders\(env\.SUPABASE_SECRET_KEY\|\|env\.SUPABASE_SERVICE_ROLE_KEY\)/);
});
test("homepage has canonical, indexability, structured and social metadata", () => {
  assert.match(html, /<link rel="canonical" href="https:\/\/okdducs-blip\.github\.io\/lumigo-ai\/">/);
  assert.match(html, /<meta name="robots" content="index,follow(?:,max-image-preview:large)?">/);
  for (const key of ["og:type","og:site_name","og:title","og:description","og:url"]) assert.ok(html.includes('property="' + key + '"'), "Missing " + key);
  assert.match(html, /<meta name="twitter:card" content="summary">/);
  assert.match(html, /type="application\/ld\+json"/);
});
test("SEO descriptions and social titles update for every supported language", () => {
  assert.match(i18n, /const descriptions=\{/);
  assert.match(i18n, /meta\[name="description"\]/);
  assert.match(i18n, /meta\[property="og:description"\]/);
  assert.match(i18n, /meta\[name="twitter:description"\]/);
});
test("user-controlled chat and local scanner output are rendered as text, not HTML", async () => {
  assert.match(app, /bubble\.textContent=text/);
  assert.doesNotMatch(app, /bubble\.innerHTML\s*=/);
  const tools = await readFile(new URL("../advanced-tools.mjs", import.meta.url), "utf8");
  assert.match(tools, /el\.textContent=text/);
  assert.doesNotMatch(tools, /results?\.innerHTML\s*=/);
});
test("mobile header has a compact grid and respects reduced-motion settings", async () => {
  const css = await readFile(new URL("../styles.css", import.meta.url), "utf8");
  assert.match(css, /@media\s*\(max-width:\s*760px\)[\s\S]*?\.site-header\s*\{[^}]*display:grid/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
});

test("hero robot artwork and motion overlays are cached and respect reduced-motion", async () => {
  assert.match(html, /assets\/lumigo-robot-hero\.webp/);
  assert.match(html, /lg-mascot-eye-blink/);
  assert.match(html, /lg-mascot-globe-orbit/);
  assert.match(sw, /assets\/lumigo-robot-hero\.webp/);
  assert.match((await readFile(new URL("../styles.css", import.meta.url), "utf8")), /prefers-reduced-motion:reduce\)\{\.lg-mascot-eye-blink/);
});
