/*
  Gemeinsamer Rahmen aller Knobel-Seiten (sudoku.html, binaer.html, gatter.html,
  nonogramm.html): laden,
  speichern, Zeit, Pause, Stufenmenue, Auswahl, Zurueck, Tipp, Abschluss und
  Serie. Das einzelne Spiel liefert nur, was es besonders macht.

  Seite ohne ?tag   freies Spielen, Stand in localStorage "<art>-frei"
  Seite mit ?tag=   Raetsel dieses Tages, Staende in "<art>-tag" (je Tag
                    einer), Serie fuer alle Arten in "raetsel-serie"

  RaetselRahmen(spiel) erwartet:
    art                  Schluessel aus tagesraetsel.js
    start                Satz unter dem frischen Brett
    merkt                weitere Felder des Stands, die "Zurueck" herstellt
    leer                 Zeichen fuer ein leeres Feld
    zellenKlasse(i, n)   feste Klassen eines Felds im quadratischen Gitter
    baue(stand)          baut stattdessen ein eigenes Brett, liefert die Felder.
                         Ist es nicht quadratisch, braucht es auch:
    ort(i)               Name eines Felds fuer Vorleseprogramme
    nachbar(i, dr, dc)   Feld, zu dem eine Pfeiltaste fuehrt
    fehler(eintraege)    Feldnummern mit sichtbarem Regelverstoss
    inhalt(i)            Text eines Felds fuer Vorleseprogramme
    zeichneFeld(el, i)   Inhalt und eigene Klassen
    zeichneRest()        alles ausserhalb des Bretts (optional)
    tippeFeld(i)         Tippen auf ein Feld (optional, nach dem Auswaehlen)
    taste(e)             Taste, true = verbraucht
    denkschritt()        naechster Tipp: {felder, text, setzt?, ...}
    falsch(zeichen)      Satz zu einem falschen Eintrag (optional)
    geloest(stand)       fertig? sonst gilt: Eintraege gleich Loesung (optional)
    fund(stand)          was am Ende zu sehen ist, fuer die Ueberschrift (optional)
    trageEin(i, zahl)    Zahl aus einem Tipp eintragen
    fuehreAus(v)         Tipp ohne `setzt`; liefert einen Satz oder null, wenn
                         gleich der naechste Tipp kommen soll (optional)
*/
globalThis.RaetselRahmen = function (spiel) {
    "use strict";

    const T = Tagesraetsel, art = spiel.art;
    const $ = function (id) { return document.getElementById(id); };
    function lies(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
    function schreib(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }

    const params = new URLSearchParams(location.search);
    const tag = params.has("tag") ? T.gueltigerTag(params.get("tag"), T.heute()) : null;
    if (tag && T.artFuer(tag).art !== art) {
        // An diesem Tag war eine andere Raetselart dran.
        location.replace(T.artFuer(tag).art + ".html?tag=" + tag);
        return null;
    }
    // "heute" oder ein unbrauchbares Datum in der Adresse gleich ersetzen, sonst
    // wuerde ein kopierter Link spaeter ein anderes Raetsel zeigen.
    if (tag && params.get("tag") !== tag) history.replaceState(null, "", location.pathname + "?tag=" + tag);

    let s = null;               // Spielstand, siehe Tagesraetsel.neuerStand
    let n = 0;                  // Felder je Reihe
    let zellen = [];
    let gewaehlt = 0;
    let pause = false;
    let verlauf = [];
    let vorschlag = null;       // offener Tipp

    // ---------------------------------------------------------------
    // Laden und speichern

    function speichere() {
        if (!tag) { schreib(art + "-frei", s); return; }
        // Frisch lesen: ein zweiter Tab kann einen anderen Tag offen haben.
        const tage = T.liesTage(lies(art + "-tag"), art);
        tage[tag] = s;
        Object.keys(tage).filter(function (t) { return t !== tag; }).sort().reverse().slice(4)
            .forEach(function (t) { delete tage[t]; });
        schreib(art + "-tag", tage);
    }

    // Bei kleinem Vorrat merkt sich der Browser, was schon dran war.
    function freierStand(stufe) {
        if (!T.ARTEN[art].wenige) return T.neuerStand(T.frei(art, stufe), null, T.heute());
        let gesehen = null;
        try { gesehen = JSON.parse(lies(art + "-gesehen")); } catch (e) { }
        if (!gesehen || typeof gesehen !== "object") gesehen = {};
        if (!Array.isArray(gesehen[stufe])) gesehen[stufe] = [];
        const raetsel = T.frei(art, stufe, gesehen[stufe]);
        schreib(art + "-gesehen", gesehen);
        return T.neuerStand(raetsel, null, T.heute());
    }

    function starte(stand) {
        s = stand;
        verlauf = [];
        vorschlag = null;
        baueBrett();
        gewaehlt = Math.max(0, s.eintraege.indexOf(spiel.leer));
        setzePause(false);
        melde(s.fertig ? "" : spiel.start);
        zeichne();
    }

    function baueBrett() {
        const neu = Math.round(Math.sqrt(s.stand.length));
        if (spiel.baue) { n = neu; zellen = spiel.baue(s); return; }
        if (neu === n) return;
        n = neu;
        $("brett").style.setProperty("--n", n);
        $("brett").setAttribute("aria-label", T.ARTEN[art].name + ", " + n + " mal " + n + " Felder");
        $("brett").innerHTML = s.stand.replace(/./g, '<button type="button" class="zelle"></button>');
        zellen = Array.from($("brett").children);
        zellen.forEach(function (el, i) {
            el.dataset.feld = i;
            el.className = "zelle " + spiel.zellenKlasse(i, n);
        });
    }

    if (tag) {
        const titel = T.ARTEN[art].name + " vom " + T.kurzesDatum(tag);
        $("sud-titel").textContent = titel;
        document.title = titel + " - IT Wolf";
        $("wechsel-link").textContent = "Frei spielen";
        $("wechsel-link").href = art + ".html";
        const k = $("stufe-knopf");
        k.dataset.fest = "";
        k.removeAttribute("aria-haspopup");
        k.removeAttribute("aria-expanded");
        k.disabled = true;
        k.style.opacity = 1;
    } else {
        $("wechsel-link").textContent = "Rätsel des Tages";
        // "heute" statt Datum: stimmt auch, wenn die Seite ueber Mitternacht
        // offen bleibt.
        $("wechsel-link").href = art + ".html?tag=heute";
    }

    // ---------------------------------------------------------------
    // Anzeige

    function melde(text) { $("meldung").textContent = text; }
    const vorgabe = function (i) { return s.stand[i] !== spiel.leer; };

    function ort(i) { return spiel.ort ? spiel.ort(i) : "Zeile " + (Math.floor(i / n) + 1) + ", Spalte " + (i % n + 1); }

    function zeichne() {
        const falsch = spiel.fehler(s.eintraege), spielt = !s.fertig;
        zellen.forEach(function (el, i) {
            spiel.zeichneFeld(el, i);
            el.setAttribute("aria-label", ort(i) + ", " + spiel.inhalt(i)
                + (vorgabe(i) ? ", vorgegeben" : "") + (falsch.includes(i) ? ", verstößt gegen eine Regel" : ""));
            el.tabIndex = i === gewaehlt ? 0 : -1;
            const kl = el.classList;
            kl.toggle("eigen", !vorgabe(i));
            kl.toggle("gewaehlt", spielt && i === gewaehlt);
            kl.toggle("fehler", falsch.includes(i));
            kl.toggle("tippfeld", !!vorschlag && vorschlag.felder.includes(i));
            kl.toggle("grundfeld", !!vorschlag && (vorschlag.grund || []).includes(i));
        });
        if (spiel.zeichneRest) spiel.zeichneRest();
        $("zurueck").disabled = verlauf.length === 0;
        $("stufe-text").textContent = T.STUFEN[s.stufe];
        $("bedienung").hidden = s.fertig;
        $("geschafft").hidden = !s.fertig;
        $("pause").hidden = s.fertig;
        if (s.fertig) zeichneGeschafft();
        zeichneZeit();
    }

    function zeichneZeit() {
        const text = T.zeitText(s.sekunden);
        $("zeit").textContent = text;
        $("pause").setAttribute("aria-label", (pause ? "Weiterspielen" : "Pause") + ", Zeit " + text);
    }

    function zeichneGeschafft() {
        const zeit = T.zeitText(s.sekunden), fund = spiel.fund && spiel.fund(s);
        const teile = [T.STUFEN[s.stufe] + (fund ? " in " + zeit : "") + ", " + T.tippText(s.tipps) + "."];
        if (tag) {
            const serie = T.liesSerie(lies("raetsel-serie"));
            const laenge = T.serieAnzeige(serie, T.heute());
            if (!serie.tage[tag]) teile.push("Für die Serie zählt nur das Rätsel des Tages.");
            else if (laenge) teile.push(T.serienText(laenge) + (serie.laengste > laenge ? ", dein Rekord sind " + serie.laengste : "") + ".");
        }
        $("geschafft-titel").textContent = fund ? "Geschafft: " + fund : "Geschafft in " + zeit;
        $("geschafft-detail").textContent = teile.join(" ");
        $("geschafft-knopf").textContent = tag ? "Teilen" : "Neues Rätsel";
    }

    // ---------------------------------------------------------------
    // Zuege

    const gesperrt = function () { return s.fertig || pause; };

    // Vor jeder Aenderung aufrufen: merkt den Stand fuer "Zurueck".
    function merke() {
        const v = { eintraege: s.eintraege };
        (spiel.merkt || []).forEach(function (f) { v[f] = s[f].slice(); });
        verlauf.push(v);
        vorschlag = null;
        melde("");
    }

    function setzeZeichen(i, z) { s.eintraege = s.eintraege.slice(0, i) + z + s.eintraege.slice(i + 1); }

    function nimmZurueck() {
        if (gesperrt() || !verlauf.length) return;
        Object.assign(s, verlauf.pop());
        vorschlag = null;
        melde("");
        nachZug();
    }

    // Nach jeder Aenderung aufrufen: prueft auf Ende, speichert, zeichnet.
    function nachZug() {
        if (spiel.geloest ? spiel.geloest(s) : s.eintraege === s.loesung) {
            s.fertig = true;
            if (tag) {
                schreib("raetsel-serie", T.serieNachLoesen(T.liesSerie(lies("raetsel-serie")), tag, s.begonnenAm, T.heute(),
                    { sekunden: s.sekunden, tipps: s.tipps }));
            }
        } else if (!s.eintraege.includes(spiel.leer)) {
            melde("Alles ist ausgefüllt, aber etwas stimmt noch nicht. Ein Tipp zeigt dir die Stelle.");
        }
        speichere();
        zeichne();
    }

    // Erst erklaeren, beim zweiten Tippen auf denselben Tipp ausfuehren.
    function tipp() {
        if (gesperrt()) return;
        if (vorschlag) {
            const v = vorschlag;
            if (v.setzt || v.loescht !== undefined) {
                merke();
                gewaehlt = v.setzt ? v.setzt.feld : v.loescht;
                if (v.setzt) spiel.trageEin(v.setzt.feld, v.setzt.zahl);
                else setzeZeichen(v.loescht, spiel.leer);
                nachZug();
                return;
            }
            const satz = spiel.fuehreAus(v);
            vorschlag = null;
            if (satz) { nachZug(); if (!s.fertig) melde(satz); return; }
        }
        s.tipps++;
        const falsch = Array.from(s.eintraege).findIndex(function (z, i) { return z !== spiel.leer && z !== s.loesung[i]; });
        if (falsch >= 0) {
            gewaehlt = falsch;
            vorschlag = { felder: [falsch], loescht: falsch };
            melde(spiel.falsch ? spiel.falsch(s.eintraege[falsch])
                : "Die markierte " + s.eintraege[falsch] + " gehört nicht hierher. Noch einmal „Tipp“ löscht sie.");
        } else {
            vorschlag = spiel.denkschritt();
            if (vorschlag.setzt) gewaehlt = vorschlag.setzt.feld;
            melde(vorschlag.text + " " + (vorschlag.danach || "Noch einmal „Tipp“ trägt sie ein."));
        }
        speichere();
        zeichne();
        // Lange Tipps stehen am Handy sonst unter dem Bildrand
        $("meldung").scrollIntoView({ block: "nearest" });
    }

    // ---------------------------------------------------------------
    // Zeit und Pause

    function setzePause(an) {
        pause = an;
        $("decke").hidden = !an;
        $("brett").inert = an;
        $("pause-bild").setAttribute("d", an ? "M8 5l11 7-11 7z" : "M7 5h3.5v14H7zM13.5 5H17v14h-3.5z");
        zeichneZeit();
    }

    setInterval(function () {
        if (document.hidden || pause || s.fertig) return;
        s.sekunden++;
        zeichneZeit();
        if (s.sekunden % 10 === 0) speichere();
    }, 1000);
    document.addEventListener("visibilitychange", function () { if (document.hidden && !s.fertig) speichere(); });
    $("pause").addEventListener("click", function () { setzePause(!pause); });
    $("decke").addEventListener("click", function () { setzePause(false); });

    // ---------------------------------------------------------------
    // Neues Raetsel

    const menue = $("stufe-menue");
    let wunschStufe = null;

    function zeigeMenue(auf, frage) {
        menue.hidden = !auf;
        $("stufe-liste").hidden = !!frage;
        $("stufe-frage").hidden = !frage;
        if (!tag) $("stufe-knopf").setAttribute("aria-expanded", String(auf));
    }
    function neuesRaetsel(stufe) {
        zeigeMenue(false);
        starte(freierStand(stufe));
        speichere();
    }
    $("stufe-knopf").addEventListener("click", function () { zeigeMenue(menue.hidden); });
    $("stufe-liste").addEventListener("click", function (e) {
        const knopf = e.target.closest("[data-stufe]");
        if (!knopf) return;
        wunschStufe = knopf.dataset.stufe;
        if (T.angefangen(s)) { zeigeMenue(true, true); $("frage-ja").focus(); }
        else neuesRaetsel(wunschStufe);
    });
    $("frage-ja").addEventListener("click", function () { neuesRaetsel(wunschStufe); });
    $("frage-nein").addEventListener("click", function () { zeigeMenue(false); });
    document.addEventListener("click", function (e) { if (!menue.hidden && !e.target.closest(".modus")) zeigeMenue(false); });

    $("geschafft-knopf").addEventListener("click", function () {
        if (tag) T.teile(art, tag, s.stufe, s.sekunden, s.tipps, melde);
        else neuesRaetsel(s.stufe);
    });

    // ---------------------------------------------------------------
    // Eingabe

    $("brett").addEventListener("click", function (e) {
        const el = e.target.closest(".zelle");
        if (!el || gesperrt()) return;
        gewaehlt = +el.dataset.feld;
        if (spiel.tippeFeld) spiel.tippeFeld(gewaehlt);
        zeichne();
    });
    $("zurueck").addEventListener("click", nimmZurueck);
    $("tipp").addEventListener("click", tipp);

    function gitterNachbar(i, dr, dc) {
        const r = Math.floor(i / n) + dr, c = i % n + dc;
        return r >= 0 && r < n && c >= 0 && c < n ? r * n + c : i;
    }
    const PFEILE = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    document.addEventListener("keydown", function (e) {
        if (e.key === "Escape" && !menue.hidden) { zeigeMenue(false); if (!tag) $("stufe-knopf").focus(); return; }
        if (e.ctrlKey || e.metaKey || e.altKey || !menue.hidden || gesperrt()) return;
        if (e.target.closest && e.target.closest("input, textarea, select, [contenteditable]")) return;
        const p = PFEILE[e.key];
        if (p) {
            gewaehlt = spiel.nachbar ? spiel.nachbar(gewaehlt, p[0], p[1]) : gitterNachbar(gewaehlt, p[0], p[1]);
            zeichne();
            zellen[gewaehlt].focus({ preventScroll: true });
        } else if (!spiel.taste(e)) return;
        e.preventDefault();
    });

    return {
        get stand() { return s; },
        get gewaehlt() { return gewaehlt; },
        waehle: function (i) { gewaehlt = i; },
        vorgabe: vorgabe, gesperrt: gesperrt, merke: merke, setzeZeichen: setzeZeichen, nachZug: nachZug,
        zeichne: zeichne, melde: melde,
        los: function () {
            starte((tag ? T.liesTage(lies(art + "-tag"), art)[tag] : T.liesStand(lies(art + "-frei"), art))
                || (tag ? T.neuerStand(T.fuerTag(tag), tag, T.heute()) : freierStand("leicht")));
            speichere();
        },
    };
};
