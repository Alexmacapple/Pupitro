// Le moteur web oublie en SVG le point d'une blanche à hampe barrée (minimStyle 2).
// Import réel dans un navigateur, fichiers MuseScore 2 et 3 : le point est là, l'original et le son ne changent pas.
const assert=require('node:assert/strict');
const browserType=require(process.env.PUPITRO_PLAYWRIGHT||'playwright')[process.env.PUPITRO_ENGINE||'chromium'];
const base=process.env.PUPITRO_TEST_URL||'http://127.0.0.1:8770/';
(async()=>{
  const {exercice}=await import('./exercice-reperes.js');
  const style='<durations>0</durations><stemsThrough>0</stemsThrough><stemsDown>1</stemsDown><minimStyle>N</minimStyle>';
  const browser=await browserType.launch();
  try{
    const page=await browser.newPage();await page.goto(base);
    const graver=(version,minimes,pointee)=>page.evaluate(async contenu=>{
      const {importScore}=await import('./import-score.js');
      const r=await importScore(new File([new Uint8Array(contenu)],'essai.mscz'),()=>{});
      const svg=(await Promise.all(r.pages.map(p=>p.text()))).join('');
      const source=new Uint8Array(await r.source.arrayBuffer());
      const hampes=svg.match(/<[^>]*class="Stem"[^>]*>/g)||[];
      // Le point est le seul tracé courbe d'une hampe ; une barre oblique est un polygone.
      return {points:hampes.filter(h=>/\sd="[^"]*C/.test(h)).length,barres:hampes.filter(h=>h.includes('evenodd')).length,midi:[...new Uint8Array(r.midi)].join(),
        intact:source.length===contenu.length&&source.every((octet,i)=>octet===contenu[i])};
    },[...exercice({version,style:style.replace('N',minimes),pointee})]);
    for(const version of ['2.06','3.02']){
      const courte=await graver(version,1,true),barree=await graver(version,2,true),sans=await graver(version,2,false);
      console.log(`${version} : points ${courte.points} en hampe courte, ${barree.points} en hampe barrée ; sans blanche pointée, ${sans.points} point et ${sans.barres} barres`);
      assert.equal(courte.points,1);
      assert.equal(barree.points,1,'point de la blanche perdu');
      assert.equal(sans.points,0);
      assert.ok(sans.barres>0,'les barres ont disparu d’une partition sans blanche pointée');
      assert.equal(barree.midi,courte.midi,'le son a changé');
      assert.ok(barree.intact,'le fichier d’origine a été modifié');
    }
    // Annuler pendant la préparation de la copie arrête l'import au lieu de le laisser finir.
    const annule=await page.evaluate(async contenu=>{
      const {importScore}=await import('./import-score.js'),arret=new AbortController();
      const essai=importScore(new File([new Uint8Array(contenu)],'essai.mscz'),()=>{},arret.signal,
        {resolveExisting:()=>{setTimeout(()=>arret.abort(),0);}});
      return essai.then(()=>'terminé',erreur=>erreur.name);
    },[...exercice({style:style.replace('N',2),pointee:true})]);
    console.log(`import annulé : ${annule}`);
    assert.equal(annule,'AbortError');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
