// رندر حلقة: node tools/series/render.mjs series/episodes/_demo/episode.json out.mp4 [--audio a.wav] [--stills 1,2.5 dir] [--fps 30] [--workers 3]
import {createRequire} from 'node:module';import http from 'node:http';import fs from 'node:fs';import path from 'node:path';import {spawnSync,execSync} from 'node:child_process'
const require=createRequire(import.meta.url);let pw;try{pw=require('playwright')}catch{pw=require(path.join(execSync('npm root -g').toString().trim(),'playwright'))}
const ROOT=path.resolve(import.meta.dirname,'../..'),A=process.argv.slice(2),opt=(k,d)=>{const i=A.indexOf('--'+k);return i<0?d:A[i+1]},ep=path.resolve(A[0]),out=A[1]
const X={html:'text/html',json:'application/json',png:'image/png',webp:'image/webp',jpg:'image/jpeg',woff2:'font/woff2',svg:'image/svg+xml'}
const dirs=[ROOT,opt('assets',null)].filter(Boolean).map(d=>path.resolve(d))
const srv=http.createServer((q,r)=>{const u=decodeURIComponent(q.url.split('?')[0]);if(u==='/__ep')return r.writeHead(200,{'content-type':'application/json'}).end(fs.readFileSync(ep));const f=dirs.map(d=>path.join(d,u)).find((f,i)=>f.startsWith(dirs[i]+path.sep)&&fs.existsSync(f));if(!f)return r.writeHead(404).end();r.writeHead(200,{'content-type':X[f.split('.').pop()]??'application/octet-stream'});fs.createReadStream(f).pipe(r)}).listen(0,'127.0.0.1')
await new Promise(r=>srv.on('listening',r));const base=`http://127.0.0.1:${srv.address().port}`
const b=await pw.chromium.launch(),fps=+opt('fps',30)
const page=async()=>{const p=await b.newPage({viewport:{width:1080,height:1920}});p.on('pageerror',e=>{console.error(e);process.exit(1)});await p.goto(base+'/tools/series/player.html');return[p,await p.evaluate(()=>init('/__ep'))]}
{const[p]=await page(),bad=await p.evaluate(()=>check());await p.close();if(bad.length){console.error('خارج الحواف الآمنة (أزرار الإعجاب والتعليق والكابشن):\n'+bad.join('\n'));if(!A.includes('--stills'))process.exit(1)}else console.log('safe zones ok')}
if(A.includes('--stills')){const[p]=await page(),d=A[A.indexOf('--stills')+2];fs.mkdirSync(d,{recursive:true});for(const t of opt('stills').split(',')){await p.evaluate(t=>seek(t),+t);await p.screenshot({path:`${d}/${t.padStart(5,'0')}.jpg`,type:'jpeg',quality:90})}}
else{const d=fs.mkdtempSync(path.join(path.dirname(path.resolve(out)),'.frames-')),W=+opt('workers',3);const ps=await Promise.all(Array.from({length:W},page)),N=Math.round(ps[0][1]*fps);let n=0
 await Promise.all(ps.map(async([p])=>{while(n<N){const i=n++;await p.evaluate(t=>seek(t),i/fps);await p.screenshot({path:`${d}/${String(i).padStart(6,'0')}.jpg`,type:'jpeg',quality:93})}}))
 const au=opt('audio',null),r=spawnSync('ffmpeg',['-v','error','-y','-framerate',fps,'-i',`${d}/%06d.jpg`,...(au?['-i',au,'-c:a','aac','-b:a','192k','-shortest']:[]),'-vf','scale=out_color_matrix=bt709:out_range=tv,format=yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-c:v','libx264','-preset','medium','-crf',opt('crf','19'),'-movflags','+faststart',out],{stdio:'inherit'});fs.rmSync(d,{recursive:true});if(r.status)process.exit(1);console.log(out,N,'frames')}
await b.close();srv.close()
