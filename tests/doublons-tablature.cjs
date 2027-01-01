// Une même partie, écrite une ou deux fois, ne doit s'entendre qu'une fois.
// A : portée seule. B : portée et tablature liées, comme les enregistre MuseScore 3.
// C : comme B, avec deux voix à l'unisson sur deux cordes. T : témoin doublé, la même
// portée et la même tablature sans lien entre elles ; le moteur joue alors les deux.
// Réseau coupé dès l'application prête : import, lecture, second passage, boucles,
// repère, puis réouverture dans une nouvelle page. Notes comptées à l'entrée du synthétiseur.
const {cutNetwork,launchObservedContext,assertObservations,closeObservedContext}=require('./browser.cjs');
const runtime=require(process.env.PUPITRO_PLAYWRIGHT||'playwright');
const {expect}=require((process.env.PUPITRO_PLAYWRIGHT||'playwright')+'/test');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const assert=require('node:assert/strict');
const base=process.env.PUPITRO_TEST_URL||'http://127.0.0.1:8770/';
const output=fs.mkdtempSync(path.join(os.tmpdir(),'pupitro-doublons-'));
const observations={errors:[],posts:[],outside:[],consoleCounts:new Map()};
const enc=value=>new TextEncoder().encode(value);

// Dans une note, MuseScore compte les cordes depuis la plus aiguë : la, mi, do, sol.
const OUVERTES=[69,64,60,67];
const TPC={60:14,62:16,64:18,65:13,67:15,69:17,72:14};
// Les deux portées portent corde et case, et le lien de chaque signe avec son double.
const note=(signe,hauteur,corde,lien='')=>`<Note>${signe}${lien}<pitch>${hauteur}</pitch><tpc>${TPC[hauteur]}</tpc><fret>${hauteur-OUVERTES[corde]}</fret><string>${corde}</string></Note>`;
const accord=(signe,duree,notes)=>`<Chord>${signe}<durationType>${duree}</durationType>${notes}</Chord>`;
const silence=(signe,duree)=>`<Rest>${signe}<durationType>${duree}</durationType></Rest>`;
const DEPART='<Spanner type="Tie"><Tie/><next><location><measures>1</measures><fractions>-1/2</fractions></location></next></Spanner>';
const ARRIVEE='<Spanner type="Tie"><prev><location><measures>-1</measures><fractions>1/2</fractions></location></prev></Spanner>';
const TYPE={portee:'<StaffType group="pitched"><name>stdNormal</name></StaffType>',
  tablature:'<StaffType group="tablature"><name>tab4StrCommon</name><lines>4</lines></StaffType>'};
const METRIQUE='<TimeSig><sigN>4</sigN><sigD>4</sigD></TimeSig>';

// Mesures 1 et 2 reprises, ordre joué 1,2,1,2,3. Liaison de 64 entre les mesures 1 et 2,
// silence d'une noire dans la mesure 3.
function mesures(signe,voixDeux){
  const n=(...x)=>note(signe,...x),ac=(...x)=>accord(signe,...x),si=duree=>silence(signe,duree);
  const voix1=[METRIQUE+ac('quarter',n(60,2))+ac('quarter',n(62,2))+ac('half',n(64,1,DEPART))];
  if(voixDeux)voix1.push(si('half')+ac('half',n(64,2)));
  return [
    `<Measure number="1"><startRepeat/>${voix1.map(v=>`<voice>${v}</voice>`).join('')}</Measure>`,
    `<Measure number="2"><endRepeat>2</endRepeat><voice>${ac('half',n(64,1,ARRIVEE))+ac('quarter',n(65,1))+ac('quarter',n(67,3))}</voice></Measure>`,
    `<Measure number="3"><voice>${ac('quarter',n(69,0))+si('quarter')+ac('half',n(72,0))}</voice></Measure>`,
  ];
}

function partition({staves,liees=false,voixDeux=false,titre}){
  const part=staves.map((kind,i)=>`<Staff id="${i+1}">${liees&&i?'<linkedTo>1</linkedTo>':''}${TYPE[kind]}</Staff>`).join('');
  const corps=staves.map((kind,i)=>`<Staff id="${i+1}">${mesures(liees?(i?'<linked></linked>':'<linkedMain/>'):'',voixDeux).join('')}</Staff>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?><museScore version="3.02"><programVersion>3.6.2</programVersion><Score><Division>480</Division><metaTag name="workTitle">${titre}</metaTag><Part>${part}<trackName>Ukulélé</trackName><Instrument><trackName>Ukulélé</trackName><StringData><frets>12</frets><string>67</string><string>60</string><string>64</string><string>69</string></StringData><Channel><program value="24"/></Channel></Instrument></Part>${corps}</Score></museScore>`;
}

async function mscz(xml){
  const {zipSync}=await import('../reader/assets/fflate.js');
  return Buffer.from(zipSync({
    "META-INF/container.xml": enc('<container><rootfiles><rootfile full-path="score.mscx"/></rootfiles></container>'),
    "score.mscx": enc(xml),
  },{level:0}));
}

// Référence écrite à la main : [attaque, fin, hauteur] en ticks, 480 par noire.
const MESURE_1=[[0,480,60],[480,960,62],[960,2880,64]],VOIX_2=[[960,1920,64]];
const MESURE_2=[[960,1440,65],[1440,1920,67]],MESURE_3=[[0,480,69],[960,1920,72]];
const placer=(notes,debut)=>notes.map(([a,f,h])=>[a+debut,f+debut,h]);
const reference=voixDeux=>{
  const un=voixDeux?[...MESURE_1,...VOIX_2]:MESURE_1;
  return [...placer(un,0),...placer(MESURE_2,1920),...placer(un,3840),...placer(MESURE_2,5760),...placer(MESURE_3,7680)];
};
const SECOND_PASSAGE=3840;
const FICHIERS={
  A:{staves:['portee']},
  B:{staves:['portee','tablature'],liees:true},
  C:{staves:['portee','tablature'],liees:true,voixDeux:true},
  T:{staves:['portee','tablature']},
};
// Écart toléré entre l'instant écrit et l'instant joué : un trentième de noire.
const JEU=16;
const trier=liste=>[...liste].sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
// Attaques attendues, chacune une fois et à sa place : ni oubli, ni doublage, ni reprise d'une tenue.
function comparer(joue,notes){
  const attendu=trier(notes.map(([a,,h])=>[a,h])),entendu=trier(joue.filter(e=>e.on).map(e=>[e.t,e.h]));
  const libres=[...entendu],absentes=[];
  for(const [t,h] of attendu){
    const i=libres.findIndex(([x,y])=>y===h&&Math.abs(x-t)<=JEU);
    if(i<0)absentes.push([t,h]);else libres.splice(i,1);
  }
  return {attendues:attendu.length,entendues:entendu.length,absentes,enTrop:libres};
}
const juste=c=>!c.absentes.length&&!c.enTrop.length;
// Dernière fin de chaque hauteur sonnante : deux voix à l'unisson partagent une hauteur MIDI,
// la note ne doit plus sonner après la plus longue des deux.
function finsFausses(joue,notes){
  const fausses=[];
  for(const [a,f,h] of notes){
    const fin=Math.max(f,...notes.filter(n=>n[2]===h&&n[0]<f&&n[1]>a).map(n=>n[1]));
    if(!joue.some(e=>!e.on&&e.h===h&&Math.abs(e.t-fin)<=JEU))fausses.push([fin,h]);
  }
  return fausses;
}

(async()=>{
  const exporterVers=process.env.PUPITRO_EXPORT_DIR;
  // Contrôles sans navigateur : oubli, doublage et tenue rejouée doivent être vus.
  const ideal=notes=>notes.flatMap(([a,f,h])=>[{on:true,t:a,h},{on:false,t:f,h}]);
  const ref=reference(false);
  assert.ok(juste(comparer(ideal(ref),ref))&&!finsFausses(ideal(ref),ref).length);
  assert.ok(!juste(comparer(ideal(ref.slice(1)),ref)),'une attaque oubliée n’est pas détectée');
  assert.ok(!juste(comparer(ideal([...ref,...ref]),ref)),'un doublage n’est pas détecté');
  assert.ok(!juste(comparer([...ideal(ref),{on:true,t:1920,h:64}],ref)),'une tenue rejouée n’est pas détectée');
  assert.ok(!juste(comparer(ideal(ref),reference(true))),'une voix perdue à l’unisson n’est pas détectée');
  assert.ok(finsFausses(ideal(ref.map(([a,f,h])=>[a,f-240,h])),ref).length,'une note écourtée n’est pas détectée');
  const fichiers={};
  for(const [cle,def] of Object.entries(FICHIERS))fichiers[cle]=await mscz(partition({...def,titre:`Doublons ${cle}`}));
  // Copies pour l'écoute sur un appareil, hors dépôt, sans le témoin doublé.
  if(exporterVers)for(const cle of ['A','B','C'])fs.writeFileSync(path.join(exporterVers,`fichier-${cle}.mscz`),fichiers[cle]);
  const context=await launchObservedContext(runtime[process.env.PUPITRO_ENGINE||'chromium'],path.join(output,'profile'),
    {headless:true,viewport:{width:390,height:780},hasTouch:true,serviceWorkers:'allow'},base,observations);
  const resultats={},echecs=[];
  const noter=(cle,etape,valeur,ok)=>{(resultats[cle]||={})[etape]=valeur;if(!ok)echecs.push(`${cle}.${etape}`);};
  try{
    let page=await context.newPage();
    const pret=()=>page.waitForFunction(()=>!document.getElementById('openFile').disabled);
    // Notes transmises au synthétiseur, métronome exclu, avec l'instant du lecteur.
    const instrumenter=()=>page.evaluate(()=>{
      window.joue=[];
      const proto=JSSynth.Synthesizer.prototype,hook=proto.hookPlayerMIDIEvents;
      proto.hookPlayerMIDIEvents=function(callback){
        return hook.call(this,(synth,type,event,data)=>{
          const note=type===144||type===128,canal=note&&event.getChannel(),h=note&&event.getKey();
          const on=type===144&&event.getVelocity()>0,t=note&&synth.getPlayerCurrentTick();
          const tue=callback(synth,type,event,data);
          if(note&&!tue&&canal!==15)window.joue.push({on,t,h});
          return tue;
        });
      };
    });
    await page.goto(base);await pret();
    await expect(page.locator('#offlineStatus')).toContainText('Application prête hors ligne',{timeout:90000});
    await cutNetwork(context,page,observations);
    await page.reload();await pret();await instrumenter();
    const importer=async cle=>{
      await page.locator('#scoreFile').setInputFiles({name:`${cle}.mscz`,mimeType:'application/octet-stream',buffer:fichiers[cle]});
      await expect(page.locator('#status')).toContainText('partition enregistrée',{timeout:90000});
      await page.locator('#precount').uncheck();await page.locator('#loop').uncheck();
    };
    const placerA=tick=>page.locator('#seek').evaluate((el,v)=>{el.value=String(v);el.dispatchEvent(new Event('change',{bubbles:true}));},tick);
    // Lecture jusqu'au bout depuis un instant : toute note en trop reste visible.
    const lire=async depuis=>{
      await placerA(depuis);await page.evaluate(()=>{window.joue=[];});
      await page.locator('#play').click();
      await expect(page.locator('#play')).toHaveText('Réécouter',{timeout:120000});
      const joue=await page.evaluate(()=>window.joue);
      // La première note part avant que le lecteur n'annonce sa nouvelle position.
      if(joue[0]?.t<depuis)joue[0].t=depuis;
      return joue;
    };
    const boucler=async(mesure,nombre)=>{
      await page.locator('#loopStart').fill(String(mesure));await page.locator('#loopEnd').fill(String(mesure));
      await page.locator('#loop').check();await page.locator('#goMeasure').click();
      await page.evaluate(()=>{window.joue=[];});await page.locator('#play').click();
      await page.waitForFunction(n=>window.joue.filter(e=>e.on).length>=n,nombre,{timeout:120000});
      await page.locator('#play').click();
      const hauteurs=await page.evaluate(()=>window.joue.filter(e=>e.on).map(e=>e.h));
      await page.locator('#loop').uncheck();
      return hauteurs.slice(0,nombre);
    };
    for(const cle of ['A','B','C']){
      const notes=reference(FICHIERS[cle].voixDeux),second=notes.filter(n=>n[0]>=SECOND_PASSAGE);
      await importer(cle);
      for(const [etape,depuis,attendu] of [['lecture',0,notes],['secondPassage',SECOND_PASSAGE,second]]){
        const joue=await lire(depuis),c=comparer(joue,attendu),fins=finsFausses(joue,attendu);
        if(process.env.PUPITRO_DETAIL)console.log(cle,etape,JSON.stringify(joue));
        noter(cle,etape,juste(c)?c.entendues:c,juste(c));noter(cle,`${etape}Fins`,fins.length?fins:'justes',!fins.length);
      }
      // Trois tours : la tenue ne repart pas au début de la mesure 2.
      for(const mesure of [1,2,3]){
        const debut=(mesure-1)*1920+(mesure===3?SECOND_PASSAGE:0);
        const tour=notes.filter(n=>n[0]>=debut&&n[0]<debut+1920).map(n=>[n[0],n[2]]).sort((a,b)=>a[0]-b[0]).map(n=>n[1]);
        const attendu=[...tour,...tour,...tour],entendu=await boucler(mesure,attendu.length);
        noter(cle,`boucle${mesure}`,entendu.join(' '),JSON.stringify(entendu)===JSON.stringify(attendu));
      }
    }
    // C : au second passage, chaque voix de l'unisson garde son propre repère.
    const {lireRepere}=await import('../reader/note-marks.js');
    await placerA(SECOND_PASSAGE+960);await page.locator('#noteMarkButton').click();
    await expect(page.locator('#noteMarkPlace')).toHaveText('Mesure 1, passage 2, noire 3');
    const reperes=[];
    for(const choix of await page.locator('#noteMarkChoices input').all()){
      await choix.check();const r=lireRepere(await page.locator('#noteMarkText').inputValue());
      reperes.push([r.portee,r.mesure,r.passage,r.voix,r.hauteur,r.corde,r.case].join('/'));
    }
    await page.locator('#closeNoteMark').click();
    noter('C','reperes',reperes,JSON.stringify(reperes)===JSON.stringify(['1/1/2/1/64/2/0','1/1/2/2/64/3/4','2/1/2/1/64/2/0','2/1/2/2/64/3/4']));
    // Témoin doublé : la comparaison doit le refuser.
    await importer('T');
    const temoin=comparer(await lire(0),ref);
    noter('T','doublageVu',temoin.entendues,temoin.enTrop.length===ref.length&&!temoin.absentes.length);
    // Fermeture de la page, puis réouverture depuis la bibliothèque, toujours sans réseau.
    await page.close();page=await context.newPage();await page.goto(base);await pret();await instrumenter();
    for(const cle of ['A','B','C']){
      await page.locator('#libraryButton').click();
      await page.locator('#libraryItems button',{hasText:`Doublons ${cle}`}).first().click();
      await expect(page.locator('#library')).toBeHidden();
      await expect(page.locator('#title')).toContainText(`Doublons ${cle}`);
      await page.locator('#loop').uncheck();await page.locator('#precount').uncheck();
      const c=comparer(await lire(0),reference(FICHIERS[cle].voixDeux));
      noter(cle,'reouverture',juste(c)?c.entendues:c,juste(c));
    }
    assertObservations(observations);
    console.log(JSON.stringify({result:echecs.length?'ECHEC':'PASS',echecs,engine:process.env.PUPITRO_ENGINE||'chromium',navigateur:context.browser()?.version(),resultats},null,1));
    if(echecs.length)process.exitCode=1;
  }finally{await closeObservedContext(context,path.join(output,'profile'));}
})().catch(error=>{console.error(error);process.exitCode=1;});
