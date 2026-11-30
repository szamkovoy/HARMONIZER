#!/usr/bin/env node
/** One-shot: upload creative-power assets + mirror letter images from GetCourse URLs in review MD. */
import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=join(dirname(fileURLToPath(import.meta.url)),'..');
const mdPath=join(root,'content/courses/creative-power.review.md');
const assetsDir=join(root,'content/courses/assets/creative-power');

async function loadEnv(){
 const p=join(root,'_legacy_web/.env.local');
 if(!existsSync(p))throw new Error('Missing _legacy_web/.env.local');
 const env={};
 for(const line of (await readFile(p,'utf8')).split('\n')){
  const m=line.match(/^([A-Z0-9_]+)=['"]?([^'"\n]+)['"]?/);
  if(m)env[m[1]]=m[2];
 }
 if(!env.NEXT_PUBLIC_SUPABASE_URL||!env.SUPABASE_SERVICE_ROLE_KEY)throw new Error('Supabase env missing');
 return env;
}

const PUBLIC=url=>url.replace(/\/$/,'');
function storagePublic(base,bucket,path){return `${PUBLIC(base)}/storage/v1/object/public/${bucket}/${path}`;}

async function upload(env,bucket,objectPath,body,contentType){
 const url=`${PUBLIC(env.NEXT_PUBLIC_SUPABASE_URL)}/storage/v1/object/${bucket}/${objectPath}`;
 const res=await fetch(url,{method:'POST',headers:{Authorization:`Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,'Content-Type':contentType,'x-upsert':'true'},body});
 if(!res.ok){const t=await res.text();throw new Error(`Upload ${objectPath}: ${res.status} ${t.slice(0,200)}`);}
 return storagePublic(env.NEXT_PUBLIC_SUPABASE_URL,bucket,objectPath);
}

function extFromUrl(url){
 if(/\.gif\//i.test(url)||url.includes('.gif/s/'))return 'gif';
 if(/\.png\//i.test(url)||url.includes('.png/s/'))return 'png';
 if(/\.jpg\//i.test(url)||url.includes('.jpg/s/'))return 'jpg';
 return 'jpg';
}
function hashFromThumb(url){
 const m=url.match(/\/thumbnail\/h\/([a-f0-9]+)\./i)||url.match(/\/h\/([a-f0-9]+)\./i);
 return m?.[1]??createHash('sha256').update(url).digest('hex').slice(0,12);
}

const env=await loadEnv();
const base=env.NEXT_PUBLIC_SUPABASE_URL;

// Lesson downloads → story-media
const lessonFiles=[
 {local:'urok7_yoganidra_delivery.mp3',key:'courses/creative-power/urok7_yoganidra.mp3',type:'audio/mpeg'},
 {local:'urok35_tekstpesen.docx',key:'courses/creative-power/urok35_tekstpesen.docx',type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'},
 {local:'urok35_tekstpesen.jpg',key:'courses/creative-power/urok35_tekstpesen.jpg',type:'image/jpeg'},
];
const uploadedLessons={};
for(const f of lessonFiles){
 const buf=await readFile(join(assetsDir,f.local));
 uploadedLessons[f.local]=await upload(env,'story-media',f.key,buf,f.type);
}

// Email header → email-assets
const headerBuf=await readFile(join(assetsDir,'creative-power-email.png'));
const headerHash=createHash('sha256').update(headerBuf).digest('hex').slice(0,12);
const headerKey=`courses/creative-power/creative-power_email-${headerHash}.png`;
const headerUrl=await upload(env,'email-assets',headerKey,headerBuf,'image/png');

let md=await readFile(mdPath,'utf8');
md=md.replace(/^\*\*Шапка писем:\*\* .+$/m,`**Шапка писем:** ${headerUrl}`);
md=md.replace(
 /\*\*Аудио:\*\* \[скачать\]\(https:\/\/fs16\.getcourse\.ru[^)]+\)/,
 `**Аудио:** [скачать](${uploadedLessons['urok7_yoganidra_delivery.mp3']})`,
);
const lesson35Tail=`Ниже приложен текст песен в формате Word, а также в виде изображения. Вы можете [скачать файл Word](${uploadedLessons['urok35_tekstpesen.docx']}), или [открыть фотографию текста песен](${uploadedLessons['urok35_tekstpesen.jpg']}) на всё окно браузера, и читать во время пения.`;
md=md.replace(
 /Ниже приложен текст песен в формате Word, а также в виде изображения\. Вы можете скачать и распечатать файл Word, или кликните на ссылке "Фотография текста песен", чтобы открыть изображение на всё окно браузера, и читать во время пения\./,
 lesson35Tail,
);

// Lesson 38: 3-day gap
md=md.replace(
 /\| 38 \| Бонус-урок \| 1 день \| D37 \|/,
 '| 38 | Бонус-урок | 3 дня | D39 |',
);
md=md.replace(/D0–D37/, 'D0–D39');
md=md.replace(
 /(## 38\. Комплекс йоги в потоке вишудхи\n\n)\*\*Когда открывается:\*\* через 1 день/,
 '$1**Когда открывается:** через 3 дня',
);

// Mirror unique letter images (must NOT be course header hash fa625446… — see creative-power-fix-letter-images.mjs)
const HEADER_INLINE_HASH='fa625446bfd38e1ac0c62c3a082ae350';
const imgRe=/!\[[^\]]*\]\((https:\/\/fs[^)]+)\)/g;
const seen=new Map();
let m;
while((m=imgRe.exec(md)))seen.set(m[1],(seen.get(m[1])??0)+1);
const letterNums=[...md.matchAll(/^## (\d{2})\./gm)].map(x=>Number(x[1]));
let letterIdx=0;
for(const [url] of seen){
 if(url.includes(HEADER_INLINE_HASH)){console.warn('skip header-hash image in letter body',url);continue;}
 const ext=extFromUrl(url);
 const h=hashFromThumb(url);
 const key=`courses/creative-power/letter-${String(++letterIdx).padStart(2,'0')}-${h}.${ext}`;
 let publicUrl;
 try{
  const res=await fetch(url);
  if(!res.ok)throw new Error(String(res.status));
  const buf=Buffer.from(await res.arrayBuffer());
  const ctype=ext==='gif'?'image/gif':ext==='png'?'image/png':'image/jpeg';
  publicUrl=await upload(env,'email-assets',key,buf,ctype);
 }catch(e){
  console.warn('skip image',url,e.message);
  continue;
 }
 md=md.split(url).join(publicUrl);
}

await writeFile(mdPath,md);
console.log(JSON.stringify({
 headerUrl,
 lessonUrls:uploadedLessons,
 imagesMirrored:letterIdx,
 md:mdPath,
},null,2));