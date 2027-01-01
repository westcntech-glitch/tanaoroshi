/* 棚卸 管理者側コア処理 (VBA「紐づけ実行」「提出CSV作成」の移植)  ブラウザ/Node共用 */
(function(root){
'use strict';
var COL_EQ='負荷ｸﾞﾙｰﾌﾟ名';
function parseCSV(t){var R=[],r=[],f='',q=false,i,c;
 for(i=0;i<t.length;i++){c=t[i];
  if(q){if(c==='"'){if(t[i+1]==='"'){f+='"';i++}else q=false}else f+=c}
  else if(c==='"'){q=true;f+=''}
  else if(c===','){r.push(f);f=''}
  else if(c==='\n'){r.push(f);R.push(r);r=[];f=''}
  else if(c!=='\r')f+=c}
 if(f!==''||r.length){r.push(f);R.push(r)}
 return R.filter(function(x){return x.length>1||x[0]!==''})}
/* 元の書式(引用符など)を保ったままの分割: 行→トークン配列(引用符付きのまま) */
function splitRaw(s){var r=[],st=0,q=false,i,c;
 for(i=0;i<s.length;i++){c=s[i];if(c==='"')q=!q;else if(c===','&&!q){r.push(s.slice(st,i));st=i+1}}
 r.push(s.slice(st));return r}
function unq(t){return(t.length>=2&&t[0]==='"'&&t[t.length-1]==='"')?t.slice(1,-1).replace(/""/g,'"'):t}
function splitLines(text){return text.replace(/^\uFEFF/,'').split(/\r?\n/).filter(function(s){return s.length>0})}
function q(v){v=String(v==null?'':v);return/[",\n\r]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v}
function pad2(s){return('0'+s).slice(-2)}
function normDate(v){
 if(v instanceof Date){return v.getFullYear()+'-'+pad2(v.getMonth()+1)+'-'+pad2(v.getDate())}
 var s=String(v==null?'':v).trim();if(!s)return '';
 s=s.replace(/\//g,'-');var k=s.indexOf(' ');if(k>0)s=s.slice(0,k);
 var p=s.split('-');
 if(p.length===3){var y=p[0];if(y.length===2)y='20'+y;return y+'-'+pad2(p[1])+'-'+pad2(p[2])}
 return s}
function val(s){var m=String(s==null?'':s).trim().match(/^[+-]?\d*\.?\d+/);return m?parseFloat(m[0]):0}
function lngRound(x){ /* VBA CLng: 銀行丸め */
 var f=Math.floor(x),d=x-f;if(d<0.5)return f;if(d>0.5)return f+1;return f%2===0?f:f+1}
function findCol(h,nm){for(var i=0;i<h.length;i++)if(unq(h[i].trim())===nm)return i;return -1}

/* ===== 1. 紐づけ ===== */
/* slipRows: 製造予定日一覧(1シート目)の2次元配列(SheetJS header:1, raw:true) */
function loadSlips(rows,name,dC,dA){
 var hr=-1,cS=-1,r,c,t;
 for(r=0;r<Math.min(15,rows.length)&&cS<0;r++){
  for(c=0;c<60;c++){if(String(rows[r][c]==null?'':rows[r][c]).trim()==='製造指示番号'){cS=c;hr=r;break}}}
 if(cS<0)return name+': 「製造指示番号」の見出しが見つかりません';
 var cJ=-1,cD=-1,cQ=-1,cB=-1;
 for(c=0;c<60;c++){t=String(rows[hr][c]==null?'':rows[hr][c]).trim();
  if(t==='受注番号'&&cJ<0)cJ=c;if(t==='製造予定日'&&cD<0)cD=c;if(t==='数量'&&cQ<0)cQ=c;if(t==='連番'&&cB<0)cB=c}
 if(cJ<0||cD<0||cQ<0||cB<0)return name+': 必要な見出し(受注番号/製造予定日/数量/連番)が見つかりません';
 var nOk=0,nNg=0;
 for(r=hr+1;r<rows.length;r++){var row=rows[r];if(!row)continue;
  var jr=String(row[cJ]==null?'':row[cJ]).trim(),k=jr.indexOf('-');
  if(jr===''||k<0)continue;   /* 受注番号に「-」が無い行(合計行など)は対象外 */
  var jy=jr.slice(0,k),gy=jr.slice(k+1),sj=String(row[cS]==null?'':row[cS]).trim(),
      sl=String(row[cS+1]==null?'':row[cS+1]).trim(),bc=String(row[cB]==null?'':row[cB]).replace(/\s+$/,'');
  if(sl===''||bc===''){nNg++;continue}
  var dt=normDate(row[cD]),qt=String(lngRound(val(row[cQ]))),kA=jy+'|'+gy+'|'+sj,kC=kA+'|'+dt+'|'+qt;
  addCand(dC,kC,sl,bc);addCand(dA,kA,sl,bc);nOk++}
 return '製造予定日一覧 '+name+': '+nOk+'行を読込'+(nNg>0?'(伝票番号/連番が空の行 '+nNg+'行は除外)':'')}
function addCand(d,k,sl,bc){var e=sl+'\x01'+bc;
 if(d.has(k)){var a=d.get(k);if(a.indexOf(e)<0)a.push(e)}else d.set(k,[e])}

/* csvText: 棚卸CSV(UTF-8文字列) 戻り: {name,text,msg,counts} */
function mergeOne(csvText,name,dC,dA){
 var L=splitLines(csvText);if(!L.length)return{msg:name+': 空のファイルです'};
 var h=splitRaw(L[0]),cJ=findCol(h,'受注番号'),cG=findCol(h,'行'),cS=findCol(h,'製造指示番号'),cD=findCol(h,'予定日'),
     cQ=findCol(h,'工程時数量');if(cQ<0)cQ=findCol(h,'枚数');
 if(cJ<0||cG<0||cS<0||cD<0||cQ<0)return{msg:name+': 必要な列(受注番号/行/製造指示番号/予定日/工程時数量)が見つかりません'};
 if(findCol(h,'バーコード文字列')>=0)return{msg:name+': すでに紐づけ済みのファイルです(スキップ)'};
 var out=[L[0]+',伝票番号,バーコード文字列,紐づけ状態'],n=[0,0,0,0,0],dmin='',dmax='',i;
 for(i=1;i<L.length;i++){var tk=splitRaw(L[i]);if(tk.length<=cQ)continue;
  var d=normDate(unq(tk[cD])),kA=unq(tk[cJ])+'|'+unq(tk[cG])+'|'+unq(tk[cS]),
      kC=kA+'|'+d+'|'+lngRound(val(unq(tk[cQ]))),e=null,st;
  if(dC.has(kC)){e=dC.get(kC);if(e.length>1){st='候補複数';n[2]++}else{st='一意';n[1]++}}
  else if(dA.has(kA)){e=dA.get(kA);st='要確認(日付or数量不一致)';n[3]++}
  else{st='枝番未取得';n[4]++;if(!dmin||d<dmin)dmin=d;if(d>dmax)dmax=d}
  var sl='',bc='';
  if(e){sl=e.map(function(x){return x.split('\x01')[0]}).join('|');bc=e.map(function(x){return x.split('\x01')[1]}).join('|')}
  out.push(L[i]+','+sl+','+bc+','+st)}
 return{name:'紐づけ済_'+name,text:out.join('\r\n')+'\r\n',counts:n,
  msg:'棚卸CSV '+name+': 一意 '+n[1]+' / 候補複数 '+n[2]+' / 要確認 '+n[3]+' / 枝番未取得 '+n[4]+(n[4]>0?'  (未取得の予定日 '+dmin+' ～ '+dmax+')':'')}}

/* ===== 2. 提出CSV作成 ===== */
function rowKey(tk,n){var s='',i;for(i=0;i<n;i++){if(i<tk.length)s+=unq(tk[i]);s+='\x01'}return s}
function fmtQty(n,orig){return orig.indexOf('.')>=0?n.toFixed(1):String(n)}
function joinN(tk,n){var a=[],i;for(i=0;i<n;i++)a.push(i<tk.length?tk[i]:'');return a.join(',')}

/* masters: [{name,text}] 紐づけ済みCSV(UTF-8文字列) / results:[{name,text,worker}] スマホ結果CSV
   戻り: {files:[{eq,name,text}], summary:[...], details:[...], warns:[...]} */
function buildSubmission(masters,results,dateStr){
 var warns=[],M=[],hdr0=null,nBase=0,nOrig=0,mc={},dKey=new Map(),occ=new Map(),grp=new Map(),i,j;
 masters.forEach(function(m,fi){
  var L=splitLines(m.text);if(!L.length)return;var h=splitRaw(L[0]);
  if(hdr0===null){hdr0=L[0];nBase=h.length;var cDen=findCol(h,'伝票番号');nOrig=cDen>=0?cDen:nBase;
   mc.eq=findCol(h,COL_EQ);mc.j=findCol(h,'受注番号');mc.g=findCol(h,'行');mc.s=findCol(h,'製造指示番号');
   mc.hn=findCol(h,'品種');mc.w=findCol(h,'寸法Ｗ');mc.h=findCol(h,'寸法Ｈ');
   mc.q=findCol(h,'工程時数量');if(mc.q<0)mc.q=findCol(h,'枚数');mc.den=cDen;
   mc.hdrOut=joinN(h,nOrig);
   if(mc.eq<0||mc.j<0||mc.g<0||mc.s<0||mc.hn<0||mc.w<0||mc.h<0||mc.q<0)throw new Error('必要な列(設備/受注番号/行/製造指示番号/品種/寸法Ｗ/寸法Ｈ/工程時数量)が見つかりません')}
  else if(L[0]!==hdr0){warns.push('列構成が違うため読み込めませんでした: '+m.name);return}
  for(j=1;j<L.length;j++){var tk=splitRaw(L[j]);if(tk.length<nOrig)continue;
   var base=rowKey(tk,nBase),c=(occ.get(base)||0)+1;occ.set(base,c);
   var o={raw:joinN(tk,nOrig),eq:unq(tk[mc.eq]),jy:unq(tk[mc.j]),gy:unq(tk[mc.g]),sj:unq(tk[mc.s]),hn:unq(tk[mc.hn]),
    w:unq(tk[mc.w]),h:unq(tk[mc.h]),q:val(unq(tk[mc.q])),den:(mc.den>=0&&tk.length>mc.den)?unq(tk[mc.den]):'',
    res:-1,st:'',dv:'',tm:''};
   var ga=grp.get(base);if(!ga){ga=[];grp.set(base,ga)}ga.push(M.length);dKey.set(base+'\x03'+c,M.length);M.push(o)}});
 if(!M.length)throw new Error('紐づけ済みCSVにデータ行がありません');
 var xs=[],dX=new Set(),latest=new Map(),notes=[],noted={},claims=new Map();
 /* 同じ端末名(担当者)×設備の送信が複数ある場合は、最新の送信だけを採用する(スマホは毎回、全体の状態を送るため) */
 results.forEach(function(rf){var L=splitLines(rf.text);if(L.length<2)return;
  var h=splitRaw(L[0]).map(function(x){return x.trim()}),cE0=findCol(h,COL_EQ);if(cE0<0)cE0=findCol(h,'設備名');
  var cD0=findCol(h,'端末'),at=+rf.at||0,jj;
  for(jj=1;jj<L.length;jj++){var t=splitRaw(L[jj]),k=((cD0>=0&&cD0<t.length?unq(t[cD0]):'')||rf.worker||'')+'\x01'+(cE0>=0&&cE0<t.length?unq(t[cE0]):'');
   if(!latest.has(k)||at>latest.get(k))latest.set(k,at)}});
 results.forEach(function(rf){
  var L=splitLines(rf.text);if(!L.length)return;var h=splitRaw(L[0]).map(function(x){return x.trim()});
  var cN=findCol(h,'棚卸数'),cSt=findCol(h,'状態'),cKb=findCol(h,'区分'),cT=findCol(h,'読取時刻'),cDv=findCol(h,'端末');
  if(cN<0||cSt<0||cKb<0){warns.push('スマホの結果CSVの形式ではありません: '+rf.name);return}
  var cE=findCol(h,COL_EQ);if(cE<0)cE=findCol(h,'設備名');
  var cJ=findCol(h,'受注番号'),cS=findCol(h,'製造指示番号'),cHn=findCol(h,'品種'),cW=findCol(h,'寸法Ｗ'),cH=findCol(h,'寸法Ｈ'),
      cDen=findCol(h,'伝票番号'),cBar=findCol(h,'バーコード文字列'),cMt=findCol(h,'確認方法'),cSl=findCol(h,'読取伝票'),cGy=findCol(h,'行'),occR=new Map(),nMiss=0;
  function F(tk,c){return(c>=0&&c<tk.length)?unq(tk[c]):''}
  for(j=1;j<L.length;j++){var tk=splitRaw(L[j]);if(tk.length<=cKb)continue;
   var kb=F(tk,cKb),wk=(F(tk,cDv)||rf.worker||'')+'\x01'+F(tk,cE);
   if((+rf.at||0)<latest.get(wk)){if(!noted[wk]){noted[wk]=1;notes.push('同じ端末名の送信が複数あるため、最新の送信のみ採用しました: '+wk.split('\x01').join(' / ')+'(古い送信は無視)')}continue}
   if(kb==='通常'){var base=rowKey(tk,nBase),c=(occR.get(base)||0)+1;occR.set(base,c);
    var key=base+'\x03'+c;
    if(dKey.has(key)){var nv=F(tk,cN),stt=F(tk,cSt),mt=F(tk,cMt),pres=stt!=='未確認'&&nv!=='',abs=!pres&&mt==='現物なし';
     if(pres||abs){var sl=F(tk,cSl),ck=sl?'S'+sl:'P'+c,cl={pres:pres,n:pres?val(nv):0,rank:mt==='自動'?1:2,dv:F(tk,cDv)||rf.worker||'',tm:F(tk,cT),mt:mt||'旧形式',st:stt},
       cm=claims.get(base);if(!cm){cm=new Map();claims.set(base,cm)}var la=cm.get(ck);if(!la){la=[];cm.set(ck,la)}la.push(cl)}}
    else nMiss++}
   else{var eq=F(tk,cE),bar=F(tk,cBar);
    if(kb==='範囲外'&&dX.has(eq+'\x01'+bar))warns.push('同じ未登録伝票が重複して記録されています(1件のみ採用): '+eq+' '+bar);
    else{if(kb==='範囲外')dX.add(eq+'\x01'+bar);
     xs.push({gy:F(tk,cGy),eq:eq,kb:kb,bar:bar,jy:F(tk,cJ),sj:F(tk,cS),den:F(tk,cDen),hn:F(tk,cHn),w:F(tk,cW),h:F(tk,cH),n:F(tk,cN),dv:F(tk,cDv)||rf.worker||'',tm:F(tk,cT)})}}}
  if(nMiss>0)warns.push(rf.name+': 紐づけ済みCSVに見つからない行が '+nMiss+'行ありました(別のCSVを読み込ませた可能性)')});

 /* 確認内容の集約: 同じ伝票(または同じ行)に対する複数の担当者の確認を1つにまとめる。
    手動の入力(数量の修正・現物なし)は、自動のチェックより優先。同じ区分どうしなら新しい方。
    同じ内容の行が複数ある場合(候補複数)は、読み取った伝票ごとに1行ずつ割り当てる */
 claims.forEach(function(cm,base){
  var idx=grp.get(base),W=[],o0=M[idx[0]],lab=o0.eq+' '+o0.sj+' 行'+o0.gy;
  cm.forEach(function(list,ck){
   var best=list.slice().sort(function(a,b){return b.rank-a.rank||(a.tm<b.tm?1:a.tm>b.tm?-1:0)})[0];
   if(list.some(function(x){return x.pres!==best.pres||(x.pres&&x.n!==best.n)}))
    warns.push('担当者間で内容が違います: '+lab+(ck[0]==='S'?'(伝票 '+ck.slice(1).trim()+')':'')+' → '+list.map(function(x){return x.dv+': '+(x.pres?'数量'+x.n:'現物なし')+'('+x.mt+' '+x.tm.slice(11,16)+')'}).join(' / ')+' → '+best.dv+'さんの内容を採用');
   if(best.pres)W.push({ck:ck,cl:best})});
  W.sort(function(a,b){var sa=a.ck[0]==='S',sb=b.ck[0]==='S';if(sa!==sb)return sa?-1:1;return sa?(a.ck<b.ck?-1:a.ck>b.ck?1:0):(+a.ck.slice(1))-(+b.ck.slice(1))});
  W.forEach(function(w,i){if(i<idx.length){var o=M[idx[i]];o.res=w.cl.n;o.st=w.cl.st;o.dv=w.cl.dv;o.tm=w.cl.tm}});
  if(W.length>idx.length)warns.push('確認された伝票の数が、CSVの行数を超えています: '+lab+'('+W.length+'枚 / '+idx.length+'行)。超えた分は反映していません')});
 /* 伝票なしの追加が、別の担当者と同じ内容(設備・品種・寸法・受注・指示番号)なら、重複の可能性を知らせる */
 var xd=new Map();
 xs.forEach(function(x){if(x.kb==='範囲外')return;var k=[x.eq,x.hn,x.w,x.h,x.jy,x.sj].join('|'),a=xd.get(k);if(a){if(a.indexOf(x.dv)<0)a.push(x.dv)}else xd.set(k,[x.dv])});
 xd.forEach(function(a,k){if(a.length>1)warns.push('伝票なしの追加が、複数の担当者で同じ内容です(重複の可能性。必要なら管理者が1件に): '+k.split('|').join(' ')+' → '+a.join('・'))});
 /* 二重計上チェック */
 var dd=new Map();
 M.forEach(function(o){if(o.res>0&&o.den!==''){var k=[o.jy,o.gy,o.sj,o.hn,o.w,o.h,o.den].join('|'),a=dd.get(k);
  if(a){if(a.indexOf(o.eq)<0)a.push(o.eq)}else dd.set(k,[o.eq])}});
 dd.forEach(function(a,k){if(a.length>1)warns.push('二重計上の疑い(同じ伝票・行が複数設備で確認済み): '+k.split('|').join(' ')+' -> '+a.join('|'))});
 /* 対象設備 */
 var eqs=[];function addEq(e){if(eqs.indexOf(e)<0)eqs.push(e)}
 M.forEach(function(o){if(o.res>=0)addEq(o.eq)});xs.forEach(function(x){addEq(x.eq)});
 var files=[],summary=[],details=[];
 eqs.forEach(function(e){
  var out=[mc.hdrOut],nT=0,nI=0,nS=0,nK=0,nU=0,nA=0;
  M.forEach(function(o){if(o.eq!==e)return;nT++;
   if(o.res<0)nU++;else if(o.res===0)nK++;else if(o.res===o.q)nI++;else nS++;
   if(o.res>0){if(o.res===o.q)out.push(o.raw);
    else{var tk=splitRaw(o.raw);tk[mc.q]=fmtQty(o.res,tk[mc.q]);out.push(tk.join(','))}}});
  xs.forEach(function(x){if(x.eq!==e)return;nA++;var t=[],k;for(k=0;k<nOrig;k++)t.push('');
   t[mc.eq]=e;t[mc.hn]=x.hn;t[mc.w]=x.w;t[mc.h]=x.h;t[mc.q]=x.n;t[mc.j]=x.jy;t[mc.s]=x.sj;if(x.gy)t[mc.g]=x.gy;out.push(t.join(','))});
  files.push({eq:e,name:'提出_'+e.replace(/[\\\/:*?"<>|]/g,'_')+'_'+dateStr+'.csv',text:out.join('\r\n')+'\r\n'});
  summary.push({eq:e,total:nT,same:nI,fix:nS,zero:nK,unconf:nU,add:nA,out:nI+nS+nA})});
 M.forEach(function(o){if(eqs.indexOf(o.eq)<0)return;
  if(o.res<0)details.push({kind:'未確認(削除)',eq:o.eq,sj:o.sj,gy:o.gy,hn:o.hn,w:o.w,h:o.h,orig:o.q,n:'',st:'未確認',dv:''});
  else if(o.res!==o.q)details.push({kind:'変更',eq:o.eq,sj:o.sj,gy:o.gy,hn:o.hn,w:o.w,h:o.h,orig:o.q,n:o.res,st:o.res===0?'欠品':'修正',dv:o.dv})});
 xs.forEach(function(x){details.push({kind:'追加',eq:x.eq,sj:x.sj,gy:x.gy||'',hn:x.hn,w:x.w,h:x.h,orig:'',n:x.n,st:x.kb,dv:x.dv,
  note:x.kb==='範囲外'?('未登録伝票 受注'+x.jy+' 伝票'+x.den+' バーコード['+x.bar+'] 品種/W/Hが未入力なら手で補う'):'伝票なし'})});
 return{files:files,summary:summary,details:details,warns:warns,notes:notes}}

var api={parseCSV:parseCSV,splitRaw:splitRaw,unq:unq,q:q,normDate:normDate,loadSlips:loadSlips,mergeOne:mergeOne,buildSubmission:buildSubmission};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.TanaCore=api;
})(typeof window!=='undefined'?window:globalThis);
