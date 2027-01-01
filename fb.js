/* Firestore REST 薄いラッパー(SDK不要)。管理者画面とスマホアプリで共用 */
(function(root){
'use strict';
var CFG=root.FBCFG||{},CHUNK=150000;
function base(){return 'https://firestore.googleapis.com/v1/projects/'+CFG.projectId+'/databases/(default)/documents'}
function enc(v){
 if(v===null||v===undefined)return{nullValue:null};
 if(v instanceof Date)return{timestampValue:v.toISOString()};
 if(Array.isArray(v))return{arrayValue:{values:v.map(enc)}};
 switch(typeof v){
  case 'string':return{stringValue:v};
  case 'boolean':return{booleanValue:v};
  case 'number':return Number.isInteger(v)?{integerValue:String(v)}:{doubleValue:v};
  case 'object':{var f={};Object.keys(v).forEach(function(k){f[k]=enc(v[k])});return{mapValue:{fields:f}}}}
 return{nullValue:null}}
function dec(x){
 if('stringValue' in x)return x.stringValue;
 if('integerValue' in x)return Number(x.integerValue);
 if('doubleValue' in x)return x.doubleValue;
 if('booleanValue' in x)return x.booleanValue;
 if('timestampValue' in x)return new Date(x.timestampValue);
 if('arrayValue' in x)return(x.arrayValue.values||[]).map(dec);
 if('mapValue' in x)return decFields(x.mapValue.fields||{});
 return null}
function decFields(f){var o={};Object.keys(f).forEach(function(k){o[k]=dec(f[k])});return o}
function encFields(o){var f={};Object.keys(o).forEach(function(k){f[k]=enc(o[k])});return f}
function docOut(d){var id=d.name.split('/').pop();var o=decFields(d.fields||{});o._id=id;return o}

var tok=null,refresh=null,exp=0;
async function signIn(email,pw){
 var r=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key='+CFG.apiKey,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:email,password:pw,returnSecureToken:true})});
 var j=await r.json();if(!r.ok)throw new Error(j.error&&j.error.message||('ログイン失敗 '+r.status));
 tok=j.idToken;refresh=j.refreshToken;exp=Date.now()+(+j.expiresIn)*1000;return j.localId}
async function ensureTok(){
 if(!tok)throw new Error('ログインしていません');
 if(Date.now()>exp-60000&&refresh){
  var r=await fetch('https://securetoken.googleapis.com/v1/token?key='+CFG.apiKey,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:'grant_type=refresh_token&refresh_token='+encodeURIComponent(refresh)});
  var j=await r.json();if(!r.ok)throw new Error('再ログインが必要です');
  tok=j.id_token;refresh=j.refresh_token;exp=Date.now()+(+j.expires_in)*1000}
 return tok}
function signOut(){tok=null;refresh=null}
function isIn(){return !!tok}

async function call(method,path,opt){
 opt=opt||{};var u=base()+'/'+path,qs=[],h={};
 if(opt.query)qs=qs.concat(opt.query);
 if(opt.admin)h.Authorization='Bearer '+await ensureTok();else qs.push('key='+encodeURIComponent(CFG.apiKey));
 if(opt.admin)qs.push('key='+encodeURIComponent(CFG.apiKey));
 if(qs.length)u+='?'+qs.join('&');
 var init={method:method,headers:h};
 if(opt.body){h['Content-Type']='application/json';init.body=JSON.stringify(opt.body)}
 var r=await fetch(u,init);
 if(r.status===404)return null;
 var j=await r.json().catch(function(){return{}});
 if(!r.ok){var e=new Error((j.error&&j.error.message)||('通信エラー '+r.status));e.code=r.status;throw e}
 return j}
async function get(path,admin){var j=await call('GET',path,{admin:admin});return j?docOut(j):null}
async function list(path,admin){var out=[],pt='';
 do{var q=['pageSize=200'];if(pt)q.push('pageToken='+encodeURIComponent(pt));
  var j=await call('GET',path,{admin:admin,query:q});if(!j)break;
  (j.documents||[]).forEach(function(d){out.push(docOut(d))});pt=j.nextPageToken||''}while(pt);
 return out}
async function set(path,obj,admin,mask){
 var q=[];if(mask)mask.forEach(function(m){q.push('updateMask.fieldPaths='+encodeURIComponent(m))});
 return call('PATCH',path,{admin:admin,body:{fields:encFields(obj)},query:q})}
async function create(parent,id,obj,admin){
 return call('POST',parent,{admin:admin,body:{fields:encFields(obj)},query:id?['documentId='+encodeURIComponent(id)]:[]})}
async function del(path,admin){return call('DELETE',path,{admin:admin})}

function chunks(text){var a=[],i;for(i=0;i<text.length;i+=CHUNK)a.push(text.slice(i,i+CHUNK));if(!a.length)a.push('');return a}
function rid(){var a=new Uint8Array(8);crypto.getRandomValues(a);return Array.prototype.map.call(a,function(x){return('0'+x.toString(16)).slice(-2)}).join('')}

/* ---- 現場(PIN)側 ---- */
async function pubSession(pin){return get('pub/'+encodeURIComponent(pin),false)}
async function pubFileText(pin,f){var s='',i;
 for(i=0;i<f.parts;i++){var d=await get('pub/'+encodeURIComponent(pin)+'/files/'+f.id+'_'+i,false);if(!d)throw new Error('データが見つかりません: '+f.name);s+=d.csv}
 return s}
async function pubSendResult(pin,worker,equip,text,at){
 var ch=chunks(text),b=rid(),i;
 for(i=0;i<ch.length;i++)await create('pub/'+encodeURIComponent(pin)+'/results',b+'_'+i,{worker:worker,equip:equip,csv:ch[i],createdAt:new Date(at||Date.now()),app:'v3',batch:b,part:i,parts:ch.length},false);
 return b}

root.FB={enc:enc,dec:dec,signIn:signIn,signOut:signOut,isIn:isIn,get:get,list:list,set:set,create:create,del:del,chunks:chunks,rid:rid,
 pubSession:pubSession,pubFileText:pubFileText,pubSendResult:pubSendResult,CHUNK:CHUNK};
})(typeof window!=='undefined'?window:globalThis);
