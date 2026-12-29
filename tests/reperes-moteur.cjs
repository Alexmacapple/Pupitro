// Issue nº 2 : les repères face au moteur réel du lecteur, dans un navigateur.
// Usage : node tests/reperes-moteur.cjs [partition.mscz ...]. Lecture seule.
const {createHash}=require('node:crypto'),fs=require('node:fs'),assert=require('node:assert/strict');
const browserType=require(process.env.PUPITRO_PLAYWRIGHT||'playwright')[process.env.PUPITRO_ENGINE||'chromium'];
const base=process.env.PUPITRO_TEST_URL||'http://127.0.0.1:8770/';

// Départs entendus et leur fin, lus dans le MIDI du moteur sans passer par playback.js.
function departs(midi){
  const vus=new Map(),ouverts=new Map();let at=14;
  while(at<midi.length){
    const fin=at+8+midi.readUInt32BE(at+4);let i=at+8,tick=0,status=0;
    const vlq=()=>{let v=0,b;do{b=midi[i++];v=v*128+(b&127);}while(b&128);return v;};
    while(i<fin){
      tick+=vlq();
      if(midi[i]&128)status=midi[i++];
      if(status===255){i++;const n=vlq();i+=n;}
      else if(status===240||status===247){const n=vlq();i+=n;}
      else{const kind=status&240,note=midi[i],canal=status&15,voie=`${canal}:${note}`;
        if(canal!==departs.clic&&kind===144&&midi[i+1]){vus.set(`${tick}:${note}`,tick);ouverts.set(voie,`${tick}:${note}`);}
        else if((kind===128||kind===144)&&ouverts.has(voie)){vus.set(ouverts.get(voie),tick);ouverts.delete(voie);}
        i+=kind===192||kind===208?1:2;}
    }
    at=fin;
  }
  return vus;
}
(async()=>{
  const {exercice}=await import('./exercice-reperes.js');
  const {annoncer,derouler,ecrire,lireNotes,retrouver}=await import('../reader/note-marks.js');
  const lots=[['exercice 3.02',exercice()],['exercice 2.06',exercice({version:'2.06'})],
    ...process.argv.slice(2).map((f,i)=>[`partition ${i+1}`,fs.readFileSync(f)])];
  const browser=await browserType.launch();
  try{
    const page=await browser.newPage();await page.goto(base);
    for(const [nom,octets]of lots){
      const lu=await page.evaluate(async contenu=>{
        const {importScore}=await import('./import-score.js');
        const r=await importScore(new File([new Uint8Array(contenu)],'essai.mscz'),()=>{});
        return {id:r.id,mesures:r.manifest.measureEvents,compte:r.manifest.measureCount,clic:r.manifest.clickChannel,midi:[...new Uint8Array(r.midi)]};
      },[...octets]);
      assert.equal(lu.id,createHash('sha256').update(octets).digest('hex'));
      const {ecrites,bilan}=lireNotes(octets);
      assert.equal(lu.compte,bilan.mesures);
      const {notes}=derouler({ecrites,bilan},lu.mesures,lu.id);
      departs.clic=lu.clic;
      const son=departs(Buffer.from(lu.midi)),attendu=new Set(notes.filter(n=>n.etat==='attaque').map(n=>`${n.depart}:${n.hauteur}`));
      // Les mesures sont datées à la milliseconde : accepter le même écart que instantA.
      const pres=(x,ou)=>{const [t,h]=x.split(':');for(let d=-5;d<=5;d++)if(ou.has(`${+t+d}:${h}`))return true;return false;};
      const manquent=[...attendu].filter(x=>!pres(x,son)),trop=[...son.keys()].filter(x=>!pres(x,attendu));
      const sures=notes.filter(n=>!n.ambigu);
      for(const n of sures)assert.equal(retrouver(notes,ecrire(n)),n);
      if(nom.startsWith('exercice')){
        assert.deepEqual(lu.mesures.map(e=>[e.id,e.tick]),[0,1,0,1,2].map((id,i)=>[id,i*1920]));
        const n=notes.find(x=>x.mesure===2&&x.passage===2&&x.tick===960&&x.corde===4);
        console.log(ecrire(n));console.log(annoncer(n));
        // La blanche de la mesure 1 tient jusqu'au milieu de la mesure 2, aux deux passages.
        for(const depart of [960,4800])assert.ok(son.get(`${depart}:71`)>depart+1440,`${nom} : tenue coupée à la barre`);
      }
      console.log(`${nom} · ${lu.mesures.length} mesures jouées · ${notes.length} notes, ${notes.length-sures.length} ambiguës · départs ${attendu.size}, absents du son ${manquent.length}, en trop ${trop.length} · ornements ${bilan.ornements}, masquées ${bilan.masquees}`);
      assert.deepEqual([manquent.slice(0,5),trop.slice(0,5)],[[],[]]);
    }
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
