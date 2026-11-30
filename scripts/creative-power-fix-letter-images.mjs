#!/usr/bin/env node
/**
 * Fix creative-power inline letter images: upload from GetCourse URLs and patch review MD.
 * Input: content/courses/_creative-power-mailing-inline-images.json — { "1": "https://fs.../h/HASH...", ... }
 */
import {createHash} from 'node:crypto';
import {existsSync} from 'node:fs';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=join(dirname(fileURLToPath(import.meta.url)),'..');
const mapPath=join(root,'content/courses/_creative-power-mailing-inline-images.json');
const mdPath=join(root,'content/courses/creative-power.review.md');
const assetsDir=join(root,'content/courses/assets/creative-power/letters');
const HEADER_HASH='fa625446bfd38e1ac0c62c3a082ae350';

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
 if(/\.gif(\/|"|'|$)/i.test(url))return 'gif';
 if(/\.png(\/|"|'|$)/i.test(url))return 'png';
 if(/\.jpe?g(\/|"|'|$)/i.test(url))return 'jpg';
 return 'jpg';
}
function hashFromUrl(url){
 const m=url.match(/\/thumbnail\/h\/([a-f0-9]+(?:\.[a-f0-9]+)?)/i);
 if(m)return m[1].replace(/\./g,'');
 return createHash('sha256').update(url).digest('hex').slice(0,16);
}

const lessonMap=JSON.parse(await readFile(mapPath,'utf8'));
const env=await loadEnv();
await mkdir(assetsDir,{recursive:true});

const urlToPublic=new Map();
let md=await readFile(mdPath,'utf8');

for(const [lesson,gcUrl] of Object.entries(lessonMap).sort((a,b)=>Number(a[0])-Number(b[0]))){
 if(!gcUrl){console.warn(`lesson ${lesson}: no inline image — skip`);continue;}
 if(gcUrl.includes(HEADER_HASH))throw new Error(`lesson ${lesson}: inline URL is course header`);
 const h=hashFromUrl(gcUrl);
 const ext=extFromUrl(gcUrl);
 let publicUrl=urlToPublic.get(gcUrl);
 if(!publicUrl){
  const local=join(assetsDir,`lesson-${lesson.padStart(2,'0')}-${h}.${ext}`);
  let buf;
  if(existsSync(local))buf=await readFile(local);
  else{
   const res=await fetch(gcUrl);
   if(!res.ok)throw new Error(`fetch lesson ${lesson}: ${res.status}`);
   buf=Buffer.from(await res.arrayBuffer());
   await writeFile(local,buf);
  }
  const ctype=ext==='gif'?'image/gif':ext==='png'?'image/png':'image/jpeg';
  const key=`courses/creative-power/letter-lesson-${lesson.padStart(2,'0')}-${h}.${ext}`;
  publicUrl=await upload(env,'email-assets',key,buf,ctype);
  urlToPublic.set(gcUrl,publicUrl);
 }
 const n=String(lesson).padStart(2,'0');
 const sectionRe=new RegExp(`(## ${n}\\.[^#]+?### Письмо\\n\\n[\\s\\S]*?)(!\\[фото письма\\]\\([^)]+\\))`);
 if(!sectionRe.test(md))throw new Error(`lesson ${lesson}: no ![фото письма] in MD`);
 md=md.replace(sectionRe,`$1![фото письма](${publicUrl})`);
 console.log(`lesson ${lesson}: ${publicUrl}`);
}

await writeFile(mdPath,md);
console.log('Updated',mdPath);