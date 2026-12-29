import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {spawnSync} from "node:child_process";
import {mkdtempSync, writeFileSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {exercice} from "./exercice-reperes.js";
import {annoncer, attaque, decrire, derouler, ecrire, instantA, instants, lireNotes, lireRepere, retrouver, situer, voisine} from "../reader/note-marks.js";

// Ordre rendu par le moteur du lecteur pour cet exercice : 1, 2, 1, 2, 3.
// tests/reperes-moteur.cjs le contrôle dans un navigateur.
const ORDRE = [0, 1, 0, 1, 2].map((id, i) => ({id, tick: i * 1920}));
const empreinte = octets => createHash("sha256").update(octets).digest("hex");
function charger(options) {
  const octets = exercice(options);
  return {octets, ...derouler(lireNotes(octets), ORDRE, empreinte(octets))};
}
// Le sol de la quatrième corde, dans l'accord de la mesure 2, au second passage.
const cible = notes => notes.find(n => n.mesure === 2 && n.passage === 2 && n.tick === 960 && n.corde === 4);

test("une note de l'accord garde un seul repère au second passage", () => {
  for (const version of ["3.02", "2.06"]) {
    const {notes} = charger({version}), note = cible(notes);
    assert.deepEqual([note.joue, note.voix, note.hauteur, note.case, note.etat], [4, 1, 67, 0, "attaque"]);
    assert.equal(note.depart, 3 * 1920 + 960);
    assert.deepEqual(retrouver(notes, ecrire(note)), note);
    assert.equal(new Set(notes.map(ecrire)).size, notes.length);
    assert.equal(notes.length, 26);
  }
});

test("deux notes de même hauteur restent distinctes par leur corde", () => {
  const {notes} = charger(), note = cible(notes);
  const jumelle = notes.find(n => n.depart === note.depart && n.corde === 2);
  assert.equal(jumelle.hauteur, note.hauteur);
  assert.notEqual(ecrire(jumelle), ecrire(note));
  assert.match(annoncer(note), /corde de sol, à vide/);
  assert.match(annoncer(jumelle), /corde de mi, case 3/);
});

test("le nom de la note vient du fichier, dièse et bémol compris", () => {
  const note = cible(charger().notes), dit = nom => annoncer({...note, nom}).split(", ")[4];
  assert.deepEqual([15, 22, 10, 6, 13, 19].map(dit), ["sol", "sol dièse", "la bémol", "fa bémol", "fa", "si"]);
  assert.equal(dit(NaN), "nom de note inconnu");
});

test("suivant, précédent et retour en arrière retrouvent la même note", () => {
  const {notes} = charger(), note = cible(notes);
  let ici = note;
  for (let i = 0; i < 4; i++) ici = voisine(notes, ici, 1);
  assert.notDeepEqual(ici, note);
  for (let i = 0; i < 4; i++) ici = voisine(notes, ici, -1);
  assert.deepEqual(ici, note);
  assert.equal(voisine(notes, notes[0], -1), null);
  assert.equal(voisine(notes, notes.at(-1), 1), null);
});

test("une tenue renvoie à son attaque, dans le même passage", () => {
  for (const version of ["3.02", "2.06"]) {
    const {notes} = charger({version});
    const tenues = notes.filter(n => n.etat === "tenue");
    assert.deepEqual(tenues.map(n => [n.mesure, n.passage]), [[2, 1], [2, 2]]);
    assert.deepEqual(tenues.map(n => attaque(notes, n).depart), [960, 4800]);
    assert.match(annoncer(tenues[1]), /tenue, pas de nouvelle attaque/);
  }
});

test("un passage ou une corde interverti est refusé", () => {
  const {notes} = charger(), repere = ecrire(cible(notes));
  for (const faux of [repere.replace("passage=2", "passage=1"), repere.replace("corde=4", "corde=2"),
    repere.replace("tick=960", "tick=480"), repere.replace("voix=1", "voix=2")]) {
    assert.notEqual(faux, repere);
    assert.throws(() => retrouver(notes, faux), /Aucune note/);
  }
});

test("un autre document ou un repère abîmé est refusé", () => {
  const {notes} = charger(), autre = charger({version: "2.06"}).notes, repere = ecrire(cible(notes));
  assert.throws(() => retrouver(autre, repere), /autre partition/);
  for (const faux of ["", repere + " corde=1", repere.replace("corde=4 ", ""), repere.replace("mesure=2", "mesure=deux"), repere + "\n"])
    assert.throws(() => lireRepere(faux), /Repère illisible/);
});

test("sans corde, l'unisson est ambigu et les autres notes restent repérables", () => {
  const {notes} = charger({cordes: false});
  const sol = notes.filter(n => n.mesure === 2 && n.passage === 2 && n.tick === 960 && n.hauteur === 67);
  assert.equal(sol.length, 2);
  assert.match(annoncer(sol[0]), /corde inconnue, case inconnue/);
  assert.match(annoncer(sol[0]), /ambigu/);
  assert.throws(() => retrouver(notes, ecrire(sol[0])), /2 notes possibles/);
  const la = notes.find(n => n.mesure === 2 && n.passage === 2 && n.hauteur === 69);
  assert.match(ecrire(la), /corde=inconnu case=inconnu/);
  assert.deepEqual(retrouver(notes, ecrire(la)), la);
});

test("un ordre de jeu étranger au document est refusé", () => {
  const lu = lireNotes(exercice());
  assert.throws(() => derouler(lu, [{id: 3, tick: 0}], "0".repeat(64)), /Ordre de jeu/);
});

test("le lecteur indépendant retrouve la même note, et refuse l'interversion", t => {
  const dossier = mkdtempSync(join(tmpdir(), "pupitro-repere-"));
  t.after(() => rmSync(dossier, {recursive: true}));
  for (const version of ["3.02", "2.06"]) {
    const {octets, notes} = charger({version}), fichier = join(dossier, `${version}.mscz`);
    writeFileSync(fichier, octets);
    const relire = repere => spawnSync("python3", ["-I", "scripts/relire-repere.py", fichier, "1,2,1,2,3", repere], {encoding: "utf8"});
    for (const note of [cible(notes), notes.find(n => n.etat === "tenue" && n.passage === 2), notes.find(n => n.voix === 2)]) {
      const lu = relire(ecrire(note));
      assert.equal(lu.status, 0, lu.stderr);
      assert.deepEqual(JSON.parse(lu.stdout), {depart: note.depart, hauteur: note.hauteur, corde: note.corde, case: note.case, etat: note.etat});
    }
    const repere = ecrire(cible(notes));
    for (const faux of [repere.replace("passage=2", "passage=1"), repere.replace("corde=4", "corde=2")])
      assert.equal(relire(faux).status, 2);
  }
});

test("un instant réunit l'accord et se retrouve depuis la position de lecture", () => {
  const {notes} = charger(), groupes = instants(notes), note = cible(notes);
  assert.equal(groupes.flat().length, notes.length);
  assert.deepEqual(groupes.map(g => g[0].depart), [...new Set(notes.map(n => n.depart))].sort((a, b) => a - b));
  // Le moteur arrondit ses positions à la milliseconde : quelques ticks à tempo rapide.
  for (const ecart of [-4, -1, 0, 1, 950])
    assert.ok(groupes[instantA(groupes, note.depart + ecart)].includes(note), `écart ${ecart}`);
  assert.ok(!groupes[instantA(groupes, note.depart - 30)].includes(note));
  assert.equal(instantA(groupes, -1), 0);
  assert.equal(situer(note), "Mesure 2, passage 2, noire 3");
  assert.equal(decrire(note), "sol, corde de sol, à vide");
  assert.equal(decrire(note, groupes[instantA(groupes, note.depart)]), "sol, corde de sol, à vide, voix 1");
  assert.match(decrire(note, [note, {...note, portee: 2}]), /portée 1/);
});
