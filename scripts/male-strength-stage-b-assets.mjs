#!/usr/bin/env node
/** One-shot: upload male-strength header + mirror letter images from GetCourse URLs in review MD. */
import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=join(dirname(fileURLToPath(import.meta.url)),'..');
const mdPath=join(root,'content/courses/male-strength.review.md');
const assetsDir=join(root,'content/courses/assets/male-strength');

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
 if(!res.ok){const t=await res.text();throw new Error(`Upload ${objectPath}: ${res.status} ${t.slice(0,300)}`);}
 return storagePublic(env.NEXT_PUBLIC_SUPABASE_URL,bucket,objectPath);
}
function extFromUrl(url){
 if(/\.gif\//i.test(url))return 'gif';
 if(/\.png\//i.test(url))return 'png';
 if(/\.jpg\//i.test(url))return 'jpg';
 return 'jpg';
}
function hashFromThumb(url){
 const m=url.match(/\/thumbnail\/h\/([a-f0-9]+)\./i);
 return m?.[1]??createHash('sha256').update(url).digest('hex').slice(0,12);
}

const env=await loadEnv();
const headerBuf=await readFile(join(assetsDir,'male-strength_email-header.png'));
const headerHash=createHash('sha256').update(headerBuf).digest('hex').slice(0,12);
const headerUrl=await upload(env,'email-assets',`courses/male-strength/male-strength_email-${headerHash}.png`,headerBuf,'image/png');

let md=await readFile(mdPath,'utf8');
md=md.replace(/^\*\*Шапка писем:\*\* .+$/m,`**Шапка писем:** ${headerUrl}`);

const sections=[...md.matchAll(/^## (\d{2})\. /gm)];
const imgRe=/!\[[^\]]*\]\((https:\/\/fs[^)]+)\)/g;
const seen=new Map();
let image;
while((image=imgRe.exec(md))){
 const at=image.index;
 const lesson=sections.filter(s=>s.index<at).at(-1)?.[1];
 if(!lesson)throw new Error(`Letter image is outside a lesson: ${image[1]}`);
 if(!seen.has(image[1]))seen.set(image[1],lesson);
}
const mirrored=[];
for(const [url,lesson] of seen){
 const ext=extFromUrl(url);
 const hash=hashFromThumb(url);
 const name=`letter-lesson-${lesson}-${hash}.${ext}`;
 const buf=Buffer.from(await (await fetch(url)).arrayBuffer());
 if(buf.length<100)throw new Error(`Empty image ${url}`);
 await writeFile(join(assetsDir,name),buf);
 const ctype=ext==='gif'?'image/gif':ext==='png'?'image/png':'image/jpeg';
 const publicUrl=await upload(env,'email-assets',`courses/male-strength/${name}`,buf,ctype);
 md=md.split(url).join(publicUrl);
 mirrored.push(name);
}

await writeFile(mdPath,md);
console.log(JSON.stringify({headerUrl,imagesMirrored:mirrored.length,mirrored,md:mdPath},null,2));