// Désigner une note d'un MSCZ dans un passage joué.
// Format et limites : docs/ETUDE-REPERES-NOTES.md. Lecture seule : ni le fichier ni la bibliothèque ne changent.
import {unzipSync} from "./assets/fflate.js";

const DUREES = {whole: 1920, half: 960, quarter: 480, eighth: 240, "16th": 120, "32nd": 60, "64th": 30};
const ORNEMENT = /^(grace|acciaccatura|appoggiatura)/;
const CHAMPS = ["partition", "portee", "mesure", "passage", "joue", "voix", "tick", "hauteur", "corde", "case", "etat"];
const TEXTE = {partition: /^[0-9a-f]{64}$/, etat: /^(attaque|tenue)$/, corde: /^(\d+|inconnu)$/, case: /^(\d+|inconnu)$/};
const CORDES = ["la", "mi", "do", "sol"];
const ENTETE = "pupitro-note/1";

// Le MSCX écrit par MuseScore n'a ni DTD ni CDATA utiles ici. Le reste est refusé.
function arbre(xml) {
  const racine = {nom: "", attributs: {}, enfants: [], texte: ""}, pile = [racine];
  const jetons = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/gy;
  let fin = 0, jeton;
  while ((jeton = jetons.exec(xml))) {
    fin = jetons.lastIndex;
    const [, ferme, nom, attributs, vide, texte] = jeton;
    if (texte !== undefined) pile.at(-1).texte += texte;
    else if (ferme) {
      if (pile.length < 2 || pile.pop().nom !== nom) throw new Error("Partition illisible.");
    } else if (nom) {
      const noeud = {nom, attributs: {}, enfants: [], texte: ""};
      for (const [, cle, a, b] of attributs.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) noeud.attributs[cle] = a ?? b;
      pile.at(-1).enfants.push(noeud);
      if (!vide) pile.push(noeud);
    }
  }
  if (fin !== xml.length || pile.length !== 1) throw new Error("Partition illisible.");
  return racine;
}
const tous = (noeud, nom) => noeud?.enfants.filter(e => e.nom === nom) ?? [];
const un = (noeud, nom) => tous(noeud, nom)[0];
const valeur = (noeud, nom) => un(noeud, nom)?.texte.trim();
const entier = texte => /^-?\d+$/.test(texte ?? "") ? Number(texte) : null;

function fraction(texte) {
  const [haut, bas = 1] = texte.split("/").map(Number);
  if (!(haut > 0 && bas > 0)) throw new Error("Durée de mesure illisible.");
  return 1920 * haut / bas;
}

function lireVoix(contenu, voix, debut, longueur, division) {
  const notes = [], groupes = new Map();
  let place = 0, rapport = 1, ornements = 0, masquees = 0;
  for (const e of contenu) {
    if (e.nom === "tick") place = Number(e.texte) * 480 / division - debut;
    if (e.nom === "Tuplet") {
      const r = Number(valeur(e, "normalNotes")) / Number(valeur(e, "actualNotes"));
      if (e.attributs.id) groupes.set(e.attributs.id, r); else rapport = r;
    }
    if (e.nom === "endTuplet") rapport = 1;
    if (e.nom !== "Chord" && e.nom !== "Rest") continue;
    if (e.enfants.some(x => ORNEMENT.test(x.nom))) { ornements++; continue; }
    const type = valeur(e, "durationType"), points = Number(valeur(e, "dots") ?? 0);
    const duree = type === "measure" ? longueur
      : DUREES[type] * (2 - .5 ** points) * (groupes.get(valeur(e, "Tuplet")) ?? rapport);
    if (!(duree > 0)) throw new Error("Durée de note non prise en charge.");
    // MuseScore 2 numérote les pistes, la voix 1 restant implicite.
    const rang = voix ?? Number(valeur(e, "track") ?? 0) % 4 + 1;
    for (const n of tous(e, "Note")) {
      if (valeur(n, "visible") === "0") { masquees++; continue; }
      const corde = entier(valeur(n, "string")), frette = entier(valeur(n, "fret"));
      const connue = corde !== null && corde >= 0 && frette !== null && frette >= 0;
      const tenue = tous(n, "Spanner").some(s => s.attributs.type === "Tie" && un(s, "prev"));
      notes.push({voix: rang, tick: Math.round(place), duree, hauteur: Number(valeur(n, "pitch")), nom: entier(valeur(n, "tpc")) ?? NaN,
        corde: connue ? corde + 1 : null, case: connue ? frette : null, tenue,
        fins: tous(n, "endSpanner").map(s => s.attributs.id), liens: tous(n, "Tie").map(s => s.attributs.id)});
    }
    place += duree;
  }
  return {notes, ornements, masquees};
}

/** Notes écrites, portée par portée. Compte aussi ce que l'étude laisse de côté. */
export function lireNotes(octets) {
  const fichiers = unzipSync(new Uint8Array(octets));
  const decode = nom => new TextDecoder().decode(fichiers[nom] ?? new Uint8Array());
  const chemin = tous(un(un(arbre(decode("META-INF/container.xml")), "container"), "rootfiles"), "rootfile")
    .map(r => r.attributs["full-path"]).find(nom => /\.mscx$/i.test(nom));
  const musique = un(arbre(decode(chemin)), "museScore"), partition = un(musique, "Score");
  const version = Number.parseInt(musique?.attributs.version);
  if (!partition || !(version >= 2 && version <= 4)) throw new Error("Version de partition non prise en charge.");
  const division = Number(valeur(partition, "Division") ?? 480);
  const portees = tous(partition, "Staff"), mesures = portees.map(p => tous(p, "Measure"));
  const ecrites = [], bilan = {mesures: mesures[0]?.length ?? 0, ornements: 0, masquees: 0};
  if (!bilan.mesures || mesures.some(m => m.length !== bilan.mesures)) throw new Error("Portées de longueurs différentes.");
  let metrique = "4/4", debut = 0;
  for (let i = 0; i < bilan.mesures; i++) {
    const signe = mesures.flatMap(m => [m[i], ...tous(m[i], "voice")]).map(x => un(x, "TimeSig")).find(Boolean);
    if (signe) metrique = `${valeur(signe, "sigN")}/${valeur(signe, "sigD")}`;
    const longueur = fraction(mesures[0][i].attributs.len ?? metrique);
    for (const [p, portee] of mesures.entries()) {
      const voix = tous(portee[i], "voice");
      const lues = version < 3 ? [lireVoix(portee[i].enfants, null, debut, longueur, division)]
        : voix.map((v, rang) => lireVoix(v.enfants, rang + 1, debut, longueur, division));
      for (const lue of lues) {
        bilan.ornements += lue.ornements; bilan.masquees += lue.masquees;
        ecrites.push(...lue.notes.map(n => ({portee: p + 1, mesure: i + 1, ...n})));
      }
    }
    debut += longueur;
  }
  const liens = new Set(ecrites.flatMap(n => n.liens));
  for (const n of ecrites) {
    n.etat = n.tenue || n.fins.some(id => liens.has(id)) ? "tenue" : "attaque";
    delete n.tenue; delete n.fins; delete n.liens;
  }
  return {ecrites, bilan};
}

/** Notes jouées. L'ordre vient de manifest.measureEvents, avec ses reprises. */
export function derouler({ecrites, bilan}, evenements, partition) {
  const passages = new Map(), notes = [];
  if (!evenements.length || evenements.some(e => !(Number.isInteger(e.id) && e.id >= 0 && e.id < bilan.mesures)))
    throw new Error("Ordre de jeu étranger à cette partition.");
  for (const [rang, {id, tick}] of evenements.entries()) {
    const passage = (passages.get(id) ?? 0) + 1;
    passages.set(id, passage);
    const jouees = ecrites.filter(n => n.mesure === id + 1)
      .sort((a, b) => a.portee - b.portee || a.tick - b.tick || a.voix - b.voix || (a.corde ?? 0) - (b.corde ?? 0) || b.hauteur - a.hauteur);
    for (const n of jouees) notes.push({partition, ...n, passage, joue: rang + 1, depart: tick + n.tick});
  }
  const compte = new Map();
  for (const n of notes) compte.set(ecrire(n), (compte.get(ecrire(n)) ?? 0) + 1);
  for (const n of notes) n.ambigu = compte.get(ecrire(n)) > 1;
  return {notes, bilan};
}

/** Une ligne copiable. Une corde ou une case absente du fichier reste inconnue. */
export function ecrire(note) {
  return [ENTETE, ...CHAMPS.map(c => `${c}=${note[c] ?? "inconnu"}`)].join(" ");
}

export function lireRepere(texte) {
  const mots = texte.split(" "), lu = {};
  const bon = mots.length === CHAMPS.length + 1 && mots[0] === ENTETE && CHAMPS.every((champ, i) => {
    const [cle, v, reste] = mots[i + 1].split("=");
    if (cle !== champ || reste !== undefined || !(TEXTE[champ] ?? /^\d+$/).test(v ?? "") || /\n/.test(v)) return false;
    lu[champ] = v === "inconnu" ? null : TEXTE[champ] && !/^\d+$/.test(v) || champ === "partition" ? v : Number(v);
    return true;
  });
  if (!bon) throw new Error("Repère illisible.");
  return lu;
}

/** La note du repère, ou un refus. Jamais la plus ressemblante. */
export function retrouver(notes, texte) {
  const repere = lireRepere(texte);
  if (notes[0]?.partition !== repere.partition) throw new Error("Ce repère désigne une autre partition.");
  const possibles = notes.filter(n => CHAMPS.every(c => (n[c] ?? null) === repere[c]));
  if (!possibles.length) throw new Error("Aucune note ne correspond à ce repère.");
  if (possibles.length > 1) throw new Error(`Repère ambigu, ${possibles.length} notes possibles. Aucune action.`);
  return possibles[0];
}

export function voisine(notes, note, pas) {
  return notes[notes.indexOf(note) + pas] ?? null;
}

/** Où réécouter une note : son attaque, ou celle de la tenue qui la porte. */
export function attaque(notes, note) {
  let ici = note;
  while (ici?.etat === "tenue") {
    const suite = ici;
    ici = notes.find(n => n.portee === suite.portee && n.hauteur === suite.hauteur && n.corde === suite.corde &&
      Math.abs(n.depart + n.duree - suite.depart) < 1) ?? null;
  }
  return ici;
}

/** Les notes écrites au même instant, dans l'ordre de jeu. */
export function instants(notes) {
  const groupes = new Map();
  for (const n of notes) groupes.set(n.depart, [...groupes.get(n.depart) ?? [], n]);
  return [...groupes.values()].sort((a, b) => a[0].depart - b[0].depart);
}

// Le moteur date mesures et curseur à la milliseconde. L'écart atteint quelques ticks
// à tempo rapide, loin de la plus courte figure courante, la quadruple croche (30 ticks).
const ARRONDI = 5;

/** Rang du dernier instant commencé à cette position, le premier par défaut. */
export function instantA(groupes, position) {
  return Math.max(0, groupes.filter(([n]) => n.depart <= position + ARRONDI).length - 1);
}

export function situer(note) {
  const temps = (note.tick / 480 + 1).toLocaleString("fr-FR", {maximumFractionDigits: 2});
  return `Mesure ${note.mesure}, passage ${note.passage}, noire ${temps}`;
}

/** Portée et voix ne sont dites que si elles distinguent les notes proposées. */
export function decrire(note, groupe = [note]) {
  const varie = champ => groupe.some(n => n[champ] !== note[champ]);
  // Nom écrit dans le fichier, rangé par quintes : 14 pour do, 21 pour do dièse.
  const quinte = note.nom - 13, signe = ["double bémol", "bémol", "", "dièse", "double dièse"][Math.floor(quinte / 7) + 2];
  const lettre = signe === undefined ? "nom de note inconnu"
    : `${["fa", "do", "sol", "ré", "la", "mi", "si"][(quinte + 14) % 7]} ${signe}`.trim();
  const corde = note.corde === null ? "corde inconnue, case inconnue"
    : `corde de ${CORDES[note.corde - 1] ?? note.corde}, ${note.case ? `case ${note.case}` : "à vide"}`;
  return [lettre, corde, varie("portee") && `portée ${note.portee}`, varie("voix") && `voix ${note.voix}`,
    note.etat === "tenue" && "tenue, pas de nouvelle attaque", note.ambigu && "repère ambigu"].filter(Boolean).join(", ");
}

export function annoncer(note) {
  return `${situer(note)}, voix ${note.voix}, ${decrire(note)}.`;
}
