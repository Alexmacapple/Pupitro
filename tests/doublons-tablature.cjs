// Attaques réellement transmises au synthétiseur : portée seule (A), portée et tablature
// liées (B), deux voix distinctes à l'unisson sur deux cordes (C), témoin volontairement
// doublé (T). Hors ligne : import, lecture complète, boucle sur la mesure 3, réouverture.
const {launchObservedContext,assertObservations,closeObservedContext}=require('./browser.cjs');
const runtime=require(process.env.PUPITRO_PLAYWRIGHT||'playwright');
const {expect}=require((process.env.PUPITRO_PLAYWRIGHT||'playwright')+'/test');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const assert=require('node:assert/strict');
const base=process.env.PUPITRO_TEST_URL||'http://127.0.0.1:8770/';
const output=fs.mkdtempSync(path.join(os.tmpdir(),'pupitro-doublons-'));
const observations={errors:[],posts:[],outside:[],consoleCounts:new Map()};
const enc=value=>new TextEncoder().encode(value);

// Ukulélé : cordes sol, do, mi, la, dans l'ordre de StringData. Chaque note porte sa corde et sa case.
const OUVERTES=[67,60,64,69];
const TPC={60:14,62:16,64:18,65:13,67:15,69:17,72:14};
const note=(kind,hauteur,corde,lien='')=>`<Note>${lien}<pitch>${hauteur}</pitch><tpc>${TPC[hauteur]}</tpc>${
  kind==='tablature'?`<fret>${hauteur-OUVERTES[corde]}</fret><string>${corde}</string>`:''}</Note>`;
const accord=(duree,notes)=>`<Chord><durationType>${duree}</durationType>${notes}</Chord>`;
const silence=duree=>`<Rest><durationType>${duree}</durationType></Rest>`;
const DEPART='<Spanner type="Tie"><Tie/><next><location><measures>1</measures><fractions>-1/2</fractions></location></next></Spanner>';
const ARRIVEE='<Spanner type="Tie"><prev><location><measures>-1</measures><fractions>1/2</fractions></location></prev></Spanner>';
const TYPE={portee:'<StaffType group="pitched"><name>stdNormal</name></StaffType>',
  tablature:'<StaffType group="tablature"><name>tab4StrCommon</name><lines>4</lines></StaffType>'};
const METRIQUE='<TimeSig><sigN>4</sigN><sigD>4</sigD></TimeSig>';

// Mesures 1 et 2 reprises, ordre joué 1,2,1,2,3. Liaison de 64 entre les mesures 1 et 2.
function mesures(kind,voixDeux){
  const v1=METRIQUE+accord('quarter',note(kind,60,1))+accord('quarter',note(kind,62,1))+accord('half',note(kind,64,2,DEPART));
  const voix1=[v1];
  if(voixDeux)voix1.push(silence('half')+accord('half',note(kind,64,1)));
  return [
    `<Measure number="1"><startRepeat/>${voix1.map(v=>`<voice>${v}</voice>`).join('')}</Measure>`,
    `<Measure number="2"><endRepeat>2</endRepeat><voice>${accord('half',note(kind,64,2,ARRIVEE))+accord('quarter',note(kind,65,1))+accord('quarter',note(kind,67,0))}</voice></Measure>`,
    `<Measure number="3"><voice>${accord('half',note(kind,69,3))+accord('half',note(kind,72,0))}</voice></Measure>`,
  ];
}

function partition({staves,voixDeux=false,titre}){
  const part=staves.map((kind,i)=>`<Staff id="${i+1}">${TYPE[kind]}</Staff>`).join('');
  const corps=staves.map((kind,i)=>`<Staff id="${i+1}">${mesures(kind,voixDeux).join('')}</Staff>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?><museScore version="3.02"><programVersion>3.6.2</programVersion><Score><Division>480</Division><metaTag name="workTitle">${titre}</metaTag><Part>${part}<trackName>Ukulélé</trackName><Instrument><trackName>Ukulélé</trackName><StringData><frets>12</frets><string>67</string><string>60</string><string>64</string><string>69</string></StringData><Channel><program value="24"/></Channel></Instrument></Part>${corps}</Score></museScore>`;
}

async function mscz(xml){
  const {zipSync}=await import('../reader/assets/fflate.js');
  return Buffer.from(zipSync({
    "META-INF/container.xml": enc('<container><rootfiles><rootfile full-path="score_style.mss"/><rootfile full-path="score.mscx"/></rootfiles></container>'),
    "score.mscx": enc(xml),
  },{level:0}));
}

// Ordre joué 1,2,1,2,3 : 12 attaques pour A et B, 14 pour C (deux 64 à la mesure 1, deux voix).
const ATTENDU={
  A:[60,62,64,65,67,60,62,64,65,67,69,72],
  C:[60,62,64,64,65,67,60,62,64,64,65,67,69,72],
};
ATTENDU.B=ATTENDU.A;
const FICHIERS={
  A:{staves:['portee']},
  B:{staves:['portee','tablature']},
  C:{staves:['portee'],voixDeux:true},
  T:{staves:['portee','portee']},
};
const trier=liste=>[...liste].sort((a,b)=>a-b);
const egal=(observe,attendu)=>JSON.stringify(trier(observe))===JSON.stringify(trier(attendu));

(async()=>{
  // Contrôles purs, sans navigateur : un oubli d'attaque et un doublage doivent être vus.
  assert.ok(!egal(ATTENDU.A.slice(1),ATTENDU.A),'une attaque oubliée n’est pas détectée');
  assert.ok(!egal([...ATTENDU.A,...ATTENDU.A],ATTENDU.A),'un doublage n’est pas détecté');
  const fichiers={};
  for(const [cle,def] of Object.entries(FICHIERS))fichiers[cle]=await mscz(partition({...def,titre:`Doublons ${cle}`}));
  // Copies pour la mise à disposition, hors dépôt, sans le témoin doublé.
  if(process.env.PUPITRO_EXPORT_DIR){
    for(const cle of ['A','B','C'])fs.writeFileSync(path.join(process.env.PUPITRO_EXPORT_DIR,`fichier-${cle}.mscz`),fichiers[cle]);
  }
  const context=await launchObservedContext(runtime[process.env.PUPITRO_ENGINE||'chromium'],path.join(output,'profile'),
    {headless:true,viewport:{width:390,height:780},hasTouch:true,serviceWorkers:'allow'},base,observations);
  const resultats={};
  try{
    const page=await context.newPage();
    await page.goto(base);
    await page.waitForFunction(()=>!document.getElementById('openFile').disabled);
    await expect(page.locator('#offlineStatus')).toContainText('Application prête hors ligne',{timeout:90000});
    const importer=async(cle)=>{
      await page.locator('#scoreFile').setInputFiles({name:`${cle}.mscz`,mimeType:'application/octet-stream',buffer:fichiers[cle]});
      await expect(page.locator('#status')).toContainText('partition enregistrée',{timeout:90000});
    };
    // Compteur des attaques transmises au synthétiseur, réinstallé après chaque rechargement.
    const instrumenter=()=>page.evaluate(()=>{
      window.heard=[];
      const proto=JSSynth.Synthesizer.prototype,hook=proto.hookPlayerMIDIEvents;
      proto.hookPlayerMIDIEvents=function(callback){
        return hook.call(this,(synth,type,event,data)=>{
          const pitch=type===144&&event.getVelocity()>0&&event.getChannel()===0?event.getKey():null;
          const skipped=callback(synth,type,event,data);
          if(pitch!==null&&!skipped)window.heard.push(pitch);
          return skipped;
        });
      };
    });
    await instrumenter();
    await page.locator('#precount').uncheck();
    // Lecture complète, puis arrêt attendu en fin de partition : toute attaque en trop reste visible.
    const lire=async(attendu)=>{
      await page.evaluate(()=>{window.heard=[];});
      await page.locator('#play').click();
      await page.waitForFunction(n=>window.heard.length>=n,attendu.length,{timeout:60000});
      // Fin de morceau : « Réécouter ».
      await expect(page.locator('#play')).toHaveText(/Réécouter|Écouter/,{timeout:60000});
      await page.waitForTimeout(1500);
      return page.evaluate(()=>window.heard);
    };
    const boucler=async(mesure,n)=>{
      await page.locator('#loopStart').fill(String(mesure));await page.locator('#loopEnd').fill(String(mesure));
      await page.locator('#loop').check();await page.locator('#goMeasure').click();
      await page.evaluate(()=>{window.heard=[];});await page.locator('#play').click();
      await page.waitForFunction(n=>window.heard.length>=n,n,{timeout:30000});
      await page.locator('#play').click();
      const tour=await page.evaluate(()=>window.heard);
      await page.locator('#loop').uncheck();
      return tour;
    };
    // Un verdict par fichier et par étape : un écart n'arrête pas les autres fichiers.
    const verdict=ok=>ok?'PASS':'ECHEC';
    const verdicts={},heard={};
    const BOUCLE_ATTENDUE=[69,72,69,72,69,72];
    // Une partition à la fois : l'application ouvre la dernière importée.
    for(const cle of ['A','B','C']){
      await importer(cle);
      await page.locator('#loop').uncheck();
      const lu=await lire(ATTENDU[cle]);
      const boucle=await boucler(3,6);
      heard[cle]={lecture:lu,boucle};
      verdicts[cle]={lecture:verdict(egal(lu,ATTENDU[cle])),boucle:verdict(JSON.stringify(boucle)===JSON.stringify(BOUCLE_ATTENDUE))};
    }
    // Témoin doublé : la comparaison doit le refuser (verdict PASS = doublage détecté).
    await importer('T');
    const luT=await lire([ATTENDU.A[0]]);
    heard.T={lecture:luT};
    verdicts.T={detection:verdict(!egal(luT,ATTENDU.A))};
    // Coupure réseau, rechargement, puis réouverture depuis la bibliothèque.
    await context.setOffline(true);
    await page.reload();
    await page.waitForFunction(()=>!document.getElementById('openFile').disabled);
    await instrumenter();
    for(const cle of ['A','B','C']){
      await page.locator('#libraryButton').click();
      await page.locator('#libraryItems button',{hasText:`Doublons ${cle}`}).first().click();
      await page.locator('#library').locator('#closeLibrary').click().catch(()=>{});
      await page.waitForTimeout(500);
      const lu=await lire(ATTENDU[cle]);
      heard[cle].reouverture=lu;
      verdicts[cle].reouverture=verdict(egal(lu,ATTENDU[cle]));
    }
    assertObservations(observations);
    const echecs=Object.entries(verdicts).flatMap(([k,v])=>Object.entries(v).filter(([,x])=>x==='ECHEC').map(([n])=>`${k}.${n}`));
    const attaques=Object.fromEntries(Object.entries(heard).map(([k,v])=>[k,Object.fromEntries(Object.entries(v).map(([n,x])=>[n,x.length]))]));
    console.log(JSON.stringify({result:echecs.length?'ECHEC':'PASS',echecs,engine:process.env.PUPITRO_ENGINE||'chromium',verdicts,attaques,output}));
    if(echecs.length)process.exitCode=1;
  }finally{await closeObservedContext(context,path.join(output,'profile'));}
})().catch(error=>{console.error(error);process.exitCode=1;});
