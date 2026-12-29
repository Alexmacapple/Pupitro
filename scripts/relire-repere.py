"""Retrouver la note d'un repère Pupitro, sans le code JavaScript qui l'a écrit.

Utilisation : python3 relire-repere.py partition.mscz ordre repere
L'ordre donne les mesures écrites jouées, à partir de 1, par exemple 1,2,1,2,3.
Codes : 0 note trouvée, 2 repère refusé.
"""

import hashlib
import json
import sys
import xml.etree.ElementTree as ET
from fractions import Fraction as F
from pathlib import Path
from zipfile import ZipFile

NOTES = "whole half quarter eighth 16th 32nd 64th".split()


def refuser(motif):
    print(motif, file=sys.stderr)
    raise SystemExit(2)


def longueurs(portees):
    """Durée de chaque mesure en rondes, changements de mesure compris."""
    metrique, durees = F(1), []
    for groupe in zip(*(p.findall("Measure") for p in portees), strict=True):
        signe = next((s for m in groupe for s in m.iter("TimeSig")), None)
        if signe is not None:
            metrique = F(int(signe.findtext("sigN")), int(signe.findtext("sigD")))
        durees.append(F(groupe[0].get("len", metrique)))
    return durees


def accords(mesure, longueur, debut, division):
    """Voix, date en rondes et accord. Les pistes de MuseScore 2 sont relues."""
    for rang, voix in enumerate(mesure.findall("voice") or [mesure]):
        date, rapport, groupes = F(0), F(1), {}
        for x in voix:
            if x.tag == "tick":
                date = F(int(x.text), 4 * division) - debut
            elif x.tag == "Tuplet":
                r = F(int(x.findtext("normalNotes")), int(x.findtext("actualNotes")))
                if x.get("id"):
                    groupes[x.get("id")] = r
                else:
                    rapport = r
            elif x.tag == "endTuplet":
                rapport = F(1)
            elif x.tag in ("Chord", "Rest"):
                if any(e.tag.startswith(("grace", "acciacc", "appogg")) for e in x):
                    continue
                piste = int(x.findtext("track", "0")) % 4
                yield (rang or piste) + 1, date, x
                if x.findtext("durationType") == "measure":
                    date += longueur
                    continue
                duree = F(1, 2 ** NOTES.index(x.findtext("durationType")))
                duree *= 2 - F(1, 2 ** int(x.findtext("dots", "0")))
                date += duree * groupes.get(x.findtext("Tuplet"), rapport)


def main(fichier, ordre, repere):
    octets = Path(fichier).read_bytes()
    entete, *mots = repere.split(" ")
    r = dict(m.split("=", 1) for m in mots)
    if entete != "pupitro-note/1" or len(r) != 11:
        refuser("Repère illisible")
    if r["partition"] != hashlib.sha256(octets).hexdigest():
        refuser("Autre partition")
    with ZipFile(fichier) as z:
        fichiers = ET.fromstring(z.read("META-INF/container.xml")).iter("rootfile")
        nom = next(f.get("full-path") for f in fichiers if ".mscx" in f.get("full-path"))
        score = ET.fromstring(z.read(nom)).find("Score")
    ordre = [int(m) for m in ordre.split(",")]
    mesure, joue = int(r["mesure"]), int(r["joue"])
    if not 1 <= joue <= len(ordre) or ordre[joue - 1] != mesure:
        refuser("La mesure jouée ne correspond pas à la mesure écrite")
    if ordre[:joue].count(mesure) != int(r["passage"]):
        refuser("Le passage ne correspond pas à la mesure jouée")
    portees = score.findall("Staff")
    durees = longueurs(portees)
    portee = portees[int(r["portee"]) - 1]
    liens = {t.get("id") for t in portee.iter("Tie") if t.get("id")}
    trouvees = []
    for voix, date, accord in accords(
        portee.findall("Measure")[mesure - 1],
        durees[mesure - 1],
        sum(durees[: mesure - 1]),
        int(score.findtext("Division", "480")),
    ):
        if voix != int(r["voix"]) or round(date * 1920) != int(r["tick"]):
            continue
        for n in accord.findall("Note"):
            corde = n.findtext("string")
            connue = None not in (corde, n.findtext("fret"))
            tenue = n.find("Spanner[@type='Tie']/prev") is not None or any(
                e.get("id") in liens for e in n.findall("endSpanner")
            )
            lue = {
                "depart": int(
                    round((sum(durees[m - 1] for m in ordre[: joue - 1]) + date) * 1920)
                ),
                "hauteur": int(n.findtext("pitch")),
                "corde": int(corde) + 1 if connue else None,
                "case": int(n.findtext("fret")) if connue else None,
                "etat": "tenue" if tenue else "attaque",
            }
            ecrit = {k: "inconnu" if v is None else str(v) for k, v in lue.items()}
            if n.findtext("visible") != "0" and all(
                ecrit[k] == r[k] for k in ("hauteur", "corde", "case", "etat")
            ):
                trouvees.append(lue)
    if len(trouvees) != 1:
        refuser(f"{len(trouvees)} notes possibles")
    print(json.dumps(trouvees[0]))


if __name__ == "__main__":
    if len(sys.argv) != 4:
        refuser(__doc__)
    main(*sys.argv[1:])
