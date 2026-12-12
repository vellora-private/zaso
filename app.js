'use strict';

const $ = selector => document.querySelector(selector);
const app = $('#app');
const dialog = $('#dialog');
const sceneMenu = $('#scene-menu');
const icon = name => '<svg aria-hidden="true"><use href="#' + name + '"/></svg>';
const escapeHtml = value => String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); }
  catch { /* The current session remains usable if storage is unavailable. */ }
}
const scenes = [
  ['Porsche','911 GT3 RS','porsche'],
  ['Ferrari','F40','ferrari'],
  ['Raptor','F-22','raptor'],
  ['Countach','Night Run','countach'],
];
const providers = {
  Tradovate: ['T','tradovate','Broker account'],
  Topstep: ['X','topstep','ProjectX account'],
  Apex: ['◇','apex','Tradovate account'],
  TradingView: ['TV','paper','Paper trading'],
};
const navPages = ['home','connections','cockpit','guardrails','performance'];
const performanceViews = ['Performance & Review','Monthly P&L','Trades','Journaling'];
const currency = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
const cent = value => Math.abs(value) < .005 ? 0 : value;
const money = value => currency.format(cent(value));
const signed = value => (cent(value) > 0 ? '+' : '') + money(value);
const color = value => cent(value) > 0 ? 'green' : cent(value) < 0 ? 'red' : '';
const total = values => values.reduce((sum,value) => sum + value, 0);
let imported = read('replica-trades',[]);
let trader = read('replica-name','zaso');
let floor = read('replica-floor',500);
let scene = Number(read('replica-scene',0));
let page = 'home';
let filter = 'all';
let period = 'All time';
let perfView = performanceViews[0];
let toastTimer;

function changeScene(index) {
  scene = scenes[index] ? index : 0;
  const [name,,file] = scenes[scene];
  $('.art').dataset.scene = scene;
  if (!document.documentElement.dataset.theme) $('#scene-image').src = file + '.webp';
  $('#scene-title').textContent = name;
  $('#scene-cutout').hidden = scene !== 0;
  $('#scene-options').innerHTML = scenes.map(([title,sub,img],i) =>
    '<button class="scene-choice" data-scene-choice="' + i + '" aria-pressed="' + (i === scene) + '"><img src="' + img + '-thumb.webp" alt="" loading="lazy" decoding="async"><span>' + title + ' · ' + sub + '</span></button>').join('');
  save('replica-scene',scene);
  document.dispatchEvent(new Event('replica-scene'));
}
function showScenes(open) {
  sceneMenu.hidden = !open;
  $('#scenes').setAttribute('aria-expanded',String(open));
  if (open) sceneMenu.querySelector('[aria-pressed=true]').focus();
}
function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; },3200);
}
function showDialog(content) {
  $('#dialog-content').innerHTML = content;
  if (!dialog.open) dialog.showModal();
}
function navTo(next) {
  const name = navPages.includes(next) ? next : 'home';
  if (location.hash !== '#' + name) location.hash = name;
  else render();
}
function tile(label,value,sub='',tone='') {
  return '<article class="glass tile"><small>' + label + '</small><strong class="' + tone + '">' + value + '</strong>' + (sub ? '<span>' + sub + '</span>' : '') + '</article>';
}
function badge(provider) {
  const [label,style] = providers[provider];
  return '<span class="badge ' + style + '" aria-hidden="true">' + label + '</span>';
}
function accountSummaries(trades=imported) {
  const today=localTradeDate();
  const grouped=new Map();
  for(const trade of trades) {
    const name=trade.account||'Imported trades';
    const stats=grouped.get(name)||{name,provider:trade.provider||'',pnl:0,daily:0,count:0};
    stats.pnl+=trade.pnl;
    stats.daily+=trade.date===today?trade.pnl:0;
    stats.count++;
    grouped.set(name,stats);
  }
  return [...grouped.values()].sort((a,b)=>a.name.localeCompare(b.name));
}
function tradeEmpty(message='Upload your closed trades to start tracking P&L.') {
  return '<div class="glass panel trade-empty"><p>'+escapeHtml(message)+'</p><button class="action" data-open-trades>Open trade settings</button></div>';
}
function table(list) {
  if(!list.length) return tradeEmpty();
  return '<div class="glass table-shell history-accounts"><table><thead><tr><th>Account</th><th>Closed Trades</th><th>Today’s P&amp;L</th><th>Total Realized P&amp;L</th></tr></thead><tbody>'+
    list.map(a=>'<tr><td><button class="account" data-account="'+escapeHtml(a.name)+'">'+escapeHtml(a.name)+'</button></td><td>'+a.count.toLocaleString()+'</td><td class="number '+color(a.daily)+'">'+signed(a.daily)+'</td><td class="number '+color(a.pnl)+'">'+signed(a.pnl)+'</td></tr>').join('')+'</tbody></table></div>';
}
function home() {
  const today=localTradeDate();
  const todays=imported.filter(t=>t.date===today);
  const net=total(todays.map(t=>t.pnl));
  const accounts=accountSummaries();
  const stats=summary({trades:imported,days:[]});
  const heroValue=todays.length?signed(net):'—';
  const heroLabel=todays.length?'Realized today':'No trades recorded today';
  return '<section class="home-hero"><div class="crumb">Home</div><h1 class="welcome">Welcome back, '+escapeHtml(trader)+'.</h1><div class="tools"><button class="utility" data-help>'+icon('help')+'Help</button><button class="utility" data-share>'+icon('share')+'Share</button></div><div class="hero-pnl"><div class="overline">Realized P&amp;L <span class="period">Today</span></div><div class="big '+color(net)+'">'+heroValue+'</div><small>'+heroLabel+'</small></div></section><div class="tiles">'+
    tile('Trades Today',todays.length,'Closed today')+tile('Accounts',accounts.length,'With imported trades')+
    tile('Win Rate',stats.rate,'Across imported trades','green')+'</div><div class="section-head"><h2>Accounts</h2><button class="action" data-open-trades>Upload trades</button></div>'+table(accounts);
}
function selectControl(id, label, choices, value) {
  const options = choices.map(([key,name]) => '<option value="'+escapeHtml(key)+'"'+(key===value?' selected':'')+'>'+escapeHtml(name)+'</option>').join('');
  return '<select id="'+id+'" aria-label="'+label+'">'+options+'</select>';
}
function accountFilter() {
  const accounts=accountSummaries();
  return selectControl('account-filter','Account filter',[['all','All accounts ('+accounts.length+')'],...accounts.map(a=>['account:'+a.name,a.name])],filter);
}
function filteredTrades() {
  return filter==='all'?imported:imported.filter(t=>'account:'+(t.account||'Imported trades')===filter);
}
function rangeFilter() {
  return selectControl('range-filter','Date range',['All time','Last 7 sessions','Last 14 sessions'].map(s => [s,s]),period);
}
function sectionHead(title, subtitle, controls = '') {
  return '<header class="screen-head"><div><h1>' + title + '</h1>' + (subtitle ? '<p>' + subtitle + '</p>' : '') + '</div>' + (controls ? '<div class="controls">' + controls + '</div>' : '') + '</header>';
}
function connections() {
  const cards = [
    ['Tradovate','Live balance, positions, and P&amp;L','Requires an eligible Tradovate account and access to its API.'],
    ['Topstep','TopstepX account updates','Requires an eligible TopstepX account with ProjectX API access.'],
    ['TradingView','Paper trading history','Export your closed positions from the TradingView Account Manager.'],
  ];
  return sectionHead('Connections','Manage trading data sources.') + '<div class="connection-grid">' + cards.map(([name,title,desc]) =>
    '<section class="connection glass">' + badge(name) + '<h2>' + (name === 'Topstep' ? 'TopstepX' : name) + '</h2><small>' + title + '</small><p>' + desc + '</p>' +
    (name==='TradingView'?'<button class="action" data-open-trades>Upload trade history</button>':'<button class="action" data-connect="'+name+'">Connection details</button><div class="note">Live connection pending</div>')+'</section>').join('')+'</div>';
}
function cockpit() {
  const selected=filteredTrades();
  const net=total(selected.map(t=>t.pnl));
  return sectionHead('Cockpit','Closed trades and realized P&amp;L.',accountFilter())+
    '<div class="tiles">'+tile('Realized P&amp;L',selected.length?signed(net):'—','All imported trades',color(net))+
    tile('Closed Trades',selected.length)+tile('Open P&amp;L','—','Requires a live account feed')+
    '</div><div class="section-head"><h2>Accounts</h2></div>'+table(accountSummaries(selected));
}
function guardrails() {
  const beyond=accountSummaries().filter(a=>a.daily<=-floor).length;
  return sectionHead('Guardrails','Set a dashboard threshold to review daily losses.')+'<section class="glass panel guard"><h2>Daily loss threshold</h2><form id="guard-form"><label>Loss limit (USD)<input type="number" name="floor" value="'+floor+'" min="1" step="1" required></label><button class="action">Save threshold</button></form><p class="note">Saved in this browser. The threshold monitors your imported trade history.</p><p class="note">Accounts beyond threshold today: '+beyond+'</p></section>';
}
function chart(values,kind,labels,id) {
  if (!values.length) return '<p class="note">No values in this date range.</p>';
  const w=480,h=200,left=52,right=466,top=12,bottom=167;
  const min=Math.min(0,...values), max=Math.max(0,...values), span=max-min || 1;
  const step=(right-left)/values.length;
  const x=i => kind==='bar' ? left + step*(i+.5) : left+(right-left)*i/Math.max(1,values.length-1);
  const y=value => bottom-(value-min)/span*(bottom-top);
  const series=values.map((value,i) => x(i).toFixed(1)+','+y(value).toFixed(1)).join(' ');
  const ink=kind==='draw' ? 'var(--red)' : 'var(--green)';
  const grid=Array.from({length:5},(_,i) => {
    const v=max-span*i/4, row=top+(bottom-top)*i/4;
    const label=Math.abs(v)>=1000 ? (v<0?'-':'')+'$'+(Math.abs(v)/1000).toFixed(1).replace('.0','')+'k' : (v<0?'-':'')+'$'+Math.round(Math.abs(v));
    return '<line class="gridline" x1="'+left+'" x2="'+right+'" y1="'+row+'" y2="'+row+'"/><text x="'+(left-7)+'" y="'+(row+4)+'" text-anchor="end">'+label+'</text>';
  }).join('');
  const dates=labels.length>4 ? [labels[0],labels[Math.floor(labels.length/3)],labels[Math.floor(labels.length*2/3)],labels.at(-1)] : labels;
  const axis=dates.map((date,i) => '<text x="'+(left+(right-left)*i/Math.max(1,dates.length-1))+'" y="'+(h-5)+'" text-anchor="'+(i===0?'start':i===dates.length-1?'end':'middle')+'">'+escapeHtml(date)+'</text>').join('');
  const data=kind==='bar' ? values.map((value,i) => '<rect class="chart-bar '+(value<0?'is-negative':'')+'" style="--bar-delay:'+Math.min(i,18)*13+'ms" x="'+(x(i)-Math.min(19,step*.62)/2)+'" y="'+Math.min(y(0),y(value))+'" width="'+Math.min(19,step*.62)+'" height="'+Math.max(1,Math.abs(y(0)-y(value)))+'" rx="3" fill="url(#'+id+(value<0?'-red':'')+')"><title>'+money(value)+'</title></rect>').join('') :
    '<polygon class="chart-fill" points="'+left+','+y(0)+' '+series+' '+x(values.length-1)+','+y(0)+'" fill="url(#'+id+')" opacity=".72"/><polyline class="chart-line" pathLength="1" points="'+series+'" stroke="'+ink+'" stroke-width="2" fill="none" vector-effect="non-scaling-stroke"/>'+(values.length===1?'<circle cx="'+x(0)+'" cy="'+y(values[0])+'" r="3" fill="'+ink+'"/>':'');
  return '<svg class="plot" viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+({'bar':'Daily P&L','line':'Cumulative P&L','draw':'Drawdown'}[kind])+'"><defs><linearGradient id="'+id+'" x1="0" y1="0" x2="0" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="'+ink+'"/><stop offset="1" stop-color="'+ink+'" stop-opacity=".13"/></linearGradient><linearGradient id="'+id+'-red" x1="0" y1="1" x2="0" y2="0"><stop stop-color="var(--red)"/><stop offset="1" stop-color="var(--red)" stop-opacity=".2"/></linearGradient></defs>'+grid+data+axis+'</svg>';
}
function panel(title,body,style='') {
  return '<section class="glass panel '+style+'"><h2>'+title+'</h2>'+body+'</section>';
}
function scoreCard(score,rate,factor,winDays,days) {
  const meters = [['Win %',rate,Math.round(rate)+'%'],['Profit Factor',Math.min(100,factor*42),factor.toFixed(2)],['Winning Days',days?winDays/days*100:0,winDays+'/'+days]];
  return '<div class="score"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="42" fill="none" stroke="#284135" stroke-width="7" pathLength="100" stroke-dasharray="1.6 1.1"/><circle cx="50" cy="50" r="42" fill="none" stroke="var(--green)" class="score-ring" style="--score:'+score+' 100" stroke-width="7" pathLength="100" stroke-dasharray="'+score+' 100"/></svg><div class="value green">'+score+'<small>% win rate</small></div></div>'+meters.map(([label,pct,value]) => '<div class="meter"><span>'+label+'</span><i><b style="width:'+pct+'%"></b></i><span>'+value+'</span></div>').join('');
}
function review(series) {
  const {values,labels,trades}=series;
  if(!trades.length) return tradeEmpty();
  const stats=summary(series);
  const duration=trades.filter(t=>Number.isFinite(t.duration));
  const running=[];
  let value=0,peak=0;
  const draw=values.map(pnl=>{value+=pnl;running.push(value);peak=Math.max(peak,value);return value-peak;});
  const expectancy=stats.net/stats.count;
  const best=trades.reduce((previous,trade)=>Math.max(previous,trade.pnl),-Infinity);
  const rate=stats.wins/stats.count*100;
  return '<div class="tiles">'+tile('Net P&amp;L',signed(stats.net),stats.count+' trades',color(stats.net))+tile('Total Trades',stats.count)+
    tile('Win Rate',stats.rate,stats.wins+'W · '+stats.losses+'L','green')+
    tile('Avg Duration',duration.length?Math.round(total(duration.map(t=>t.duration))/duration.length)+'m':'—','Entry to exit')+
    tile('Best Trade',signed(best),'',color(best))+tile('Expectancy',signed(expectancy),'Per trade',color(expectancy))+'</div><div class="panel-grid">'+
    panel('Trade Summary',scoreCard(Math.round(rate),rate,Number(stats.factor)||0,stats.greenDays,stats.dayCount),'score-panel')+
    panel('Cumulative P&amp;L',chart(running,'line',labels,'cum'),'span-two')+
    panel('Daily P&amp;L',chart(values,'bar',labels,'daily'),'span-two')+
    panel('Drawdown',chart(draw,'draw',labels,'draw'))+'</div>';
}
function performance() {
  const series=getSeries();
  const view = perfView === performanceViews[0] ? review(series) :
    perfView === 'Monthly P&L' ? monthlyViewer(series) :
    perfView === 'Trades' ? tradeHistory(series) :
    panel('Trading journal','<form class="settings" id="journal-form"><label>Session notes<textarea name="notes" rows="6" maxlength="10000">'+escapeHtml(read('replica-journal',''))+'</textarea></label><button class="action">Save notes</button></form>');
  return '<div class="perf"><aside class="side glass"><h2>Performance</h2><small>Statistics</small>'+performanceViews.map((v,i)=>(i===3?'<small>Journal</small>':'')+'<button data-view="'+i+'" '+(v===perfView?'aria-current="true"':'')+'>'+v+'</button>').join('')+'</aside><div>'+sectionHead('Performance',imported.length?'Closed-trade history':'No trade history yet',(perfView === 'Trades' ? tradeLimitControl() : '')+rangeFilter()+accountFilter())+view+'</div></div>';
}
const renderers={home,connections,cockpit,guardrails,performance};
function render() {
  const next=location.hash.slice(1);
  const previous=page;
  page=navPages.includes(next)?next:'home';
  document.body.dataset.page=page;
  document.querySelectorAll('nav button').forEach(button=>{
    if(button.dataset.page===page) button.setAttribute('aria-current','page');
    else button.removeAttribute('aria-current');
  });
  app.innerHTML=renderers[page]();
  if(previous!==page) window.scrollTo(0,0);
  app.firstElementChild?.classList.add('view-arrival');
}
document.addEventListener('click',async event=>{
  const button=event.target.closest('button');
  if(!sceneMenu.hidden&&!event.target.closest('#scene-menu, #scenes')) showScenes(false);
  if(!button) return;
  if(button.dataset.page) navTo(button.dataset.page);
  else if(button.id==='scenes') showScenes(sceneMenu.hidden);
  else if(button.dataset.sceneChoice!==undefined) {changeScene(Number(button.dataset.sceneChoice));showScenes(false);$('#scenes').focus();}
  else if(button.dataset.view!==undefined) {perfView=performanceViews[Number(button.dataset.view)];render();app.querySelector('[aria-current=true]')?.focus();}
  else if(button.dataset.account) {
    const account=accountSummaries().find(a=>a.name===button.dataset.account);
    if(account) showDialog('<h2>'+escapeHtml(account.name)+'</h2><div class="detail"><p>'+escapeHtml(account.provider||'Imported history')+'</p><p>Closed trades <b>'+account.count+'</b></p><p>Today <b class="'+color(account.daily)+'">'+signed(account.daily)+'</b></p><p>Total realized <b class="'+color(account.pnl)+'">'+signed(account.pnl)+'</b></p></div>');
  }
  else if(button.dataset.connect) {
    const tradovate=button.dataset.connect==='Tradovate';
    const url=tradovate?'https://support.tradovate.com/s/article/Tradovate-API-Access?language=en_US':'https://help.topstep.com/en/articles/11187768-topstepx-api-access';
    showDialog('<h2>'+ (tradovate?'Tradovate':'TopstepX') +'</h2><p>A provider integration is required to receive live account data. You can upload closed-trade exports in Settings.</p><p class="note"><a href="'+url+'" target="_blank" rel="noopener noreferrer">Provider API access requirements</a></p>');
  }
  else if(button.hasAttribute('data-help')) showDialog('<h2>zaso P&amp;L Tracker</h2><p>Use Settings → Trades to upload your closed trades. The scene icon beside Performance changes your hero background.</p>');
  else if(button.hasAttribute('data-share')) {
    try {await navigator.clipboard.writeText(location.href);toast('Dashboard link copied.');}
    catch {showDialog('<h2>Dashboard link</h2><input aria-label="Dashboard link" type="text" readonly value="'+escapeHtml(location.href)+'">');$('#dialog-content input').select();}
  }
});
document.addEventListener('change',async event=>{
  const target=event.target;
  if(target.id==='account-filter') {filter=target.value;render();$('#account-filter').focus();}
  if(target.id==='range-filter') {period=target.value;render();$('#range-filter').focus();}

});
document.addEventListener('submit',event=>{
  const form=event.target;
  if(!['guard-form','journal-form'].includes(form.id)) return;
  event.preventDefault();
  const formData=new FormData(form);
  if(form.id==='guard-form') {
    floor=Number(formData.get('floor'));save('replica-floor',floor);toast('Threshold saved.');
  } else {save('replica-journal',String(formData.get('notes')));toast('Notes saved.');return;}
  render();
});
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&!sceneMenu.hidden) {showScenes(false);$('#scenes').focus();}
});
window.addEventListener('hashchange',render);
changeScene(scene);
render();

startTradeHistory();
