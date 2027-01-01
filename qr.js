/* 最小構成のQRコード生成(バイトモード・誤り訂正M・バージョン1〜10)。管理者画面用。標準仕様(ISO 18004)に沿った実装 */
(function(root){
'use strict';
var ECC_PER_BLOCK=[-1,10,16,26,18,24,16,18,22,22,26],NUM_BLOCKS=[-1,1,1,1,2,2,4,4,4,5,5];
function rawModules(v){var r=(16*v+128)*v+64;if(v>=2){var n=Math.floor(v/7)+2;r-=(25*n-10)*n-55;if(v>=7)r-=36}return r}
function dataCw(v){return Math.floor(rawModules(v)/8)-ECC_PER_BLOCK[v]*NUM_BLOCKS[v]}
function mul(x,y){var z=0,i;for(i=7;i>=0;i--){z=(z<<1)^((z>>>7)*0x11D);z^=((y>>>i)&1)*x}return z}
function divisor(d){var r=[],i,j,root=1;for(i=0;i<d;i++)r.push(0);r[d-1]=1;
 for(i=0;i<d;i++){for(j=0;j<d;j++){r[j]=mul(r[j],root);if(j+1<d)r[j]^=r[j+1]}root=mul(root,2)}return r}
function remainder(data,div){var r=div.map(function(){return 0}),i;
 data.forEach(function(b){var f=b^r.shift();r.push(0);for(i=0;i<div.length;i++)r[i]^=mul(div[i],f)});return r}
function utf8(s){return Array.prototype.slice.call(new TextEncoder().encode(s))}
function bit(x,i){return((x>>>i)&1)!==0}
function encode(text){
 var bytes=utf8(text),ver,cap;
 for(ver=1;ver<=10;ver++){var cc=ver<10?8:16;if(4+cc+8*bytes.length<=dataCw(ver)*8)break}
 if(ver>10)throw new Error('QR: データが長すぎます');
 var bits=[];function put(v,n){for(var i=n-1;i>=0;i--)bits.push((v>>>i)&1)}
 put(4,4);put(bytes.length,ver<10?8:16);bytes.forEach(function(b){put(b,8)});
 var capBits=dataCw(ver)*8;put(0,Math.min(4,capBits-bits.length));while(bits.length%8)bits.push(0);
 for(var pad=0xEC;bits.length<capBits;pad^=0xEC^0x11)put(pad,8);
 var data=[];for(var i=0;i<bits.length;i+=8){var b=0;for(var k=0;k<8;k++)b=(b<<1)|bits[i+k];data.push(b)}
 /* 誤り訂正の付加とインターリーブ */
 var nb=NUM_BLOCKS[ver],el=ECC_PER_BLOCK[ver],raw=Math.floor(rawModules(ver)/8),ns=nb-raw%nb,sl=Math.floor(raw/nb),blocks=[],div=divisor(el),p=0;
 for(i=0;i<nb;i++){var dat=data.slice(p,p+sl-el+(i<ns?0:1));p+=dat.length;var ecc=remainder(dat,div);if(i<ns)dat.push(0);blocks.push(dat.concat(ecc))}
 var all=[];for(i=0;i<blocks[0].length;i++)blocks.forEach(function(bl,j){if(i!==sl-el||j>=ns)all.push(bl[i])});
 /* 行列 */
 var size=ver*4+17,m=[],fn=[],y,x;
 for(y=0;y<size;y++){m.push(new Array(size).fill(false));fn.push(new Array(size).fill(false))}
 function setF(x,y,d){m[y][x]=d;fn[y][x]=true}
 for(i=0;i<size;i++){setF(6,i,i%2===0);setF(i,6,i%2===0)}
 function finder(cx,cy){for(var dy=-4;dy<=4;dy++)for(var dx=-4;dx<=4;dx++){var d=Math.max(Math.abs(dx),Math.abs(dy)),xx=cx+dx,yy=cy+dy;if(xx>=0&&xx<size&&yy>=0&&yy<size)setF(xx,yy,d!==2&&d!==4)}}
 finder(3,3);finder(size-4,3);finder(3,size-4);
 var pos=[];if(ver>1){var na=Math.floor(ver/7)+2,step=Math.ceil((ver*4+4)/(na*2-2))*2;pos=[6];for(var ps=size-7;pos.length<na;ps-=step)pos.splice(1,0,ps)}
 pos.forEach(function(cy,a){pos.forEach(function(cx,b){if((a===0&&b===0)||(a===0&&b===pos.length-1)||(a===pos.length-1&&b===0))return;
  for(var dy=-2;dy<=2;dy++)for(var dx=-2;dx<=2;dx++)setF(cx+dx,cy+dy,Math.max(Math.abs(dx),Math.abs(dy))!==1)})});
 function drawFormat(mask){var d=(0<<3)|mask,r=d,k;for(k=0;k<10;k++)r=(r<<1)^((r>>>9)*0x537);var bs=((d<<10)|r)^0x5412;
  for(k=0;k<=5;k++)setF(8,k,bit(bs,k));setF(8,7,bit(bs,6));setF(8,8,bit(bs,7));setF(7,8,bit(bs,8));for(k=9;k<15;k++)setF(14-k,8,bit(bs,k));
  for(k=0;k<8;k++)setF(size-1-k,8,bit(bs,k));for(k=8;k<15;k++)setF(8,size-15+k,bit(bs,k));setF(8,size-8,true)}
 drawFormat(0);
 if(ver>=7){var r2=ver,k;for(k=0;k<12;k++)r2=(r2<<1)^((r2>>>11)*0x1F25);var vb=(ver<<12)|r2;for(k=0;k<18;k++){var a=size-11+k%3,b2=Math.floor(k/3);setF(a,b2,bit(vb,k));setF(b2,a,bit(vb,k))}}
 /* データ配置 */
 var idx=0;for(var right=size-1;right>=1;right-=2){if(right===6)right=5;for(var vert=0;vert<size;vert++)for(var j=0;j<2;j++){x=right-j;var up=((right+1)&2)===0;y=up?size-1-vert:vert;if(!fn[y][x]&&idx<all.length*8){m[y][x]=bit(all[idx>>>3],7-(idx&7));idx++}}}
 /* マスク選択 */
 function cond(mk,x,y){switch(mk){case 0:return(x+y)%2===0;case 1:return y%2===0;case 2:return x%3===0;case 3:return(x+y)%3===0;case 4:return(Math.floor(x/3)+Math.floor(y/2))%2===0;case 5:return x*y%2+x*y%3===0;case 6:return(x*y%2+x*y%3)%2===0;default:return((x+y)%2+x*y%3)%2===0}}
 function pen(g){var s=0,i,j,run,dark=0;
  for(i=0;i<size;i++){for(var dir=0;dir<2;dir++){run=1;for(j=1;j<size;j++){var a=dir?g[j][i]:g[i][j],b=dir?g[j-1][i]:g[i][j-1];if(a===b){run++;if(run===5)s+=3;else if(run>5)s++}else run=1}}}
  for(i=0;i<size-1;i++)for(j=0;j<size-1;j++){var c=g[i][j];if(c===g[i][j+1]&&c===g[i+1][j]&&c===g[i+1][j+1])s+=3}
  for(i=0;i<size;i++)for(j=0;j<size;j++)if(g[i][j])dark++;
  s+=Math.floor(Math.abs(dark*20-size*size*10)/(size*size))*10;return s}
 var best=-1,bp=1e9,final=null;
 for(var mk=0;mk<8;mk++){var g=m.map(function(r){return r.slice()});for(y=0;y<size;y++)for(x=0;x<size;x++)if(!fn[y][x]&&cond(mk,x,y))g[y][x]=!g[y][x];
  var pp=pen(g);if(pp<bp){bp=pp;best=mk;final=g}}
 m=final;drawFormat(best);/* フォーマット情報を最終マスクで書き直す */
  return{size:size,ver:ver,mask:best,modules:m,fn:fn}}
function make(text){
 var q=encode(text);return q}
function svg(text,px,margin){
 var q=make(text),mg=margin==null?4:margin,n=q.size+mg*2,d='',y,x;
 for(y=0;y<q.size;y++)for(x=0;x<q.size;x++)if(q.modules[y][x])d+='M'+(x+mg)+','+(y+mg)+'h1v1h-1z';
 return'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+n+' '+n+'" width="'+(px||240)+'" height="'+(px||240)+'" shape-rendering="crispEdges" role="img" aria-label="QR"><rect width="'+n+'" height="'+n+'" fill="#fff"/><path d="'+d+'" fill="#000"/></svg>'}

/* Code128(PINの数字用)。偶数桁の数字はコードC、それ以外はコードB */
var C128='212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232'.split(' ');
function code128svg(text,w,h){
 var vals,i;text=String(text);
 if(/^\d+$/.test(text)&&text.length%2===0){vals=[105];for(i=0;i<text.length;i+=2)vals.push(+text.slice(i,i+2))}
 else{vals=[104];for(i=0;i<text.length;i++)vals.push(text.charCodeAt(i)-32)}
 var sum=vals[0];for(i=1;i<vals.length;i++)sum+=vals[i]*i;vals.push(sum%103);
 var widths=[];vals.forEach(function(v){C128[v].split('').forEach(function(d){widths.push(+d)})});[2,3,3,1,1,1,2].forEach(function(d){widths.push(d)});
 var total=widths.reduce(function(a,b){return a+b},0),q=10,W=total+q*2,x=q,d='';
 widths.forEach(function(wd,k){if(k%2===0)d+='M'+x+',0h'+wd+'v1h-'+wd+'z';x+=wd});
 return'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+W+' 1" preserveAspectRatio="none" width="'+(w||260)+'" height="'+(h||70)+'" shape-rendering="crispEdges" role="img" aria-label="barcode"><rect width="'+W+'" height="1" fill="#fff"/><path d="'+d+'" fill="#000"/></svg>'}
root.QR={make:make,svg:svg,code128svg:code128svg};
})(typeof window!=='undefined'?window:globalThis);
