/** Smart Accounting 101 */
const NovaApp=(()=>{
  const NOVA_PACKAGE_VERSION='5.4.2.10';
  const root=document.getElementById('app');
  const state={pageRequest:0,user:null,data:null,periodSummary:null,visibilityMode:'self',reportStart:'',reportEnd:'',reportEmployee:'',developerMode:false,developerToken:'',developerMustChange:false,developerState:null,branding:{name:'finance.smartacc101@gmail.com',logo:''},tab:'home',busy:false,message:'',generated:null,scanning:false,faceStatus:'',scanSequence:0,enrolling:false,enrollStatus:'',enrollTarget:'',enrollSequence:0,loginOpen:false,outboxIntent:null,kioskScanning:false,kioskPhase:'idle',kioskFallbackOpen:false,kioskFallbackDraft:{userId:'',claimedAt:'',reason:''},kioskStatus:'',kioskResult:null,kioskPending:null,scanPending:null,scanPhase:'idle',scanFallbackOpen:false,scanFallbackDraft:{userId:'',claimedAt:'',reason:''},kioskSleeping:false,kioskSequence:0,lastActivity:Date.now(),calendarMonth:'',editingId:'',editingLeaveId:'',editingDayOff:'',editingLeaveType:'',editingEmployee:'',kioskFrame:'',enrollFrame:'',scanFrame:'',soundReady:false,scanConfig:{requireLocation:true,delaySeconds:5},scanConfigAt:0,verifiedLocation:null,verifiedLocationAt:0};
  let continuousRoster=null, cameraTracker=null;
  const lang=typeof NovaLang==='undefined'?null:NovaLang;
  const languageControl=()=>lang?.select()||'';
  const tr=text=>lang?.t(text)||text;
  const rangeField=(...args)=>typeof NovaRelease==='undefined'?'':NovaRelease.range(...args);
  function stopTracker(){cameraTracker?.dispose();cameraTracker=null;}
  let trackEnabled=localStorage.getItem('nova_face_tracking')==='on';
  function trackingLocked(){
    return state.busy||state.kioskPending||state.scanPending||state.outboxIntent||
      state.kioskPhase==='identifying'||state.scanPhase==='identifying';
  }
  function trackingButton(){
    return `<button type="button" class="outline" data-action="toggle-tracking" aria-pressed="${trackEnabled}" ${trackingLocked()?'disabled':''}>แท็กใบหน้าบนเครื่องนี้ · ${trackEnabled?'เปิด':'ปิด'}</button>`;
  }
  function tracking(video,location,status,kiosk){
    if(!trackEnabled||typeof NovaRelease==='undefined'||!video?.parentElement)return null;
    const track=NovaRelease.faceTracker({
      video,status,seconds:Math.max(1,Math.min(15,Number(state.scanConfig.confirmSeconds)||3)),
      identify:descriptor=>kiosk&&continuousRoster?continuousMatch(descriptor):NovaApi.call(kiosk?'publicIdentify':'identifyFace',{descriptor,location,tracked:true}),
      cancel:match=>{if(match.pendingToken)NovaApi.call(kiosk?'publicCancel':'cancelFace',{pendingToken:match.pendingToken}).catch(()=>{});}
    });
    cameraTracker=track;
    return track;
  }
  async function resetScanIntent(){
    if(state.busy)return;
    setBusy(true);
    try{
      const result=await NovaApi.discardIntent();
      Object.assign(state,{outboxIntent:null,kioskPending:null,scanPending:null,kioskPhase:'idle',scanPhase:'idle',kioskFrame:'',scanFrame:''});
      notify(result.recorded?'รายการเดิมบันทึกแล้ว กรุณาตรวจสอบประวัติ':'รีเซ็ตสถานะการสแกนแล้ว');
      if(!result.recorded){
        if(state.user&&state.tab==='scan')root.querySelector('[data-action=scan-start]')?.click();
        else if(!state.user&&!state.loginOpen)void startKiosk();
      }
    }catch(error){notify(error.message);}
    finally{setBusy(false);}
  }
  const resetButton=()=>state.outboxIntent?`<button class="outline" type="button" data-action="reset-scan-intent">รีเซ็ตสถานะการสแกน</button>`:'';
  async function expireSession(){
    stopScan();stopEnrollment();NovaApi.clearToken();resetPrivateViews();
    Object.assign(state,{user:null,data:null,generated:null,loginOpen:true,expiresAt:0});
    notify('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');
  }

  function continuousNow(){return continuousRoster.serverNow+(performance.now()-continuousRoster.receivedAt);}
  function continuousPanel(){
    let rows;try{rows=NovaContinuous.read();}catch(error){return `<section class="card"><b>${esc(error.message)}</b></section>`;}
    const waiting=rows.filter(r=>r.status!=='saved');
    return `<section class="card continuous-panel"><b>${continuousRoster?'สแกนต่อเนื่อง · เทียบใบหน้าในเครื่อง':'คิวบันทึกลงเวลา'}</b><p>รอส่ง ${waiting.length} รายการ · บันทึกสำเร็จ ${rows.length-waiting.length} รายการล่าสุด</p><div data-continuous-rows>${rows.filter(r=>r.status!=='saved').concat(rows.filter(r=>r.status==='saved').slice(-8)).reverse().map(r=>`<p><b>${esc(r.nickname||r.name||r.employeeId)}</b> · ${r.clockAction==='clockIn'?'เข้างาน':'ออกงาน'} · ${esc(new Intl.DateTimeFormat('th-TH',{timeZone:'Asia/Bangkok',hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(new Date(r.confirmedAt)))} · <strong>${r.status==='saved'?(r.result?.cancelled?'ยกเลิกโดย Admin':'บันทึกสำเร็จ'):'รอส่ง'}</strong>${admin()&&r.status!=='saved'?`<button class="outline small" data-action="continuous-resolve" data-id="${esc(r.idempotencyKey)}">ตรวจสอบ / ยกเลิกรายการนี้</button>`:''}${r.lastError&&r.status!=='saved'?`<small> · ${esc(r.lastError)}</small>`:''}</p>`).join('')}</div>${waiting.length?'<button class="outline" data-action="continuous-retry">ส่งคิวอีกครั้ง</button>':''}${continuousRoster?'<p class="hint">ข้อมูลใบหน้าอยู่เฉพาะหน้าเว็บนี้ · ปิดหรือรีเฟรชแล้ว Admin ต้องเปิดโหมดใหม่</p>':''}</section>`;
  }
  function continuousMatch(descriptor){
    if(continuousRoster.apiUrl!==NovaApi.url())throw new Error('เปลี่ยนการเชื่อมต่อแล้ว กรุณาให้ Admin เปิดโหมดใหม่');
    if(continuousNow()>=continuousRoster.expiresAt)throw new Error('โหมดสแกนต่อเนื่องหมดอายุ กรุณาให้ Admin เปิดใหม่');
    const ranked=continuousRoster.users.map(person=>({person,distance:Math.sqrt(person.vector.reduce((sum,x,i)=>sum+(x-descriptor[i])**2,0))})).sort((a,b)=>a.distance-b.distance);
    const first=ranked[0];
    if(!first||first.distance>continuousRoster.limit||ranked[1]&&ranked[1].distance-first.distance<0.08)throw new Error('ไม่พบใบหน้าหรือใบหน้าใกล้เคียงกัน กรุณาลองใหม่หรือติดต่อ Admin');
    if(NovaContinuous.pending().some(r=>r.employeeId===first.person.id))throw new Error('พนักงานคนนี้มีรายการรอส่งอยู่แล้ว กรุณารอผลรายการเดิม');
    if(continuousRoster.lastConfirmed?.[first.person.id]&&continuousNow()-continuousRoster.lastConfirmed[first.person.id]<60000)throw new Error('พนักงานคนนี้เพิ่งยืนยันลงเวลา กรุณารอ 1 นาทีก่อนลงเวลาอีกครั้ง');
    return {local:true,employeeId:first.person.id,name:first.person.name,nickname:first.person.nickname,distance:first.distance,ticket:first.person.ticket,openId:first.person.openId,clockAction:first.person.openId?'clockOut':'clockIn',location:state.verifiedLocation};
  }
  async function confirmContinuous(pending){
    if(state.busy)return;
    setBusy(true);
    try{
      const person=continuousRoster?.users.find(p=>p.id===pending.employeeId);
      if(!person||continuousNow()>=continuousRoster.expiresAt)throw new Error('โหมดสแกนหมดอายุ กรุณาให้ Admin เปิดใหม่');
      const location=await currentLocation();
      const confirmedAt=new Date(continuousNow()).toISOString(),idempotencyKey=crypto.randomUUID();
      await NovaContinuous.enqueue({employeeId:pending.employeeId,name:pending.name,nickname:pending.nickname,ticket:pending.ticket,distance:pending.distance,clockAction:pending.clockAction,openId:pending.openId,location,confirmedAt,idempotencyKey});
      person.openId=pending.clockAction==='clockIn'?idempotencyKey:'';
      (continuousRoster.lastConfirmed??={})[pending.employeeId]=continuousNow();
      state.kioskPending=null;state.kioskPhase='idle';state.kioskStatus='เข้าคิวรอส่งแล้ว · คนถัดไปสแกนได้';state.lastActivity=Date.now();state.kioskFrame='';render();beep();
      setTimeout(()=>startKiosk(),100);
    }catch(error){state.kioskStatus=error.message;render();}finally{setBusy(false);}
  }
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const clock=value=>{const text=String(value||'');const match=text.match(/(?:^|T)([01]\d|2[0-3]):([0-5]\d)/);return match?match[1]+':'+match[2]:text;};
  const date=value=>{const s=String(value||'').slice(0,10);return /^\d{4}-\d{2}-\d{2}$/.test(s)?`${s.slice(8,10)}/${s.slice(5,7)}/${s.slice(0,4)}`:'—';};
  const dateTime=value=>{const text=String(value||'');if(!/^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(text))return text||'—';const instant=new Date(text);if(!Number.isFinite(instant.getTime()))return text;const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Bangkok',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(instant).filter(part=>part.type!=='literal').map(part=>[part.type,part.value]));return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}:${parts.second}`;};
  const today=()=>{const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).filter(p=>p.type!=='literal').map(p=>[p.type,p.value]));return `${parts.year}-${parts.month}-${parts.day}`;};
  const bangkokTime=()=>new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Bangkok',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date());
  const admin=()=>['owner','manager'].includes(state.user?.role);
  const roleName=role=>({owner:'เจ้าของธุรกิจ / Admin',manager:'หัวหน้าแผนก / Admin',employee:'พนักงาน'})[role]||role;
  const badge=status=>`<span class="badge ${status==='อนุมัติ'?'ok':status==='ไม่อนุมัติ'?'bad':'wait'}">${esc(status||'—')}</span>`;
  const brandName=()=>esc(state.branding.name||'finance.smartacc101@gmail.com');
  const updateTitle=()=>{document.title=(state.branding.name||'finance.smartacc101@gmail.com')+' · '+tr('ระบบลงเวลาและวันลา');};
  const developerFooter=()=>`<footer class="developer-footer" aria-label="ข้อมูลผู้พัฒนา"><div class="developer-footer__inner"><div class="developer-footer__item"><span>ผู้พัฒนา :</span><strong>Smart Accounting 101</strong></div><div class="developer-footer__item"><span>เวอร์ชันที่ใช้งาน :</span><strong>${NOVA_PACKAGE_VERSION}</strong></div><div class="developer-footer__contact"><span class="developer-footer__heading">ช่องทางการติดต่อ :</span><a href="tel:0624627789"><span>เบอร์โทร :</span><strong>0624627789</strong></a><div><span>เพจ Facebook :</span><strong>Smart Accounting 101</strong></div></div></div></footer>`;
  const themeToggleButton=()=>`<button class="outline small theme-toggle" type="button" data-action="toggle-theme" aria-pressed="${state.theme==='dark'}" aria-label="${state.theme==='dark'?'สลับเป็นโหมดสว่าง':'สลับเป็นโหมดมืด'}">${state.theme==='dark'?'☀ โหมดสว่าง':'☾ โหมดมืด'}</button>`;
  const brandLogo=()=>state.branding.logo?`<img class="logo-image" src="${esc(state.branding.logo)}" alt="โลโก้บริษัท">`:'<div class="logo">N</div>';
  const field=(label,value)=>`<div class="info"><small>${label}</small><b>${esc(value||'—')}</b></div>`;
  function notify(message){state.message=message;if(state.kioskScanning||state.scanning||state.enrolling){const toast=root.querySelector('.toast');if(toast)toast.textContent=tr(message);}else render();setTimeout(()=>{if(state.message===message){state.message='';root.querySelector('.toast')?.remove?.();}},6000);}
  function setBusy(value){state.busy=value;root.classList.toggle('busy',value);}
  function applyTheme(persist=false){try{document.body?.setAttribute('data-theme',state.theme);if(persist)localStorage.setItem('nova_hr_theme',state.theme);}catch{}}
  function initTheme(){try{const saved=localStorage.getItem('nova_hr_theme');state.theme=saved==='dark'||saved==='light'?saved:(window.matchMedia?.('(prefers-color-scheme: dark)').matches?'dark':'light');}catch{state.theme='light';}applyTheme();}
  function stopScan(){state.scanSequence++;stopTracker();NovaFace.stop();state.scanning=false;if(state.scanPhase==='scanning'||state.scanPhase==='identifying')state.scanPhase='idle';}
  const savedOutbox=()=>state.outboxIntent||NovaApi.outbox?.()||null;
  const writeUnresolved=()=>!!savedOutbox()||state.kioskPhase==='confirming'||state.scanPhase==='confirming';
  function restoreOutbox(){
    const intent=NovaApi.outbox?.()||null;
    state.outboxIntent=intent;
    if(!intent)return;
    if(intent.action==='publicConfirm'){
      state.kioskPending=intent;state.kioskPhase='retry';
      state.kioskStatus='รายการเดิมยังไม่ได้รับการยืนยัน · ส่งซ้ำรายการเดิม';
    }else if(state.user?.id===intent.employeeId){
      state.scanPending=intent;state.scanPhase='retry';
      state.faceStatus='รายการเดิมยังไม่ได้รับการยืนยัน · ส่งซ้ำรายการเดิม';
      state.tab='scan';
    }else{
      state.kioskPending=null;state.scanPending=null;
      state.kioskStatus='มีรายการลงเวลาที่ยังไม่ได้รับการยืนยัน';
    }
  }
  function stopEnrollment(){state.enrollSequence++;stopTracker();NovaFace.stop();state.enrolling=false;}
  function stopKiosk(){state.kioskSequence++;stopTracker();NovaFace.stop();state.kioskScanning=false;if(state.kioskPhase==='scanning'||state.kioskPhase==='identifying')state.kioskPhase='idle';}
  // Keep GPS readings only in this page session; refresh after ten minutes.
  const LOCATION_CACHE_MS=10*60*1000;
  let locationCache=null,locationCacheAt=0,locationRequest=null;
  function currentLocation(){
    if(locationCache&&Date.now()-locationCacheAt<LOCATION_CACHE_MS)return Promise.resolve({...locationCache});
    if(locationRequest)return locationRequest;
    locationRequest=new Promise((resolve,reject)=>{
      if(!navigator.geolocation){reject(new Error('เครื่องนี้ไม่รองรับตำแหน่ง กรุณาเปิด GPS และใช้ HTTPS'));return;}
      navigator.geolocation.getCurrentPosition(position=>{
        locationCache={latitude:position.coords.latitude,longitude:position.coords.longitude,accuracy:position.coords.accuracy};
        locationCacheAt=Date.now();resolve({...locationCache});
      },error=>reject(new Error(error.code===1?'กรุณาอนุญาตให้เว็บไซต์ใช้ตำแหน่งเพื่อสแกนลงเวลา':'หาตำแหน่งไม่ได้ กรุณาเปิด GPS แล้วลองใหม่')),{enableHighAccuracy:true,timeout:10000,maximumAge:0});
    }).finally(()=>{locationRequest=null;});
    return locationRequest;
  }
  let scanConfigRequest;
  async function loadScanConfig(){
    if(state.scanConfigAt&&Date.now()-state.scanConfigAt<=60000)return state.scanConfig;
    if(!scanConfigRequest)scanConfigRequest=NovaApi.call('scanConfig').then(config=>{
      if(lang&&![NOVA_PACKAGE_VERSION,'5.4.2.7'].includes(config.release))throw new Error('กรุณาอัปเดต Apps Script เป็นรุ่น 5.4.2.7 ก่อนสแกน');
      state.scanConfig=config;state.scanConfigAt=Date.now();return config;
    }).finally(()=>{scanConfigRequest=null;});
    return scanConfigRequest;
  }
  async function verifiedLocation(reuse=false){
    const config=await loadScanConfig();
    if(reuse&&Date.now()-state.verifiedLocationAt<LOCATION_CACHE_MS&&(!config.requireLocation||
       (locationCache&&state.verifiedLocation===locationCache&&Date.now()-locationCacheAt<LOCATION_CACHE_MS)))return state.verifiedLocation;
    const location=config.requireLocation?await currentLocation():null;
    await NovaApi.call('checkLocation',{location});
    state.verifiedLocation=location;state.verifiedLocationAt=Date.now();return location;
  }
  function beep(){try{const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;const ctx=new Audio(),osc=ctx.createOscillator(),gain=ctx.createGain();osc.type='sine';osc.frequency.value=880;gain.gain.setValueAtTime(0.08,ctx.currentTime);gain.gain.exponentialRampToValueAtTime(0.001,ctx.currentTime+0.15);osc.connect(gain).connect(ctx.destination);osc.start();osc.stop(ctx.currentTime+0.15);osc.onended=()=>ctx.close();}catch{}}
  function say(text){try{const synth=window.speechSynthesis,Utterance=window.SpeechSynthesisUtterance;if(!synth||!Utterance)return false;const speech=new Utterance(text);speech.lang='th-TH';speech.pitch=0.85;speech.rate=0.88;speech.volume=1;const voices=synth.getVoices(),thai=voices.filter(v=>v.lang?.toLowerCase().startsWith('th'));speech.voice=thai.find(v=>/(^|[^a-z])male([^a-z]|$)|ชาย|ผู้ชาย/i.test(v.name)&&!/female|หญิง/i.test(v.name))||thai[0]||null;synth.cancel();synth.resume();synth.speak(speech);return true;}catch{return false;}}
  function sayScanResult(result){const nickname=String(result.nickname||'').match(/[ก-๙]+(?:\s+[ก-๙]+)*/),fullName=String(result.name||'').match(/[ก-๙]+(?:\s+[ก-๙]+)*/),name=nickname?.[0]||fullName?.[0]||'',prefix=name?`คุณ${name} `:'',message=result.action==='clockOut'?`${prefix}ออกงาน บ๊ายบาย`:(result.reentry||result.time<'09:00')?`${prefix}ยินดีต้อนรับ`:`${prefix}เข้างานสายนะครับ`;return say(message);}
  function soundUnlock(){state.soundReady=say('พร้อมสแกนครับ');beep();if(!state.kioskScanning&&!state.scanning&&!state.enrolling)render();}
  function fillRememberedLogin(){
    const input=root.querySelector('[data-form=login] [name=userId]');
    if(input)input.value=localStorage.getItem('nova_hr_remember_id')||'';
  }
  function kioskView(){return `<div class="kiosk"><header class="kiosk-head"><div class="brand">${brandLogo()}<div><strong>${brandName()}</strong><small>สแกนใบหน้าเข้า–ออกงาน</small></div></div><div class="row-actions">${languageControl()}${themeToggleButton()}<button class="outline small" data-action="open-login">เข้าสู่ระบบ</button></div></header>${state.kioskSleeping?`<button class="sleep-screen" data-action="wake-kiosk" aria-label="แตะเพื่อกลับไปสแกนใบหน้า"><span class="sleep-watch"><span class="sleep-hour" id="sleepHour">${esc(bangkokTime().split(':')[0])}</span><span class="sleep-minute" id="sleepMinute">${esc(bangkokTime().split(':')[1])}</span><span class="sleep-date" id="sleepDate">${esc(date(today()))}</span></span><span class="sleep-hint">แตะหน้าจอเพื่อสแกนใบหน้า</span></button>`:`<main class="kiosk-main">${continuousPanel()}<p class="eyebrow">FACE ATTENDANCE · ${date(today())}</p><h1>สแกนหน้าเพื่อบันทึกเวลา</h1><div class="kiosk-clock" aria-label="วันและเวลาปัจจุบัน"><strong id="liveClock">${esc(bangkokTime())}</strong><small id="liveDate">${esc(date(today()))}</small></div>${trackingButton()}<div class="camera-frame ${state.kioskFrame}"><video id="kioskVideo" autoplay muted playsinline aria-label="กล้องสแกนใบหน้าเข้าออกงาน"></video>${state.kioskScanning||state.kioskPhase==='identifying'?'':'<div class="camera-idle">◎<small>กดเริ่มสแกน หรือรอกล้องเปิด</small></div>'}</div><p class="scan-status" id="kioskStatus">${esc(state.kioskStatus||'กำลังเตรียมกล้อง…')}</p>${state.outboxIntent?.action==='confirmFace'&&!state.user?`<div class="face-confirm recovery-prompt"><b>ยังมีรายการลงเวลาที่ยังไม่ได้รับการยืนยัน</b><p>${esc(state.outboxIntent.name||state.outboxIntent.employeeId)} · เข้าสู่ระบบบัญชีเดิมเพื่อส่งรายการเดิมซ้ำ</p><button class="primary" data-action="open-login">เข้าสู่ระบบเพื่อส่งรายการเดิม</button>${resetButton()}</div>`:''}${state.kioskPending?`<div class="face-confirm"><b>${state.kioskPhase==='retry'?'รายการเดิมของ ':'พบใบหน้า: '}${esc(state.kioskPending.nickname||state.kioskPending.name||state.kioskPending.employeeId)}</b><p>ใช่คุณหรือไม่? ระบบจะบันทึกเวลาเมื่อกดยืนยันเท่านั้น</p><div class="actions"><button class="primary" data-action="kiosk-confirm">${state.kioskPhase==='confirming'?'กำลังบันทึก…':state.kioskPhase==='retry'?'ส่งซ้ำเพื่อบันทึกเวลา':'ใช่ ฉันเอง'}</button>${state.kioskPhase==='retry'?resetButton():state.kioskPhase==='confirming'?'':`<button class="outline" data-action="kiosk-cancel">ไม่ใช่ · สแกนใหม่</button>`}</div></div>`:''}${state.kioskResult?`<div class="kiosk-result"><b>${esc(state.kioskResult.nickname||state.kioskResult.name)}</b><span>${state.kioskResult.action==='clockIn'?'เข้างาน':'ออกงาน'} · ${esc(state.kioskResult.time)}</span></div>`:''}${state.kioskPending||state.kioskPhase==='identifying'||state.outboxIntent?'':`<button class="primary" data-action="kiosk-scan" ${state.kioskScanning?'disabled':''}>${state.kioskScanning?'กำลังสแกน…':'เริ่มสแกนใบหน้า'}</button>`}<button class="outline sound-toggle" data-action="sound-unlock">🔊 ${state.soundReady?'ทดสอบเสียงอีกครั้ง':'เปิดเสียงบนเครื่องนี้'}</button><p class="hint">วางใบหน้า 1 คนกลางภาพ แล้วตรวจสอบชื่อเล่นก่อนระบบบันทึกเวลา</p>${state.outboxIntent?'':`<details class="form" data-kiosk-fallback ${state.kioskFallbackOpen?'open':''}><summary>สแกนใบหน้าไม่สำเร็จ? ยื่นคำขอลงเวลา</summary><form class="form" data-form="public-attendance-exception"><label>รหัสพนักงาน:<input name="userId" autocomplete="username" value="${esc(state.kioskFallbackDraft.userId)}" required></label><label>เวลาที่อ้างอิง:<input name="claimedAt" type="datetime-local" value="${esc(state.kioskFallbackDraft.claimedAt)}" required></label><label>หมายเหตุ:<input name="reason" minlength="3" maxlength="500" value="${esc(state.kioskFallbackDraft.reason)}" required></label><button class="outline" type="submit">ส่งคำขอให้หัวหน้าพิจารณา</button></form><small>ต้องส่งจากพื้นที่ทำงานเท่านั้น และรอหัวหน้างานอนุมัติก่อนบันทึกเวลา</small></details>`}${state.outboxIntent&&state.outboxIntent.action==='publicConfirm'?`<p class="hint">ส่งรายการเดิมให้สำเร็จก่อนเริ่มสแกนรายการใหม่</p>`:''}</main>`}${state.loginOpen?`<div class="login-overlay"><button class="login-back" data-action="close-login">← กลับหน้าสแกน</button>${loginView()}</div>`:''}</div>`;}
  async function startKiosk(){
    if(state.developerMode||state.kioskScanning||state.kioskPending||state.kioskFallbackOpen||state.loginOpen||state.kioskSleeping||state.user||writeUnresolved()||['identifying','confirming','retry'].includes(state.kioskPhase))return;
    stopKiosk();state.kioskScanning=true;state.kioskPhase='scanning';state.kioskFrame='';state.kioskStatus='กำลังเปิดกล้อง…';state.kioskResult=null;state.lastActivity=Date.now();const sequence=state.kioskSequence;render();
    try{
      state.kioskStatus='กำลังตรวจตำแหน่งที่ทำงาน…';root.querySelector('#kioskStatus').textContent=state.kioskStatus;
      const location=await verifiedLocation(!!continuousRoster);if(continuousRoster&&(state.scanConfig.faceEnabled===false||state.scanConfig.applicationWritable===false))throw new Error('ปิดการสแกนหรืออยู่นอกเวลาใช้งาน');if(sequence!==state.kioskSequence)return;
      const video=root.querySelector('#kioskVideo'),status=text=>{if(sequence!==state.kioskSequence)return;state.kioskStatus=text;const label=root.querySelector('#kioskStatus');if(label)label.textContent=tr(text);};
      const tracker=tracking(video,location,status,true);
      let descriptor;
      try{descriptor=await NovaFace.start(video,status,{delaySeconds:continuousRoster?0:state.scanConfig.delaySeconds,track:tracker?.track});}
      finally{if(cameraTracker===tracker)stopTracker();}
      if(tracker&&sequence===state.kioskSequence){
        state.kioskScanning=false;state.kioskPending=descriptor;state.kioskPhase='confirm';
        if(descriptor.local)descriptor.recognizedAt=Date.now();
        state.kioskStatus='ตรวจชื่อแล้วกดยืนยันเพื่อลงเวลา';render();
        return;
      }
      if(sequence!==state.kioskSequence)return;
      stopTracker();NovaFace.stop();state.kioskScanning=false;state.kioskPhase='identifying';state.kioskStatus='กำลังตรวจสอบใบหน้า กรุณารอสักครู่…';render();
      const result=continuousRoster?continuousMatch(descriptor):await NovaApi.call('publicIdentify',{descriptor,location});
      if(sequence!==state.kioskSequence){if(result?.pendingToken)NovaApi.call('publicCancel',{pendingToken:result.pendingToken}).catch(()=>{});return;}
      if(result.local)result.recognizedAt=Date.now();
      state.kioskPending=result;state.kioskPhase='confirm';state.kioskFrame='';state.kioskStatus='กรุณายืนยันว่าใช่ตัวคุณ';state.lastActivity=Date.now();render();beep();
    }catch(error){if(sequence===state.kioskSequence){state.kioskScanning=false;state.kioskPhase='error';state.kioskFrame='scan-error';state.kioskStatus=error.message||'สแกนไม่สำเร็จ';render();}}
  }
  async function refresh(){
    const data=await NovaApi.call('bootstrap');
    if(lang&&![NOVA_PACKAGE_VERSION,'5.4.2.7'].includes(data.release))throw new Error('กรุณาอัปเดต Apps Script เป็นรุ่น 5.4.2.7');
    state.data=data;state.expiresAt=data.expiresAt||state.expiresAt;
    state.branding=data.branding||state.branding;updateTitle();
    state.user={...state.user,...data.user};
    if(data.user?.language)lang?.set(data.user.language);
    updateTitle();restoreOutbox();await loadActivePage();render();
  }

  async function loadActivePage(){
    if(!state.data?.release)return;
    const tab=state.tab,user=state.user,request=++state.pageRequest;
    try{
      if(tab==='approvals'&&admin()){
        const kind=state.approvalKind||'attendance';
        if(kind==='exceptions')return;
        const result=await NovaApi.call('approvalPage',{kind,page:state.approvalPage||1,size:pageSize()});
        if(request!==state.pageRequest||state.tab!==tab||state.user!==user||kind!==(state.approvalKind||'attendance'))return;
        state.approvalData=result;state.approvalPage=result.page;state.data.approvalCounts=result.counts;
      }else if(tab==='history'){
        const params={start:state.reportStart||today().slice(0,7)+'-01',end:state.reportEnd||today(),employeeId:state.reportEmployee||(!admin()&&state.visibilityMode!=='all'?user.id:''),query:state.reportQuery,department:state.reportDepartment,status:state.reportStatus,size:pageSize(),page:state.reportPage};
        const result=await NovaApi.call('attendancePage',params);
        if(request!==state.pageRequest||state.tab!==tab||state.user!==user)return;
        state.reportRows=result.rows;state.reportTotal=result.total;state.reportPages=result.pages;state.reportPage=result.page;
      }else if(tab==='calendar'){
        const month=state.calendarMonth||today().slice(0,7);
        const range=new Date(month+'-01T00:00:00Z');range.setUTCMonth(range.getUTCMonth()+1,0);
        const result=await NovaApi.call('calendarRange',{start:month+'-01',end:range.toISOString().slice(0,10)});
        if(request!==state.pageRequest||state.tab!==tab||state.user!==user||month!==(state.calendarMonth||today().slice(0,7)))return;
        Object.assign(state.data.calendar,result);
      }
    }catch(error){notify(error.message);}
  }

  function serverPager(kind,page,pages,total){
    return `<div class="pagination"><span>${page} / ${pages} · ${total}</span>
      <button class="outline small" data-action="page-${kind}" data-page="${page-1}" ${page<=1?'disabled':''}>ก่อนหน้า</button>
      <button class="outline small" data-action="page-${kind}" data-page="${page+1}" ${page>=pages?'disabled':''}>ถัดไป</button></div>`;
  }

  function approvalView(){
    const kind=state.approvalKind||'attendance',result=state.approvalData,rows=result?.rows||[];
    const counts=state.data.approvalCounts||{};
    const controls=`<nav class="section-tabs">
      <button class="outline ${kind==='attendance'?'active':''}" data-action="approval-kind" data-kind="attendance">รายการลงเวลา (${counts.attendance||0})</button>
      <button class="outline ${kind==='leave'?'active':''}" data-action="approval-kind" data-kind="leave">คำขอลา (${counts.leave||0})</button>
      <button class="outline ${kind==='exceptions'?'active':''}" data-action="approval-kind" data-kind="exceptions">คำขอลงเวลาแทนการสแกน</button></nav>`;
    if(kind==='exceptions')return controls+exceptionReviewView();
    if(!result)return controls+'<p role="status">กำลังโหลด…</p>';
    const editable=!state.data.readOnly&&kind==='attendance'&&rows.length;
    const editForm=state.batchEditing&&editable?`<form class="card form" data-form="edit-attendance-batch">
      <h3>แก้ไขทั้งหมด</h3>
      ${rows.map((r,i)=>`<div class="review"><b>${esc(r.name)} · ${date(r.date)}</b>
        <label>เวลาเข้างาน<input name="in${i}" type="time" value="${esc(clock(r.checkIn))}" required></label>
        <label>เวลาออกงาน<input name="out${i}" type="time" value="${esc(clock(r.checkOut))}"></label></div>`).join('')}
      <label>เหตุผลการแก้ไข<input name="reason" minlength="3" maxlength="300" required></label>
      <div class="actions"><button class="primary" type="submit">บันทึกทั้งหมด</button><button class="outline" type="button" data-action="cancel-batch-edit">ยกเลิก</button></div></form>`:'';
    return controls+`<section class="card">
      ${editable?`<button class="outline" data-action="batch-edit">แก้ไขทั้งหมด</button>${batchBar(rows.filter(eligibleAttendance).map(r=>r.id))}`:''}
      ${batchFeedback()}
      ${rows.map(r=>kind==='leave'?`<div class="review"><div><b>${esc(r.name)} · ${esc(r.type)}</b><small>${date(r.start)} – ${date(r.end)} · ${esc(r.reason)}</small></div>
        <div class="row-actions"><button data-action="approve-leave" data-id="${esc(r.id)}">อนุมัติ</button><button data-action="reject-leave" data-id="${esc(r.id)}">ไม่อนุมัติ</button></div></div>`:
        `<div class="review"><div>${selectionBox(r)}<b>${esc(r.name)} · ${date(r.date)}</b><small>${esc(clock(r.checkIn))} – ${esc(clock(r.checkOut)||'รอออกงาน')} · OT ${esc(r.totalOt)}</small></div>
        <div class="row-actions"><button data-action="edit-attendance" data-id="${esc(r.id)}">แก้ไข</button><button data-action="approve-attendance" data-id="${esc(r.id)}" ${eligibleAttendance(r)?'':'disabled'}>อนุมัติ</button><button data-action="reject-attendance" data-id="${esc(r.id)}">ไม่อนุมัติ</button></div></div>`).join('')||'<p class="empty">ไม่มีรายการรออนุมัติ</p>'}
      ${serverPager('approval',result.page,result.pages,result.total)}</section>`+editForm;
  }

  function backupView(){
    const start=today().slice(0,7)+'-01',end=today(), preview=state.dataPreview, completed=state.dataResult;
    return `<section class="card form"><h3>สำรองและนำเข้าข้อมูล</h3>
      <form class="form" data-form="data-backup">
        <label>ขอบเขตข้อมูล<select name="mode"><option value="all">ทั้งหมด</option><option value="employees">รายชื่อพนักงาน</option><option value="history">ประวัติตามช่วงวันที่</option></select></label>
        <div class="actions">
          <label><input type="checkbox" name="Attendance" checked> ประวัติลงเวลา</label>
          <label><input type="checkbox" name="LeaveRequests" checked> คำขอลา</label>
          <label><input type="checkbox" name="CalendarDays" checked> คำขอวันหยุด</label>
        </div>
        ${rangeField('backup',start,end)}
        <div class="actions"><button class="primary" type="submit" value="backup">ดาวน์โหลดไฟล์สำรอง</button><button type="submit" class="outline danger" value="clear">ตรวจรายการก่อนเคลียร์</button></div>
      </form>
      <form class="form separated" data-form="data-import">
        <label>ไฟล์สำรอง JSON<input type="file" name="file" accept=".json,application/json" required></label>
        <button class="outline" type="submit">ดูตัวอย่างก่อนนำเข้า</button>
      </form>
      ${preview?`<div class="separated data-preview"><h3>${preview.kind==='clear'?'ตัวอย่างรายการที่จะลบ':'ตัวอย่างการนำเข้า'}</h3>
        ${preview.tables.map(t=>`<div><b>${esc(t.name)}</b> · ${preview.kind==='clear'?`${t.count} รายการ`:`เพิ่ม ${t.added} · แทนที่ ${t.replaced}`}
          ${t.sample?.length?`<ul>${t.sample.map(s=>`<li><span data-no-i18n>${esc(Object.values(s.values||{}).filter(Boolean).join(' · ')||s.key)}</span> · ${s.action==='replace'?'แทนที่':'เพิ่ม'}</li>`).join('')}</ul>`:''}</div>`).join('')}
        <div class="actions"><button class="outline" data-action="data-preview-cancel">ยกเลิก</button><button class="primary" data-action="data-preview-commit">ยืนยัน</button></div></div>`:''}
      ${completed?.backup?`<p><a href="${esc(completed.backup.url)}" target="_blank" rel="noopener">เปิดไฟล์สำรองใน Google Drive</a> <button class="outline" data-action="download-saved-backup">ดาวน์โหลดไฟล์สำรอง</button></p>`:''}</section>`;
  }

  async function handleBackupForm(form,data,submitter){
    if(state.busy||state.user?.role!=='owner')return;
    setBusy(true);
    try{
      state.dataPreview=null;
      if(form.dataset.form==='data-import'){
        const file=form.elements.file.files?.[0];
        if(!file)throw new Error('เลือกไฟล์สำรอง');
        const backup=JSON.parse(await file.text()),preview=await NovaApi.call('previewRestore',{backup});
        state.dataPreview={...preview,kind:'restore',backup};
      }else{
        const clear=submitter?.value==='clear',types=['Attendance','LeaveRequests','CalendarDays'].filter(key=>data[key]);
        const scope={mode:clear?'history':data.mode,start:data.start,end:data.end,types};
        if(clear){
          const preview=await NovaApi.call('previewClear',scope);
          state.dataPreview={...preview,kind:'clear',scope};
        }else NovaRelease.downloadBackup(await NovaApi.call('backupData',scope));
      }
      render();
    }catch(error){notify(error.message);}
    finally{setBusy(false);}
  }

  async function commitDataPreview(){
    const preview=state.dataPreview;
    if(state.busy||!preview||state.user?.role!=='owner')return;
    const clear=preview.kind==='clear';
    if(!confirm(tr(clear?'ยืนยันสำรองและลบข้อมูลที่เลือก?':'ยืนยันนำเข้าข้อมูลจากไฟล์สำรอง?')))return;
    setBusy(true);
    try{
      const result=await NovaApi.call(clear?'clearData':'restoreData',clear?{...preview.scope,digest:preview.digest}:{backup:preview.backup,digest:preview.digest});
      state.dataPreview=null;state.dataResult=result;
      if(result.reauthenticate){await expireSession();return;}
      await refresh();notify('ดำเนินการสำเร็จ');
    }catch(error){notify(error.message);}
    finally{setBusy(false);}
  }
  async function request(action,payload,success){
    if(state.busy)return;
    setBusy(true);
    try{const result=await NovaApi.call(action,payload);if(success)success(result);await refresh();notify('บันทึกข้อมูลแล้ว');return true;}
    catch(error){notify(error.message);if(!NovaApi.token()){state.user=null;state.data=null;render();}return false;}
    finally{setBusy(false);}
  }
  function developerView(){if(state.developerMustChange)return `<div class="developer-shell">${languageControl()}${themeToggleButton()}<section class="login-card"><h1>เปลี่ยนรหัสผ่าน Developer</h1><p>ต้องตั้งรหัสใหม่ก่อนจัดการวันใช้งานหรือการสแกน</p><form class="form" data-form="developer-password"><label>รหัสผ่านใหม่ 12–64 ตัว<input name="code" type="password" minlength="12" maxlength="64" required></label><button class="primary" type="submit">บันทึกรหัสผ่านใหม่</button></form><a href="#">กลับหน้าหลัก</a></section></div>`;if(!state.developerToken)return `<div class="developer-shell">${languageControl()}${themeToggleButton()}<section class="login-card"><span class="eyebrow">DEVELOPER ACCESS</span><h1>ตั้งค่าระบบ</h1><form class="form" data-form="developer-unlock"><label>รหัสผ่าน Developer<input name="code" type="password" autocomplete="current-password" required></label><button class="primary" type="submit">เข้าสู่ระบบ Developer</button></form><a href="#">กลับหน้าหลัก</a></section></div>`;const d=state.developerState||{};return `<div class="developer-shell">${languageControl()}${themeToggleButton()}<section class="login-card"><span class="eyebrow">DEVELOPER CONTROLS</span><h1>การใช้งานระบบ</h1><form class="form" data-form="developer-settings"><div class="two"><label>วันเริ่ม (ไม่บังคับ)<input type="datetime-local" step="1" name="start" value="${esc(d.start||'')}"></label><label>วันสิ้นสุด (ไม่บังคับ)<input type="datetime-local" step="1" name="end" value="${esc(d.end||'')}"></label></div><label class="inline-check"><input type="checkbox" name="faceScan" ${d.faceScan?'checked':''}> เปิดสแกนใบหน้า</label><label class="inline-check"><input type="checkbox" name="enabled" ${d.enabled?'checked':''}> เปิดให้พนักงานใช้งาน</label><p class="hint">สถานะวันนี้ ${esc(d.today||'')} · ${d.writable?'ระบบพร้อมใช้งาน':'พนักงานถูกจำกัดการใช้งาน'} · Admin/OWNER ดูข้อมูลได้เมื่อปิดระบบ</p><button class="primary" type="submit">บันทึกการตั้งค่า</button></form><a href="#">ออกจากหน้า Developer</a></section></div>`;}
  function loginView(){return `<div class="login-wrap">${languageControl()}<div class="login-brand">${brandLogo()}<div><strong>${brandName()}</strong><small>ระบบลงเวลาและวันลา</small></div></div><div class="login-card">${themeToggleButton()}<span class="eyebrow">WELCOME BACK</span><h1>เข้าสู่ระบบ</h1><p>ใช้รหัสพนักงานและ PIN ที่ผู้ดูแลระบบออกให้ · เข้าสู่ระบบได้ 7 วัน</p><form data-form="login" class="form"><label>รหัสพนักงาน:<input name="userId" autocomplete="username" value="${esc(state.outboxIntent?.action==='confirmFace'?state.outboxIntent.employeeId:localStorage.getItem?.('nova_hr_remember_id')||'')}" placeholder="เช่น NV001 หรือ OWNER" required></label><label>PIN<input name="pin" type="password" inputmode="numeric" autocomplete="current-password" required></label><label class="remember-login"><input type="checkbox" name="remember" checked> จำรหัสพนักงาน</label><button class="primary" type="submit">เข้าสู่ระบบ</button></form><details class="connection"><summary>ตั้งค่าการเชื่อมต่อ Apps Script</summary><form data-form="api-url" class="form"><label>Web App URL (/exec)<input name="url" type="url" value="${esc(NovaApi.url())}" placeholder="https://script.google.com/macros/s/.../exec" required></label><div class="actions"><button class="outline" type="submit">บันทึก URL</button><button class="outline" type="button" data-action="ping">ตรวจการเชื่อมต่อ</button></div></form></details></div></div>`;}
  Object.assign(state,{reportRows:null,reportQuery:'',reportDepartment:'',reportStatus:'',reportPage:1,employeeQuery:'',employeeDepartment:'',employeeRole:'',employeeStatus:'',employeeFace:'',employeePage:1,settingsSection:'employees',selectedAttendance:[],batchResult:null,summaryMonth:'',summaryStart:'',summaryEnd:'',summaryBusy:false});
  function resetPrivateViews(){Object.assign(state,{companyHolidayData:null,entitlementData:null,approvalKind:'attendance',approvalData:null,approvalPage:1,batchEditing:false,dataPreview:null,dataResult:null,editingRow:null,calendarMonth:'',periodSummary:null,summaryStart:'',summaryEnd:'',summaryMonth:'',summaryBusy:false,reportRows:null,reportStart:'',reportEnd:'',reportEmployee:'',reportQuery:'',reportDepartment:'',reportStatus:'',reportPage:1,employeeQuery:'',employeeDepartment:'',employeeRole:'',employeeStatus:'',employeeFace:'',employeePage:1,settingsSection:'employees',selectedAttendance:[],batchResult:null,editingId:'',editingEmployee:'',visibilityMode:'self'});}
  const pageSize=()=>window.matchMedia?.('(max-width: 720px)').matches?10:25;
  const textMatch=(query,...values)=>values.join(' ').toLocaleLowerCase().includes(String(query||'').trim().toLocaleLowerCase());
  const departmentOf=id=>(state.data.users||[]).find(u=>u.id===id)?.department||'';
  const selectOptions=(values,current,all='ทั้งหมด')=>`<option value="">${all}</option>`+[...new Set(values.filter(Boolean))].sort().map(v=>`<option value="${esc(v)}" ${v===current?'selected':''}>${esc(v)}</option>`).join('');
  function quickMenu(){
    const links=admin()?[
      ['approvals','✓','รออนุมัติ','ตรวจรายการลงเวลาและคำขอลา'],['employees','♙','พนักงาน','ค้นหาและจัดการข้อมูลพนักงาน'],['history','▤','ประวัติและรายงาน','ค้นหาช่วงวันที่และส่งออก'],['calendar','▦','ปฏิทิน','วันทำงาน วันหยุด และวันลา'],['faces','◎','ทะเบียนใบหน้า','ลงทะเบียนและตรวจสถานะ'],['organization','⚙','แผนกและนโยบาย','กะ แผนก วันลา และ OT'],['device','◉','เครื่องสแกน','คิวลงเวลาและโหมดส่วนกลาง'],['account','◇','บัญชีและบริษัท','PIN โลโก้ และข้อมูลบริษัท']
    ]:[['scan','◎','สแกนใบหน้า','บันทึกเวลาเข้า–ออก'],['summary','◷','สรุป OT','รายเดือนและช่วงวันที่ที่ต้องการ'],['history','▤','ประวัติของฉัน','ดูเวลาและสถานะรายการ'],['leave','✎','ยื่นคำขอลา','ติดตามและแก้ไขคำขอ'],['calendar','▦','ปฏิทิน','วันทำงาน วันหยุด และวันลา'],['account','◇','บัญชีของฉัน','จัดการ PIN']];
    if(state.user?.role==='owner'&&state.data.release)links.push(['backup','⇩','สำรองข้อมูล','สำรองและนำเข้าข้อมูล']);
    if(state.user?.role==='manager')links.push(['leave','✎','คำขอลาของฉัน','ยื่นคำขอและอนุมัติได้ด้วยตนเอง'],['summary','◷','สรุป OT ของฉัน','ดูยอดรายเดือนและช่วงวันที่']);
    return `<nav class="quick-menu" aria-label="เมนูทางลัด">${links.map(([target,icon,title,desc],i)=>`<button class="note note-${i%4}" data-action="navigate" data-target="${target}"><span class="note-icon" aria-hidden="true">${icon}</span><strong>${title}</strong><small>${desc}</small><span class="note-arrow" aria-hidden="true">↗</span></button>`).join('')}</nav>`;
  }
  function overviewStats(){const rows=state.data.attendance||[],leaves=state.data.leaves||[];return `<div class="stats"><div><small>พนักงานที่ใช้งาน</small><b>${(state.data.users||[]).filter(u=>['employee','manager'].includes(u.role)&&u.status==='ใช้งาน').length}</b></div><div><small>รออนุมัติเวลา · ข้อมูลล่าสุด</small><b>${(state.data.approvalCounts?.attendance??rows.filter(r=>r.status==='รออนุมัติ').length)}</b></div><div><small>รออนุมัติลา</small><b>${(state.data.approvalCounts?.leave??leaves.filter(r=>r.status==='รออนุมัติ').length)}</b></div></div>`;}
  function filteredReport(){const rows=state.reportRows??state.data.attendance??[];return rows.filter(r=>(admin()||state.visibilityMode==='all'||r.employeeId===state.user?.id)&&(!state.reportEmployee||r.employeeId===state.reportEmployee)&&(!state.reportStart||r.date>=state.reportStart)&&(!state.reportEnd||r.date<=state.reportEnd)&&(!state.reportDepartment||departmentOf(r.employeeId)===state.reportDepartment)&&(!state.reportStatus||r.status===state.reportStatus)&&textMatch(state.reportQuery,r.name,r.nickname,r.employeeId)).slice().sort((a,b)=>b.date.localeCompare(a.date)||String(b.checkIn).localeCompare(String(a.checkIn)));}
  function eligibleAttendance(r){return admin()&&!state.data.readOnly&&r.status==='รออนุมัติ'&&!!r.checkOut&&r.employeeId!==state.user.id;}
  function pageRows(rows,page){return rows.slice((page-1)*pageSize(),page*pageSize());}
  function pagination(kind,rows,page){const pages=Math.max(1,Math.ceil(rows.length/pageSize()));return `<div class="pagination"><span>${rows.length?((page-1)*pageSize()+1):0}–${Math.min(page*pageSize(),rows.length)} จาก ${rows.length} รายการ</span><div class="actions"><button class="outline small" data-action="page-${kind}" data-page="${page-1}" ${page<=1?'disabled':''}>ก่อนหน้า</button><span>หน้า ${page}/${pages}</span><button class="outline small" data-action="page-${kind}" data-page="${page+1}" ${page>=pages?'disabled':''}>ถัดไป</button></div></div>`;}
  function selectionBox(r){return `<label class="select-row"><input type="checkbox" data-select-attendance="${esc(r.id)}" ${state.selectedAttendance.includes(r.id)?'checked':''} ${eligibleAttendance(r)?'':'disabled'} aria-label="เลือก ${esc(r.name)} วันที่ ${date(r.date)}"><span class="sr-only">เลือก</span></label>`;}
  function batchBar(ids){return `<div class="batch-bar"><label class="inline-check"><input type="checkbox" data-select-page ${ids.length&&ids.every(id=>state.selectedAttendance.includes(id))?'checked':''} ${ids.length?'':'disabled'}>เลือกทั้งหมดในหน้านี้ (${ids.length})</label><button class="primary" data-action="approve-selected" ${state.selectedAttendance.length&&!state.data.readOnly?'':'disabled'}>✓ อนุมัติที่เลือก <span data-selected-count>${state.selectedAttendance.length}</span> รายการ</button><button class="outline small" data-action="clear-selection">ล้างการเลือก</button></div>`;}
  function batchFeedback(){const result=state.batchResult;if(!result)return '';return `<div class="batch-result" role="status"><b>อนุมัติ ${result.approved} รายการ · ไม่สำเร็จ ${result.failed} รายการ</b>${result.results.filter(r=>!r.ok).map(r=>`<p>${esc(r.id)} · ${esc(r.error)}</p>`).join('')}</div>`;}
  function attendanceCards(rows){return `<div class="attendance-cards">${rows.map(r=>`<article class="attendance-item"><div class="card-head"><div>${admin()?selectionBox(r):''}<b>${esc(r.nickname||r.name)}</b>${r.companyHoliday?`<small>วันหยุดบริษัท · ${esc(r.companyHoliday)}</small>`:''}<small>${esc(r.employeeId)} · ${date(r.date)}</small></div>${badge(r.status)}</div><div class="mobile-times"><span>เข้า <b>${esc(clock(r.checkIn)||'—')}</b></span><span>ออก <b>${esc(clock(r.checkOut)||'—')}</b></span><span>OT <b>${esc(r.totalOt||0)} ชม.</b></span></div><details><summary>รายละเอียดการลงเวลา</summary><dl><dt>กะ</dt><dd>${esc(r.shift||'—')}</dd><dt>สาย</dt><dd>${esc(r.late||0)} นาที</dd><dt>ทำงาน</dt><dd>${esc(r.worked||0)} ชั่วโมง</dd>${['1.0','1.5','2.0','3.0'].map(k=>`<dt>OT ${k}×</dt><dd>${esc(r.ot?.[k]||0)} ชั่วโมง</dd>`).join('')}<dt>หมายเหตุ</dt><dd>${esc(r.note||'—')}</dd></dl></details>${admin()?`<div class="row-actions"><button data-action="edit-attendance" data-id="${esc(r.id)}">แก้ไข</button></div>`:''}</article>`).join('')}</div>`;}
  function filteredEmployees(){return (state.data.users||[]).filter(u=>textMatch(state.employeeQuery,u.name,u.nickname,u.id)&&(!state.employeeDepartment||u.department===state.employeeDepartment)&&(!state.employeeRole||u.role===state.employeeRole)&&(!state.employeeStatus||u.status===state.employeeStatus)&&(!state.employeeFace||(state.employeeFace==='registered'?u.face?.status==='ใช้งาน':u.face?.status!=='ใช้งาน')));}
  function employeeFilters(){return `<form class="filter-panel" data-form="employee-filter"><label>ค้นหาพนักงาน<input type="search" name="query" value="${esc(state.employeeQuery)}" placeholder="ชื่อ ชื่อเล่น หรือรหัสพนักงาน"></label><label>แผนก<select name="department">${selectOptions((state.data.users||[]).map(u=>u.department),state.employeeDepartment,'ทุกแผนก')}</select></label><label>บทบาท<select name="role">${selectOptions(['employee','manager','owner'],state.employeeRole,'ทุกบทบาท').replace('>employee<','>พนักงาน<').replace('>manager<','>Admin<').replace('>owner<','>เจ้าของกิจการ<')}</select></label><label>สถานะ<select name="status">${selectOptions((state.data.users||[]).map(u=>u.status),state.employeeStatus,'ทุกสถานะ')}</select></label><label>ใบหน้า<select name="face"><option value="">ทุกสถานะใบหน้า</option><option value="registered" ${state.employeeFace==='registered'?'selected':''}>ลงทะเบียนแล้ว</option><option value="missing" ${state.employeeFace==='missing'?'selected':''}>ยังไม่พร้อมใช้งาน</option></select></label><div class="filter-actions"><button class="primary" type="submit">ค้นหา</button><button class="outline" type="button" data-action="clear-employee-filter">ล้างตัวกรอง</button></div></form>`;}
  async function loadReportRange(){
    if(state.busy)return;const start=root.querySelector('#csvStart')?.value||state.reportStart||today().slice(0,7)+'-01',end=root.querySelector('#csvEnd')?.value||state.reportEnd||today(),employeeId=root.querySelector('#csvEmployee')?.value||'';
    const query=root.querySelector('#reportQuery')?.value??state.reportQuery,department=root.querySelector('#reportDepartment')?.value??state.reportDepartment,status=root.querySelector('#reportStatus')?.value??state.reportStatus;
    setBusy(true);try{if(state.data.release){Object.assign(state,{reportStart:start,reportEnd:end,reportEmployee:employeeId,reportQuery:query,reportDepartment:department,reportStatus:status,reportPage:1,selectedAttendance:[],batchResult:null});await loadActivePage();render();return;}const rows=await NovaApi.call('attendanceRange',{start,end,employeeId});Object.assign(state,{reportStart:start,reportEnd:end,reportEmployee:employeeId,reportQuery:query,reportDepartment:department,reportStatus:status,reportRows:rows,reportPage:1,selectedAttendance:[],batchResult:null});render();}catch(error){notify(error.message);}finally{setBusy(false);}
  }
  async function approveSelected(){
    const ids=state.selectedAttendance.slice();if(!admin()||state.data.readOnly||!ids.length||state.busy)return;
    if(ids.length>100){notify('เลือกได้ครั้งละไม่เกิน 100 รายการ');return;}
    if(!confirm(`ยืนยันอนุมัติรายการลงเวลาที่เลือก ${ids.length} รายการ?`))return;
    setBusy(true);try{const result=await NovaApi.call('reviewAttendanceBatch',{ids});state.batchResult=result;const approved=new Set(result.results.filter(r=>r.ok).map(r=>r.id));[state.data.attendance,state.reportRows].filter(Boolean).forEach(rows=>rows.forEach(r=>{if(approved.has(r.id))r.status='อนุมัติ';}));state.selectedAttendance=ids.filter(id=>!approved.has(id));if(state.data.release){await refresh();}else render();}catch(error){notify(error.message||'ยังยืนยันผลไม่ได้ กรุณาโหลดรายการใหม่เพื่อตรวจสอบก่อนส่งซ้ำ');}finally{setBusy(false);}
  }

  function bellBadge(){
    const counts=state.data.approvalCounts,count=(counts?.attendance||0)+(counts?.leave||0);
    return count?`<span class="bell-count">${count}</span>`:'';
  }
  function shell(){
    const titles={approvals:'รายการรออนุมัติ',more:'เมนูทั้งหมด',summary:'สรุป OT ของฉัน',leave:'คำขอลาของฉัน',home:admin()?'ภาพรวมงานบุคคล':'หน้าหลัก',history:'ประวัติและรายงาน',scan:'สแกนใบหน้า',calendar:'ปฏิทินพนักงาน',settings:'ตั้งค่าระบบ'};
    const symbols={home:'◷',history:'▤',scan:'◎',calendar:'▦',settings:'⚙'};
    return `${state.data.readOnly?'<div class="readonly-notice">โหมดดูข้อมูลเท่านั้น · ระบบปิดใช้งานหรือนอกช่วงที่กำหนดโดย Developer</div>':''}${state.outboxIntent?`<div class="outbox-notice" role="status">มีรายการลงเวลาที่ยังไม่ได้รับการยืนยัน · ${resetButton()}</div>`:''}<header class="top"><div class="brand">${brandLogo()}<div><strong>${brandName()}</strong><small>ระบบลงเวลาและวันลา</small></div></div><div class="top-user">${languageControl()}${admin()?`<button class="notification-bell outline" data-tab="approvals" title="รายการรออนุมัติ">🔔${bellBadge()}</button>`:'' }${themeToggleButton()}<span>${esc(state.user?.nickname||state.user?.name||'')}</span><button class="logout" data-action="logout" title="ออกจากระบบ">ออก</button></div></header><main><div class="page-title"><div><small>${esc(roleName(state.user?.role))} · ${date(today())}</small><h1>${titles[state.tab]||titles.home}</h1></div><div class="title-icon">${symbols[state.tab]||'◷'}</div></div>${state.tab==='home'?homeView():state.tab==='history'?historyView():state.tab==='scan'?scanView():state.tab==='calendar'?calendarView():state.tab==='approvals'&&admin()?adminHome():state.tab==='summary'?employeeSummaryView():state.tab==='leave'?leaveRequestForm()+'<section class="card"><h3>คำขอลาของฉัน</h3>'+((state.data.leaves||[]).filter(r=>r.employeeId===state.user.id).slice().reverse().map(leaveRow).join('')||'<p class="empty">ยังไม่มีคำขอลา</p>')+'</section>':state.tab==='more'?quickMenu():settingsView()}${state.tab==='settings'&&state.settingsSection==='account'&&state.user?.role==='owner'?developerFooter():''}</main><nav class="bottom four" aria-label="เมนูหลัก"><button data-tab="home" class="${state.tab==='home'?'active':''}"><span>⌂</span>หน้าหลัก</button><button data-tab="history" class="${state.tab==='history'?'active':''}"><span>▤</span>ประวัติ</button><button data-tab="${admin()?'approvals':'scan'}" class="${['approvals','scan'].includes(state.tab)?'active':''}"><span>${admin()?'✓':'◎'}</span>${admin()?'รออนุมัติ':'สแกนหน้า'}</button><button data-tab="more" class="${['more','settings','calendar','summary','leave'].includes(state.tab)?'active':''}"><span>☰</span>เมนูทั้งหมด</button></nav>`;
  }
  function homeView(){return admin()?overviewStats()+quickMenu():quickMenu()+employeeHome();}
  function leaveRequestForm(){
    const current=(state.data.leaves||[]).find(r=>r.id===state.editingLeaveId&&r.employeeId===state.user?.id);
    const types=(state.data.leaveTypes||[]).filter(t=>t.status==='ใช้งาน'||t.name===current?.type);
    return `<section class="card" id="leaveEditor"><div class="card-head"><div><small>LEAVE REQUEST</small><h3>${current?'แก้ไขคำขอลา':'ยื่นคำขอลา'}</h3></div>${current?'<button class="outline small" data-action="cancel-edit-leave">ปิด</button>':''}</div><form class="form" data-form="leave"><label>ประเภทการลา<select name="typeId" required><option value="">เลือกประเภท</option>${types.map(t=>`<option value="${esc(t.id)}" ${current?.type===t.name?'selected':''}>${esc(t.name)} · ${esc(t.days)} วัน/ปี</option>`).join('')}</select></label><div class="two"><label>วันเริ่ม<input type="date" name="start" value="${esc(current?.start||today())}" required></label><label>วันสิ้นสุด<input type="date" name="end" value="${esc(current?.end||today())}" required></label></div><div class="two"><label>จำนวนวัน<input type="number" name="days" value="${esc(current?.days||1)}" min="0.5" step="0.5" required></label><label>เหตุผล<input name="reason" maxlength="300" value="${esc(current?.reason||'')}"></label></div><button class="primary" type="submit">${current?'บันทึกการแก้ไข':'ส่งคำขอลา'}</button></form></section>`;
  }
  function adminOverview(){const users=state.data.users||[];return `<section class="card"><div class="card-head"><div><small>ALL EMPLOYEES</small><h3>ข้อมูลพนักงานทั้งหมด</h3></div></div>${users.map(u=>`<div class="review"><div><b>${esc(u.name)} · ${esc(u.nickname)}</b><small>${esc(u.id)} · ${esc(u.department)} · ${esc(u.status)} · ใบหน้า ${esc(u.face?.status||'ยังไม่ลงทะเบียน')}</small></div></div>`).join('')}</section>${historyView()}`;}
  function scanView(){
    if(state.user?.role==='owner')return '<section class="card"><h3>สแกนใบหน้า</h3><p class="hint">หน้านี้สำหรับพนักงานและหัวหน้าแผนก</p></section>';
    const rows=state.data.attendance||[],todayRow=rows.filter(r=>r.date===today()&&r.status!=='ไม่อนุมัติ').at(-1);
    return `<section class="card scan-card"><div class="card-head"><div><small>FACE SCAN</small><h3>สแกนใบหน้าเข้า–ออกงาน</h3></div><span class="accent">◎</span></div>${trackingButton()}<div class="camera-frame ${state.scanFrame}"><video id="scanVideo" autoplay muted playsinline aria-label="ภาพกล้องสแกนใบหน้า"></video>${state.scanning||state.scanPhase==='identifying'?'':'<div class="camera-idle">◎<small>กดเปิดกล้องเพื่อสแกน</small></div>'}</div><p class="scan-status" id="scanStatus">${esc(state.scanPhase==='identifying'?'กำลังตรวจสอบใบหน้า กรุณารอสักครู่…':state.faceStatus||'ยังไม่ได้เปิดกล้อง')}</p>${state.scanPending?`<div class="face-confirm"><b>${state.scanPhase==='retry'?'รายการเดิมของ ':'พบใบหน้า: '}${esc(state.scanPending.nickname||state.scanPending.name)}</b><p>ใช่คุณหรือไม่? ระบบจะบันทึกเวลาเมื่อกดยืนยันเท่านั้น</p><div class="actions"><button class="primary" data-action="scan-confirm">${state.scanPhase==='confirming'?'กำลังบันทึก…':state.scanPhase==='retry'?'ส่งซ้ำเพื่อบันทึกเวลา':'ใช่ ฉันเอง'}</button>${state.scanPhase==='retry'?resetButton():state.scanPhase==='confirming'?'':`<button class="outline" data-action="scan-cancel">ไม่ใช่ · สแกนใหม่</button>`}</div></div>`:state.scanPhase==='identifying'?'':`<button class="primary" data-action="scan-start" ${state.scanning?'disabled':''}>${state.scanning?'กำลังสแกน…':'เปิดกล้องสแกนใบหน้า'}</button>`}<div class="clock-grid">${field('เวลาเข้างาน',todayRow?.checkIn)}${field('เวลาออกงาน',todayRow?.checkIn&&!todayRow?.checkOut?'รอออกงาน':todayRow?.checkOut)}</div><p class="hint">สแกนเข้า → ออก → เข้า → ออก ได้หลายรอบในวันเดียว ตลอด 24 ชั่วโมง</p><p class="hint">${state.user?.face?.status==='ใช้งาน'?'ใบหน้าลงทะเบียนแล้ว':'ยังไม่ได้ลงทะเบียนใบหน้า กรุณาติดต่อ Admin'}</p>${state.outboxIntent?'':`<details class="form" data-scan-fallback ${state.scanFallbackOpen?'open':''}><summary>สแกนไม่สำเร็จ? ยื่นคำขอลงเวลา</summary><form class="form" data-form="attendance-exception"><label>รหัสพนักงาน:<input name="userId" value="${esc(state.user?.id)}" required></label><label>เวลาที่อ้างอิง:<input name="claimedAt" type="datetime-local" value="${esc(state.scanFallbackDraft.claimedAt)}" required></label><label>หมายเหตุ:<input name="reason" minlength="3" maxlength="500" value="${esc(state.scanFallbackDraft.reason)}" required></label><button class="outline" type="submit">ส่งให้หัวหน้าพิจารณา</button></form><small>คำขอยังไม่เป็นเวลาที่อนุมัติจนกว่าจะพิจารณา หากสแกนไม่สำเร็จซ้ำ โปรดติดต่อ Admin เพื่อลงทะเบียนใบหน้าใหม่</small></details>`}</section>`;
  }
  function employeeHome(){
    const rows=state.data.attendance||[],todayRow=rows.filter(r=>r.date===today()&&r.status!=='ไม่อนุมัติ').at(-1);
    const open=rows.find(r=>r.checkIn&&!r.checkOut&&r.status!=='ไม่อนุมัติ');
    return `<section class="welcome"><div><small>สวัสดี</small><h2>${esc(state.user?.nickname||state.user?.name)}</h2><p>วันนี้ ${date(today())}</p></div><div class="welcome-icon">✦</div></section><section class="card"><div class="card-head"><div><small>ATTENDANCE</small><h3>ลงเวลาเข้า–ออก</h3></div><span class="accent">◷</span></div><div class="clock-grid">${field('เวลาเข้างาน',todayRow?.checkIn)}${field('เวลาออกงาน',open?'รอออกงาน':todayRow?.checkOut)}</div><div class="actions"><button class="primary" data-tab="scan">ไปหน้าสแกนใบหน้า</button></div>${todayRow?`<div class="subline">สาย ${esc(todayRow.late)} นาที · ${badge(todayRow.status)}</div>`:''}</section><section class="card"><div class="card-head"><div><small>RECENT</small><h3>คำขอลาล่าสุด</h3></div></div>${(state.data.leaves||[]).slice(-3).reverse().map(leaveRow).join('')||'<p class="empty">ยังไม่มีคำขอลา</p>'}</section>`;
  }
  function employeeSummaryView(){const s=state.periodSummary;return `<section class="card" id="summaryPanel"><div class="card-head"><div><small>MY OVERTIME</small><h3>สรุป OT รายเดือนและช่วงวันที่</h3></div></div><label class="month-shortcut">เลือกเดือน<input type="month" id="summaryMonth" value="${esc(state.summaryMonth||today().slice(0,7))}"><button class="outline" data-action="summary-month">สรุปเดือนที่เลือก</button></label><form class="form" data-form="period-summary">${rangeField('summary',state.summaryStart||s?.start||today().slice(0,7)+'-01',state.summaryEnd||s?.end||today())}<button class="primary" type="submit" ${state.summaryBusy?'disabled':''}>${state.summaryBusy?'กำลังสรุป…':'สรุป OT ตามช่วงวันที่'}</button></form><p class="hint">เลือกได้ครั้งละไม่เกิน 366 วัน · รวมรายการรออนุมัติและอนุมัติ แยกยอดให้ตรวจสอบ ไม่รวมรายการไม่อนุมัติ</p>${s?`<div class="summary-output" role="status"><p>${date(s.start)} – ${date(s.end)}</p><div class="stats"><div><small>รวม OT (ชั่วโมง)</small><b>${Number(s.totalOt||0).toFixed(2)}</b></div><div><small>อนุมัติแล้ว</small><b>${Number(s.approvedOt||0).toFixed(2)}</b></div><div><small>รออนุมัติ</small><b>${Number(s.pendingOt||0).toFixed(2)}</b></div></div><div class="table-scroll monthly-ot" tabindex="0" role="region" aria-label="สรุป OT แยกรายเดือน"><table><thead><tr><th>เดือน</th>${['1.0','1.5','2.0','3.0'].map(k=>`<th>OT ${k}× (ชม.)</th>`).join('')}<th>รวม (ชม.)</th><th>อนุมัติแล้ว</th><th>รออนุมัติ</th></tr></thead><tbody>${(s.monthly||[]).map(m=>`<tr><td>${esc(m.month)}</td>${['1.0','1.5','2.0','3.0'].map(k=>`<td>${Number(m.overtime[k]||0).toFixed(2)}</td>`).join('')}<td>${Number(m.totalOt||0).toFixed(2)}</td><td>${Number(m.approvedOt||0).toFixed(2)}</td><td>${Number(m.pendingOt||0).toFixed(2)}</td></tr>`).join('')}<tr><th>รวมช่วงวันที่</th>${['1.0','1.5','2.0','3.0'].map(k=>`<td>${Number(s.overtime?.[k]||0).toFixed(2)}</td>`).join('')}<td>${Number(s.totalOt||0).toFixed(2)}</td><td>${Number(s.approvedOt||0).toFixed(2)}</td><td>${Number(s.pendingOt||0).toFixed(2)}</td></tr></tbody></table></div><div class="mobile-month-summary">${(s.monthly||[]).map(m=>`<article class="attendance-item"><b>เดือน ${esc(m.month)}</b><dl>${['1.0','1.5','2.0','3.0'].map(k=>`<dt>OT ${k}×</dt><dd>${Number(m.overtime[k]||0).toFixed(2)} ชม.</dd>`).join('')}<dt>รวม OT</dt><dd><b>${Number(m.totalOt||0).toFixed(2)} ชม.</b></dd><dt>อนุมัติแล้ว</dt><dd>${Number(m.approvedOt||0).toFixed(2)} ชม.</dd><dt>รออนุมัติ</dt><dd>${Number(m.pendingOt||0).toFixed(2)} ชม.</dd></dl></article>`).join('')}</div><details><summary>ดูสรุปเวลาทำงานและวันหยุด</summary><dl><dt>วันทำงาน</dt><dd>${esc(s.daysWorked)} วัน</dd><dt>เวลาทำงานสุทธิ (หักพัก)</dt><dd>${Number(s.hoursWorked||0).toFixed(2)} ชั่วโมง</dd><dt>วันหยุดประจำ/ที่ขอ</dt><dd>${esc(s.restDays)} วัน</dd><dt>วันหยุดนักขัตฤกษ์</dt><dd>${esc(s.holidayDays)} วัน</dd><dt>ทำงานในวันหยุดประจำ/ที่ขอ</dt><dd>${esc(s.workedOnRestDays)} วัน</dd><dt>ทำงานวันหยุดนักขัตฤกษ์</dt><dd>${esc(s.workedOnHolidays)} วัน</dd><dt>วันที่ทำงานในวันหยุดรวม</dt><dd>${esc(s.holidayWork)} วัน</dd></dl></details></div>`:'<p class="empty">เลือกเดือนหรือช่วงวันที่ แล้วกดสรุปเพื่อดู OT ของคุณ</p>'}</section>`;}
  async function loadSummary(start,end){if(state.summaryBusy)return;const userId=state.user?.id;state.summaryStart=start;state.summaryEnd=end;state.summaryBusy=true;render();try{const result=await NovaApi.call('employeeSummary',{start,end});if(state.user?.id!==userId)return;state.periodSummary=result;}catch(error){if(state.user?.id===userId){state.periodSummary=null;notify(error.message);}}finally{if(state.user?.id===userId){state.summaryBusy=false;render();}}}

  function adminHome(){
    if(state.data.release)return approvalView();
    const attendance=state.data.attendance||[],leaves=state.data.leaves||[],users=state.data.users||[];
    const pendingA=attendance.filter(r=>r.status==='รออนุมัติ'),pendingL=leaves.filter(r=>r.status==='รออนุมัติ');state.approvalPage=Math.max(1,Math.min(state.approvalPage||1,Math.ceil(pendingA.length/pageSize())||1));
    return `<div class="stats"><div><small>พนักงาน</small><b>${users.filter(u=>['employee','manager'].includes(u.role)&&u.status==='ใช้งาน').length}</b></div><div><small>รออนุมัติเวลา</small><b>${pendingA.length}</b></div><div><small>รออนุมัติลา</small><b>${pendingL.length}</b></div></div><section class="card"><div class="card-head"><div><small>ATTENDANCE REVIEW</small><h3>รายการลงเวลา</h3></div></div>${batchBar(pageRows(pendingA.slice().reverse(),state.approvalPage||1).filter(eligibleAttendance).map(r=>r.id))}${batchFeedback()}${pendingA.length?pageRows(pendingA.slice().reverse(),state.approvalPage||1).map(r=>`<div class="review"><div>${selectionBox(r)}<b>${esc(r.name)} · ${esc(r.nickname)}</b><small>${date(r.date)} · ${esc(clock(r.checkIn)||'—')} – ${esc(clock(r.checkOut)||'รอออกงาน')} · สาย ${esc(Number.isFinite(Number(r.late))?Number(r.late):0)} นาที · OT ${esc(r.totalOt)} ชม. (1.0× ${esc(r.ot['1.0'])}, 1.5× ${esc(r.ot['1.5'])}, 2.0× ${esc(r.ot['2.0'])}, 3.0× ${esc(r.ot['3.0'])})</small></div><div class="row-actions"><button data-action="edit-attendance" data-id="${esc(r.id)}" title="แก้ไขรายการลงเวลา">แก้ไข</button><button data-action="approve-attendance" data-id="${esc(r.id)}" ${eligibleAttendance(r)?'':'disabled'} title="อนุมัติ">อนุมัติ</button><button data-action="reject-attendance" data-id="${esc(r.id)}" title="ไม่อนุมัติ">ไม่อนุมัติ</button></div></div>`).join(''):'<p class="empty">ไม่มีรายการรออนุมัติ</p>'}${pagination('approval',pendingA,state.approvalPage||1)}</section>${exceptionReviewView()}<section class="card"><div class="card-head"><div><small>LEAVE REVIEW</small><h3>คำขอลา</h3></div></div>${pendingL.length?pendingL.slice().reverse().map(r=>`<div class="review"><div><b>${esc(r.name)} · ${esc(r.type)}</b><small>${date(r.start)} – ${date(r.end)} · ${esc(r.days)} วัน${r.reason?' · '+esc(r.reason):''}</small></div><div class="row-actions"><button data-action="approve-leave" data-id="${esc(r.id)}" title="อนุมัติ">อนุมัติ</button><button data-action="reject-leave" data-id="${esc(r.id)}" title="ไม่อนุมัติ">ไม่อนุมัติ</button></div></div>`).join(''):'<p class="empty">ไม่มีคำขอลารออนุมัติ</p>'}</section>`;
  }
  function leaveRow(r){const editable=r.employeeId===state.user?.id&&state.user?.role!=='owner'&&['รออนุมัติ','อนุมัติ'].includes(r.status);return `<div class="review"><div><b>${esc(r.type)} · ${esc(r.days)} วัน</b><small>${date(r.start)} – ${date(r.end)}${r.name&&admin()?' · '+esc(r.name):''}</small></div><div class="row-actions">${badge(r.status)}${state.user?.role==='manager'&&r.employeeId===state.user.id&&r.status==='รออนุมัติ'?`<button class="outline small" data-action="approve-leave" data-id="${esc(r.id)}">อนุมัติคำขอลาของฉัน</button>`:''}${editable?`<button class="outline small" data-action="edit-leave" data-id="${esc(r.id)}">แก้ไข</button><button class="outline small danger" data-action="cancel-leave" data-id="${esc(r.id)}">ยกเลิก</button>`:''}</div></div>`;}
  function historyView(){
    const all=filteredReport(),server=!!state.data.release&&state.reportRows!==null;
    if(!server)state.reportPage=Math.max(1,Math.min(state.reportPage,Math.ceil(all.length/pageSize())||1));
    const rows=server?state.reportRows:pageRows(all,state.reportPage),leaves=state.data.leaves||[];
    return `<section class="card report-wide"><div class="report-toolbar"><div class="card-head"><div><small>ATTENDANCE</small><h3>ประวัติลงเวลา</h3></div>${admin()?'<button class="outline small" data-action="export">ส่งออก XLSX ตามวันที่ / พนักงาน</button>':''}</div><details class="report-filter-drawer" ${window.matchMedia?.('(max-width: 720px)').matches?'':'open'}><summary>ค้นหาและตัวกรอง</summary><form class="filter-panel report-controls" data-form="report-filter">${rangeField('report',state.reportStart||today().slice(0,7)+'-01',state.reportEnd||today(),'csvStart','csvEnd')}<label>พนักงาน<select id="csvEmployee" name="employee"><option value="">${admin()?'ทุกคน':'ข้อมูลที่มีสิทธิ์ดู'}</option>${(admin()?state.data.users||[]:[state.user]).filter(u=>u.role!=='owner').map(u=>`<option value="${esc(u.id)}" ${state.reportEmployee===u.id?'selected':''}>${esc(u.name)} · ${esc(u.id)}</option>`).join('')}</select></label><label>ค้นหาชื่อ / รหัส<input id="reportQuery" type="search" value="${esc(state.reportQuery)}" placeholder="ชื่อ ชื่อเล่น หรือรหัส"></label>${admin()?`<label>แผนก<select id="reportDepartment">${selectOptions((state.data.users||[]).map(u=>u.department),state.reportDepartment,'ทุกแผนก')}</select></label>`:''}<label>สถานะ<select id="reportStatus">${selectOptions(['รออนุมัติ','อนุมัติ','ไม่อนุมัติ'],state.reportStatus,'ทุกสถานะ')}</select></label><div class="filter-actions"><button class="primary" type="submit" data-action="load-range">ค้นหา / โหลดช่วงวันที่</button><button class="outline" type="button" data-action="clear-report-filter">ล้างตัวกรอง</button></div></form></details>${!admin()&&state.data.visibility?.allEnabled?`<label class="visibility-switch">แสดงประวัติ<select id="historyScope"><option value="self" ${state.visibilityMode==='self'?'selected':''}>เฉพาะของฉัน</option><option value="all" ${state.visibilityMode==='all'?'selected':''}>ทั้งหมดที่ Admin อนุญาต</option></select></label>`:''}<p class="hint" role="status">พบ ${server?state.reportTotal:all.length} รายการ · ${state.reportRows?'โหลดข้อมูลตามช่วงวันที่แล้ว':'ข้อมูลเริ่มต้นเดือนนี้ · กดค้นหาเพื่อโหลดช่วงวันที่ที่เลือก'} · ค้นหาย้อนหลังได้ครั้งละไม่เกิน 366 วัน</p>${admin()?batchBar(rows.filter(eligibleAttendance).map(r=>r.id)):''}</div>${batchFeedback()}<div class="table-scroll attendance-table ${admin()?'admin-table':'personal-table'}" tabindex="0" role="region" aria-label="ตารางประวัติลงเวลา เลื่อนแนวนอนเพื่อดูรายละเอียด"><table><thead><tr>${admin()?'<th>เลือก</th>':''}<th>วันที่</th><th>พนักงาน</th><th>เข้า</th><th>ออก</th><th>สาย (นาที)</th><th>กะ</th><th>OT 1.0</th><th>OT 1.5</th><th>OT 2.0</th><th>OT 3.0</th><th>ทำงาน (ชม.)</th><th>รวม OT (ชม.)</th><th>สถานะ</th>${admin()?'<th>จัดการ</th>':''}</tr></thead><tbody>${rows.map(r=>`<tr>${admin()?`<td>${selectionBox(r)}</td>`:''}<td>${date(r.date)}</td><td>${esc(r.nickname||r.name)}<small class="cell-sub">${esc(r.employeeId)}</small></td><td>${esc(clock(r.checkIn)||'—')}</td><td>${esc(clock(r.checkOut)||'—')}</td><td>${esc(r.late||0)}</td><td>${esc(r.shift)}</td>${['1.0','1.5','2.0','3.0'].map(k=>`<td>${esc(r.ot?.[k]||0)}</td>`).join('')}<td>${esc(r.worked||0)}</td><td>${esc(r.totalOt||0)}</td><td>${badge(r.status)}</td>${admin()?`<td><button class="outline small" data-action="edit-attendance" data-id="${esc(r.id)}">แก้ไข</button></td>`:''}</tr>`).join('')}</tbody></table></div>${attendanceCards(rows)}${all.length?'':'<p class="empty">ไม่พบรายการตามตัวกรอง · ล้างตัวกรองหรือเลือกช่วงวันที่อื่น</p>'}${server?serverPager('report',state.reportPage,state.reportPages,state.reportTotal):pagination('report',all,state.reportPage)}<p class="hint">เลือกอนุมัติได้เฉพาะรายการรออนุมัติที่ลงเวลาออกแล้ว และไม่ใช่รายการของตนเอง</p></section>${admin()&&state.editingId?editAttendanceForm():''}<section class="card"><div class="card-head"><h3>ประวัติวันลา</h3></div>${leaves.slice().reverse().map(leaveRow).join('')||'<p class="empty">ยังไม่มีคำขอลา</p>'}</section>`;
  }

  function calendarView(){
    const c=state.data.calendar||{},month=state.calendarMonth||today().slice(0,7),[year,num]=month.split('-').map(Number),days=new Date(year,num,0).getDate();
    const present=new Set((c.attendance||[]).map(r=>r.employeeId+'|'+r.date)),offDays=new Set((c.daysOff||[]).map(r=>r.employeeId+'|'+r.date));
    const holidayByDate=new Map((c.holidays||[]).map(h=>[h.date,h]));
    const leavesByUser=new Map(),deptByName=new Map((c.departmentDaysOff||[]).map(dept=>[dept.department,dept]));
    for(const leave of c.leaves||[]){if(!leavesByUser.has(leave.employeeId))leavesByUser.set(leave.employeeId,[]);leavesByUser.get(leave.employeeId).push(leave);}
    const start=new Date(year,num-1,1).getDay(),cells=Array.from({length:start},()=>'<div class="calendar-empty"></div>');
    for(let d=1;d<=days;d++){
      const day=`${month}-${String(d).padStart(2,'0')}`;
      const holiday=holidayByDate.get(day);
      const events=(c.users||[]).map(u=>{const key=u.id+'|'+day,leave=(leavesByUser.get(u.id)||[]).find(r=>r.start<=day&&r.end>=day),attended=present.has(key),off=offDays.has(key),weekday=['อาทิตย์','จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์'][new Date(day+'T00:00:00Z').getUTCDay()],dept=deptByName.get(u.department),routine=!!dept&&String(dept.days||'').split(',').map(x=>x.trim()).includes(weekday);return attended?{name:u.nickname||u.name,label:'มาทำงาน',kind:'present'}:holiday?null:leave?{name:u.nickname||u.name,label:'ลา',kind:'leave'}:off?{name:u.nickname||u.name,label:'หยุด',kind:'off'}:routine?{name:u.nickname||u.name,label:'หยุดประจำ',kind:'off'}:null;}).filter(Boolean);
      cells.push(`<div class="calendar-day"><b>${d}</b>${holiday?`<span class="calendar-event company-holiday" style="border-left:5px solid ${esc(/^#[0-9a-f]{6}$/i.test(holiday.color)?holiday.color:'#7040a0')}">${esc(holiday.name)}</span>`:''}${events.map(e=>`<span class="calendar-event ${e.kind}" title="${esc(e.name)} · ${esc(e.label)}">${esc(e.name)}</span>`).join('')}</div>`);
    }
    const options=(c.users||[]).filter(u=>u.status==='ใช้งาน'&&u.role!=='owner').map(u=>`<option value="${esc(u.id)}" ${u.id===state.user?.id?'selected':''}>${esc(u.name)} · ${esc(u.id)}</option>`).join('');
    const requests=(c.dayOffRequests||[]).slice().reverse(),current=requests.find(r=>r.employeeId===state.user?.id&&r.start===state.editingDayOff);
    return `<section class="card"><div class="card-head"><div><small>TEAM CALENDAR</small><h3>ปฏิทินทุกคน</h3></div><input id="calendarMonth" type="month" value="${esc(month)}" aria-label="เลือกเดือน"></div><div class="calendar-legend"><span class="present">มาทำงาน</span><span class="off">หยุด</span><span class="leave">ลา</span><span class="leave" style="border-left:5px solid #7040a0">วันหยุดบริษัท</span></div><div class="calendar-grid">${['อา','จ','อ','พ','พฤ','ศ','ส'].map(x=>`<div class="calendar-weekday">${x}</div>`).join('')}${cells.join('')}</div><p class="hint">แสดงวันที่มาทำงาน วันหยุดและวันลาที่อนุมัติแล้ว</p></section>${state.user?.role==='owner'?'':`<section class="card"><div class="card-head"><div><small>DAY OFF</small><h3>${current?'แก้ไขวันหยุด':'ขอวันหยุด'}</h3></div></div><form class="form" data-form="day-off"><div class="two">${admin()?`<label>พนักงาน<select name="userId" required>${options}</select></label>`:''}<label>วันเริ่ม<input type="date" name="start" value="${esc(current?.start||today())}" required></label><label>วันสิ้นสุด<input type="date" name="end" value="${esc(current?.end||today())}" required></label></div><label>หมายเหตุ:<input name="note" maxlength="200" value="${esc(current?.note||'')}"></label><button class="primary" type="submit">${current?'บันทึกการแก้ไข':'ส่งคำขอวันหยุด'}</button>${current?'<button class="outline" type="button" data-action="cancel-edit-day-off">ปิด</button>':''}</form><p class="hint">คำขอของพนักงานต้องรอหัวหน้าอนุมัติ</p></section>`}<section class="card"><div class="card-head"><div><small>DAY OFF REVIEW</small><h3>${admin()?'คำขอวันหยุดทั้งหมด':'คำขอวันหยุดของฉัน'}</h3></div></div>${requests.map(r=>`<div class="review"><div><b>${esc(r.name||r.employeeId)} · ${date(r.start||r.date)} – ${date(r.end||r.date)}</b><small>${esc(r.note||'วันหยุด')}</small></div><div class="row-actions">${badge(r.status||'อนุมัติ')}${admin()&&r.status==='รออนุมัติ'&&r.employeeId!==state.user?.id?`<button data-action="approve-day-off" data-user-id="${esc(r.employeeId)}" data-date="${esc(r.start||r.date)}">✓</button><button data-action="reject-day-off" data-user-id="${esc(r.employeeId)}" data-date="${esc(r.start||r.date)}">×</button>`:''}${r.employeeId===state.user?.id&&['รออนุมัติ','อนุมัติ'].includes(r.status)?`<button class="outline small" data-action="edit-day-off" data-date="${esc(r.start||r.date)}">แก้ไข</button>`:''}${(admin()||r.employeeId===state.user?.id)&&!['ยกเลิก','ไม่อนุมัติ'].includes(r.status)?`<button class="outline small danger" data-action="cancel-day-off" data-user-id="${esc(r.employeeId)}" data-date="${esc(r.start||r.date)}">ยกเลิก</button>`:''}</div></div>`).join('')||'<p class="empty">ยังไม่มีคำขอวันหยุด</p>'}</section>${state.user?.role==='owner'?'':leaveRequestForm()}`;
  }
  function editAttendanceForm(){
    const r=state.editingRow?.id===state.editingId?state.editingRow:[...(state.reportRows||[]),...(state.data.attendance||[])].find(row=>row.id===state.editingId);if(!r)return '';
    const context=state.editingContext,calendar={...state.data.calendar,...context},leave=(context?.privateLeaves||state.data.leaves||[]).find(x=>x.employeeId===r.employeeId&&x.start<=r.date&&x.end>=r.date&&['รออนุมัติ','อนุมัติ'].includes(x.status));
    const off=(calendar.dayOffRequests||[]).find(x=>x.employeeId===r.employeeId&&(x.start||x.date)<=r.date&&(x.end||x.date)>=r.date&&['รออนุมัติ','อนุมัติ'].includes(x.status));
    const holidays=(calendar.holidays||[]).filter(x=>x.date===r.date).map(x=>x.name).join(' / ');
    const daily=r.status==='ไม่อนุมัติ'?'ไม่อนุมัติ':r.checkIn?(holidays?'มาทำงานในวันหยุดบริษัท':'มาทำงาน'):holidays?'วันหยุดบริษัท':leave?.status==='อนุมัติ'?'ลา':off?.status==='อนุมัติ'?'หยุด':'ไม่มีบันทึก';
    const read=(label,value,field='')=>`<label>${label}<input value="${esc(value??'')}" ${field?`data-field="${field}"`:''} readonly></label>`;
    return `<section class="card" id="attendanceEditor"><div class="card-head"><div><small>EDIT ATTENDANCE</small><h3>แก้ข้อมูล · ${esc(r.name)} · ${date(r.date)}</h3></div><button class="outline small" data-action="cancel-edit">ปิด</button></div><form class="form" data-form="edit-attendance"><input type="hidden" name="id" value="${esc(r.id)}"><div class="two"><label>วันที่<input type="date" name="date" value="${esc(r.date)}" required></label>${read('รหัสพนักงาน',r.employeeId)}</div><div class="two">${read('ชื่อพนักงาน',r.name)}${read('ชื่อเล่น',r.nickname)}</div>${read('สถานะรายวัน',daily)}<div class="two"><label>เวลาเข้างาน<input type="time" name="checkIn" value="${esc(clock(r.checkIn))}" required></label><label>เวลาออกงาน<input type="time" name="checkOut" value="${esc(clock(r.checkOut))}"></label></div><div class="two"><label>สาย (นาที)<input type="number" name="late" min="0" value="${esc(Number.isFinite(Number(r.late))?Number(r.late):0)}" required></label><label>กะ<select name="shift">${(state.data.shifts||[]).map(x=>`<option value="${esc(x.name)}" ${r.shift===x.name?'selected':''}>${esc(x.name)}</option>`).join('')}</select></label></div><div class="two">${['1.0','1.5','2.0','3.0'].map(k=>`<label>OT ${k}x<input type="number" name="ot${k}" min="0" step="0.01" value="${esc(r.ot[k])}" required></label>`).join('')}</div><label class="inline-check"><input type="checkbox" name="autoOt" checked> คำนวณ OT 1.5x อัตโนมัติ (แก้ช่อง OT 1.5x เพื่อใช้ค่าที่กำหนดเอง)</label><div class="two">${read('รวมเวลาทำงาน',r.worked,'worked')}${read('รวม OT',r.totalOt,'totalOt')}</div><label>หมายเหตุการลงเวลา<input name="note" maxlength="300" value="${esc(r.note)}"></label>${read('สถานะการลงเวลา',r.status)}<div class="two">${read('ประเภทการลา',leave?.type||'')}${read('สถานะคำขอลา',leave?.status||'')}</div><div class="two">${read('หมายเหตุวันหยุด',off?.note||'')}${read('สถานะคำขอวันหยุด',off?.status||'')}</div>${read('วันหยุดบริษัท',holidays)}<p class="hint">ข้อมูลลา วันหยุด และวันหยุดบริษัทแสดงจากรายการต้นทาง หลังแก้เวลา ระบบคำนวณชั่วโมงทำงานและรวม OT ใหม่ แล้วส่งรายการกลับไปรออนุมัติ</p><label>เหตุผลการแก้ไข (AuditLog)<input name="reason" minlength="3" maxlength="300" required></label><button class="primary" type="submit">บันทึกการแก้ไข</button>${state.user.role==='owner'?`<button class="outline danger" type="button" data-action="delete-attendance" data-id="${esc(r.id)}">ลบรายการลงเวลา</button>`:''}</form></section>`;
  }
  function settingsView(){
    if(!admin())return accountSettings();
    const sections=[['employees','พนักงาน'],['faces','ใบหน้า'],['organization','แผนก / กะ / OT / วันลา'],['device','เครื่องสแกน / พื้นที่'],['account','บัญชี / บริษัท']];
    if(state.user?.role==='owner')sections.push(['backup','สำรองข้อมูล']);
    return `<nav class="section-tabs" aria-label="หมวดตั้งค่า">${sections.map(([id,label])=>`<button class="outline ${state.settingsSection===id?'active':''}" data-action="settings-section" data-section="${id}" aria-pressed="${state.settingsSection===id}">${label}</button>`).join('')}</nav>${state.settingsSection==='backup'&&state.user.role==='owner'?backupView():state.settingsSection==='employees'?adminSettings()+employeeDetailView():state.settingsSection==='faces'?faceEnrollmentView():state.settingsSection==='organization'?departmentsSettingsView()+shiftSettingsView()+policySettings()+leaveTypesView()+companyHolidayView():state.settingsSection==='device'?continuousPanel()+`<section class="card"><h3>เครื่องสแกนส่วนกลาง</h3>${state.user.role==='owner'?trackingButton():''}<p>เปิดสแกนต่อเนื่อง 6 ชั่วโมงบนเครื่องที่บริษัทดูแล</p><button class="primary" data-action="continuous-enable">เปิดโหมดสแกนต่อเนื่องบนเครื่องนี้</button></section>`+locationSettingsView():accountSettings()+(state.user.role==='owner'?brandingSettingsView():'')}`;
  }
  function shiftSettingsView(){
    const shifts=state.data.shifts||[];
    if(state.user.role!=='owner')return `<section class="card"><h3>กะการทำงาน</h3>${shifts.map(x=>`<div class="review"><b>${esc(x.name)}</b><small>${esc(x.start)} – ${esc(x.end)} · ${esc(x.breakMinutes)} นาที</small></div>`).join('')}</section>`;
    return `<section class="card"><h3>กะการทำงาน</h3>
      ${[...shifts,{}].map(x=>`<form class="form separated" data-form="shift">
        <div class="two"><label>รหัสกะ<input name="id" value="${esc(x.id)}" ${x.id?'readonly':''} required></label>
        <label>ชื่อกะ<input name="name" value="${esc(x.name)}" required></label></div>
        <div class="two"><label>เวลาเริ่ม<input name="start" type="time" value="${esc(clock(x.start))}" required></label>
        <label>เวลาสิ้นสุด<input name="end" type="time" value="${esc(clock(x.end))}" required></label></div>
        <label>เวลาพัก (นาที)<input name="breakMinutes" type="number" min="0" value="${esc(x.breakMinutes??0)}" required></label>
        <div class="actions"><button class="primary" type="submit">${x.id?'บันทึกกะ':'เพิ่มกะ'}</button>${x.id&&x.id!=='NORMAL'?`<button class="outline danger" type="button" data-action="remove-shift" data-id="${esc(x.id)}">ลบกะ</button>`:''}</div>
      </form>`).join('')}</section>`;
  }
  function accountSettings(){return `<section class="card"><h3>บัญชีของฉัน</h3><p>${esc(state.user?.name)} · ${esc(state.user?.id)}</p><form class="form" data-form="pin"><div class="two"><label>PIN เดิม<input type="password" name="oldPin" inputmode="numeric" required></label><label>PIN ใหม่ 6–12 หลัก<input type="password" name="newPin" inputmode="numeric" minlength="6" maxlength="12" required></label></div><button class="outline" type="submit">เปลี่ยน PIN</button></form></section>`;}

  function brandingSettingsView(){return `<section class="card"><div class="card-head"><div><small>COMPANY BRANDING</small><h3>ชื่อและโลโก้บริษัท</h3></div></div><form class="form" data-form="branding"><label>ชื่อบริษัท<input name="name" maxlength="80" value="${esc(state.branding.name)}" required></label><label>โลโก้บริษัท (ภาพ PNG/JPEG/WebP)<input name="logoFile" type="file" accept="image/png,image/jpeg,image/webp"></label>${state.branding.logo?`<div class="brand-preview"><img src="${esc(state.branding.logo)}" alt="โลโก้ปัจจุบัน"></div><label class="inline-check"><input name="removeLogo" type="checkbox"> ลบโลโก้ปัจจุบัน</label>`:''}<button class="primary" type="submit">บันทึกชื่อและโลโก้</button></form><p class="hint">โลโก้จะถูกย่อและเก็บในชีต Config เพื่อแสดงเหมือนกันทุกเครื่อง</p></section>`;}
  async function logoData(file){
    if(!file)return state.branding.logo||'';
    if(!/^image\/(png|jpeg|webp)$/.test(file.type))throw new Error('ใช้ไฟล์ภาพ PNG, JPEG หรือ WebP เท่านั้น');
    const url=URL.createObjectURL(file);
    try{const image=new Image();await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(new Error('เปิดไฟล์โลโก้ไม่ได้'));image.src=url;});
      const canvas=document.createElement('canvas'),scale=Math.min(1,256/Math.max(image.width,image.height));canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));const context=canvas.getContext('2d');context.fillStyle='#ffffff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(image,0,0,canvas.width,canvas.height);
      for(const quality of [0.85,0.7,0.55]){const data=canvas.toDataURL('image/jpeg',quality);if(data.length<=44000)return data;}throw new Error('โลโก้ใหญ่เกินไป กรุณาใช้ภาพขนาดเล็ก');
    }finally{URL.revokeObjectURL(url);}
  }
  function locationSettingsView(){const settings=state.data.settings||{};return `<section class="card"><div class="card-head"><div><small>LOCATION</small><h3>ตั้งค่าโลเคชัน</h3></div></div><form class="form" data-form="location"><div class="two"><label>ละติจูด<input name="Target Latitude" type="number" min="-90" max="90" step="any" value="${esc(settings['Target Latitude']??'')}" required></label><label>ลองจิจูด<input name="Target Longitude" type="number" min="-180" max="180" step="any" value="${esc(settings['Target Longitude']??'')}" required></label></div><label>รัศมีที่อนุญาต (กม.)<input name="Allowed Radius (KM)" type="number" min="0.01" max="100" step="0.01" value="${esc(settings['Allowed Radius (KM)']??0.5)}" required></label><div class="actions"><button class="outline" type="button" data-action="current-location">ใช้ตำแหน่งปัจจุบัน</button><button class="primary" type="submit">บันทึกโลเคชัน</button></div></form><p class="hint">เมื่อเปิดตรวจโลเคชัน ระบบจะปฏิเสธการลงเวลานอกพื้นที่</p>${state.user.role==='owner'?`<form class="form separated" data-form="scan-policy"><label class="inline-check"><input type="checkbox" name="Require Location" ${Number(settings['Require Location']??1)===1?'checked':''}> บังคับสแกนเฉพาะพื้นที่ทำงาน</label><p class="hint">ปิดเพื่อให้พนักงานสแกนจากทุกที่ได้</p><label>เวลารอก่อนเริ่มตรวจใบหน้า (วินาที)<input name="Scan Delay Seconds" type="number" min="0" max="15" step="1" value="${esc(settings['Scan Delay Seconds']??5)}" required></label><label>เวลาติดตามใบหน้าก่อนแสดงปุ่มยืนยัน (วินาที)<input type="number" name="Confirm Countdown Seconds" min="1" max="15" step="1" value="${esc(settings['Confirm Countdown Seconds']??3)}" required></label><button class="primary" type="submit">บันทึกการสแกน</button></form>`:''}</section>`;}
  function companyHolidayEditor(row={}){
    return `<form class="form separated" data-form="company-holiday-save">
      <input type="hidden" name="id" value="${esc(row.id||'')}">
      <label>ชื่อวันหยุด<input name="name" maxlength="100" required value="${esc(row.name||'')}"></label>
      <div class="two"><label>วันเริ่ม<input type="date" name="start" required value="${esc(row.start||today())}"></label>
      <label>วันสิ้นสุด<input type="date" name="end" required value="${esc(row.end||today())}"></label></div>
      <label>สีในปฏิทิน<input type="color" name="color" value="${esc(row.color||'#7040a0')}"></label>
      <label>หมายเหตุ<input name="note" maxlength="200" value="${esc(row.note||'')}"></label>
      ${row.id&&row.active?'<label><input type="checkbox" name="cancel"> ยกเลิกวันหยุด</label>':''}
      <button class="primary" type="submit">บันทึกวันหยุด</button></form>`;
  }
  function companyHolidayView(){
    if(state.user.role!=='owner')return '';
    const list=state.companyHolidayData;
    return `<details class="card" ${list?'open':''}><summary>วันหยุดบริษัท</summary>
      <form class="form" data-form="company-holiday-load"><label>ปี ค.ศ.<input name="year" type="number" min="1900" max="2199" value="${esc(list?.year||today().slice(0,4))}" required></label><button class="outline">ดูวันหยุด</button></form>
      ${list?list.rows.map(row=>`<details><summary>${esc(row.start)} · ${esc(row.name)}${row.active?'':' (ยกเลิก)'}</summary>${row.id?companyHolidayEditor(row):''}</details>`).join(''):''}
      <details><summary>เพิ่มวันหยุดบริษัท</summary>${companyHolidayEditor()}</details></details>`;
  }
  function entitlementView(u){
    if(state.user.role!=='owner'||u.role==='owner')return '';
    const info=state.entitlementData?.employeeId===u.id?state.entitlementData:null;
    return `<details ${info?'open':''}><summary>สิทธิ์วันลารายปี</summary>
      <form class="form" data-form="entitlements-load"><input type="hidden" name="employeeId" value="${esc(u.id)}"><label>ปี ค.ศ.<input name="year" type="number" min="1900" max="2199" value="${esc(info?.year||today().slice(0,4))}" required></label><button class="outline">ดูสิทธิ์</button></form>
      ${info?info.rows.map(r=>`<form class="form separated" data-form="entitlements-save">
        <input type="hidden" name="employeeId" value="${esc(u.id)}"><input type="hidden" name="year" value="${esc(info.year)}"><input type="hidden" name="typeId" value="${esc(r.typeId)}">
        <b>${esc(r.name)}</b><small>สิทธิ์ ${r.allowance??'ไม่จำกัด'} · ใช้ ${r.used} · รอ ${r.pending} · คงเหลือ ${r.basis==='request'?'ตามคำขอ':r.remaining??'ไม่จำกัด'}</small>
        ${r.typeId==='SICK'?'':'<label>สิทธิ์เฉพาะบุคคล (เว้นว่างเพื่อใช้ค่ากลาง)<input name="days" type="number" min="0" max="366" step="0.5" value="'+esc(r.override)+'"></label><button class="outline">บันทึกสิทธิ์</button>'}</form>`).join(''):''}</details>`;
  }
  function employeeDetailView(){
    const u=(state.data.users||[]).find(x=>x.id===state.editingEmployee);if(!u)return '';
    if(u.status!=='ใช้งาน')return `<section class="card" id="employeeDetail"><h3>${esc(u.name)} · ${esc(u.id)}</h3><p>วันที่ลาออก ${u.leftAt?date(u.leftAt):'—'}</p>${u.role!=='manager'||state.user.role==='owner'?`<button class="primary" data-action="rehire-employee" data-id="${esc(u.id)}">รับกลับเข้าทำงาน</button>`:''}</section>`;
    const attendance=state.employeeHistory?.attendance||(state.data.attendance||[]).filter(r=>r.employeeId===u.id).slice(-10).reverse(),leaves=state.employeeHistory?.leaves||(state.data.leaves||[]).filter(r=>r.employeeId===u.id).slice(-10).reverse();
    const editable=u.id!=='OWNER'&&u.status==='ใช้งาน'&&(u.role==='employee'||state.user.role==='owner');
    return `<section class="card" id="employeeDetail"><div class="card-head"><div><small>EMPLOYEE FILE</small><h3>${esc(u.name)} · ${esc(u.id)}</h3></div><button class="outline small" data-action="close-employee">ปิด</button></div><p class="hint">สถานะ ${esc(u.status)} · ใบหน้า ${esc(u.face?.status||'ยังไม่ลงทะเบียน')} ${u.face?.registeredAt?' · ลงทะเบียน '+esc(u.face.registeredAt):''}</p>${editable?`<form class="form" data-form="update-employee"><input type="hidden" name="userId" value="${esc(u.id)}"><div class="two"><label>ชื่อพนักงาน<input name="name" value="${esc(u.name)}" required></label><label>ชื่อเล่น<input name="nickname" value="${esc(u.nickname)}" required></label></div><div class="two"><label>แผนก<select name="department">${(state.data.departments||[]).map(d=>`<option value="${esc(d['ชื่อแผนก'])}" ${u.department===d['ชื่อแผนก']?'selected':''}>${esc(d['ชื่อแผนก'])}${d['สถานะ']!=='ใช้งาน'?' (ปิดใช้งาน)':''}</option>`).join('')}</select></label><label>กะ<select name="shiftId">${(state.data.shifts||[]).map(s=>`<option value="${esc(s.id)}" ${u.shift===s.id?'selected':''}>${esc(s.name)}</option>`).join('')}</select></label></div><label>บทบาท<select name="role"><option value="employee" ${u.role==='employee'?'selected':''}>พนักงาน</option>${state.user.role==='owner'?`<option value="manager" ${u.role==='manager'?'selected':''}>หัวหน้าแผนก / Admin</option>`:''}</select></label><label>หมายเหตุ<textarea name="notes" maxlength="1000">${esc(u.notes||'')}</textarea></label><button class="primary" type="submit">บันทึกข้อมูลพนักงาน</button></form>`:'<p class="hint">บัญชีนี้เปิดดูได้ แต่แก้บทบาท Admin ต้องใช้บัญชีเจ้าของธุรกิจ</p>'}${entitlementView(u)}<h4>ประวัติลงเวลาล่าสุด</h4>${attendance.map(r=>`<div class="review"><div><b>${date(r.date)} · ${esc(clock(r.checkIn)||'—')} – ${esc(clock(r.checkOut)||'—')}</b><small>สาย ${esc(Number.isFinite(Number(r.late))?Number(r.late):0)} นาที · OT ${esc(r.totalOt)} ชม. · ${esc(r.status)}</small></div></div>`).join('')||'<p class="empty">ยังไม่มีประวัติ</p>'}<h4>ประวัติวันลา</h4>${leaves.map(leaveRow).join('')||'<p class="empty">ยังไม่มีคำขอลา</p>'}</section>`;
  }
  function faceEnrollmentView(){
    const employees=(state.data.users||[]).filter(u=>['employee','manager'].includes(u.role)&&u.status==='ใช้งาน');
    return `<section class="card scan-card"><div class="card-head"><div><small>FACE REGISTRATION</small><h3>ลงทะเบียนใบหน้าพนักงาน</h3></div><span class="accent">◎</span></div><label>พนักงาน<select id="enrollEmployee" ${state.enrolling?'disabled':''}><option value="">เลือกพนักงาน</option>${employees.map(u=>`<option value="${esc(u.id)}" ${state.enrollTarget===u.id?'selected':''}>${esc(u.name)} · ${esc(u.id)} · ${esc(u.face?.status||'ยังไม่ลงทะเบียน')}</option>`).join('')}</select></label><div class="camera-frame ${state.enrollFrame}"><video id="enrollVideo" autoplay muted playsinline aria-label="ภาพกล้องลงทะเบียนใบหน้า"></video>${state.enrolling?'':'<div class="camera-idle">◎<small>เลือกพนักงานแล้วเปิดกล้อง</small></div>'}</div><p class="scan-status" id="enrollStatus">${esc(state.enrollStatus||'ยังไม่ได้เปิดกล้อง')}</p><div class="actions">${state.enrolling?'<button class="secondary" data-action="enroll-stop">ปิดกล้อง</button>':'<button class="primary" data-action="enroll-start">สแกนและลงทะเบียน</button>'}<button class="outline" data-action="revoke-face">ลบใบหน้าที่ลงทะเบียน</button></div><p class="hint">สแกนใบหน้าพนักงานที่เลือกเพียงคนเดียว เวกเตอร์ใบหน้าเก็บในชีต FaceTemplates และไม่เก็บภาพถ่าย</p></section>`;
  }
  function leaveTypesView(){
    const types=state.data.leaveTypes||[],current=types.find(t=>t.id===state.editingLeaveType)||null;
    return `<section class="card" id="leaveTypeEditor"><div class="card-head"><div><small>LEAVE TYPES</small><h3>ประเภทการลา</h3></div><button class="outline small" data-action="new-leave-type">เพิ่มประเภท</button></div>${types.map(t=>`<div class="review"><div><b>${esc(t.name)} · ${esc(t.id)}</b><small>${esc(t.days)} วัน/ปี · ${t.paid?'ได้รับค่าจ้าง':'ไม่รับค่าจ้าง'} · ${esc(t.status)}${t.expiresAt?' · หมดอายุ '+date(t.expiresAt):''}</small></div><button class="outline small" data-action="edit-leave-type" data-id="${esc(t.id)}">แก้ไข</button></div>`).join('')}<form class="form separated" data-form="leave-type"><h4>${current?'แก้ประเภทการลา':'เพิ่มประเภทการลา'}</h4><div class="two"><label>รหัสประเภทลา<input name="id" value="${esc(current?.id||'')}" pattern="[A-Za-z0-9_-]{2,24}" ${current?'readonly':''} required></label><label>ชื่อประเภทลา<input name="name" value="${esc(current?.name||'')}" maxlength="80" required></label></div><div class="two"><label>จำนวนวันต่อปี<input name="days" type="number" min="0" max="366" step="0.5" value="${esc(current?.days??6)}" required></label><label>ได้รับค่าจ้าง<select name="paid"><option value="true" ${current?.paid!==false?'selected':''}>ได้รับค่าจ้าง</option><option value="false" ${current?.paid===false?'selected':''}>ไม่รับค่าจ้าง</option></select></label></div><div class="two"><label>วันหมดอายุ (ถ้ามี)<input name="expiresAt" type="date" value="${esc(current?.expiresAt||'')}"></label><label>สถานะ<select name="status"><option value="ใช้งาน" ${current?.status!=='ปิดใช้งาน'?'selected':''}>ใช้งาน</option><option value="ปิดใช้งาน" ${current?.status==='ปิดใช้งาน'?'selected':''}>ปิดใช้งาน</option></select></label></div><div class="two"><label>รอบสิทธิ์<select name="basis"><option value="year">ต่อปี</option><option value="request" ${current?.basis==='request'?'selected':''}>ต่อคำขอ</option></select></label><label>หน่วยวัน<select name="unit"><option value="calendar">วันปฏิทิน</option><option value="work" ${current?.unit==='work'?'selected':''}>วันทำงาน</option></select></label></div><label>จำนวนวันที่ได้รับค่าจ้าง (เว้นว่างถ้าใช้เงื่อนไขเดิม)<input name="paidDays" type="number" min="0" max="366" step="0.5" value="${esc(current?.paidDays??'')}"></label><button class="primary" type="submit">บันทึกประเภทการลา</button></form><p class="hint">เมื่อประเภทลามีคำขอแล้ว ระบบจะไม่ให้เปลี่ยนชื่อ เพื่อรักษาประวัติและยอดสิทธิ์เดิม</p></section>`;
  }
  function departmentsSettingsView(){const ds=state.data.departments||[],owner=state.user?.role==='owner',users=state.data.users||[];return `<section class="card"><h3>แผนกและวันหยุดประจำ</h3>${ds.map(d=>{const referenced=users.some(u=>u.department===d['ชื่อแผนก']);return `<div class="department-row"><form class="form separated" data-form="department"><input type="hidden" name="id" value="${esc(d['รหัสแผนก'])}"><div class="two"><label>ชื่อแผนก<input name="name" value="${esc(d['ชื่อแผนก'])}" maxlength="60" ${owner?'':'disabled'}></label><label>วันหยุดประจำ<input name="primaryDayOff" value="${esc(d['วันหยุดหลัก']||'')}" maxlength="120" ${owner?'':'disabled'}></label></div><label>สถานะ<select name="status" ${owner?'':'disabled'}><option value="ใช้งาน" ${d['สถานะ']==='ใช้งาน'?'selected':''}>ใช้งาน</option><option value="ปิดใช้งาน" ${d['สถานะ']!=='ใช้งาน'?'selected':''}>ปิดใช้งาน</option></select></label><button class="outline" type="submit" ${owner?'':'disabled'}>บันทึก</button></form>${owner?`<button class="outline small danger" data-action="delete-department" data-id="${esc(d['รหัสแผนก'])}" ${referenced?'disabled title="มีประวัติหรือพนักงานอ้างอิง จึงปิดใช้งานแทนการลบ"':''}>ลบแผนก</button>`:''}</div>`;}).join('')}${owner?`<form class="form separated" data-form="department"><h4>เพิ่มแผนก</h4><div class="two"><label>รหัสแผนก<input name="id" pattern="[A-Za-z0-9_-]{2,24}" required></label><label>ชื่อแผนก<input name="name" maxlength="60" required></label></div><label>วันหยุดประจำ<input name="primaryDayOff" maxlength="120" placeholder="เช่น เสาร์,อาทิตย์"></label><input type="hidden" name="status" value="ใช้งาน"><button class="primary" type="submit">เพิ่มแผนก</button></form>`:''}<p class="hint">Office เริ่มต้นหยุดเสาร์และอาทิตย์; Warehouse ตั้งวันหยุดได้ตามตารางหน้างาน ย้ายพนักงานก่อนปิดแผนก และลบได้เมื่อไม่มีประวัติใช้งานเท่านั้น</p></section>`;}
  function exceptionReviewView(){const rows=(state.data.exceptions||[]).filter(x=>x['สถานะ']==='รออนุมัติ');return '<section class="card"><h3>คำขอลงเวลาแทนการสแกน</h3>'+(rows.length?rows.map(x=>'<div class="review"><div><b>'+esc(x['ชื่อพนักงาน'])+' · '+esc(x['รหัสพนักงาน'])+'</b><small>อ้าง '+esc(dateTime(x['เวลาที่อ้างอิง']))+' · ส่ง '+esc(dateTime(x['เวลาส่งคำขอ']))+' · '+esc(x['เหตุผล'])+'</small></div><div class="row-actions"><button data-action="approve-exception" data-id="'+esc(x['รหัสคำขอ'])+'">อนุมัติ</button><button data-action="reject-exception" data-id="'+esc(x['รหัสคำขอ'])+'">ปฏิเสธ</button></div></div>').join(''):'<p class="empty">ไม่มีคำขอรอพิจารณา</p>')+'</section>';}
  function adminSettings(){const allUsers=filteredEmployees();state.employeePage=Math.max(1,Math.min(state.employeePage,Math.ceil(allUsers.length/pageSize())||1));const users=pageRows(allUsers,state.employeePage),shifts=state.data.shifts||[],settings=state.data.settings||{};return `<section class="card"><div class="card-head"><div><small>EMPLOYEES</small><h3>พนักงานและบทบาท</h3></div><button class="outline small" data-action="add-employee">เพิ่มพนักงาน</button></div>${employeeFilters()}<p class="hint" role="status">พบ ${allUsers.length} คน</p>${state.generated?`<div class="credential"><b>บัญชีที่สร้าง: ${esc(state.generated.userId)}</b><p>PIN ชั่วคราว: <strong>${esc(state.generated.pin)}</strong></p><small>จด PIN นี้ให้พนักงานก่อนปิดหน้าจอ</small></div>`:''}${users.map(u=>`<div class="review"><div><button class="employee-link" data-action="open-employee" data-id="${esc(u.id)}">${esc(u.name)} · ${esc(u.nickname)}</button><small>${esc(u.id)} · ${esc(roleName(u.role))} · ${esc(u.shift||'—')} · ${esc(u.status)} · ใบหน้า: ${esc(u.face?.status||'ยังไม่ลงทะเบียน')}</small></div>${u.status==='ใช้งาน'&&state.user.role==='owner'&&u.id!=='OWNER'?`<button class="outline small" data-action="reset-pin" data-id="${esc(u.id)}">รีเซ็ต PIN</button>`:''}${u.status==='ใช้งาน'&&u.id!=='OWNER'&&(u.role!=='manager'||state.user.role==='owner')?`<button class="outline small danger" data-action="delete-employee" data-id="${esc(u.id)}">ลบ</button>`:''}</div>`).join('')||'<p class="empty">ไม่พบพนักงานตามตัวกรอง</p>'}${pagination('employee',allUsers,state.employeePage)}<details id="addEmployee"><summary>เพิ่มพนักงานใหม่</summary><form class="form separated" data-form="employee"><h4>เพิ่มพนักงาน</h4><div class="two"><label>รหัสพนักงาน:<input name="userId" value="${esc(state.data.nextEmployeeId||'NV0001')}" pattern="[A-Za-z0-9_-]{2,24}" required></label><label>ชื่อพนักงาน<input name="name" required></label></div><div class="two"><label>ชื่อเล่น<input name="nickname" required></label><label>แผนก<select name="department">${(state.data.departments||[]).filter(d=>d['สถานะ']==='ใช้งาน').map(d=>`<option value="${esc(d['ชื่อแผนก'])}">${esc(d['ชื่อแผนก'])}</option>`).join('')}</select></label></div><div class="two"><label>กะ<select name="shiftId">${shifts.filter(s=>s.status==='ใช้งาน').map(s=>`<option value="${esc(s.id)}" ${s.id==='NORMAL'?'selected':''}>${esc(s.name)}</option>`).join('')}</select></label><label>บทบาท<select name="role"><option value="employee">พนักงาน</option>${state.user.role==='owner'?'<option value="manager">หัวหน้าแผนก / Admin</option>':''}</select></label></div><label>หมายเหตุ<textarea name="notes" maxlength="1000"></textarea></label><button class="primary" type="submit">เพิ่มพนักงาน</button></form></details></section>`;}
  function policySettings(){const settings=state.data.settings||{};return `<section class="card"><div class="card-head"><div><small>OVERTIME POLICY</small><h3>ค่าพื้นฐาน OT</h3></div></div><form class="form" data-form="settings"><div class="two">${['OT 1.0x','OT 1.5x','OT 2.0x','OT 3.0x'].map(key=>`<label>${key}<input name="${key}" type="number" min="0" max="10" step="0.05" value="${esc(settings[key]??'')}" required></label>`).join('')}</div><div class="two"><label>ชั่วโมงทำงานมาตรฐาน<input name="ชั่วโมงทำงานมาตรฐาน" type="number" min="1" max="24" step="0.5" value="${esc(settings['ชั่วโมงทำงานมาตรฐาน']??8)}"></label><label>ผ่อนผันก่อนนับว่าสาย (นาที)<input name="Late Grace Minutes" type="number" min="0" max="120" step="1" value="${esc(settings['Late Grace Minutes']??0)}"></label></div><label>การปัดเศษ OT<select name="OT Rounding Mode"><option value="exact" ${settings['OT Rounding Mode']==='floor30'?'':'selected'}>คำนวณตามเวลาจริง</option><option value="floor30" ${settings['OT Rounding Mode']==='floor30'?'selected':''}>ปัดลงทุก 30 นาที</option></select></label><label>การมองเห็นประวัติพนักงาน<select name="Employee Visibility"><option value="self" ${settings['Employee Visibility']==='all'?'':'selected'}>พนักงานเห็นข้อมูลตนเอง</option><option value="all" ${settings['Employee Visibility']==='all'?'selected':''}>เปิดข้อมูลพนักงานที่เลือกให้ทุกคน</option></select></label><label>รหัสพนักงานที่เปิดให้เห็น (คั่นด้วยจุลภาค)<input name="Employee Visibility IDs" value="${esc(settings['Employee Visibility IDs']||'')}" placeholder="NV0001,NV0002"></label><button class="primary" type="submit">บันทึกการตั้งค่า</button></form><p class="hint">ระบบลง OT 1.5x หลังเวลาเลิกกะ OWNER/Admin แก้ OT แต่ละประเภทพร้อมเหตุผลได้ในรายการลงเวลา</p></section>`;}
  function render(){root.innerHTML=(state.developerMode?developerView():state.user&&state.data?shell():kioskView())+(state.message?`<div class="toast" role="status">${esc(state.message)}</div>`:'');lang?.localize(root);if(state.data?.readOnly&&!state.developerMode){root.querySelectorAll('form').forEach(form=>{if(['period-summary','api-url','report-filter','employee-filter','company-holiday-load','entitlements-load'].includes(form.dataset.form))return;form.querySelectorAll('input,select,textarea,button[type=submit]').forEach(el=>el.disabled=true);});root.querySelectorAll('button[data-action]').forEach(el=>{if(!['logout','export','load-range','open-employee','close-employee','toggle-theme','navigate','settings-section','clear-report-filter','clear-employee-filter','page-report','page-employee','page-approval','summary-month'].includes(el.dataset.action))el.disabled=true;});}}
  const xmlEscape=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
  function xlsxCell(cell){const x=cell&&typeof cell==='object'&&!Array.isArray(cell)?cell:{v:cell};const style=x.s==null?'':` s="${x.s}"`;const ref=x.r||'';if(x.f)return `<c r="${ref}"${style}><f>${xmlEscape(x.f)}</f><v>${Number(x.v)||0}</v></c>`;if(typeof x.v==='number'&&Number.isFinite(x.v))return `<c r="${ref}"${style}><v>${x.v}</v></c>`;if(x.v==null||x.v==='')return `<c r="${ref}"${style}/>`;return `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${xmlEscape(x.v)}</t></is></c>`;}
  function xlsxSheet(rows){const cols=[5.140625,6.140625,9.28515625,8.28515625,6.28515625,6.28515625,null,8.85546875,3.5703125,7.5703125,null,null,null,null,null,8.85546875,7.85546875,6.42578125,8.7109375,7.7109375,10,6.140625];return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane xSplit="1" ySplit="1" topLeftCell="B2" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><sheetFormatPr baseColWidth="10" defaultColWidth="0" defaultRowHeight="15"/><cols>${cols.map((w,i)=>w==null?'':`<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rows.map((row,i)=>`<row r="${i+1}">${row.map((v,j)=>xlsxCell({...((v&&typeof v==='object'&&!Array.isArray(v))?v:{v}),r:columnName(j+1)+(i+1)})).join('')}</row>`).join('')}</sheetData></worksheet>`;}
  function columnName(n){let out='';while(n){const r=(n-1)%26;out=String.fromCharCode(65+r)+out;n=Math.floor((n-1)/26);}return out;}
  const workbookStyles='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="3"><numFmt numFmtId="164" formatCode="d/m/yyyy"/><numFmt numFmtId="165" formatCode="h:mm:ss"/><numFmt numFmtId="166" formatCode="[h]:mm:ss"/></numFmts><fonts count="2"><font><sz val="10"/><name val="Angsana New"/><family val="2"/></font><font><b/><sz val="10"/><name val="Angsana New"/><family val="2"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFD1D1D1"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="3"><border/><border><left style="thin"><color rgb="FF000000"/></left><right style="thin"><color rgb="FF000000"/></right><bottom style="thin"><color rgb="FF000000"/></bottom><diagonal/></border><border><left style="thin"><color rgb="FF000000"/></left><bottom style="thin"><color rgb="FF000000"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="8"><xf numFmtId="0" fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf><xf numFmtId="164" fontId="0" fillId="0" borderId="1" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="165" fontId="0" fillId="0" borderId="1" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="166" fontId="0" fillId="0" borderId="1" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="2" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="1" fillId="2" borderId="2" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  function zipStore(files){
    const enc=new TextEncoder(),all=[],central=[];let offset=0;
    const u16=(v)=>[v&255,(v>>>8)&255],u32=(v)=>[v&255,(v>>>8)&255,(v>>>16)&255,(v>>>24)&255];
    const table=Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
    const crc=bytes=>{let c=0xffffffff;for(const x of bytes)c=table[(c^x)&255]^(c>>>8);return (c^0xffffffff)>>>0;};
    for(const [name,value] of files){const n=enc.encode(name),d=enc.encode(value),sum=crc(d),local=[0x50,0x4b,0x03,0x04,...u16(20),...u16(0),...u16(0),...u16(0),...u16(0),...u32(sum),...u32(d.length),...u32(d.length),...u16(n.length),...u16(0)];all.push(new Uint8Array([...local,...n,...d]));const c=[0x50,0x4b,0x01,0x02,...u16(20),...u16(20),...u16(0),...u16(0),...u16(0),...u16(0),...u32(sum),...u32(d.length),...u32(d.length),...u16(n.length),...u16(0),...u16(0),...u16(0),...u16(0),...u32(0),...u32(offset)];central.push(new Uint8Array([...c,...n]));offset+=local.length+n.length+d.length;}
    const size=central.reduce((n,x)=>n+x.length,0),end=new Uint8Array([0x50,0x4b,0x05,0x06,...u16(0),...u16(0),...u16(files.length),...u16(files.length),...u32(size),...u32(offset),...u16(0)]);return new Blob([...all,...central,end],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  }
  async function exportCsv(){
    const start=root.querySelector('#csvStart')?.value||state.reportStart||today().slice(0,7)+'-01',end=root.querySelector('#csvEnd')?.value||state.reportEnd||today(),employeeId=root.querySelector('#csvEmployee')?.value||state.reportEmployee||'';state.reportStart=start;state.reportEnd=end;state.reportEmployee=employeeId;
    if(!/^\d{4}-\d\d-\d\d$/.test(start)||!/^\d{4}-\d\d-\d\d$/.test(end)||end<start){notify('ช่วงวันที่ไม่ถูกต้อง');return;}
    const from=new Date(start+'T00:00:00Z'),to=new Date(end+'T00:00:00Z'),count=Math.round((to-from)/86400000)+1;if(count>366){notify('ส่งออกได้ครั้งละไม่เกิน 366 วัน');return;}
    try{
      const attendance=await NovaApi.call('attendanceRange',{start,end,employeeId});
      const metadata=state.data.release?await NovaApi.call('calendarRange',{start,end,metadataOnly:true}):null;
      const users=new Map((state.data.users||[]).map(u=>[u.id,u])),calendar={...state.data.calendar,...metadata},leaves=metadata?.privateLeaves||state.data.leaves||[],headers=['วันที่','รหัสพนักงาน','ชื่อพนักงาน','ชื่อเล่น','สถานะรายวัน','เวลาเข้างาน','เวลาออกงาน','สาย (นาที)','กะ','OT 1.0x','OT 1.5x','OT 2.0x','OT 3.0x','รวมเวลาทำงาน','รวม OT','หมายเหตุการลงเวลา','สถานะการลงเวลา','ประเภทการลา','สถานะคำขอลา','หมายเหตุวันหยุด','สถานะคำขอวันหยุด','วันหยุดบริษัท'];
      const excelDate=value=>Math.round((Date.parse(value+'T00:00:00Z')-Date.UTC(1899,11,30))/86400000),excelTime=(value,instant)=>{if(instant&&/^\d{4}-/.test(instant)){const d=new Date(instant);if(!Number.isNaN(d.getTime())){const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Bangkok',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(d).map(p=>[p.type,p.value]));return (Number(parts.hour)*3600+Number(parts.minute)*60+Number(parts.second))/86400;}}const m=String(value||'').match(/(\d{2}):(\d{2})(?::(\d{2}))?/);return m?(Number(m[1])*3600+Number(m[2])*60+(m[3]?Number(m[3]):0))/86400:null;};
      const rows=[headers.map((v,i)=>({v,s:i===21?7:0}))];
      const rosterById=new Map([...(users.values())].filter(u=>u.role!=='owner'&&u.status==='ใช้งาน'&&(!employeeId||u.id===employeeId)).map(u=>[u.id,u]));attendance.forEach(r=>{if((!employeeId||employeeId===r.employeeId)&&!rosterById.has(r.employeeId)){const known=users.get(r.employeeId)||{};rosterById.set(r.employeeId,{id:r.employeeId,name:r.name||known.name||'',nickname:r.nickname||known.nickname||'',role:known.role||'employee',status:known.status||'inactive',department:known.department||''});}});const roster=[...rosterById.values()],records=[], byEmployeeDay=new Map();
      for(const r of attendance){const key=r.employeeId+'|'+r.date;if(!byEmployeeDay.has(key))byEmployeeDay.set(key,[]);byEmployeeDay.get(key).push(r);}
      for(let t=from.getTime();t<=to.getTime();t+=86400000){const day=new Date(t).toISOString().slice(0,10);for(const user of roster){const found=byEmployeeDay.get(user.id+'|'+day)||[];if(found.length)found.forEach(r=>records.push(r));else records.push({employeeId:user.id,name:user.name,nickname:user.nickname,date:day,checkIn:'',checkOut:'',late:null,shift:'',ot:null,worked:null,totalOt:null,note:'',status:'',synthetic:true});}}
      const reportByEmployee=items=>{const groups=new Map();for(const item of items){if(!groups.has(item.employeeId))groups.set(item.employeeId,[]);groups.get(item.employeeId).push(item);}return groups;};
      const exportLeaves=reportByEmployee(leaves),exportOff=reportByEmployee(calendar.dayOffRequests||[]),exportDaysOff=new Set((calendar.daysOff||[]).map(r=>r.employeeId+'|'+r.date));
      const holidayDates=new Map((calendar.holidays||[]).map(h=>[h.date,h]));
      records.forEach(r=>{const leave=(exportLeaves.get(r.employeeId)||[]).find(x=>x.employeeId===r.employeeId&&x.start<=r.date&&x.end>=r.date&&['รออนุมัติ','อนุมัติ'].includes(x.status)),off=(exportOff.get(r.employeeId)||[]).find(x=>x.employeeId===r.employeeId&&(x.start||x.date)<=r.date&&(x.end||x.date)>=r.date&&['รออนุมัติ','อนุมัติ'].includes(x.status)),dayOff=exportDaysOff.has(r.employeeId+'|'+r.date),holiday=holidayDates.get(r.date),user=users.get(r.employeeId),dept=(calendar.departmentDaysOff||[]).find(x=>x.department===user?.department),weekdays=['อาทิตย์','จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์'],rest=String(dept?.days||'').split(',').map(x=>x.trim()).includes(weekdays[new Date(r.date+'T00:00:00Z').getUTCDay()]),daily=r.status==='ไม่อนุมัติ'?'ไม่อนุมัติ':r.checkIn?(holiday?'มาทำงานในวันหยุดบริษัท':'มาทำงาน'):holiday?'วันหยุดบริษัท':leave?.status==='อนุมัติ'?'ลา':off?.status==='อนุมัติ'||dayOff?'หยุด':rest?'หยุด':'ไม่มีบันทึก',ot=r.ot?['1.0','1.5','2.0','3.0'].map(k=>Number(r.ot?.[k]||0)):['','','',''],worked=r.checkIn&&r.checkOut?Number(r.worked||0)/24:null;
        const vals=[{v:excelDate(r.date),s:3},r.employeeId,r.name||user?.name||'',r.nickname||user?.nickname||'',daily,{v:excelTime(r.checkIn,r.checkInAt),s:4},{v:excelTime(r.checkOut,r.checkOutAt),s:4},r.checkIn?Number(r.late||0):null,r.shift||'',...ot,{v:worked,s:5},r.checkOut?{v:Number(r.totalOt??ot.reduce((a,b)=>a+Number(b||0),0)),f:`SUM(J${rows.length+1}:M${rows.length+1})`,s:1}:null,r.note||'',r.status||'',leave?.type||'',leave?.status||'',off?.note||'',off?.status||(dayOff?'อนุมัติ':''),holiday?.name||''];
        vals.forEach((v,i)=>{if(v&&typeof v==='object'&&!Array.isArray(v)){if(v.s==null)v.s=(i>=1&&i<=4)?2:i===21?6:1;}else vals[i]={v,s:(i>=1&&i<=4)?2:i===21?6:1};});rows.push(vals);
      });
      const sheetName=('Attendance_'+start.replaceAll('-','')+'-'+end.replaceAll('-','')).slice(0,31),files=[['[Content_Types].xml','<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],['_rels/.rels','<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],['xl/workbook.xml',`<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${xmlEscape(sheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`],['xl/_rels/workbook.xml.rels','<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],['xl/styles.xml',workbookStyles],['xl/worksheets/sheet1.xml',xlsxSheet(rows)]];
      const blob=zipStore(files),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;const rawCompany=String(state.branding.name||'finance.smartacc101@gmail.com').trim(),companyPrefix=rawCompany==='finance.smartacc101@gmail.com'?'finance.smartacc101':rawCompany.replace(/[\\/:*?"<>|]/g,'_').replace(/\s+/g,'_');a.download=`${companyPrefix}_Attendance_${start}_${end}${employeeId?'_'+employeeId:''}.xlsx`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch(error){notify(error.message||'ส่งออกไม่สำเร็จ');}
  }

  root.addEventListener('click',async e=>{
    const fallbackSummary=e.target.closest?.('details[data-kiosk-fallback] > summary,details[data-scan-fallback] > summary');if(fallbackSummary&&writeUnresolved()){e.preventDefault();notify('มีรายการลงเวลารอผล · ส่งรายการเดิมให้สำเร็จก่อน');return;}
    const rangeTrigger=e.target.closest?.('[data-range-open]');
    if(rangeTrigger){NovaRelease.openRange(rangeTrigger.closest('[data-range]'),today(),tr);return;}
    const tab=e.target.closest('[data-tab]');if(tab){if(state.tab===tab.dataset.tab){if(state.tab==='approvals'){await loadActivePage();render();}return;}if(state.tab==='scan')stopScan();if(state.tab==='settings')stopEnrollment();state.selectedAttendance=[];state.batchResult=null;state.tab=tab.dataset.tab;render();await loadActivePage();if(state.data?.release)render();window.scrollTo(0,0);return;}
    const btn=e.target.closest('[data-action]');if(!btn)return;
    const action=btn.dataset.action,id=btn.dataset.id;
    if(action==='approval-kind'){Object.assign(state,{approvalKind:btn.dataset.kind,approvalPage:1,approvalData:null,batchEditing:false,selectedAttendance:[],batchResult:null});render();if(state.approvalKind!=='exceptions')await loadActivePage();render();return;}
    if(action==='batch-edit'||action==='cancel-batch-edit'){state.batchEditing=action==='batch-edit';render();return;}
    if(action==='data-preview-cancel'){state.dataPreview=null;render();return;}
    if(action==='data-preview-commit')return commitDataPreview();
    if(action==='download-saved-backup'){
      if(state.busy||!state.dataResult?.backup)return;
      setBusy(true);
      try{NovaRelease.downloadBackup(await NovaApi.call('downloadBackupFile',state.dataResult.backup));}
      catch(error){notify(error.message);}
      finally{setBusy(false);}
      return;
    }
    if(action==='rehire-employee'){if(!confirm(tr('ยืนยันรับพนักงานกลับเข้าทำงาน?')))return;return request('rehireEmployee',{userId:id},r=>{state.generated=r;});}
    if(action==='remove-shift'){if(!confirm(tr('ยืนยันลบกะนี้?')))return;return request('saveShift',{id,remove:true});}
    if(action==='reset-scan-intent')return resetScanIntent();
    if(action==='toggle-theme'){if(state.kioskPhase==='scanning'||state.kioskPhase==='identifying'){stopKiosk();state.kioskStatus='ยกเลิกผลสแกนเมื่อเปลี่ยนธีม · กดเริ่มสแกนอีกครั้ง';}if(state.scanPhase==='scanning'||state.scanPhase==='identifying'){stopScan();state.faceStatus='ยกเลิกผลสแกนเมื่อเปลี่ยนธีม · กดเปิดกล้องอีกครั้ง';}state.theme=state.theme==='dark'?'light':'dark';applyTheme(true);render();return;}
    if(action==='navigate'){
      stopScan();stopEnrollment();state.selectedAttendance=[];state.batchResult=null;
      const target=btn.dataset.target;
      if(['employees','faces','organization','device','account','backup'].includes(target)){state.tab='settings';state.settingsSection=target;}else state.tab=target;
      render();await loadActivePage();if(state.data?.release)render();window.scrollTo(0,0);return;
    }
    if(action==='settings-section'){stopEnrollment();state.settingsSection=btn.dataset.section;state.editingEmployee='';render();window.scrollTo(0,0);return;}
    if(action==='add-employee'){const details=root.querySelector('#addEmployee');if(details){details.open=true;details.scrollIntoView?.({behavior:'smooth',block:'start'});}return;}
    if(action==='summary-month'){const value=root.querySelector('#summaryMonth')?.value;if(!/^\d{4}-\d\d$/.test(value||'')){notify('กรุณาเลือกเดือน');return;}state.summaryMonth=value;const [y,m]=value.split('-').map(Number),end=value+'-'+new Date(y,m,0).getDate();return loadSummary(value+'-01',end);}
    if(action==='approve-selected')return approveSelected();
    if(action==='clear-selection'){state.selectedAttendance=[];render();return;}
    if(action==='page-report'||action==='page-employee'||action==='page-approval'){state[action==='page-report'?'reportPage':action==='page-employee'?'employeePage':'approvalPage']=Math.max(1,Number(btn.dataset.page)||1);state.selectedAttendance=[];state.batchEditing=false;await loadActivePage();render();return;}
    if(action==='clear-report-filter'){Object.assign(state,{reportRows:null,reportStart:'',reportEnd:'',reportEmployee:'',reportQuery:'',reportDepartment:'',reportStatus:'',reportPage:1,selectedAttendance:[],batchResult:null});await loadActivePage();render();return;}
    if(action==='clear-employee-filter'){Object.assign(state,{employeeQuery:'',employeeDepartment:'',employeeRole:'',employeeStatus:'',employeeFace:'',employeePage:1});render();return;}
    if(action==='toggle-tracking'){
      if(trackingLocked())return;
      const restart=state.kioskScanning;
      if(restart)stopKiosk();
      if(state.scanning){stopScan();state.faceStatus='เลือกโหมดแล้ว กดเปิดกล้องเพื่อสแกน';}
      trackEnabled=!trackEnabled;
      localStorage.setItem('nova_face_tracking',trackEnabled?'on':'off');
      render();
      if(restart)await startKiosk();
      return;
    }
    if(action==='sound-unlock'){soundUnlock();return;}

    if(action==='delete-department'){if(!confirm('ยืนยันลบแผนกนี้?'))return;return request('deleteDepartment',{id});}
    if(action==='approve-exception'||action==='reject-exception'){const reason=prompt('หมายเหตุการพิจารณา (เว้นว่างได้)')||'';return request('reviewAttendanceException',{id:id,status:action==='approve-exception'?'อนุมัติ':'ไม่อนุมัติ',reason:reason});}
    if(action==='open-login'){if(state.kioskPhase==='confirming'||state.scanPhase==='confirming'){notify('กำลังส่งรายการลงเวลา · รอผลก่อนเปลี่ยนหน้า');return;}stopKiosk();if(NovaApi.token()){try{await refresh();if(!state.scanPending)state.tab='home';state.loginOpen=false;render();return;}catch{NovaApi.clearToken();}}state.loginOpen=true;render();fillRememberedLogin();return;}
    if(action==='close-login'){if(writeUnresolved()){notify('มีรายการลงเวลารอผล · ส่งรายการเดิมให้สำเร็จก่อน');return;}state.loginOpen=false;state.lastActivity=Date.now();render();startKiosk();return;}
    if(action==='wake-kiosk'){state.kioskSleeping=false;state.lastActivity=Date.now();render();startKiosk();return;}
    if(action==='kiosk-scan'){if(writeUnresolved())return;state.lastActivity=Date.now();startKiosk();return;}
    if(action==='continuous-resolve'){
      if(!admin()||!confirm('ตรวจสอบกับเซิร์ฟเวอร์ก่อนยกเลิกรายการรอส่งนี้? ถ้าบันทึกสำเร็จแล้ว ระบบจะเก็บผลสำเร็จเดิม'))return;
      const job=NovaContinuous.pending().find(r=>r.idempotencyKey===id);if(!job)return;
      setBusy(true);try{await NovaContinuous.resolve(job);notify('ตรวจสอบรายการกับเซิร์ฟเวอร์แล้ว');}catch(error){notify(error.message);}finally{setBusy(false);}return;
    }
    if(action==='continuous-retry'){void NovaContinuous.drain();return;}
    if(action==='continuous-enable'){
      if(!admin()||state.busy)return;
      if(!NovaContinuous.supported()){notify('กรุณาใช้เบราว์เซอร์รุ่นใหม่ที่รองรับคิวสแกนต่อเนื่อง');return;}
      if(writeUnresolved()){notify('กรุณาส่งรายการเดิมให้สำเร็จก่อน');return;}
      if(NovaContinuous.pending().length){notify('กรุณาส่งคิวเดิมให้สำเร็จก่อนเปิดรอบใหม่');void NovaContinuous.drain();return;}
      setBusy(true);
      try{
        const location=await currentLocation();
        const roster=await NovaApi.call('continuousRoster',{location});
        continuousRoster={...roster,apiUrl:NovaApi.url(),receivedAt:performance.now(),lastConfirmed:{}};
        stopScan();stopEnrollment();stopKiosk();NovaApi.clearToken();state.user=null;state.data=null;state.loginOpen=false;state.kioskSleeping=false;state.kioskPending=null;state.kioskPhase='idle';render();setTimeout(()=>startKiosk(),100);
      }catch(error){notify(error.message);}finally{setBusy(false);}return;
    }
    if(action==='kiosk-cancel'){if(writeUnresolved())return;const pending=state.kioskPending;state.kioskPending=null;state.kioskPhase='idle';state.kioskResult=null;state.kioskStatus='ยกเลิกแล้ว กำลังสแกนใหม่';state.kioskFrame='';state.lastActivity=Date.now();render();if(pending?.pendingToken)NovaApi.call('publicCancel',{pendingToken:pending.pendingToken}).catch(()=>{});startKiosk();return;}
    if(action==='kiosk-confirm'&&state.kioskPending?.local){await confirmContinuous(state.kioskPending);return;}
    if(action==='kiosk-confirm'){const pending=state.kioskPending;if(!pending||state.busy)return;if(pending.local){if(Date.now()-pending.recognizedAt>60000){state.kioskPending=null;state.kioskPhase='idle';render();await startKiosk();return;}await confirmContinuous(pending);return;}state.kioskPhase='confirming';state.kioskStatus='กำลังส่งเวลา…';setBusy(true);render();try{const location=await verifiedLocation(true);const resultPromise=NovaApi.call('publicConfirm',{pendingToken:pending.pendingToken,employeeId:pending.employeeId,name:pending.name,nickname:pending.nickname,location,finalDescriptor:pending.finalDescriptor});state.outboxIntent=NovaApi.outbox?.()||state.outboxIntent;const result=await resultPromise;state.kioskPending=null;state.outboxIntent=null;state.kioskPhase='success';state.kioskResult=result;state.kioskFrame='scan-ok';state.kioskStatus='บันทึกเวลาสำเร็จ · Apps Script ยืนยันแล้ว';state.lastActivity=Date.now();render();beep();sayScanResult(result);}catch(error){state.outboxIntent=NovaApi.outbox?.()||null;state.verifiedLocationAt=0;state.scanConfigAt=0;let status=error.message||'บันทึกไม่สำเร็จ';if(error.code==='PENDING_EXPIRED'||error.code==='DEFINITIVE_NO_WRITE'){if(error.code==='DEFINITIVE_NO_WRITE')NovaApi.call('publicCancel',{pendingToken:pending.pendingToken}).catch(()=>{});state.kioskPending=null;state.kioskPhase='error';status=error.code==='PENDING_EXPIRED'?'รายการเดิมหมดอายุและยังไม่ได้บันทึก · กรุณาสแกนใหม่':status+' · ไม่มีการบันทึกเวลา สามารถสแกนใหม่ได้';}else if(state.outboxIntent?.action==='confirmFace'){state.kioskPending=null;state.kioskPhase='idle';status='รายการเดิมเป็นการสแกนหลังเข้าสู่ระบบ · เข้าสู่บัญชี '+String(state.outboxIntent.employeeId||'พนักงาน')+' เพื่อส่งซ้ำ';}else{state.kioskPhase=state.outboxIntent?'retry':'confirm';if(state.outboxIntent)status='รอส่ง · '+status;}state.kioskFrame='scan-error';state.kioskStatus=status;render();}finally{setBusy(false);}return;}
    if(action==='logout'){if(state.kioskPhase==='confirming'||state.scanPhase==='confirming')return;stopScan();stopEnrollment();NovaApi.clearToken();resetPrivateViews();state.user=null;state.data=null;state.generated=null;state.lastActivity=Date.now();restoreOutbox();render();startKiosk();return;}
    if(action==='edit-leave'){state.editingLeaveId=id;state.tab='leave';render();root.querySelector('#leaveEditor')?.scrollIntoView?.({behavior:'smooth'});return;}
    if(action==='cancel-edit-leave'){state.editingLeaveId='';render();return;}
    if(action==='cancel-leave'){if(!confirm('ยืนยันยกเลิกคำขอลานี้?'))return;return request('cancelLeave',{id});}
    if(action==='edit-day-off'){state.editingDayOff=btn.dataset.date;render();return;}
    if(action==='cancel-edit-day-off'){state.editingDayOff='';render();return;}
    if(action==='approve-day-off')return request('reviewDayOff',{userId:btn.dataset.userId,date:btn.dataset.date,status:'อนุมัติ'});
    if(action==='reject-day-off')return request('reviewDayOff',{userId:btn.dataset.userId,date:btn.dataset.date,status:'ไม่อนุมัติ'});
    if(action==='cancel-day-off'){if(!confirm('ยืนยันยกเลิกวันหยุดนี้?'))return;return request('cancelDayOff',{userId:btn.dataset.userId,date:btn.dataset.date});}
    if(action==='current-location'){navigator.geolocation?.getCurrentPosition(pos=>{const form=root.querySelector('[data-form=location]');if(form){form.elements['Target Latitude'].value=pos.coords.latitude;form.elements['Target Longitude'].value=pos.coords.longitude;}},error=>notify(error.message));return;}
    if(action==='delete-attendance'){if(state.user?.role!=='owner'||!confirm('ยืนยันลบรายการลงเวลานี้?'))return;const reason=prompt('เหตุผลการลบรายการลงเวลา (อย่างน้อย 3 ตัวอักษร)');if(reason===null)return;if(await request('deleteAttendance',{id,reason})){state.editingId='';render();}return;}
    if(action==='cancel-edit'){state.editingId='';render();return;}
    if(action==='open-employee'){state.tab='settings';state.settingsSection='employees';state.editingEmployee=id;state.employeeHistory=null;render();
      if(state.data.release){try{const history=await NovaApi.call('employeeRecent',{employeeId:id});if(state.editingEmployee===id){state.employeeHistory=history;render();}}catch(error){notify(error.message);}}root.querySelector('#employeeDetail')?.scrollIntoView?.({behavior:'smooth'});return;}
    if(action==='close-employee'){state.editingEmployee='';render();return;}
    if(action==='edit-attendance'){state.editingId=id;state.editingRow=[...(state.approvalData?.rows||[]),...(state.reportRows||[]),...(state.data.attendance||[])].find(r=>r.id===id);state.tab='history';state.editingContext=null;
      const day=state.editingRow?.date;
      if(state.data.release&&day){
        try{const context=await NovaApi.call('calendarRange',{start:day,end:day,metadataOnly:true});
          if(state.editingId===id)state.editingContext=context;
        }catch(error){notify(error.message);}
      }
      await loadActivePage();render();root.querySelector('#attendanceEditor')?.scrollIntoView?.({behavior:'smooth'});return;}
    if(action==='new-leave-type'||action==='edit-leave-type'){state.settingsSection='organization';state.editingLeaveType=action==='edit-leave-type'?id:'';render();root.querySelector('#leaveTypeEditor')?.scrollIntoView?.({behavior:'smooth'});return;}
    if(action==='delete-employee'){const reason=prompt(`เหตุผลการลบพนักงาน ${id}`);if(reason===null)return;return request('deleteEmployee',{userId:id,reason});}
    if(action==='ping'){try{const r=await NovaApi.call('ping');notify(r.pong?'เชื่อมต่อ Apps Script สำเร็จ':'API ไม่ตอบรับ');}catch(error){notify(error.message);}return;}
    if(action==='enroll-stop'){stopEnrollment();state.enrollStatus='ปิดกล้องแล้ว';render();return;}
    if(action==='enroll-start'){
      if(!admin())return;
      const userId=root.querySelector('#enrollEmployee')?.value;
      if(!userId){notify('เลือกพนักงานก่อนลงทะเบียน');return;}
      stopEnrollment();state.enrollTarget=userId;state.enrolling=true;state.enrollFrame='';state.enrollStatus='กำลังเริ่มสแกน…';const sequence=state.enrollSequence;render();
      try{
        const descriptor=await NovaFace.start(root.querySelector('#enrollVideo'),status=>{if(sequence!==state.enrollSequence)return;state.enrollStatus=status;const label=root.querySelector('#enrollStatus');if(label)label.textContent=status;},{samples:2});
        if(sequence!==state.enrollSequence)return;
        state.enrolling=false;state.enrollStatus='สแกนสำเร็จ กำลังบันทึก…';render();
        if(await request('enrollFace',{userId,descriptor})){state.enrollFrame='scan-ok';state.enrollStatus='เก็บข้อมูลใบหน้าลง FaceTemplates สำเร็จ';render();beep();}
        else{state.enrollFrame='scan-error';state.enrollStatus='เก็บข้อมูลใบหน้าไม่สำเร็จ โปรดตรวจข้อความแจ้งเตือน';render();}
      }catch(error){if(sequence===state.enrollSequence){state.enrolling=false;state.enrollFrame='scan-error';state.enrollStatus=error.message||'ลงทะเบียนไม่สำเร็จ';render();}}
      return;
    }
    if(action==='revoke-face'){
      if(!admin())return;
      const userId=root.querySelector('#enrollEmployee')?.value;
      if(!userId){notify('เลือกพนักงานก่อน');return;}
      if(!confirm(`ยืนยันลบข้อมูลใบหน้าของ ${userId}?`))return;
      const reason=prompt('เหตุผลการลบข้อมูลใบหน้า');if(reason===null)return;
      state.enrollTarget=userId;
      return request('revokeFace',{userId,reason});
    }
    if(action==='scan-cancel'){if(writeUnresolved())return;const pending=state.scanPending;state.scanPending=null;state.scanPhase='idle';state.faceStatus='ยกเลิกแล้ว กำลังสแกนใหม่';state.scanFrame='';render();if(pending)NovaApi.call('cancelFace',{pendingToken:pending.pendingToken}).catch(()=>{});root.querySelector('[data-action=scan-start]')?.click();return;}
    if(action==='scan-confirm'){const pending=state.scanPending;if(!pending||state.busy)return;state.scanPhase='confirming';setBusy(true);state.faceStatus='กำลังส่งเวลา…';render();try{const location=await verifiedLocation(true);const resultPromise=NovaApi.call('confirmFace',{pendingToken:pending.pendingToken,employeeId:pending.employeeId||state.user.id,name:pending.name||state.user.name,nickname:pending.nickname||state.user.nickname,location,finalDescriptor:pending.finalDescriptor});state.outboxIntent=NovaApi.outbox?.()||state.outboxIntent;const result=await resultPromise;state.scanPending=null;state.outboxIntent=null;state.scanPhase='success';state.scanFrame='scan-ok';state.faceStatus='บันทึกเวลาสำเร็จ · '+(result.action==='clockIn'?'เข้างาน':'ออกงาน')+' '+result.time;const attendance=state.data?.attendance||(state.data.attendance=[]);let localRow=attendance.find(r=>r.id===result.id)||(result.action==='clockOut'?attendance.find(r=>r.employeeId===state.user.id&&r.checkIn&&!r.checkOut&&r.status!=='ไม่อนุมัติ'):null);if(result.action==='clockOut'&&!localRow){localRow={id:result.id,employeeId:state.user.id,name:state.user.name,nickname:state.user.nickname,date:result.date,checkIn:result.checkIn,checkInAt:result.checkInAt,shift:result.shift,late:0,ot:{'1.0':0,'1.5':0,'2.0':0,'3.0':0},note:''};attendance.push(localRow);}if(result.action==='clockIn'){localRow={id:result.id,employeeId:state.user.id,name:state.user.name,nickname:state.user.nickname,date:result.date,checkIn:result.checkIn||result.time,checkOut:'',checkInAt:result.checkInAt,late:Number(result.late||0),shift:result.shift||'',ot:{'1.0':0,'1.5':0,'2.0':0,'3.0':0},worked:0,totalOt:0,note:'',status:'รออนุมัติ'};attendance.push(localRow);}if(localRow){localRow.date=result.date||localRow.date;localRow.late=Number(result.late??localRow.late??0);localRow.checkIn=result.checkIn??localRow.checkIn;localRow.checkOut=result.checkOut||'';localRow.checkInAt=result.checkInAt??localRow.checkInAt;localRow.checkOutAt=result.checkOutAt||'';localRow.shift=result.shift||localRow.shift;localRow.worked=Number(result.worked||localRow.worked||0);localRow.totalOt=Number(result.overtime||0);localRow.ot={'1.0':0,'1.5':Number(result.overtime||0),'2.0':0,'3.0':0};localRow.status='รออนุมัติ';}render();beep();sayScanResult({...result,nickname:state.user.nickname});}catch(error){state.outboxIntent=NovaApi.outbox?.()||null;state.verifiedLocationAt=0;state.scanConfigAt=0;if(error.code==='PENDING_EXPIRED'||error.code==='DEFINITIVE_NO_WRITE'){if(error.code==='DEFINITIVE_NO_WRITE')NovaApi.call('cancelFace',{pendingToken:pending.pendingToken}).catch(()=>{});state.scanPending=null;state.scanPhase='error';state.faceStatus=error.code==='PENDING_EXPIRED'?'รายการเดิมหมดอายุและยังไม่ได้บันทึก · กรุณาสแกนใหม่':(error.message||'เซิร์ฟเวอร์ปฏิเสธก่อนบันทึก · กรุณาสแกนใหม่');}else{state.scanPhase=state.outboxIntent?'retry':'confirm';state.faceStatus='รอส่ง · '+(error.message||'บันทึกไม่สำเร็จ');}if(!NovaApi.token()&&state.scanPending){state.user=null;state.data=null;state.loginOpen=true;}state.scanFrame='scan-error';render();}finally{setBusy(false);}return;}
    if(action==='scan-stop'){stopScan();state.faceStatus='ปิดกล้องแล้ว';render();return;}
    if(action==='scan-start'){
      if(state.user?.role==='owner'||writeUnresolved()||['identifying','confirming','retry'].includes(state.scanPhase))return;
      stopScan();state.scanning=true;state.scanPhase='scanning';state.scanFrame='';state.faceStatus='กำลังเริ่มสแกน…';const sequence=state.scanSequence;render();
      try{
        const location=await verifiedLocation();if(sequence!==state.scanSequence)return;
        const video=root.querySelector('#scanVideo');
        const status=text=>{if(sequence!==state.scanSequence)return;state.faceStatus=text;const label=root.querySelector('#scanStatus');if(label)label.textContent=tr(text);};
        const tracker=tracking(video,location,status,false);
        let descriptor;
        try{descriptor=await NovaFace.start(video,status,{delaySeconds:state.scanConfig.delaySeconds,track:tracker?.track});}
        finally{if(cameraTracker===tracker)stopTracker();}
        if(tracker&&sequence===state.scanSequence){
          state.scanning=false;state.scanPending=descriptor;state.scanPhase='confirm';
          state.faceStatus='ตรวจชื่อแล้วกดยืนยันเพื่อลงเวลา';render();
          return;
        }
        if(sequence!==state.scanSequence)return;
        stopTracker();NovaFace.stop();state.scanning=false;state.scanPhase='identifying';state.faceStatus='กำลังตรวจสอบใบหน้า กรุณารอสักครู่…';render();
        const result=await NovaApi.call('identifyFace',{descriptor,location});
        if(sequence!==state.scanSequence){if(result?.pendingToken)NovaApi.call('cancelFace',{pendingToken:result.pendingToken}).catch(()=>{});return;}
        state.scanPending=result;state.scanPhase='confirm';state.scanFrame='';state.faceStatus='กรุณายืนยันว่าใช่ตัวคุณ';render();beep();
      }catch(error){if(sequence===state.scanSequence){state.scanning=false;state.scanPhase='error';state.scanFrame='scan-error';state.faceStatus=error.message||'สแกนไม่สำเร็จ';render();}}
      return;
    }
    if(action==='approve-attendance')return request('reviewAttendance',{id,status:'อนุมัติ'});
    if(action==='reject-attendance')return request('reviewAttendance',{id,status:'ไม่อนุมัติ'});
    if(action==='approve-leave')return request('reviewLeave',{id,status:'อนุมัติ'});
    if(action==='reject-leave')return request('reviewLeave',{id,status:'ไม่อนุมัติ'});
    if(action==='reset-pin'){if(!confirm(`รีเซ็ต PIN ของ ${id}?`))return;return request('resetEmployeePin',{userId:id},r=>{state.generated=r;});}
    if(action==='load-range'){e.preventDefault?.();return loadReportRange();}
    if(action==='export')return exportCsv();
    if(action==='adjust'){
      const row=state.data.attendance.find(r=>r.id===id);if(!row)return;
      const reason=prompt('เหตุผลการแก้ไข OT (อย่างน้อย 3 ตัวอักษร)');if(reason===null)return;
      const ot={};for(const key of ['1.0','1.5','2.0','3.0']){const answer=prompt(`ชั่วโมง OT ${key}x`,row.ot[key]);if(answer===null)return;ot[key]=Number(answer);}
      return request('adjustAttendance',{id,reason,ot});
    }
  });
  root.addEventListener('submit',async e=>{
    const form=e.target.closest('[data-form]');if(!form)return;e.preventDefault();
    const data=Object.fromEntries(new FormData(form).entries());
    const policyForm=form.dataset.form;
    if(['company-holiday-load','company-holiday-save','entitlements-load','entitlements-save'].includes(policyForm)){
      if(state.user?.role!=='owner'||state.busy)return;
      const actor=state.user;
      state.busy=true;
      try{
        if(policyForm.startsWith('company')){
          if(policyForm.endsWith('save'))await NovaApi.call('saveCompanyHoliday',data);
          const year=data.year||state.companyHolidayData?.year||data.start.slice(0,4);
          const rows=await NovaApi.call('companyHolidays',{year});
          if(state.user===actor)state.companyHolidayData={year,rows};
        }else{
          const rows=await NovaApi.call(policyForm.endsWith('save')?'saveLeaveEntitlement':'leaveEntitlements',data);
          if(state.user===actor)state.entitlementData={employeeId:data.employeeId,year:data.year,rows};
        }
        if(state.user===actor)notify(policyForm.endsWith('save')?'บันทึกแล้ว':'โหลดข้อมูลแล้ว');
      }catch(error){if(state.user===actor)notify(error.message);}
      finally{state.busy=false;}
      return;
    }
    if(['data-backup','data-import'].includes(form.dataset.form))return handleBackupForm(form,data,e.submitter);
    if(form.dataset.form==='shift')return request('saveShift',data);
    if(form.dataset.form==='edit-attendance-batch'){
      const edits=(state.approvalData?.rows||[]).map((r,i)=>({id:r.id,beforeIn:clock(r.checkIn),beforeOut:clock(r.checkOut),checkIn:data['in'+i],checkOut:data['out'+i]}));
      if(await request('editAttendanceBatch',{edits,reason:data.reason})){state.batchEditing=false;render();}return;
    }
    if(form.dataset.form==='developer-unlock'){try{const access=await NovaApi.call('developerUnlock',{code:data.code});state.developerToken=access.token;state.developerMustChange=!!access.mustChange;state.developerState=await NovaApi.call('appState');render();}catch(error){notify(error.message);}return;}
    if(form.dataset.form==='developer-password'){try{await NovaApi.call('developerSetCode',{developerToken:state.developerToken,code:data.code});state.developerMustChange=false;state.developerState=await NovaApi.call('appState');render();}catch(error){notify(error.message);}return;}
    if(form.dataset.form==='developer-settings'){try{await NovaApi.call('developerSetSchedule',{developerToken:state.developerToken,start:data.start,end:data.end});await NovaApi.call('developerSetFaceScan',{developerToken:state.developerToken,enabled:data.faceScan==='on'});state.developerState=await NovaApi.call('developerSetEnabled',{developerToken:state.developerToken,enabled:data.enabled==='on'});notify('บันทึกการตั้งค่า Developer แล้ว');render();}catch(error){notify(error.message);}return;}
    if(form.dataset.form==='api-url'){try{NovaApi.setUrl(data.url);state.branding=await NovaApi.call('branding');updateTitle();notify('บันทึก URL แล้ว');}catch(error){notify(error.message);}return;}
    if(form.dataset.form==='login'){
      if(state.busy)return;setBusy(true);
      try{
        const result=await NovaApi.call('login',data),remember=data.remember==='on';
        
        NovaApi.setToken(result.token,true);state.expiresAt=result.expiresAt||0;if(result.language)lang?.set(result.language);else if(lang)await NovaApi.call('saveLanguage',{language:lang.get()}).catch(()=>{});
        if(remember)localStorage.setItem?.('nova_hr_remember_id',String(data.userId).toUpperCase());
        else localStorage.removeItem?.('nova_hr_remember_id');
        resetPrivateViews();state.user=result.user;state.loginOpen=false;state.tab='home';await refresh();if(result.user.mustChange)notify('กรุณาเปลี่ยน PIN ในหน้าตั้งค่า');
      }
      catch(error){notify(error.message);}finally{setBusy(false);}return;
    }
    if(form.dataset.form==='period-summary')return loadSummary(data.start,data.end);
    if(form.dataset.form==='report-filter')return loadReportRange();
    if(form.dataset.form==='employee-filter'){Object.assign(state,{employeeQuery:data.query||'',employeeDepartment:data.department||'',employeeRole:data.role||'',employeeStatus:data.status||'',employeeFace:data.face||'',employeePage:1});render();return;}
    if(form.dataset.form==='leave'){const id=state.editingLeaveId,action=id?'updateLeave':'requestLeave';if(await request(action,id?{...data,id}:data)){state.editingLeaveId='';render();}return;}
    if(form.dataset.form==='pin'){
      if(state.busy)return;setBusy(true);
      try{await NovaApi.call('changePin',data);NovaApi.clearToken();resetPrivateViews();state.user=null;state.data=null;state.generated=null;notify('เปลี่ยน PIN แล้ว กรุณาเข้าสู่ระบบใหม่');}
      catch(error){notify(error.message);}finally{setBusy(false);}return;
    }
    if(form.dataset.form==='branding'){if(state.user?.role!=='owner')return;try{const file=form.elements.logoFile.files?.[0],logo=data.removeLogo==='on'?'':await logoData(file);if(await request('saveBranding',{name:data.name,logo})){state.branding={name:data.name,logo};updateTitle();render();}}catch(error){notify(error.message);}return;}
    if(form.dataset.form==='public-attendance-exception'||form.dataset.form==='attendance-exception'){try{const location=await currentLocation(),action=state.user?'submitAttendanceException':'publicSubmitAttendanceException';const result=await NovaApi.call(action,{userId:data.userId,reason:data.reason,claimedAt:data.claimedAt,location:location,idempotencyKey:crypto.randomUUID()});if(state.user)state.scanFallbackDraft={userId:state.user.id,claimedAt:'',reason:''};else state.kioskFallbackDraft={userId:'',claimedAt:'',reason:''};notify('ส่งคำขอแล้ว · รอ Admin พิจารณา ('+result.id+')');}catch(error){notify(error.message);}return;}
    if(form.dataset.form==='employee')return request('saveEmployee',data,r=>{state.generated=r;});
    if(form.dataset.form==='update-employee')return request('updateEmployee',data);
    if(form.dataset.form==='edit-attendance'){const ot={'1.0':Number(data['ot1.0']),'1.5':Number(data['ot1.5']),'2.0':Number(data['ot2.0']),'3.0':Number(data['ot3.0'])};if(await request('editAttendance',{id:data.id,date:data.date,shift:data.shift,checkIn:data.checkIn,checkOut:data.checkOut,late:Number(data.late),ot,note:data.note,reason:data.reason,autoOt:data.autoOt==='on'})){state.editingId='';render();}return;}
    if(form.dataset.form==='day-off'){const oldDate=state.editingDayOff,action=oldDate?'updateDayOff':'requestDayOff';if(await request(action,{userId:oldDate?state.user?.id:admin()?data.userId:state.user?.id,oldDate,start:data.start,end:data.end,note:data.note})){state.editingDayOff='';render();}return;}
    if(form.dataset.form==='leave-type'){if(await request('saveLeaveType',{id:data.id,name:data.name,days:Number(data.days),paid:data.paid,status:data.status,expiresAt:data.expiresAt,basis:data.basis,unit:data.unit,paidDays:data.paidDays})){state.editingLeaveType=data.id.toUpperCase();render();}return;}
    if(form.dataset.form==='scan-policy'){state.scanConfigAt=0;return request('saveSettings',{'Require Location':data['Require Location']==='on'?1:0,'Scan Delay Seconds':Number(data['Scan Delay Seconds']),'Confirm Countdown Seconds':Number(data['Confirm Countdown Seconds'])});}
    if(form.dataset.form==='department')return request('saveDepartment',data);
    if(form.dataset.form==='settings'||form.dataset.form==='location')return request('saveSettings',data);
  });
  function updateOtPreview(form){
    if(!form||form.dataset.form!=='edit-attendance')return;
    const data=Object.fromEntries(new FormData(form).entries()),minutes=value=>{const match=/^([01]\d|2[0-3]):([0-5]\d)$/.exec(value||'');return match?Number(match[1])*60+Number(match[2]):null;};
    const from=minutes(data.checkIn),to=minutes(data.checkOut),row=(state.data.attendance||[]).find(r=>r.id===data.id),shift=(state.data.shifts||[]).find(x=>x.name===data.shift);
    let worked=0;if(from!==null&&to!==null){const duration=((to-from+1440)%1440)||1440,prior=(state.data.attendance||[]).filter(r=>r.employeeId===row?.employeeId&&r.date===data.date&&r.id!==row?.id&&r.checkOut&&r.status!=='ไม่อนุมัติ');worked=Math.max(0,duration/60-(prior.length?0:Number(shift?.breakMinutes??60)/60));}
    worked=Math.round(worked*100)/100;
    if(form.elements.late&&!form.elements.late.dataset.manual&&from!==null){const shiftStart=minutes(clock(shift?.start));if(shiftStart!==null)form.elements.late.value=String(Math.max(0,from-shiftStart));}
    const workedInput=form.querySelector('[data-field=worked]');if(workedInput)workedInput.value=worked.toFixed(2);
    if(form.elements.autoOt?.checked){const shiftStart=minutes(clock(shift?.start)),shiftEnd=minutes(clock(shift?.end));let overtime=0;if(from!==null&&to!==null&&shiftStart!==null&&shiftEnd!==null){const endBoundary=shiftEnd<=shiftStart?shiftEnd+1440:shiftEnd,entered=from<shiftStart&&shiftEnd<=shiftStart?from+1440:from;let left=to;if(left<=entered)left+=1440;let overtimeMinutes=Math.max(0,left-Math.max(entered,endBoundary));if(String(state.data.settings?.['OT Rounding Mode']||'exact')==='floor30')overtimeMinutes=Math.floor(overtimeMinutes/30)*30;overtime=overtimeMinutes/60;}const other=['1.0','2.0','3.0'].reduce((sum,key)=>sum+Number(form.elements['ot'+key]?.value||0),0);form.elements['ot1.5'].value=(Math.max(0,Math.round((overtime-other)*100)/100)).toFixed(2);}
    const total=['1.0','1.5','2.0','3.0'].reduce((sum,key)=>sum+Number(form.elements['ot'+key]?.value||0),0),totalInput=form.querySelector('[data-field=totalOt]');if(totalInput)totalInput.value=total.toFixed(2);
  }
  root.addEventListener('input',e=>{const kioskForm=e.target.closest?.('[data-form="public-attendance-exception"]');if(kioskForm)state.kioskFallbackDraft={userId:kioskForm.elements.userId?.value||'',claimedAt:kioskForm.elements.claimedAt?.value||'',reason:kioskForm.elements.reason?.value||''};const employeeForm=e.target.closest?.('[data-form="attendance-exception"]');if(employeeForm)state.scanFallbackDraft={userId:employeeForm.elements.userId?.value||'',claimedAt:employeeForm.elements.claimedAt?.value||'',reason:employeeForm.elements.reason?.value||''};const editForm=e.target.closest?.('[data-form="edit-attendance"]');if(!editForm)return;if(e.target.name==='ot1.5')editForm.elements.autoOt.checked=false;if(e.target.name==='late')editForm.elements.late.dataset.manual='1';updateOtPreview(editForm);});
  root.addEventListener('toggle',e=>{if(e.target?.matches?.('[data-kiosk-fallback]')){if(e.target.open===state.kioskFallbackOpen)return;state.kioskFallbackOpen=e.target.open;if(e.target.open){stopKiosk();if(state.kioskPending&&state.kioskPhase==='confirm'){const pending=state.kioskPending;state.kioskPending=null;state.kioskPhase='idle';NovaApi.call('publicCancel',{pendingToken:pending.pendingToken}).catch(()=>{});}state.kioskStatus='กล้องปิดแล้ว · ส่งคำขอลงเวลาได้';}render();}if(e.target?.matches?.('[data-scan-fallback]')){if(e.target.open===state.scanFallbackOpen)return;state.scanFallbackOpen=e.target.open;if(e.target.open){stopScan();if(state.scanPending&&state.scanPhase==='confirm'){const pending=state.scanPending;state.scanPending=null;state.scanPhase='idle';NovaApi.call('cancelFace',{pendingToken:pending.pendingToken}).catch(()=>{});}state.faceStatus='กล้องปิดแล้ว · ส่งคำขอลงเวลาได้';}render();}},true);
  root.addEventListener('change',async e=>{
    if(e.target?.matches?.('[data-language]')){
      const language=e.target.value;
      if(state.kioskScanning)stopKiosk();if(state.scanning)stopScan();if(state.enrolling)stopEnrollment();
      const login=root.querySelector?.('[data-form=login]'),id=login?.elements?.userId?.value,pin=login?.elements?.pin?.value;
      try{if(state.user)await NovaApi.call('saveLanguage',{language});lang?.set(language);updateTitle();render();
        const next=root.querySelector?.('[data-form=login]');if(next&&id!==undefined){next.elements.userId.value=id;next.elements.pin.value=pin||'';}
      }catch(error){notify(error.message);}return;
    }
    if(e.target?.matches?.('[data-select-attendance],[data-select-page]')){
    const visible=state.tab==='approvals'&&state.data.release?(state.approvalKind==='leave'?[]:state.approvalData?.rows||[]):state.tab==='history'&&state.data.release?(state.reportRows||[]):state.tab==='approvals'?pageRows((state.data.attendance||[]).filter(r=>r.status==='รออนุมัติ').slice().reverse(),state.approvalPage||1):pageRows(filteredReport(),state.reportPage);
    const eligible=visible.filter(eligibleAttendance).map(r=>r.id),id=e.target.dataset.selectAttendance,ids=id?[id]:eligible;
    const selected=new Set(state.selectedAttendance);ids.filter(id=>eligible.includes(id)).forEach(id=>e.target.checked?selected.add(id):selected.delete(id));
    if(selected.size>100){e.target.checked=false;notify('เลือกได้ครั้งละไม่เกิน 100 รายการ');return;}state.selectedAttendance=[...selected];
    root.querySelectorAll('[data-select-attendance]').forEach(el=>el.checked=selected.has(el.dataset.selectAttendance));
    root.querySelectorAll('[data-select-page]').forEach(el=>{el.checked=!!eligible.length&&eligible.every(id=>selected.has(id));el.indeterminate=eligible.some(id=>selected.has(id))&&!el.checked;});
    root.querySelectorAll('[data-selected-count]').forEach(el=>el.textContent=selected.size);root.querySelectorAll('[data-action="approve-selected"]').forEach(el=>el.disabled=!selected.size||state.data.readOnly);return;
  }if(e.target?.id==='calendarMonth'){if(e.target.value)state.calendarMonth=e.target.value;await loadActivePage();render();return;}if(e.target?.id==='historyScope'){state.visibilityMode=e.target.value==='all'?'all':'self';state.reportPage=1;await loadActivePage();render();return;}const form=e.target.closest?.('[data-form="edit-attendance"]');if(form)updateOtPreview(form);});
  document.addEventListener?.('visibilitychange',()=>{if(document.hidden){if(state.kioskScanning)stopKiosk();if(state.tab==='scan'){stopScan();state.faceStatus='หยุดกล้องเมื่อออกจากหน้านี้';render();}if(state.enrolling){stopEnrollment();state.enrollStatus='หยุดกล้องเมื่อออกจากหน้านี้';render();}}});
  window.addEventListener?.('pagehide',()=>{stopScan();stopEnrollment();stopKiosk();});
  window.setInterval?.(()=>{if(state.user&&state.expiresAt&&Date.now()>=state.expiresAt)void expireSession();const clockLabel=root.querySelector('#liveClock'),dateLabel=root.querySelector('#liveDate');if(clockLabel)clockLabel.textContent=bangkokTime();if(dateLabel)dateLabel.textContent=date(today());const sleepHour=root.querySelector('#sleepHour'),sleepMinute=root.querySelector('#sleepMinute'),sleepDate=root.querySelector('#sleepDate');if(sleepHour){const parts=bangkokTime().split(':');sleepHour.textContent=parts[0];sleepMinute.textContent=parts[1];sleepDate.textContent=date(today());}if(!state.user&&!state.loginOpen&&!state.kioskSleeping&&!state.kioskScanning&&state.kioskPhase!=='identifying'&&!state.kioskPending&&!state.kioskFallbackOpen&&Date.now()-state.lastActivity>=30000){stopKiosk();state.kioskSleeping=true;state.kioskStatus='';render();}},1000);
  window.setInterval?.(async()=>{
    const user=state.user;
    if(!state.data?.release||!admin()||document.hidden||state.busy||state.scanning||state.enrolling)return;
    try{
      const counts=await NovaApi.call('approvalCounts');
      if(state.user!==user)return;
      state.data.approvalCounts=counts;
      const button=root.querySelector('.notification-bell');
      if(button)button.innerHTML='🔔'+bellBadge();
    }catch(error){if(!NovaApi.token())void expireSession();}
  },45000);
  NovaContinuous.onChange(()=>{
    const panel=root.querySelector('.continuous-panel');
    if(panel){const holder=document.createElement('div');holder.innerHTML=continuousPanel();panel.replaceWith(holder.firstElementChild);}
  });
  async function init(){if(lang)lang.set(lang.get());void NovaContinuous.drain();initTheme();state.developerMode=window.location?.hash==='#developer';restoreOutbox();render();NovaFace.preload().catch(()=>{});if(!state.developerMode)loadScanConfig().catch(()=>{});NovaApi.call('branding').then(branding=>{state.branding=branding;updateTitle();if(!state.kioskScanning&&!state.scanning&&!state.enrolling)render();}).catch(()=>{});if(!state.developerMode&&NovaApi.token()){
    try{await refresh();return;}catch{NovaApi.clearToken();}
  }
  setTimeout(()=>startKiosk(),100);}
  window.addEventListener?.('hashchange',()=>{state.developerMode=window.location?.hash==='#developer';if(state.developerMode){stopScan();stopEnrollment();stopKiosk();state.loginOpen=false;}else{state.developerToken='';state.developerState=null;}render();if(!state.developerMode)setTimeout(()=>startKiosk(),100);});
  init();
  return {refresh};
})();
