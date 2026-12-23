// وجوه عجلة البرامج: node tools/series/wheel_faces.mjs   يكتب series/assets/tex/wheel/{n}-{a|b}.png (a وجه الدوران، b الوجه المفتوح)
import {createRequire} from 'node:module';import path from 'node:path';import fs from 'node:fs';import {execSync} from 'node:child_process'
const require=createRequire(import.meta.url);let pw;try{pw=require('playwright')}catch{pw=require(path.join(execSync('npm root -g').toString().trim(),'playwright'))}
const ROOT=path.resolve(import.meta.dirname,'../..'),O=ROOT+'/series/assets/tex/wheel';fs.mkdirSync(O,{recursive:true})
const F=w=>['arabic','latin'].map((s,i)=>`@font-face{font-family:R;font-weight:${w};src:url(data:font/woff2;base64,${fs.readFileSync(`${ROOT}/series/brand/fonts/readex-pro-${s}-${w}-normal.woff2`,'base64')});unicode-range:${i?'U+0000-02FF':'U+0600-06FF,U+FB50-FEFF'}}`).join('')
const rh=(x,y,r,f,s='')=>`<path d="M${x} ${y-r}L${x+r} ${y}L${x} ${y+r}L${x-r} ${y}Z" fill="${f}" ${s}/>`
// كل الرموز من شكلين فقط: الصفر (معيّن) والواحد (خط)
const I={
 // الشعار الأصلي كما هو في brand/logo/mark.svg: النقطة على خط الأرض وبينها وبين الواحد مسافة
 mark:(a,c)=>`<g transform="translate(-21 -40) scale(2.9)"><path d="M28 54L42 68L28 82L14 68Z" fill="${a}"/><path d="M55 32L72 15L72 65L55 82Z" fill="${c}"/></g>`,
 found:(a,c)=>rh(52,142,46,c)+rh(148,142,46,c)+rh(100,58,46,a),
 client:(a,c)=>rh(48,76,46,c)+rh(152,76,46,a)+`<path d="M22 146H192L178 172H8Z" fill="${c}"/>`,
 phd:(a,c)=>`<path d="M100 28L194 74L100 120L6 74Z" fill="${c}"/><path d="M48 112V150Q100 184 152 150V112L100 138Z" fill="${c}"/><path d="M172 88L186 80V150L172 158Z" fill="${a}"/>`,
 lesson:(a,c)=>`<path d="M80 34L120 6V108L80 134Z" fill="${c}"/>`+rh(100,168,27,a),
 bts:(a,c)=>rh(100,100,84,'none',`stroke="${c}" stroke-width="20"`)+rh(100,100,36,a)}
const P=[['mark','صفر واحد'],['found','التأسيس'],['client','العملاء'],['phd','الدكتوراه'],['lesson','الدروس'],['bts','الكواليس']]
const b=await pw.chromium.launch(),p=await b.newPage({viewport:{width:1000,height:680}})
for(const[i,[k,t]]of P.entries())for(const v of 'ab'){const op=v==='b',c=op?'#06242A':'#F3F0E6',a=op?'#06242A':'#FFB31A'
 await p.setContent(`<html dir=rtl><style>${F(700)}body{margin:0;width:1000px;height:680px;display:flex;flex-direction:column;align-items:center;justify-content:center;font:700 ${op?172:128}px/1.35 R;color:${c};white-space:nowrap}svg{height:${op?270:300}px}</style><svg viewBox="0 0 200 200">${I[k](a,c)}</svg><div style="margin-top:${op?0:14}px">${t}</div>`);await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(80);await p.screenshot({path:`${O}/${i}-${v}.png`,omitBackground:true})}
await b.close()
