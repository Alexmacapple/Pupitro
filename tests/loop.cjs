// Attaques réellement transmises au synthétiseur pendant une boucle, reprise comprise.
const {launchObservedContext,assertObservations,closeObservedContext}=require('./browser.cjs');
const runtime=require(process.env.PUPITRO_PLAYWRIGHT||'playwright');
const {expect}=require((process.env.PUPITRO_PLAYWRIGHT||'playwright')+'/test');
const {tinyScore}=require('./fixtures.cjs');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const assert=require('node:assert/strict');
const base=process.env.PUPITRO_TEST_URL||'http://127.0.0.1:8770/';
const output=fs.mkdtempSync(path.join(os.tmpdir(),'pupitro-loop-'));
const observations={errors:[],posts:[],outside:[],consoleCounts:new Map()};
(async()=>{
  const context=await launchObservedContext(runtime[process.env.PUPITRO_ENGINE||'chromium'],path.join(output,'profile'),
    {headless:true,serviceWorkers:'block'},base,observations);
  try{
    const page=await context.newPage();await page.goto(base);
    await page.waitForFunction(()=>!document.getElementById('openFile').disabled);
    // Une ronde par mesure, une hauteur par mesure ; mesures 1 et 2 répétées.
    const {zipSync,unzipSync}=await import('../reader/assets/fflate.js');
    const file=await tinyScore('Boucle');const files=unzipSync(file.buffer);
    let xml=new TextDecoder().decode(files['score.mscx']);
    xml=xml.replace(/<Measure>(.*?)<\/Measure>/s,(_,body)=>[[60,14],[62,16],[64,18],[65,13]].map(([pitch,tpc],i)=>
      `<Measure>${i===0?'<startRepeat/>':''}${i===1?'<endRepeat>2</endRepeat>':''}${
        body.replace('<pitch>60</pitch><tpc>14<',`<pitch>${pitch}</pitch><tpc>${tpc}<`)}</Measure>`).join(''));
    files['score.mscx']=new TextEncoder().encode(xml);file.buffer=Buffer.from(zipSync(files));
    await page.locator('#scoreFile').setInputFiles(file);
    await expect(page.locator('#status')).toContainText('partition enregistrée',{timeout:90000});
    await page.evaluate(()=>{
      window.heard=[];const proto=JSSynth.Synthesizer.prototype,hook=proto.hookPlayerMIDIEvents;
      proto.hookPlayerMIDIEvents=function(callback){
        return hook.call(this,(synth,type,event,data)=>{
          const pitch=type===144&&event.getVelocity()>0&&event.getChannel()===0?event.getKey():null;
          const skipped=callback(synth,type,event,data);
          if(pitch!==null&&!skipped)window.heard.push(pitch);
          return skipped;
        });
      };
    });
    const loop=async(start,end,count)=>{
      await page.locator('#loopStart').fill(String(start));await page.locator('#loopEnd').fill(String(end));
      await page.locator('#loop').check();await page.locator('#goMeasure').click();
      await page.evaluate(()=>{window.heard=[];});await page.locator('#play').click();
      await page.waitForFunction(count=>window.heard.length>=count,count,{timeout:30000});
      await page.locator('#play').click();
      return page.evaluate(()=>window.heard);
    };
    await page.locator('#precount').uncheck();
    assert.deepEqual((await loop(2,2,3)).slice(0,3),[62,62,62],'Une mesure répétée se joue seule');
    assert.deepEqual((await loop(3,3,3)).slice(0,3),[64,64,64],'La mesure suivante ne s’entend pas');
    assert.deepEqual((await loop(4,4,2)).slice(0,2),[65,65],'La dernière mesure boucle');
    // Hors boucle, chaque mesure garde son attaque et la reprise est jouée.
    await page.locator('#loop').uncheck();await page.locator('#stop').click();
    await page.evaluate(()=>{window.heard=[];});await page.locator('#play').click();
    await page.waitForFunction(()=>window.heard.length>=6,null,{timeout:30000});
    assert.deepEqual(await page.evaluate(()=>window.heard),[60,62,60,62,64,65]);
    assertObservations(observations);
    console.log(JSON.stringify({engine:process.env.PUPITRO_ENGINE||'chromium',output,result:'PASS'}));
  }finally{await closeObservedContext(context,path.join(output,'profile'));}
})().catch(error=>{console.error(error);process.exitCode=1;});
