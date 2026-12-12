'use strict';

const calendarFormat = new Intl.DateTimeFormat('en-US',{month:'long',year:'numeric',timeZone:'UTC'});
const shortDate = new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
const price = new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
let monthOffset = null;
let historyLimit = '30';

function groupSessions(trades) {
  const grouped=new Map();
  for(const trade of trades) {
    if(!trade.date) continue;
    const key=trade.date;
    const day=grouped.get(key)||{date:key,pnl:0,wins:0,count:0};
    day.pnl+=trade.pnl;
    day.wins+=Number(trade.pnl>0);
    day.count++;
    grouped.set(key,day);
  }
  return [...grouped.values()].sort((a,b)=>a.date.localeCompare(b.date));
}
function getSeries() {
  const selected=filteredTrades();
  const records=groupSessions(selected);
  const limit=period.includes('7')?7:period.includes('14')?14:records.length;
  const days=records.slice(-limit);
  const dates=new Set(days.map(day=>day.date));
  const trades=period==='All time'?selected:selected.filter(trade=>dates.has(trade.date));
  return {trades,days,values:days.map(d=>d.pnl),labels:days.map(d=>shortDate.format(new Date(d.date+'T12:00Z')))};
}
function summary(series) {
  const {trades,days}=series;
  const net=total(trades.map(t=>t.pnl));
  const wins=trades.filter(t=>t.pnl>0);
  const losses=trades.filter(t=>t.pnl<0);
  const won=total(wins.map(t=>t.pnl));
  const lost=Math.abs(total(losses.map(t=>t.pnl)));
  const quantities=trades.filter(t=>Number(t.qty)>0);
  return {
    net,wins:wins.length,losses:losses.length,count:trades.length,
    rate:trades.length?(wins.length/trades.length*100).toFixed(1)+'%':'—',
    factor:lost?(won/lost).toFixed(2):won?'∞':'—',
    contracts:quantities.length===trades.length&&trades.length?total(quantities.map(t=>Number(t.qty))):'—',
    dayCount:days.length,greenDays:days.filter(d=>d.pnl>.005).length
  };
}
function weekNumber(date) {
  const thursday=new Date(date);
  thursday.setUTCDate(date.getUTCDate()+3-(date.getUTCDay()+6)%7);
  return Math.ceil(((thursday-Date.UTC(thursday.getUTCFullYear(),0,1))/86400000+1)/7);
}
function monthIndex(date) {
  return date.getUTCFullYear()*12+date.getUTCMonth();
}
function monthAt(index) {
  return new Date(Date.UTC(Math.floor(index/12),index%12,1));
}
function closedMonth(series) {
  const recent=series.days.at(-1);
  return recent ? monthIndex(new Date(recent.date+'T12:00Z')) : monthIndex(new Date());
}
function monthlyViewer(series) {
  const stats=summary(series);
  const month=monthAt(monthOffset??closedMonth(series));
  const prefix=month.toISOString().slice(0,7);
  const activeDays=series.days.filter(day=>day.date.startsWith(prefix));
  const first=new Date(month);
  first.setUTCDate(1-(month.getUTCDay()+6)%7);
  const last=new Date(Date.UTC(month.getUTCFullYear(),month.getUTCMonth()+1,0));
  const weeks=Math.ceil(((last-first)/86400000+1)/7);
  const cells=new Map(activeDays.map(d=>[d.date,d]));
  const showing=period==='All time'?'All time':period;
  const overview='<div class="monthly-label">Showing <b>'+showing+'</b></div><div class="tiles monthly-stats">'+
    tile('Net P&amp;L',signed(stats.net),stats.count+' trades',color(stats.net))+
    tile('Daily Average',stats.dayCount ? signed(stats.net/stats.dayCount) : '—','',color(stats.net))+
    tile('Total Trades',stats.count)+tile('Total Contracts',stats.contracts)+tile('Win Rate',stats.rate,'','green')+
    tile('Green Days',stats.greenDays+'/'+stats.dayCount,stats.dayCount+' trading days','green')+'</div>';
  let grid='<div class="calendar-grid">'+['Mon','Tue','Wed','Thu','Fri','Sat','Sun','Week'].map(day=>'<span class="cal-head">'+day+'</span>').join('');
  for(let week=0;week<weeks;week++) {
    const daily=[];
    const start=new Date(first);
    start.setUTCDate(first.getUTCDate()+week*7);
    for(let i=0;i<7;i++) {
      const current=new Date(start);
      current.setUTCDate(start.getUTCDate()+i);
      const key=current.toISOString().slice(0,10);
      const active=cells.get(key);
      const muted=current.getUTCMonth()!==month.getUTCMonth();
      if(active) {
        daily.push(active);
        grid+='<button class="cal-cell cal-day '+color(Math.abs(active.pnl)<.005?0:active.pnl)+'" data-trade-day="'+key+'"><span>'+current.getUTCDate()+'</span><strong>'+signed(active.pnl)+'</strong><small>'+((active.wins/active.count)*100).toFixed(1)+'% win rate<br>'+active.count+' trades</small></button>';
      } else {
        grid+='<div class="cal-cell cal-empty '+(muted?'outside':'')+'"><span>'+current.getUTCDate()+'</span></div>';
      }
    }
    const net=total(daily.map(d=>d.pnl));
    grid+='<div class="cal-cell cal-week"><span>'+weekNumber(start)+'</span>'+(daily.length?'<strong class="'+color(net)+'">'+signed(net)+'</strong><small>'+daily.filter(d=>d.pnl>.005).length+'/'+daily.length+' green days<br>'+total(daily.map(d=>d.count))+' trades</small>':'')+'</div>';
  }
  return overview+'<section class="glass calendar" aria-label="Monthly P&L calendar"><div class="calendar-top"><button class="round" data-month-step="-1" aria-label="Previous month">‹</button><h2>'+calendarFormat.format(month)+'</h2><button class="round" data-month-step="1" aria-label="Next month">›</button></div>'+(activeDays.length?'':'<p class="calendar-empty">No dated trades this month.</p>')+'<div class="calendar-scroll">'+grid+'</div></div></section>';
}
function tradeLimitControl() {
  return selectControl('history-limit','Number of trades',[['30','Last 30 trades'],['100','Last 100 trades'],['all','All trades']],historyLimit);
}
function timeLabel(value) {
  const match=String(value||'').match(/(?:T|\s)(\d{2}):(\d{2})/);
  if(!match) return '';
  return ((Number(match[1])+11)%12+1)+':'+match[2]+' '+(Number(match[1])>=12?'PM':'AM');
}
function tradeRows(trades) {
  if(!trades.length) return '<p class="note">No trades in this range.</p>';
  const rows=trades.map(trade=>{
    const close=trade.date?shortDate.format(new Date(trade.date+'T12:00Z')):'—';
    const period=[timeLabel(trade.opened),timeLabel(trade.closed)].filter(Boolean).join(' – ');
    const entry=Number(trade.entry),exit=Number(trade.exit);
    const hasPrices=entry>0&&exit>0;
    const side=trade.side||'';
    const pct=hasPrices&&/^(long|short)$/i.test(side)?((exit-entry)/entry*100*(side.toLowerCase()==='short'?-1:1)):null;
    const duration=trade.duration??(Math.round((Date.parse(trade.closed)-Date.parse(trade.opened))/60000));
    const state=trade.pnl>0?'Win':trade.pnl<0?'Loss':'Flat';
    return '<tr><td><b>'+close+'</b><small>'+escapeHtml(period)+'</small></td><td><b>'+escapeHtml(trade.symbol||'—')+'</b></td><td><b>'+escapeHtml(trade.account||'Imported trades')+'</b><small>'+escapeHtml(trade.provider||'CSV import')+'</small></td><td class="'+(side.toLowerCase()==='long'?'green':side.toLowerCase()==='short'?'red':'')+'">'+escapeHtml(side||'—')+'</td><td>'+escapeHtml(trade.qty||'—')+'</td><td>'+(hasPrices?price.format(entry)+'<small>→ '+price.format(exit)+'</small>':'—')+'</td><td class="number '+color(trade.pnl)+'">'+signed(trade.pnl)+'</td><td class="'+color(pct)+'">'+(pct===null?'—':(pct>0?'+':'')+pct.toFixed(2)+'%')+'</td><td>'+(Number.isFinite(duration)&&duration>=0?duration+'m':'—')+'</td><td><span class="trade-status '+color(trade.pnl)+'">'+state+'</span></td></tr>';
  }).join('');
  return '<div class="table-shell trade-scroll"><table class="trade-table"><thead><tr><th>Date/time</th><th>Symbol</th><th>Account</th><th>Side</th><th>Qty</th><th>Entry / Exit</th><th>P&amp;L</th><th>%</th><th>Held</th><th>Status</th></tr></thead><tbody>'+rows+'</tbody></table></div>';
}
function tradeHistory(series) {
  const stats=summary(series);
  const sorted=[...series.trades].sort((a,b)=>(b.closed||b.date||'').localeCompare(a.closed||a.date||''));
  const trades=historyLimit==='all'?sorted:sorted.slice(0,Number(historyLimit));
  return '<div class="tiles trade-stats">'+tile('P&amp;L',signed(stats.net),stats.count+' trades',color(stats.net))+
    tile('Total Trades',stats.count,'Trades taken')+tile('Win Rate',stats.rate,stats.wins+'W · '+stats.losses+'L','green')+
    tile('Profit Factor',stats.factor,'',Number(stats.factor)>1?'green':'')+'</div>'+
    '<section class="glass trade-panel"><div class="section-head"><h2>Trades History</h2><button class="action" data-export-trades '+(trades.length?'':'disabled')+'>Download CSV</button></div>'+tradeRows(trades)+'</section>';
}
function exportTrades(trades=getSeries().trades) {
  const columns=['id','date','opened','closed','symbol','account','provider','side','qty','entry','exit','pnl','duration'];
  const data=[columns.join(','),...trades.map(trade=>columns.map(key=>{
    const value=trade[key]??'';
    const safe=typeof value==='string'&&/^[\s]*[=+\-@]/.test(value)?"'"+value:value;
    return '"'+String(safe).replace(/"/g,'""')+'"';
  }).join(','))].join('\r\n');
  const url=URL.createObjectURL(new Blob([data],{type:'text/csv;charset=utf-8'}));
  const link=document.createElement('a');
  link.href=url;link.download='zaso-trades.csv';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
document.addEventListener('click',event=>{
  const button=event.target.closest('button');
  if(!button) return;
  if(button.dataset.monthStep) {
    const step=Number(button.dataset.monthStep);
    monthOffset=(monthOffset??closedMonth(getSeries()))+step;
    render();
    app.querySelector('[data-month-step="'+step+'"]')?.focus();
  } else if(button.dataset.tradeDay) {
    const day=button.dataset.tradeDay;
    showDialog('<h2>'+shortDate.format(new Date(day+'T12:00Z'))+' trades</h2>'+tradeRows(getSeries().trades.filter(t=>t.date===day)));
    dialog.classList.add('wide-trades');
  } else if(button.hasAttribute('data-export-trades')) exportTrades();
});
document.addEventListener('change',event=>{
  if(event.target.id==='history-limit') {
    historyLimit=event.target.value;render();$('#history-limit').focus();
  }
  if(event.target.id==='account-filter'||event.target.id==='range-filter') monthOffset=null;
},true);
document.addEventListener('DOMContentLoaded',()=>dialog.addEventListener('close',()=>dialog.classList.remove('wide-trades')));
