// Export du MSCZ d'origine : les octets téléchargés doivent être ceux qui ont été importés.
const {launchObservedContext,assertObservations,closeObservedContext}=require('./browser.cjs');
const runtime=require(process.env.PUPITRO_PLAYWRIGHT||'playwright');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const base=process.env.PUPITRO_TEST_URL||'http://127.0.0.1:8770/';
const output=fs.mkdtempSync(path.join(os.tmpdir(),'pupitro-export-'));
const observations={errors:[],posts:[],outside:[],consoleCounts:new Map()};
const sha256=buffer=>createHash('sha256').update(buffer).digest('hex');
(async()=>{
  const {exercice}=await import('./exercice-reperes.js');
  const score=Buffer.from(exercice());
  const context=await launchObservedContext(runtime[process.env.PUPITRO_ENGINE||'chromium'],path.join(output,'profile'),
    {headless:true,viewport:{width:390,height:780},hasTouch:true,serviceWorkers:'block'},base,observations);
  try{
    const page=await context.newPage();
    await page.goto(base);
    await page.waitForFunction(()=>!document.getElementById('openFile').disabled);
    await page.locator('#scoreFile').setInputFiles({name:'exercice.mscz',mimeType:'application/octet-stream',buffer:score});
    await page.waitForFunction(()=>document.getElementById('status')?.textContent.includes('partition enregistrée'),null,{timeout:90000});
    const downloaded=page.waitForEvent('download',{timeout:30000});
    await page.locator('#exportSource').click();
    const download=await downloaded;
    const file=path.join(output,'export.mscz');
    await download.saveAs(file);
    const exported=fs.readFileSync(file);
    assert.equal(exported.length,score.length,'taille différente entre l’original et l’export');
    assert.equal(sha256(exported),sha256(score),'le MSCZ exporté diffère de l’original importé');
    // Contrôle négatif : une autre partition ne doit pas avoir la même empreinte.
    assert.notEqual(sha256(Buffer.from(exercice({version:'2.06'}))),sha256(score));
    assertObservations(observations);
    console.log(JSON.stringify({result:'PASS',engine:process.env.PUPITRO_ENGINE||'chromium',bytes:score.length,sha256:sha256(score),output}));
  }finally{await closeObservedContext(context,path.join(output,'profile'));}
})().catch(error=>{console.error(error);process.exitCode=1;});
