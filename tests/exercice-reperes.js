// Exercice original : trois mesures écrites, 1 et 2 reprises. L'accord porte
// deux sol (67) sur deux cordes, la mesure 1 finit par une tenue vers la 2.
import {zipSync} from "../reader/assets/fflate.js";

const encode = value => new TextEncoder().encode(value);
const ACCORD = [[69, 0, 0], [67, 3, 1], [62, 2, 2], [67, 0, 3]];
const TENUE = [[71, 2, 0]];
// MuseScore rétablit la hauteur d'après ce nom de note s'ils se contredisent.
const NOM = {60: 14, 62: 16, 67: 15, 69: 17, 71: 19};
const liaison = {
  "3.02": {
    depart: '<Spanner type="Tie"><Tie/><next><location><measures>1</measures><fractions>-1/2</fractions></location></next></Spanner>',
    arrivee: '<Spanner type="Tie"><prev><location><measures>-1</measures><fractions>1/2</fractions></location></prev></Spanner>',
  },
  "2.06": {depart: '<Tie id="2"></Tie>', arrivee: '<endSpanner id="2"/>'},
};

export function exercice({version = "3.02", cordes = true, style = "", coupe = false, pointee = false} = {}) {
  const ancien = version === "2.06", {depart, arrivee} = liaison[version];
  const accord = (duree, notes, piste, lien = "") => `<Chord>${piste ? `<track>${piste}</track>` : ""}<durationType>${duree}</durationType>${notes
    .map(([hauteur, frette, corde]) => `<Note>${piste ? `<track>${piste}</track>` : ""}${lien}<pitch>${hauteur}</pitch><tpc>${NOM[hauteur]}</tpc>${cordes ? `<fret>${frette}</fret><string>${corde}</string>` : ""}</Note>`).join("")}</Chord>`;
  // MuseScore 2 place dans la voix 1 un silence sans piste : il y couperait la tenue.
  const silence = (duree, piste) => `<Rest>${piste ? `<track>${piste}</track>` : ""}<durationType>${duree}</durationType></Rest>`;
  const mesure = (numero, signes, voix) => `<Measure number="${numero}">${signes}${ancien
    ? voix.map((contenu, i) => (i ? `<tick>${(numero - 1) * 1920}</tick>` : "") + contenu).join("")
    : voix.map(contenu => `<voice>${contenu}</voice>`).join("")}</Measure>`;
  const metrique = "<TimeSig><sigN>4</sigN><sigD>4</sigD></TimeSig>";
  const portee = [
    mesure(1, `<startRepeat/>${coupe ? "<LayoutBreak><subtype>line</subtype></LayoutBreak>" : ""}`, [metrique + accord("quarter", ACCORD) + silence("quarter") + accord("half", TENUE, 0, depart)]),
    mesure(2, "<endRepeat>2</endRepeat>", [accord("half", TENUE, 0, arrivee) + accord("half", ACCORD), silence("half", 1) + accord("half", [[60, 0, 2]], 1)]),
    mesure(3, "", [pointee ? accord("half", ACCORD).replace("<durationType>", "<dots>1</dots><durationType>") + accord("quarter", ACCORD) : accord("whole", ACCORD)]),
  ].join("");
  const type = cordes ? `<StaffType group="tablature"><name>tab4StrCommon</name><lines>4</lines>${style}</StaffType>` : '<StaffType group="pitched"><name>stdNormal</name></StaffType>';
  const xml = `<?xml version="1.0" encoding="UTF-8"?><museScore version="${version}"><programVersion>${ancien ? "2.3.2" : "3.6.2"}</programVersion><Score>${ancien ? "<Style><Spatium>1.76389</Spatium></Style>" : ""}<Division>480</Division><metaTag name="workTitle">Exercice &amp; repères</metaTag><Part><Staff id="1">${type}</Staff><trackName>Ukulélé</trackName><Instrument><trackName>Ukulélé</trackName><StringData><frets>12</frets><string>67</string><string>60</string><string>64</string><string>69</string></StringData><Channel><program value="24"/></Channel></Instrument></Part><Staff id="1">${portee}</Staff></Score></museScore>`;
  return zipSync({
    "META-INF/container.xml": encode(`<container><rootfiles>${ancien ? "" : '<rootfile full-path="score_style.mss"/>'}<rootfile full-path="score.mscx"/></rootfiles></container>`),
    "score.mscx": encode(xml),
  }, {level: 0});
}
