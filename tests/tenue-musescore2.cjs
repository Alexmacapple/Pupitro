// MuseScore 2 cache le chiffre d'une note tenue mais dessine son arc ; le moteur web supprimait les deux.
// Import réel dans un navigateur : l'arc est là, le chiffre reste caché, le son ne change pas.
const assert=require('node:assert/strict');
const browserType=require(process.env.PUPITRO_PLAYWRIGHT||'playwright')[process.env.PUPITRO_ENGINE||'chromium'];
const base=process.env.PUPITRO_TEST_URL||'http://127.0.0.1:8770/';
(async()=>{
  const {exercice}=await import('./exercice-reperes.js');
  const browser=await browserType.launch();
  try{
    const page=await browser.newPage();await page.goto(base);
    const graver=options=>page.evaluate(async contenu=>{
      const {importScore}=await import('./import-score.js');
      const r=await importScore(new File([new Uint8Array(contenu)],'essai.mscz'),()=>{});
      const svg=(await Promise.all(r.pages.map(p=>p.text()))).join('');
      const compte=nom=>svg.split(`class="${nom}"`).length-1;
      return {arcs:compte('TieSegment'),notes:compte('Note'),hampes:compte('Stem'),midi:[...new Uint8Array(r.midi)].join()};
    },[...exercice({version:'2.06',...options})]);
    const montre=await graver({}),cache=await graver({style:'<showBackTied>0</showBackTied>'});
    for(const [nom,r] of Object.entries({montre,cache}))console.log(`${nom} : ${r.arcs} arc, ${r.notes} tracés de chiffres, ${r.hampes} hampes`);
    assert.equal(montre.arcs,1);
    assert.equal(cache.arcs,1,'arc de tenue perdu');
    assert.ok(cache.notes<montre.notes,'le chiffre caché par MuseScore 2 réapparaît');
    assert.equal(cache.hampes,montre.hampes);
    assert.equal(cache.midi,montre.midi,'le son a changé');
    // Tenue coupée par un changement de ligne : deux morceaux d'arc, chiffre caché, comme MuseScore 2.3.2.
    const coupe=await graver({style:'<showBackTied>0</showBackTied>',coupe:true});
    console.log(`coupe : ${coupe.arcs} morceaux d'arc, ${coupe.notes} tracés de chiffres`);
    assert.equal(coupe.arcs,2);
    assert.equal(coupe.notes,cache.notes,'le chiffre réapparaît au début de la ligne');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
