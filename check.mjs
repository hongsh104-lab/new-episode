// 애니박스 새 화 확인 + 휴대폰 알림. 비밀 열쇠는 GitHub Secret(PUSH_KEY)에만 있다.
import fs from 'node:fs';import {webcrypto as W} from 'node:crypto';
const CH='UCBTSkFNWmoOkBeZwANcbiIA',FEEDS=[`playlist_id=UULF${CH.slice(2)}`,`channel_id=${CH}`];
const J=f=>JSON.parse(fs.readFileSync(f,'utf8')),put=(f,o)=>fs.writeFileSync(f,JSON.stringify(o,null,0).replace(/","/g,'",\n"')+'\n');
const un=s=>new Uint8Array(Buffer.from(s,'base64url')),b64=u=>Buffer.from(u).toString('base64url');
export const parse=x=>[...x.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([,e])=>{const g=r=>e.match(r)?.[1]??'',t=g(/<title>([\s\S]*?)<\/title>/),m=t.match(/전편공개[^\d]*먼작귀[^\d]*(\d+)화/);return m&&{ep:+m[1],id:g(/<yt:videoId>([\w-]{11})</),at:g(/<published>(.*?)</)}}).filter(v=>v&&v.id);
export async function open(code,pub,d){
  const r=un(code),E={name:'ECDH',namedCurve:'P-256'},P=un(pub),jwk={kty:'EC',crv:'P-256',x:b64(P.slice(1,33)),y:b64(P.slice(33,65)),d};
  const k=await W.subtle.importKey('jwk',jwk,E,false,['deriveBits']),e=await W.subtle.importKey('raw',r.slice(0,65),E,false,[]);
  const h=await W.subtle.importKey('raw',await W.subtle.deriveBits({name:'ECDH',public:e},k,256),'HKDF',false,['deriveKey']);
  const a=await W.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:new Uint8Array(),info:new TextEncoder().encode('newep')},h,{name:'AES-GCM',length:256},false,['decrypt']);
  const o=JSON.parse(new TextDecoder().decode(await W.subtle.decrypt({name:'AES-GCM',iv:r.slice(65,77)},a,r.slice(77))));
  const host=new URL(o.endpoint).host;if(!/(^|\.)(googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)$/.test(host))throw Error('알 수 없는 알림 주소');
  return o;
}
async function main(){
  const [vd,ed]=(process.env.PUSH_KEY||'').trim().split('.'),C=J('config.json'),wp=(await import('web-push')).default;
  const ready=!!(vd&&ed&&C.vapid);if(ready)wp.setVapidDetails('https://github.com/'+process.env.GITHUB_REPOSITORY,C.vapid,vd);
  const send=async(sub,m)=>{try{await wp.sendNotification(sub,JSON.stringify(m),{TTL:86400*3,urgency:'high'});return 'ok'}catch(e){console.log('보내기 실패',e.statusCode);return [404,410].includes(e.statusCode)?'gone':'fail'}};
  let subs=J('subs.json');
  if(process.env.ISSUE_BODY){                      // 새 휴대폰 등록
    if(!ready)throw Error('PUSH_KEY 또는 config.json이 비어 있어요');
    const code=process.env.ISSUE_BODY.match(/[\w-]{200,}/)?.[0];if(!code)throw Error('등록 코드가 없어요');
    const o=await open(code,C.enc,ed),keep=[];for(const s of subs){try{if((await open(s,C.enc,ed)).endpoint!==o.endpoint)keep.push(s)}catch{}}
    const r=await send(o,{title:'알림이 켜졌어요',body:'새 화가 올라오면 알려 드릴게요.',tag:'hello'});if(r!=='ok')throw Error('시험 알림을 보내지 못했어요');
    put('subs.json',[...keep,code]);return;
  }
  let L=[],ok=0;
  for(const f of FEEDS)for(let i=0;i<3;i++){try{const r=await fetch('https://www.youtube.com/feeds/videos.xml?'+f);if(!r.ok)throw Error(r.status);L.push(...parse(await r.text()));ok++;break}catch(e){console.log('다시 시도',e.message);await new Promise(r=>setTimeout(r,4000))}}
  if(!ok){console.log('::warning::유튜브 목록을 못 읽었어요');if(new Date().getUTCHours()===3)process.exit(1);return}
  const V=J('videos.json'),add=L.filter(v=>!V.ids[v.ep]),fresh=[...new Set(add.filter(v=>v.ep>V.latest).map(v=>v.ep))].sort((a,b)=>a-b),day=new Date().toISOString().slice(0,10);
  if(!add.length){if(Date.now()-Date.parse(V.touched)>30*864e5){V.touched=day;put('videos.json',V)}console.log('새 화 없음, 최신',V.latest);return}
  for(const v of add)V.ids[v.ep]??=v.id;
  if(fresh.length){
    const n=fresh.at(-1);V.latest=n;V.at=L.find(v=>v.ep===n).at;
    const m={title:`먼작귀 ${fresh.length>1?fresh[0]+'~'+n:n}화가 올라왔어요`,body:'눌러서 이어 보세요.',tag:'ep'+n};
    if(ready){const keep=[];for(const s of subs){let o;try{o=await open(s,C.enc,ed)}catch{continue}if(await send(o,m)!=='gone')keep.push(s)}if(keep.length!==subs.length)put('subs.json',keep)}
  }
  V.touched=day;put('videos.json',V);console.log('추가',add.map(v=>v.ep).join());
}
if(process.argv[1]?.endsWith('check.mjs'))await main();
