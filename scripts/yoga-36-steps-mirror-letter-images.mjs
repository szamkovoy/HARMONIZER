#!/usr/bin/env node
/** Mirror GetCourse inline images in yoga-36-steps.review.md to email-assets. */
import {createHash} from 'node:crypto';
import {existsSync} from 'node:fs';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=join(dirname(fileURLToPath(import.meta.url)),'..');
const mdPath=join(root,'content/courses/yoga-36-steps.review.md');
const assetsDir=join(root,'content/courses/assets/yoga-36-steps/letters');
const GC=/https:\/\/fs-th[^)\s]+\.getcourse\.ru[^)\s]+/g;
const IMG=/^!\[([^\]]*)\]\((https:\/\/[^)\s]+)\)$/;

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
 return 'jpg';
}
function hashFromUrl(url){
 const m=url.match(/\/thumbnail\/h\/([a-f0-9]+(?:\.[a-f0-9]+)?)/i);
 if(m)return m[1].replace(/\./g,'');
 return createHash('sha256').update(url).digest('hex').slice(0,16);
}

let md=await readFile(mdPath,'utf8');
const gcUrls=[...new Set([...md.matchAll(GC)].map(m=>m[0]))].filter(u=>u.includes('getcourse.ru'));
if(!gcUrls.length){console.log('No GetCourse image URLs — skip');process.exit(0);}
const env=await loadEnv();
await mkdir(assetsDir,{recursive:true});
const urlToPublic=new Map();
let letterIdx=0;
for(const line of md.replace(/\r\n?/g,'\n').split('\n')){
 if(/^## \d{2}\./.test(line))letterIdx=Number(line.slice(3,5));
 const m=line.match(IMG);
 if(!m||!m[2].includes('getcourse.ru'))continue;
 const gcUrl=m[2];
 let publicUrl=urlToPublic.get(gcUrl);
 if(!publicUrl){
  const h=hashFromUrl(gcUrl);
  const ext=extFromUrl(gcUrl);
  const tag=letterIdx?`lesson-${String(letterIdx).padStart(2,'0')}`:'inline';
  const local=join(assetsDir,`${tag}-${h}.${ext}`);
  let buf;
  if(existsSync(local))buf=await readFile(local);
  else{
   const res=await fetch(gcUrl);
   if(!res.ok)throw new Error(`fetch ${tag}: ${res.status} ${gcUrl.slice(0,80)}`);
   buf=Buffer.from(await res.arrayBuffer());
   await writeFile(local,buf);
  }
  const ctype=ext==='gif'?'image/gif':ext==='png'?'image/png':'image/jpeg';
  const key=`courses/yoga-36-steps/letter-${tag}-${h}.${ext}`;
  publicUrl=await upload(env,'email-assets',key,buf,ctype);
  urlToPublic.set(gcUrl,publicUrl);
  console.log(`${tag}: ${publicUrl}`);
 }
 md=md.replaceAll(gcUrl,publicUrl);
}
await writeFile(mdPath,md);
console.log(`Updated ${mdPath}, ${urlToPublic.size} unique images`);