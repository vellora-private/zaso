'use strict';

const editor=$('#theme-editor');
const defaultTheme={look:'porsche-midnight',mode:'midnight',strength:54,frost:13,gain:'#04c864',loss:'#fa5563',font:'sans',motion:true,background:'scene',mediaId:null};
const designedThemes=[
  {id:'porsche-midnight',title:'Porsche Midnight',hero:0,description:'Black studio · emerald P&L',tint:'#111111',settings:{...defaultTheme}},
  {id:'porsche-ice',title:'Porsche Ice',hero:0,description:'White studio · frosted glass',tint:'#ffffff',settings:{mode:'light',strength:62,frost:15,gain:'#00804a',loss:'#c92338'}},
  {id:'ferrari-silver',title:'Ferrari Silver',hero:1,description:'Gunmetal · cool grey glass',tint:'#1c2025',settings:{mode:'midnight',strength:63,frost:9,gain:'#5ee0aa',loss:'#ff737b'}},
  {id:'raptor-stealth',title:'Raptor Stealth',hero:2,description:'Slate blue · amber losses',tint:'#172430',settings:{mode:'midnight',strength:70,frost:8,gain:'#61dcd0',loss:'#ffa264'}},
  {id:'countach-night',title:'Countach Night Run',hero:3,description:'Violet glass · neon mint',tint:'#21142d',settings:{mode:'midnight',strength:58,frost:17,gain:'#50efad',loss:'#ff72a7'}}
];
const themeTabs=[
  ['trades','Trades','Import history','⇩'],
  ['theme','Theme','Designed looks','◐'],
  ['background','Background','Picture or video + glass','▧'],
  ['colors','P&L colours','Profit and loss numbers','⌁'],
  ['text','Text & motion','Font and animation','T']
];
let appearance={...defaultTheme,...read('replica-appearance',{})};
let presets=read('replica-presets',[]);
let themeTab='trades';
let applyingDesignedTheme=false;
let media=null;
let mediaUrl='';
let mediaVersion=0;
let heroSource='';

function openMediaDB() {
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('replica-media',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('backgrounds');
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
}
async function mediaRequest(mode,callback) {
  const db=await openMediaDB();
  try {
    return await new Promise((resolve,reject)=>{
      const transaction=db.transaction('backgrounds',mode);
      const request=callback(transaction.objectStore('backgrounds'));
      transaction.oncomplete=()=>resolve(request.result);
      transaction.onabort=()=>reject(transaction.error);
      transaction.onerror=()=>reject(transaction.error);
    });
  } finally { db.close(); }
}
function stageSource() {
  return scene===0&&appearance.mode==='light'?'porsche-light.webp':scenes[scene][2]+'.webp';
}
function renderMedia(target, type, source) {
  target.replaceChildren();
  if(!source) return;
  const element=document.createElement(type==='video'?'video':'img');
  element.src=source;
  if(element.tagName==='VIDEO') {
    element.muted=true;
    element.defaultMuted=true;
    element.playsInline=true;
    element.loop=true;
    element.autoplay=appearance.motion&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
    if(!element.autoplay) element.preload='metadata';
  } else element.alt='';
  target.append(element);
}
function updateHero() {
  const source=stageSource();
  if(source===heroSource) return;
  const art=$('.art');
  const image=$('#scene-image');
  heroSource=source;
  image.getAnimations().forEach(animation=>animation.cancel());
  image.src=source;
  image.decode().then(()=>{
    if(heroSource!==source||!appearance.motion||matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    image.animate([{opacity:.48},{opacity:1}],{duration:360,easing:'ease-out'});
    const cutout=$('#scene-cutout');
    if(!cutout.hidden) cutout.animate([{opacity:.55},{opacity:1}],{duration:360,easing:'ease-out'});
    art.querySelector('#scene-title').animate([{opacity:.32},{opacity:getComputedStyle($('#scene-title')).opacity}],{duration:290,easing:'ease-out'});
  }).catch(()=>{});
}
function applyAppearance() {
  const root=document.documentElement;
  root.dataset.theme=appearance.mode;
  root.dataset.look=appearance.look||'custom';
  root.dataset.motion=String(appearance.motion);
  root.dataset.background=appearance.background;
  const palette=appearance.mode==='light'?['#00804a','#c92338']:['#04c864','#fa5563'];
  const gain=appearance.gain===defaultTheme.gain?palette[0]:appearance.gain;
  const loss=appearance.loss===defaultTheme.loss?palette[1]:appearance.loss;
  for(const [prop,value] of Object.entries({
    '--green':gain,'--red':loss,'--glass-alpha':appearance.strength+'%',
    '--frost':appearance.frost+'px',
    '--typeface':({sans:'Arial, Helvetica, sans-serif',system:'system-ui, sans-serif',mono:'ui-monospace, Consolas, monospace'})[appearance.font]
  })) root.style.setProperty(prop,value);
  $('#scene-cutout').hidden=scene!==0||appearance.mode==='light';
  updateHero();
  const target=$('#custom-background');
  const custom=appearance.background==='upload'&&mediaUrl;
  const mediaKey=custom?mediaUrl+'|'+appearance.motion:'';
  if(target.dataset.key!==mediaKey) {
    target.dataset.key=mediaKey;
    renderMedia(target,media?.kind,custom?mediaUrl:'');
  }
  if(editor.open) updatePreview();
  save('replica-appearance',appearance);
}
async function restoreMedia() {
  const version=++mediaVersion;
  const previousUrl=mediaUrl;
  media=null;
  mediaUrl='';
  applyAppearance();
  if(previousUrl) URL.revokeObjectURL(previousUrl);
  if(!appearance.mediaId) {
    if(editor.open) renderEditor();
    return;
  }
  try {
    const record=await mediaRequest('readonly',store=>store.get(appearance.mediaId));
    if(version!==mediaVersion) return;
    if(record) {
      media=record;
      mediaUrl=URL.createObjectURL(record.file);
    } else {
      appearance.mediaId=null;
      if(appearance.background==='upload') appearance.background='scene';
    }
  } catch {
    if(version!==mediaVersion) return;
    if(appearance.background==='upload') appearance.background='scene';
    toast('The custom background could not be loaded.');
  }
  applyAppearance();
  if(editor.open) renderEditor();
}
function previewMarkup() {
  const today=localTradeDate();
  const trades=imported.filter(t=>t.date===today);
  const net=total(trades.map(t=>t.pnl));
  const stats=summary({trades:imported,days:[]});
  const accounts=accountSummaries().slice(0,3);
  const rows=accounts.map(a=>escapeHtml(a.name)+' <b class="'+color(a.pnl)+'">'+signed(a.pnl)+'</b><br>').join('');
  return '<div class="theme-preview" aria-label="Appearance preview"><div class="preview-media"></div><span class="preview-hero-name"></span><div class="preview-nav"><b>zaso P&amp;L</b><span>Home</span><span>Connections</span><span>Cockpit</span><span>Performance</span></div><div class="preview-pnl"><small>REALIZED P&amp;L · TODAY</small><strong class="'+color(net)+'">'+(trades.length?signed(net):'—')+'</strong></div><div class="preview-cards"><div><small>Win Rate</small><b class="green">'+stats.rate+'</b></div><div><small>Trades Today</small><b>'+trades.length+'</b></div><div><small>Accounts</small><div class="mini-accounts">'+(rows||'No accounts yet')+'</div></div></div><span class="preview-caption">Appearance preview</span></div>';
}
function updatePreview() {
  const wrapper=editor.querySelector('.preview-media');
  if(!wrapper) return;
  const uploaded=appearance.background==='upload'&&mediaUrl;
  const builtin=appearance.background==='scene';
  wrapper.toggleAttribute('data-built-in',builtin);
  const source=uploaded?mediaUrl:builtin?stageSource():'';
  const key=source+'|'+appearance.motion;
  if(wrapper.dataset.key!==key) {
    wrapper.dataset.key=key;
    renderMedia(wrapper,uploaded?media.kind:'image',source);
  }
  editor.querySelector('.preview-hero-name').textContent=builtin&&!(scene===0&&appearance.mode==='light')?scenes[scene][0]:'';
}
function fileInfo() {
  const uploaded=appearance.background==='upload'&&media;
  const builtin=appearance.background==='scene';
  const title=uploaded?'Your '+(media.kind==='video'?'video':'picture'):builtin?'Your picture':'Background disabled';
  const details=uploaded?escapeHtml(media.name)+' · '+(media.width&&media.height?media.width+' × '+media.height+' · ':'')+new Intl.NumberFormat('en-US',{maximumFractionDigits:1}).format(media.file.size/1024)+' KB':builtin?scenes[scene][0]+' · '+scenes[scene][1]:'Choose a picture, video, or built-in scene.';
  return '<div class="appearance-card file-card"><div id="background-thumb" aria-hidden="true"></div><div><h3>'+title+'</h3><p>'+details+'</p><div class="theme-actions"><label class="theme-primary" for="theme-upload">'+(uploaded||builtin?'Change':'Upload')+'</label><input class="visually-hidden" id="theme-upload" type="file" accept="image/png,image/jpeg,image/webp,image/avif,image/gif,video/mp4,video/webm,video/ogg">'+(builtin||uploaded?'<button class="theme-secondary" data-bg-remove>Remove</button>':'')+(!builtin?'<button class="theme-secondary" data-bg-default>Use hero scene</button>':'')+'</div></div></div>';
}
function slider(key,label,desc,min,max,unit,start,end) {
  return '<label class="appearance-card slider-card"><span><b>'+label+'</b><output data-output="'+key+'">'+appearance[key]+unit+'</output></span><small>'+desc+'</small><input type="range" data-appearance="'+key+'" min="'+min+'" max="'+max+'" value="'+appearance[key]+'"><span class="slider-ends"><small>'+start+'</small><small>'+end+'</small></span></label>';
}
function pickTheme() {
  return '<div class="theme-options designed-themes">'+designedThemes.map(look=>{
    const active=appearance.look===look.id&&scene===look.hero&&appearance.background==='scene';
    const source=look.id==='porsche-ice'?'porsche-light-thumb.webp':scenes[look.hero][2]+'-thumb.webp';
    return '<button class="theme-option" data-designed-theme="'+look.id+'" aria-pressed="'+active+'"><img src="'+source+'" alt="" loading="lazy" decoding="async"><span class="look-caption"><span><b>'+look.title+'</b><small>'+look.description+'</small></span><span class="look-swatches" aria-hidden="true"><i style="background:'+look.tint+'"></i><i style="background:'+look.settings.gain+'"></i><i style="background:'+look.settings.loss+'"></i></span></span></button>';
  }).join('')+'</div>';
}
function selectDesignedTheme(id) {
  const look=designedThemes.find(item=>item.id===id);
  if(!look) return;
  appearance={...defaultTheme,...look.settings,look:id,mediaId:appearance.mediaId};
  applyingDesignedTheme=true;
  changeScene(look.hero);
  applyingDesignedTheme=false;
  applyAppearance();
  renderEditor();
  editor.querySelector('[data-designed-theme="'+id+'"]').focus();
  toast(look.title+' applied.');
}
function editorControls() {
  if(themeTab==='trades') return tradeSettingsMarkup();
  if(themeTab==='theme') return pickTheme();
  if(themeTab==='background') return fileInfo()+'<div class="glass-heading"><h3>Glass</h3><p>How the cards sit over your background.</p></div>'+
    slider('strength','Card strength','How much of the card colour covers the background.',5,100,'%','See-through','Solid')+
    slider('frost','Frost','How much the picture blurs behind the cards.',0,40,'px','Clear','Frosted');
  if(themeTab==='colors') return '<div class="theme-options">'+[['gain','Profit'],['loss','Loss']].map(([key,label])=>
    '<label class="appearance-card color-card">'+label+'<input type="color" data-appearance="'+key+'" value="'+escapeHtml(appearance[key])+'"></label>').join('')+'</div>';
  return '<div class="appearance-card text-options"><label>Dashboard font '+selectControl('theme-font','Dashboard font',[['sans','Classic sans'],['system','System sans'],['mono','Monospace']],appearance.font)+'</label><label>Motion <input type="checkbox" id="theme-motion" '+(appearance.motion?'checked':'')+'></label><form id="theme-name-form"><label>Display name <input type="text" name="name" maxlength="30" value="'+escapeHtml(trader)+'" required></label><button class="theme-secondary">Save name</button></form></div>';
}
function renderEditor() {
  const [,title,description]=themeTabs.find(tab=>tab[0]===themeTab);
  const mode=designedThemes.find(look=>look.id===appearance.look)?.title||'Custom appearance';
  const background=appearance.background==='none'?'No background':appearance.background==='upload'&&media?.kind==='video'?'Video background':'Picture background';
  const text={trades:'Add your trade history to the tracker.',theme:'Choose a complete look for your dashboard.', background:'One picture or video behind the whole app. The cards float over it as glass.', colors:'Adjust the colours used for profits and losses.', text:'Set the dashboard typography and motion.'};
  editor.innerHTML='<div class="theme-layout"><aside class="theme-sidebar"><h2 id="theme-title">Settings</h2><p>'+mode+' · '+background+'</p><div class="theme-tabs" aria-label="Settings sections">'+themeTabs.map(([key,label,detail,glyph])=>
    '<button data-theme-tab="'+key+'" '+(key===themeTab?'aria-current="true"':'')+'><span aria-hidden="true">'+glyph+'</span><b>'+escapeHtml(label)+'</b><small>'+escapeHtml(detail)+'</small></button>').join('')+'</div><div class="saved-heading"><b>Saved themes</b><button class="theme-secondary" data-save-theme>+ Save</button></div><form id="save-theme-form" hidden><input type="text" name="preset" aria-label="Theme name" maxlength="36" placeholder="Theme name" required><button class="theme-secondary">Save</button></form>'+
    (presets.length?'<div class="saved-themes">'+presets.map((preset,i)=>'<div><button data-load-theme="'+i+'">'+escapeHtml(preset.name)+'</button><button aria-label="Remove '+escapeHtml(preset.name)+'" data-delete-theme="'+i+'">×</button></div>').join('')+'</div>':'<p>Save a look and switch back to it in one click.</p>')+
    '<button class="theme-secondary reset-theme" data-reset-theme>⟲ &nbsp; Reset to default</button><p>Changes apply and save automatically. Reset keeps your background file.</p></aside><div class="theme-main"><div class="theme-heading"><div><h2>'+escapeHtml(title)+'</h2><p>'+escapeHtml(text[themeTab]||description)+'</p></div><button class="round theme-close" aria-label="Close settings" data-theme-close>×</button></div>'+(themeTab==='trades'?'':previewMarkup())+editorControls()+'</div></div>';
  updatePreview();
  const thumb=$('#background-thumb');
  if(thumb) renderMedia(thumb,appearance.background==='upload'?media?.kind:'image',appearance.background==='upload'?mediaUrl:appearance.background==='scene'?stageSource():'');
}
function mediaMetadata(file,kind) {
  return new Promise((resolve,reject)=>{
    const url=URL.createObjectURL(file);
    const element=document.createElement(kind==='video'?'video':'img');
    function finish(valid) {
      clearTimeout(timeout);
      URL.revokeObjectURL(url);
      if(valid) resolve({width:element.videoWidth||element.naturalWidth,height:element.videoHeight||element.naturalHeight});
      else reject(Error('This browser could not open the selected background.'));
    }
    const timeout=setTimeout(()=>finish(false),8000);
    element.onload=element.onloadedmetadata=()=>finish(true);
    element.onerror=()=>finish(false);
    element.src=url;
  });
}
async function uploadBackground(file) {
  if(!/^(image\/(png|jpeg|webp|avif|gif)|video\/(mp4|webm|ogg))$/.test(file.type)) throw Error('Choose a supported image or video.');
  if(file.size>80*1024*1024) throw Error('Choose a background file under 80 MB.');
  const kind=file.type.startsWith('video')?'video':'image';
  const metadata=await mediaMetadata(file,kind);
  const id=crypto.randomUUID();
  await mediaRequest('readwrite',store=>store.put({file,kind,name:file.name,...metadata},id));
  appearance.mediaId=id;
  appearance.background='upload';
  await restoreMedia();
  toast('Background updated.');
}
editor.addEventListener('click',event=>{
  const button=event.target.closest('button');
  if(!button) return;
  const d=button.dataset;
  if(d.themeClose!==undefined) editor.close();
  else if(d.themeTab) {themeTab=d.themeTab;renderEditor();editor.querySelector('[aria-current=true]').focus();}
  else if(d.designedTheme) selectDesignedTheme(d.designedTheme);
  else if(d.saveTheme!==undefined) {const form=$('#save-theme-form');form.hidden=!form.hidden;if(!form.hidden)form.elements.preset.focus();}
  else if(d.loadTheme!==undefined) {
    const preset=presets[Number(d.loadTheme)];
    if(Number.isInteger(preset.scene)) {
      applyingDesignedTheme=true;
      changeScene(preset.scene);
      applyingDesignedTheme=false;
    }
    appearance={...defaultTheme,...preset.settings};
    restoreMedia();
    toast('Theme applied.');
  }
  else if(d.deleteTheme!==undefined) {presets.splice(Number(d.deleteTheme),1);save('replica-presets',presets);renderEditor();}
  else if(d.bgRemove!==undefined) {appearance.background='none';applyAppearance();renderEditor();}
  else if(d.bgDefault!==undefined) {appearance.background='scene';applyAppearance();renderEditor();}
  else if(d.resetTheme!==undefined) {
    appearance={...defaultTheme,mediaId:appearance.mediaId,background:appearance.mediaId?'upload':'scene'};
    applyingDesignedTheme=true;
    changeScene(0);
    applyingDesignedTheme=false;
    applyAppearance();renderEditor();toast('Theme defaults restored.');
  }
});
editor.addEventListener('input',event=>{
  const target=event.target;
  const key=target.dataset.appearance;
  if(!key) return;
  appearance[key]=target.type==='range'?Number(target.value):target.value;
  applyAppearance();
  const output=editor.querySelector('[data-output="'+key+'"]');
  if(output) output.value=appearance[key]+(key==='strength'?'%':'px');
});
editor.addEventListener('change',async event=>{
  const target=event.target;
  if(target.id==='theme-font') {appearance.font=target.value;applyAppearance();}
  if(target.id==='theme-motion') {appearance.motion=target.checked;applyAppearance();}
  if(target.id==='theme-upload'&&target.files.length) {
    try {await uploadBackground(target.files[0]);}
    catch(error) {toast(error.message||'Unable to save background.');}
    target.value='';
  }
});
editor.addEventListener('submit',event=>{
  const form=event.target;
  if(form.id!=='save-theme-form'&&form.id!=='theme-name-form') return;
  event.preventDefault();
  const data=new FormData(form);
  if(form.id==='theme-name-form') {trader=String(data.get('name')).trim()||'zaso';save('replica-name',trader);render();toast('Display name saved.');return;}
  const name=String(data.get('preset')).trim();
  if(!name) return;
  const existing=presets.findIndex(preset=>preset.name.toLowerCase()===name.toLowerCase());
  if(existing<0) presets.push({name,scene,settings:{...appearance}});
  else presets[existing]={name,scene,settings:{...appearance}};
  save('replica-presets',presets);
  renderEditor();
  toast('Theme saved.');
});
editor.addEventListener('close',()=>$('#profile').focus());
function openSettings(tab=themeTab) {
  themeTab=tab;
  renderEditor();
  if(!editor.open) editor.showModal();
  editor.querySelector('.theme-close').focus();
}
$('#profile').addEventListener('click',()=>openSettings());
document.addEventListener('click',event=>{
  if(event.target.closest('[data-open-trades]')) openSettings('trades');
});
document.addEventListener('replica-scene',()=>{
  if(applyingDesignedTheme) return;
  appearance.background='scene';
  applyAppearance();
});
restoreMedia();
