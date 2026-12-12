'use strict';

const tradeStoreName = 'history';
let tradeHistoryReady;
let activeImport = false;
let importNotice = '';

function localTradeDate(date = new Date()) {
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
}

function validTradeDate(value) {
  if (!value) return '';
  const iso = value.match(/^(\d{4}-\d{2}-\d{2})(?:$|[T\s])/);
  if (iso) {
    const date = new Date(iso[1]+'T12:00:00Z');
    return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===iso[1]?iso[1]:'';
  }
  const date = new Date(value);
  return Number.isFinite(date.getTime())?localTradeDate(date):'';
}

function tradeNumber(value) {
  if (!value) return null;
  const clean=value.trim().replace(/^(?:USD|US\$)\s*/i,'').replace(/\s*USD$/i,'')
    .replace(/[,$%\s]/g,'').replace(/^\((.+)\)$/,'-$1').replace('−','-');
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(clean)) return null;
  const number=Number(clean);
  return Number.isFinite(number)?number:null;
}

function csvRows(text,separator) {
  const rows=[];
  let row=[],field='',quoted=false;
  for (let i=0;i<text.length;i++) {
    const ch=text[i];
    if (ch==='"') {
      if (quoted&&text[i+1]==='"') {field+='"';i++;}
      else if (quoted||!field) quoted=!quoted;
      else field+=ch;
    } else if (ch===separator&&!quoted) {row.push(field);field='';}
    else if ((ch==='\n'||ch==='\r')&&!quoted) {
      if (ch==='\r'&&text[i+1]==='\n') i++;
      row.push(field);rows.push(row);row=[];field='';
    } else field+=ch;
  }
  if (quoted) throw Error('The CSV contains an unclosed quoted field.');
  if (row.length||field) rows.push([...row,field]);
  return rows;
}

const tradeColumns={
  pnl:/^(?:net(?:realized)?(?:pnl|pl|profit(?:and)?loss|profit))(?:usd)?$/,
  gross:/^(?:(?:realized|closed|trade|gross)?(?:pnl|pl|profitloss|profitandloss|profit))(?:usd)?$/,
  date:/^(?:sessiondate|tradingdate|tradedate|date|datetime)$/,
  closed:/^(?:closingtime|closetime|closedat|closed|closingdate|closedate|exitdate|exittime|selltime|exitdatetime|soldtimestamp|exittimestamp)$/,
  opened:/^(?:entrytime|openingtime|opentime|openedat|opened|entrydate|buytime|entrydatetime|boughttimestamp|entrytimestamp)$/,
  symbol:/^(?:symbol|ticker|instrument|contract|contractname|product)$/,
  account:/^(?:account|accountname|accountid|accountnumber|tradingaccount)$/,
  provider:/^(?:provider|broker|platform|source)$/,
  side:/^(?:side|direction|positionside|tradeside|type)$/,
  qty:/^(?:qty|quantity|size|contracts|contractqty|lots|filledqty)$/,
  entry:/^(?:entry|entryprice|openingprice|openprice|avgentryprice|buyprice|boughtprice)$/,
  exit:/^(?:exit|exitprice|closingprice|closeprice|avgexitprice|sellprice|soldprice)$/,
  duration:/^(?:duration|durationminutes|held|heldminutes|holdingtime)$/,
  currency:/^(?:currency|pnlcurrency|accountcurrency)$/,
  id:/^(?:tradeid|tradeidentifier|positionid|executionid|recordid|id)$/
};

function parseTradeHistory(text, fallbackAccount) {
  const contents=text.replace(/^\uFEFF/,'');
  const separators=[',','\t',';'];
  const columnsFor=row=>{
    const names=row.map(name=>name.trim().toLowerCase().replace(/[^a-z0-9]/g,''));
    return Object.fromEntries(Object.entries(tradeColumns).map(([key,pattern])=>[key,names.findIndex(name=>pattern.test(name))]));
  };
  let rows,headerIndex=-1;
  for (const separator of separators) {
    const header=contents.split(/\r?\n/,20).findIndex(line=>{
      let row;
      try {row=csvRows(line,separator)[0]||[];} catch {return false;}
      const columns=columnsFor(row);
      return row.length>1&&(columns.pnl>=0||columns.gross>=0);
    });
    if(header>=0) {rows=csvRows(contents,separator);headerIndex=header;break;}
  }
  if (headerIndex<0) throw Error('Use a closed-trade export with a Net P&L, Realized P&L, or Profit column.');
  const columns=columnsFor(rows[headerIndex]);
  const records=[];
  let skipped=0;
  for (const row of rows.slice(headerIndex+1)) {
    if (!row.some(cell=>cell.trim())) continue;
    const value=key=>(row[columns[key]]||'').trim().slice(0,140);
    const pnl=tradeNumber(value(columns.pnl>=0?'pnl':'gross'));
    const currency=value('currency').toUpperCase();
    if (pnl===null||(currency&&currency!=='USD'&&currency!=='US DOLLAR')) {skipped++;continue;}
    const closed=value('closed')||value('date');
    const opened=value('opened');
    const period=Date.parse(closed)-Date.parse(opened);
    const duration=tradeNumber(value('duration'))??(Number.isFinite(period)&&period>=0?Math.round(period/60000):null);
    const side=value('side');
    records.push({
      id:value('id'),date:validTradeDate(value('date'))||validTradeDate(closed),closed,opened,
      symbol:value('symbol'),account:value('account')||fallbackAccount,provider:value('provider'),
      side:/^(long|buy|bought)$/i.test(side)?'Long':/^(short|sell|sold)$/i.test(side)?'Short':side,
      qty:tradeNumber(value('qty')),entry:tradeNumber(value('entry')),exit:tradeNumber(value('exit')),
      duration,pnl:Math.round(pnl*100)/100
    });
  }
  if (!records.length) throw Error('No rows with numeric USD P&L were found.');
  return {records,skipped};
}

function tradeFingerprint(trade) {
  const account=trade.account||'Imported trades';
  if (trade.id) return JSON.stringify([account,trade.provider||'',trade.id]);
  const numeric=value=>value!==null&&value!==undefined&&value!==''?Number(value):null;
  return JSON.stringify([account,trade.date,trade.closed,trade.opened||'',trade.symbol,trade.side||'',
    numeric(trade.qty),numeric(trade.entry),numeric(trade.exit),trade.pnl]);
}

function correctedTrade(previous,incoming) {
  const result={...previous};
  let changed=false;
  for(const [key,value] of Object.entries(incoming)) {
    if(value===''||value===null||value===undefined) continue;
    if(String(previous[key]??'')===String(value)) continue;
    result[key]=value;
    changed=true;
  }
  return changed?result:null;
}

function mergeTradeUploads(current,uploads,replaceMatches=false) {
  const merged=[...current];
  const counts=new Map();
  const byId=new Map();
  const corrected=new Set();
  current.forEach((trade,index)=>{
    const key=tradeFingerprint(trade);
    counts.set(key,(counts.get(key)||0)+1);
    if(trade.id) byId.set(key,index);
  });
  let duplicates=0,conflicts=0;
  for (const upload of uploads) {
    const seen=new Map();
    for (const trade of upload.records) {
      const key=tradeFingerprint(trade);
      if(trade.id&&byId.has(key)) {
        const index=byId.get(key);
        const replacement=correctedTrade(merged[index],trade);
        if(!replacement) duplicates++;
        else if(!replaceMatches) conflicts++;
        else {
          merged[index]=replacement;
          if(index<current.length) corrected.add(index);
        }
        continue;
      }
      if(!trade.id) {
        const occurrence=(seen.get(key)||0)+1;
        seen.set(key,occurrence);
        if(occurrence<=(counts.get(key)||0)) {duplicates++;continue;}
        counts.set(key,occurrence);
      } else byId.set(key,merged.length);
      merged.push(trade);
    }
  }
  return {records:merged,added:merged.length-current.length,updated:corrected.size,duplicates,conflicts};
}

function tradeStorage(update) {
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('zaso-trades',1);
    request.onupgradeneeded=()=>request.result.createObjectStore(tradeStoreName);
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{
      const db=request.result;
      const transaction=db.transaction(tradeStoreName,'readwrite');
      const storage=transaction.objectStore(tradeStoreName);
      const readHistory=storage.get('records');
      let result;
      readHistory.onsuccess=()=>{
        const legacy=read('replica-trades',[]).map(trade=>({...trade,account:trade.account||'TradingView Paper',provider:trade.provider||'TradingView'}));
        result=update(readHistory.result??legacy);
        if (update!==loadExistingTrades||readHistory.result===undefined) storage.put(result.records,'records');
      };
      transaction.oncomplete=()=>{db.close();resolve(result);};
      transaction.onabort=()=>{db.close();reject(transaction.error);};
      transaction.onerror=()=>reject(transaction.error);
    };
  });
}

function loadExistingTrades(records) { return {records}; }

function startTradeHistory() {
  tradeHistoryReady=tradeStorage(loadExistingTrades).then(({records})=>{
    imported=records;
    render();
  }).catch(()=>{
    importNotice='Trade storage is unavailable in this browser.';
  });
}

function tradeSettingsMarkup() {
  const status=activeImport?'Reading your trade files…':importNotice;
  return '<form id="trade-import-form" class="appearance-card trade-import-form"><h3>Upload trade history</h3><p>Choose one or more closed-trade CSV files with a realized P&amp;L or profit column. Include close dates for daily totals.</p><label>Trade files<input id="trade-files" name="tradeFiles" type="file" accept=".csv,.tsv,text/csv,text/tab-separated-values" multiple required></label><label>Account name for files without one <input name="fallbackAccount" type="text" maxlength="70" placeholder="Optional"></label><label class="trade-replace"><input type="checkbox" name="replaceMatches"> Update existing trades with matching IDs</label><button class="theme-primary" '+(activeImport?'disabled':'')+'>Import trades</button><p role="status" aria-live="polite" id="trade-import-status" tabindex="-1">'+escapeHtml(status)+'</p></form><div class="appearance-card trade-storage"><h3>'+imported.length.toLocaleString()+' trades saved</h3><p>Trade files are processed in this browser. Your history is saved on this device.</p>'+(imported.length?'<button type="button" class="theme-secondary" data-export-all-trades>Download all trades</button>':'')+'</div>';
}

async function submitTradeImport(form) {
  if (activeImport) return;
  const input=form.elements.tradeFiles;
  const files=[...input.files];
  if (!files.length) return;
  const fallback=form.elements.fallbackAccount.value.trim()||'Imported trades';
  const replaceMatches=form.elements.replaceMatches.checked;
  activeImport=true;
  const status=form.querySelector('#trade-import-status');
  const button=form.querySelector('button');
  button.disabled=true;
  status.textContent='Reading your trade files…';
  const uploads=[],errors=[];
  try {
    await tradeHistoryReady;
    for (const file of files) {
      try {
        if(file.size>25*1024*1024) throw Error('The file exceeds 25 MB.');
        uploads.push(parseTradeHistory(await file.text(),fallback));
      } catch(error) {errors.push(file.name+': '+error.message);}
    }
    if(uploads.length) {
      const result=await tradeStorage(records=>mergeTradeUploads(records,uploads,replaceMatches));
      imported=result.records;
      monthOffset=null;
      const skipped=total(uploads.map(upload=>upload.skipped));
      const details=[result.added.toLocaleString()+' trades added'];
      if(result.updated) details.push(result.updated.toLocaleString()+' trades updated');
      if(result.duplicates) details.push(result.duplicates.toLocaleString()+' duplicates skipped');
      if(result.conflicts) details.push(result.conflicts.toLocaleString()+' matching trades have different values. To replace them, import again with “Update existing trades with matching IDs” selected.');
      if(skipped) details.push(skipped.toLocaleString()+' rows without valid USD P&L skipped');
      importNotice=details.join(' · ')+(errors.length?'\n'+errors.join('\n'):'');
      render();
    } else importNotice=errors.join('\n');
  } catch {
    importNotice='Trade history could not be saved. Your existing imports are still available.';
  } finally {
    activeImport=false;
    if(editor.open&&themeTab==='trades') {
      renderEditor();
      editor.querySelector('#trade-import-status')?.focus();
    }
  }
}

document.addEventListener('submit',event=>{
  if(event.target.id!=='trade-import-form') return;
  event.preventDefault();
  submitTradeImport(event.target);
});
document.addEventListener('click',event=>{
  const button=event.target.closest('button');
  if(button?.hasAttribute('data-export-all-trades')) exportTrades(imported);
});
