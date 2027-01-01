// Choisir une note d'un accord et copier son repère, au clavier puis au toucher.
const {cutNetwork,launchObservedContext,assertObservations,closeObservedContext}=require('./browser.cjs');
const runtime=require(process.env.PUPITRO_PLAYWRIGHT||'playwright');
const {expect}=require((process.env.PUPITRO_PLAYWRIGHT||'playwright')+'/test');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const assert=require('node:assert/strict');
const base=process.env.PUPITRO_TEST_URL||'http://127.0.0.1:8770/';
const output=fs.mkdtempSync(path.join(os.tmpdir(),'pupitro-note-mark-'));
const observations={errors:[],posts:[],outside:[],consoleCounts:new Map()};
(async()=>{
  const {exercice}=await import('./exercice-reperes.js');
  const {derouler,ecrire,lireNotes,retrouver}=await import('../reader/note-marks.js');
  const {createHash}=require('node:crypto');
  // PUPITRO_OFFLINE=1 : le service worker est actif, puis le réseau est coupé avant le parcours.
  const offline=process.env.PUPITRO_OFFLINE==='1';
  const context=await launchObservedContext(runtime[process.env.PUPITRO_ENGINE||'chromium'],path.join(output,'profile'),
    {headless:true,viewport:{width:390,height:780},hasTouch:true,serviceWorkers:offline?'allow':'block'},base,observations);
  try{
    const page=await context.newPage();
    // Presse-papiers observé : aucun accès à celui de la personne qui lance le test.
    await page.addInitScript(()=>{window.copied=[];window.refuseCopy=false;
      Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{if(window.refuseCopy)throw new Error('refus');window.copied.push(text);}}});
      // Compteur d'écritures IndexedDB, pour prouver que la copie ne modifie pas la bibliothèque.
      window.idbWrites=0;window.idbLog=[];
      for(const name of ['put','add','delete','clear']){const original=IDBObjectStore.prototype[name];
        IDBObjectStore.prototype[name]=function(...args){window.idbWrites++;window.idbLog.push(`${this.name}.${name}`);return original.apply(this,args);};}});
    await page.goto(base);await page.waitForFunction(()=>!document.getElementById('openFile').disabled);
    if(offline){
      await expect(page.locator('#offlineStatus')).toContainText('Application prête hors ligne',{timeout:90000});
      await cutNetwork(context,page,observations);await page.reload();
      await page.waitForFunction(()=>!document.getElementById('openFile').disabled);
    }
    const open=page.locator('#noteMarkButton'),dialog=page.locator('#noteMark'),result=page.locator('#noteMarkStatus');
    const legend=page.locator('#noteMarkPlace'),choices=page.locator('#noteMarkChoices input'),copied=()=>page.evaluate(()=>window.copied);
    await expect(open).toBeHidden();
    const add=async(name,buffer)=>{
      await page.locator('#scoreFile').setInputFiles({name,mimeType:'application/octet-stream',buffer:Buffer.from(buffer)});
      await expect(page.locator('#status')).toContainText('partition enregistrée',{timeout:90000});
    };
    const seek=tick=>page.locator('#seek').evaluate((el,value)=>{el.value=String(value);el.dispatchEvent(new Event('change',{bubbles:true}));},tick);

    const score=exercice();await add('exercice.mscz',score);
    // Contrôle négatif : l'import écrit bien dans la bibliothèque, donc le compteur voit les écritures.
    assert.ok(await page.evaluate(()=>window.idbWrites)>0,'le compteur d’écritures IndexedDB ne voit pas l’import');
    const {notes}=derouler(lireNotes(score),[0,1,0,1,2].map((id,i)=>({id,tick:i*1920})),createHash('sha256').update(score).digest('hex'));
    const target=notes.find(n=>n.mesure===2&&n.passage===2&&n.tick===960&&n.corde===4);

    // Clavier seul, depuis la position de lecture, au second passage.
    await seek(3*1920+960+100);await open.focus();await page.keyboard.press('Enter');
    await expect(dialog).toBeVisible();
    await expect(legend).toHaveText('Mesure 2, passage 2, noire 3');
    await expect(choices).toHaveCount(5);
    // VoiceOver sous Safari ne dit rien si l'ouverture vise un bouton radio : le titre reçoit le focus.
    await expect(page.locator('#noteMarkTitle')).toBeFocused();
    await choices.first().focus();
    await expect(page.getByRole('radio',{name:'sol, corde de mi, case 3',exact:false})).toHaveCount(1);
    for(let i=0;i<4&&!await page.getByRole('radio',{name:/^sol, corde de sol, à vide/}).isChecked();i++)await page.keyboard.press('ArrowDown');
    await expect(page.locator('#noteMarkText')).toHaveValue(ecrire(target));
    // Fenêtre mesurée : seule l'action de copie, sans navigation ni réglage entre les deux compteurs.
    const writesBeforeCopy=await page.evaluate(()=>window.idbWrites);
    await page.locator('#copyNoteMark').focus();await page.keyboard.press('Enter');
    await expect(result).toContainText('Repère copié');
    assert.equal(await page.evaluate(()=>window.idbWrites),writesBeforeCopy,'une écriture IndexedDB survient pendant la copie : '+JSON.stringify(await page.evaluate(()=>window.idbLog)));
    assert.deepEqual(await copied(),[ecrire(target)]);
    assert.equal(retrouver(notes,(await copied())[0]),target);
    await page.screenshot({path:path.join(output,'note-mark.png')});

    // Accord suivant puis précédent : le focus reste sur le bouton, le lieu est annoncé.
    await page.locator('#nextNotes').focus();await page.keyboard.press('Space');
    await expect(legend).toHaveText('Mesure 3, passage 1, noire 1');await expect(result).toContainText('Mesure 3');
    await expect(page.locator('#nextNotes')).toBeFocused();
    await page.keyboard.press('Space');await expect(result).toContainText('Dernier accord');
    await page.locator('#previousNotes').click();await expect(legend).toHaveText('Mesure 2, passage 2, noire 3');
    await page.locator('#previousNotes').click();await expect(choices).toHaveCount(1);
    await expect(page.getByRole('radio',{name:/tenue, pas de nouvelle attaque/})).toBeChecked();

    // Toucher, puis refus du presse-papiers : le texte reste sélectionné, rien n'est annoncé copié.
    await page.locator('#nextNotes').tap();
    await page.locator('#noteMarkChoices label').filter({hasText:/^\s*sol, corde de mi, case 3/}).tap();
    await page.evaluate(()=>{window.refuseCopy=true;});await page.locator('#copyNoteMark').tap();
    await expect(result).toContainText('refusé');await expect(result).not.toContainText('Repère copié');
    assert.equal(await page.locator('#noteMarkText').evaluate(el=>el.value.slice(el.selectionStart,el.selectionEnd)),ecrire(notes.find(n=>n.depart===target.depart&&n.corde===2)));
    assert.equal((await copied()).length,1);await page.evaluate(()=>{window.refuseCopy=false;});

    // Échap ferme, rend le focus et ne déplace pas la lecture.
    await page.keyboard.press('Escape');await expect(dialog).toBeHidden();await expect(open).toBeFocused();
    assert.equal(Number(await page.locator('#seek').inputValue()),3*1920+960+100);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    // La copie et le choix des notes n'écrivent rien dans la bibliothèque.

    // Réécoute au second passage : ce sont les notes de l'accord désigné qui repartent.
    await page.evaluate(()=>{window.heard=[];const proto=JSSynth.Synthesizer.prototype,hook=proto.hookPlayerMIDIEvents;
      proto.hookPlayerMIDIEvents=function(callback){return hook.call(this,(synth,type,event,data)=>{
        const key=type===144&&event.getVelocity()>0&&event.getChannel()===0?event.getKey():null,skipped=callback(synth,type,event,data);
        if(key!==null&&!skipped)window.heard.push(key);return skipped;});};});
    const chord=notes.filter(n=>n.depart===target.depart&&n.etat==='attaque').map(n=>n.hauteur).sort();
    await seek(target.depart);
    // Ouvrir pendant la lecture la met en pause.
    await page.locator('#play').click();await expect(page.locator('#play')).toHaveText('Pause',{timeout:30000});
    await page.waitForFunction(n=>window.heard.length>=n,chord.length,{timeout:30000});
    assert.deepEqual((await page.evaluate(()=>window.heard)).slice(0,chord.length).sort(),chord,'la réécoute ne reprend pas l’accord désigné');
    await open.click();await expect(dialog).toBeVisible();await expect(page.locator('#play')).toHaveText('Écouter');
    await page.locator('#closeNoteMark').click();

    // Autre partition, sans cordes : l'unisson indiscernable n'est jamais copié.
    const bare=exercice({cordes:false});await add('sans-cordes.mscz',bare);
    await seek(960);await seek(1920+960);await open.click();
    await expect(legend).toHaveText('Mesure 2, passage 1, noire 3');
    await page.getByRole('radio',{name:/^sol, .*ambigu/}).first().check();
    await page.locator('#copyNoteMark').click();await expect(result).toContainText('Rien n’est copié');
    assert.equal((await copied()).length,1);
    await page.getByRole('radio',{name:/^la, /}).check();await page.locator('#copyNoteMark').click();
    await expect(result).toContainText('Repère copié');
    assert.match((await copied())[1],new RegExp(`partition=${createHash('sha256').update(bare).digest('hex')} .*corde=inconnu`));
    await page.locator('#closeNoteMark').click();
    assertObservations(observations);
    console.log(`Repère d'une note : clavier, toucher, refus et ambiguïté vérifiés. ${output}`);
  }finally{await closeObservedContext(context,path.join(output,'profile'));}
})().catch(error=>{console.error(error);process.exitCode=1;});
