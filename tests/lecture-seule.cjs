// Lecture seule : ouvrir le repère, naviguer entre les accords, copier et lire ne doivent
// écrire ni dans le magasin des partitions, ni dans le catalogue. Les réglages (position
// de lecture) sont comptés à part et signalés, sans être déclarés conformes ni fautifs.
const {launchObservedContext,assertObservations,closeObservedContext}=require('./browser.cjs');
const runtime=require(process.env.PUPITRO_PLAYWRIGHT||'playwright');
const {expect}=require((process.env.PUPITRO_PLAYWRIGHT||'playwright')+'/test');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const assert=require('node:assert/strict');
const base=process.env.PUPITRO_TEST_URL||'http://127.0.0.1:8770/';
const output=fs.mkdtempSync(path.join(os.tmpdir(),'pupitro-lecture-seule-'));
const observations={errors:[],posts:[],outside:[],consoleCounts:new Map()};
const compter=journal=>{
  const total={};
  for(const entree of journal){total[entree]=(total[entree]||0)+1;}
  return total;
};
(async()=>{
  const {exercice}=await import('./exercice-reperes.js');
  const context=await launchObservedContext(runtime[process.env.PUPITRO_ENGINE||'chromium'],path.join(output,'profile'),
    {headless:true,viewport:{width:390,height:780},hasTouch:true,serviceWorkers:'block'},base,observations);
  try{
    const page=await context.newPage();
    // Journal des écritures IndexedDB, par magasin et par opération.
    await page.addInitScript(()=>{
      window.idbLog=[];
      for(const name of ['put','add','delete','clear']){const original=IDBObjectStore.prototype[name];
        IDBObjectStore.prototype[name]=function(...args){window.idbLog.push(`${this.name}.${name}`);return original.apply(this,args);};}
      window.copied=[];
      Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied.push(text);}}});
    });
    await page.goto(base);
    await page.waitForFunction(()=>!document.getElementById('openFile').disabled);
    const journal=()=>page.evaluate(()=>window.idbLog);
    const vider=()=>page.evaluate(()=>{window.idbLog=[];});
    const seek=tick=>page.locator('#seek').evaluate((el,value)=>{el.value=String(value);el.dispatchEvent(new Event('change',{bubbles:true}));},tick);
    await page.locator('#scoreFile').setInputFiles({name:'exercice.mscz',mimeType:'application/octet-stream',buffer:Buffer.from(exercice())});
    await expect(page.locator('#status')).toContainText('partition enregistrée',{timeout:90000});
    const importe=await journal();
    await vider();
    // Phase repère : ouvrir, suivant, précédent, copier, fermer.
    await seek(3*1920+960+100);
    await page.locator('#noteMarkButton').focus();await page.keyboard.press('Enter');
    await expect(page.locator('#noteMark')).toBeVisible();
    await page.locator('#nextNotes').click();
    await expect(page.locator('#noteMarkPlace')).toHaveText('Mesure 3, passage 1, noire 1');
    await page.locator('#previousNotes').click();
    await page.locator('#copyNoteMark').click();
    await expect(page.locator('#noteMarkStatus')).toContainText('Repère copié');
    await page.keyboard.press('Escape');
    const repere=await journal();
    await vider();
    // Phase lecture : lire puis arrêter, puis déplacer la tête de lecture.
    // La lecture peut finir seule avant l'arrêt : on n'attend que le fait qu'elle ait démarré.
    await page.locator('#play').click();
    await page.waitForTimeout(2000);
    if(await page.locator('#play').textContent()==='Pause')await page.locator('#play').click();
    await seek(960);
    const lecture=await journal();
    const comptes={importation:compter(importe),repere:compter(repere),lecture:compter(lecture)};
    // Le magasin des partitions et le catalogue ne doivent jamais être écrits par la lecture.
    for(const phase of ['repere','lecture']){
      const ecritures=Object.keys(comptes[phase]).filter(k=>/^(scores|catalog)\./.test(k));
      assert.deepEqual(ecritures,[],`${phase} : écriture dans la bibliothèque ${JSON.stringify(comptes[phase])}`);
    }
    // Contrôle positif : l'importation écrit bien dans la bibliothèque, donc le compteur voit.
    assert.ok(Object.keys(comptes.importation).some(k=>/^(scores|catalog)\./.test(k)),'le journal ne voit pas l’importation');
    assertObservations(observations);
    console.log(JSON.stringify({result:'PASS',engine:process.env.PUPITRO_ENGINE||'chromium',ecritures:comptes,output}));
  }finally{await closeObservedContext(context,path.join(output,'profile'));}
})().catch(error=>{console.error(error);process.exitCode=1;});
