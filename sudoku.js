/*
  Oberflaeche des Sudokus. Regeln und Tipps: sudoku-logik.js, Tagesraetsel,
  Serie und Pruefung der Spielstaende: tagesraetsel.js.

  sudoku.html             freies Spielen, Stand in localStorage "sudoku-frei"
  sudoku.html?tag=DATUM   Raetsel dieses Tages, Staende in "sudoku-tag"
                          (je Tag einer), Serie in "raetsel-serie"
*/
(function () {
    "use strict";

    const L = SudokuLogik, T = Tagesraetsel;
    const $ = function (id) { return document.getElementById(id); };
    function lies(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
    function schreib(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }

    const params = new URLSearchParams(location.search);
    const tag = params.has("tag") ? T.gueltigerTag(params.get("tag"), T.heute()) : null;
    // "heute" oder ein unbrauchbares Datum in der Adresse gleich ersetzen, sonst wuerde ein
    // kopierter Link spaeter ein anderes Raetsel zeigen.
    if (tag && params.get("tag") !== tag) history.replaceState(null, "", location.pathname + "?tag=" + tag);

    let s = null;               // Spielstand, siehe Tagesraetsel.neuerStand
    let gewaehlt = 40;
    let notizModus = false;
    let pause = false;
    let verlauf = [];
    let vorschlag = null;       // offener Tipp: {felder, setzt?, streicht, loescht?}

    // ---------------------------------------------------------------
    // Laden und speichern

    function speichere() {
        if (!tag) { schreib("sudoku-frei", s); return; }
        // Frisch lesen: ein zweiter Tab kann einen anderen Tag offen haben.
        const tage = T.liesTage(lies("sudoku-tag"));
        tage[tag] = s;
        Object.keys(tage).filter(function (t) { return t !== tag; }).sort().reverse().slice(4)
            .forEach(function (t) { delete tage[t]; });
        schreib("sudoku-tag", tage);
    }

    function starte(stand) {
        s = stand;
        verlauf = [];
        vorschlag = null;
        notizModus = false;
        gewaehlt = Math.max(0, s.eintraege.indexOf("0"));
        setzePause(false);
        melde(s.fertig ? "" : "Tippe ein Feld an und dann eine Zahl.");
        zeichne();
    }

    // ---------------------------------------------------------------
    // Aufbau

    $("brett").innerHTML = Array.from({ length: 81 }, function (_, i) {
        const c = i % 9, r = Math.floor(i / 9);
        return '<button type="button" class="zelle' + (c === 2 || c === 5 ? " kante-rechts" : "") + (r === 2 || r === 5 ? " kante-unten" : "")
            + '" data-feld="' + i + '"></button>';
    }).join("");
    $("zahlen").innerHTML = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (z) {
        return '<button type="button" class="zahltaste" data-zahl="' + z + '"><span>' + z + "</span><small></small></button>";
    }).join("");
    const zellen = Array.from(document.querySelectorAll(".zelle"));
    const tasten = Array.from(document.querySelectorAll(".zahltaste"));

    if (tag) {
        $("sud-titel").textContent = "Sudoku vom " + T.kurzesDatum(tag);
        document.title = "Sudoku vom " + T.kurzesDatum(tag) + " - IT Wolf";
        $("wechsel-link").textContent = "Frei spielen";
        $("stufe-knopf").dataset.fest = "";
        $("stufe-knopf").removeAttribute("aria-haspopup");
        $("stufe-knopf").removeAttribute("aria-expanded");
        $("stufe-knopf").disabled = true;
        $("stufe-knopf").style.opacity = 1;
    } else {
        $("wechsel-link").textContent = "Rätsel des Tages";
        // "heute" statt Datum: stimmt auch, wenn die Seite ueber Mitternacht
        // offen bleibt (siehe oben, wird beim Laden zum Datum).
        $("wechsel-link").href = "sudoku.html?tag=heute";
    }

    // ---------------------------------------------------------------
    // Anzeige

    function melde(text) { $("meldung").textContent = text; }
    const ersetze = function (text, i, z) { return text.slice(0, i) + z + text.slice(i + 1); };
    const vorgabe = function (i) { return s.stand[i] !== "0"; };
    const zahlen = function (m) { return [1, 2, 3, 4, 5, 6, 7, 8, 9].filter(function (z) { return m & L.bit(z); }); };

    function zeichne() {
        const w = s.eintraege[gewaehlt], falsch = L.konflikte(s.eintraege);
        const tippfelder = vorschlag ? vorschlag.felder : [];
        zellen.forEach(function (el, i) {
            const z = s.eintraege[i], n = s.notizen[i];
            if (z !== "0") el.textContent = z;
            else if (n) el.innerHTML = '<span class="notizen">' + [1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (x) { return "<span>" + (n & L.bit(x) ? x : "") + "</span>"; }).join("") + "</span>";
            else el.textContent = "";
            el.setAttribute("aria-label", "Zeile " + (Math.floor(i / 9) + 1) + ", Spalte " + (i % 9 + 1) + ", "
                + (z !== "0" ? z + (vorgabe(i) ? ", vorgegeben" : "") : n ? "Notizen " + zahlen(n).join(" ") : "leer")
                + (falsch.includes(i) ? ", doppelt" : ""));
            el.tabIndex = i === gewaehlt ? 0 : -1;
            const kl = el.classList, spielt = !s.fertig;
            kl.toggle("eigen", !vorgabe(i));
            kl.toggle("gewaehlt", spielt && i === gewaehlt);
            kl.toggle("sichtlinie", spielt && L.NACHBARN[gewaehlt].includes(i));
            kl.toggle("gleiche-zahl", spielt && i !== gewaehlt && w !== "0" && z === w);
            kl.toggle("fehler", falsch.includes(i));
            kl.toggle("tippfeld", tippfelder.includes(i));
        });
        tasten.forEach(function (el, i) {
            const rest = Math.max(0, 9 - s.eintraege.split(String(i + 1)).length + 1);
            el.lastChild.textContent = rest;
            el.classList.toggle("aufgebraucht", rest === 0);
            el.setAttribute("aria-label", (i + 1) + ", noch " + rest);
        });
        $("notiz").setAttribute("aria-pressed", String(notizModus));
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
        const teile = [T.STUFEN[s.stufe] + ", " + T.tippText(s.tipps) + "."];
        if (tag) {
            const serie = T.liesSerie(lies("raetsel-serie"));
            const n = T.serieAnzeige(serie, T.heute());
            if (!serie.tage[tag]) teile.push("Für die Serie zählt nur das Rätsel des Tages.");
            else if (n) teile.push(T.serienText(n) + (serie.laengste > n ? ", dein Rekord sind " + serie.laengste : "") + ".");
        }
        $("geschafft-titel").textContent = "Geschafft in " + T.zeitText(s.sekunden);
        $("geschafft-detail").textContent = teile.join(" ");
        $("geschafft-knopf").textContent = tag ? "Teilen" : "Neues Rätsel";
    }

    // ---------------------------------------------------------------
    // Zuege

    const gesperrt = function () { return s.fertig || pause; };

    function merke() {
        verlauf.push({ eintraege: s.eintraege, notizen: s.notizen.slice() });
        vorschlag = null;
        melde("");
    }

    function trageEin(i, z) {
        s.eintraege = ersetze(s.eintraege, i, String(z));
        s.notizen[i] = 0;
        L.NACHBARN[i].forEach(function (j) { s.notizen[j] &= ~L.bit(z); });
    }

    function setze(z) {
        if (gesperrt()) return;
        if (vorgabe(gewaehlt)) { melde("Diese Zahl ist vorgegeben. Wähle ein anderes Feld."); return; }
        if (notizModus) {
            if (s.eintraege[gewaehlt] !== "0") { melde("Lösche erst die Zahl, dann kannst du hier Notizen machen."); return; }
            merke();
            s.notizen[gewaehlt] ^= L.bit(z);
        } else {
            merke();
            if (s.eintraege[gewaehlt] === String(z)) s.eintraege = ersetze(s.eintraege, gewaehlt, "0");
            else trageEin(gewaehlt, z);
        }
        nachZug();
    }

    function loesche() {
        if (gesperrt() || vorgabe(gewaehlt) || (s.eintraege[gewaehlt] === "0" && !s.notizen[gewaehlt])) return;
        merke();
        s.eintraege = ersetze(s.eintraege, gewaehlt, "0");
        s.notizen[gewaehlt] = 0;
        nachZug();
    }

    function nimmZurueck() {
        if (gesperrt() || !verlauf.length) return;
        const v = verlauf.pop();
        s.eintraege = v.eintraege;
        s.notizen = v.notizen;
        vorschlag = null;
        melde("");
        nachZug();
    }

    function nachZug() {
        if (s.eintraege === s.loesung) {
            s.fertig = true;
            if (tag) {
                schreib("raetsel-serie", T.serieNachLoesen(T.liesSerie(lies("raetsel-serie")), tag, s.begonnenAm, T.heute(),
                    { sekunden: s.sekunden, tipps: s.tipps }));
            }
        } else if (!s.eintraege.includes("0")) {
            melde("Alle Felder sind voll, aber etwas stimmt noch nicht. Ein Tipp zeigt dir die Stelle.");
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
                if (v.setzt) { gewaehlt = v.setzt.feld; trageEin(v.setzt.feld, v.setzt.zahl); }
                else { gewaehlt = v.loescht; s.eintraege = ersetze(s.eintraege, v.loescht, "0"); }
                nachZug();
                return;
            }
            // Gestrichenes merkt sich der Tippgeber auch ohne Notizen, sonst
            // kaeme immer wieder derselbe Tipp.
            const hatNotizen = v.streicht.some(function (x) { return s.notizen[x.feld] & L.bit(x.zahl); });
            if (hatNotizen) merke();
            v.streicht.forEach(function (x) {
                s.gestrichen[x.feld] |= L.bit(x.zahl);
                s.notizen[x.feld] &= ~L.bit(x.zahl);
            });
            vorschlag = null;
            if (hatNotizen) { nachZug(); melde("Gestrichen. Findest du jetzt den nächsten Schritt?"); return; }
        }
        s.tipps++;
        const falsch = Array.from(s.eintraege).findIndex(function (z, i) { return z !== "0" && z !== s.loesung[i]; });
        if (falsch >= 0) {
            gewaehlt = falsch;
            vorschlag = { felder: [falsch], loescht: falsch };
            melde("Die markierte " + s.eintraege[falsch] + " gehört nicht hierher. Noch einmal „Tipp“ löscht sie.");
        } else {
            const kand = L.kandidaten(s.eintraege).map(function (m, i) { return m & ~s.gestrichen[i]; });
            vorschlag = L.naechsterSchritt(s.eintraege, kand);
            if (vorschlag.setzt) gewaehlt = vorschlag.setzt.feld;
            const hatNotizen = vorschlag.streicht.some(function (x) { return s.notizen[x.feld] & L.bit(x.zahl); });
            melde(vorschlag.text + (vorschlag.setzt ? " Noch einmal „Tipp“ trägt sie ein."
                : hatNotizen ? " Noch einmal „Tipp“ streicht sie aus deinen Notizen." : " Noch einmal „Tipp“ zeigt den nächsten Schritt."));
        }
        speichere();
        zeichne();
    }

    // ---------------------------------------------------------------
    // Zeit und Pause

    function setzePause(an) {
        pause = an;
        $("decke").hidden = !an;
        $("brett").inert = an;
        $("pause-bild").setAttribute("d", an ? "M8 5l11 7-11 7z" : "M7 5h3.5v14H7zM13.5 5H17v14h-3.5z");
        if (s) zeichneZeit();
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
        starte(T.neuerStand(T.frei(stufe), null, T.heute()));
        speichere();
    }
    $("stufe-knopf").addEventListener("click", function () { zeigeMenue(menue.hidden); });
    $("stufe-liste").addEventListener("click", function (e) {
        const knopf = e.target.closest("[data-stufe]");
        if (!knopf) return;
        wunschStufe = knopf.dataset.stufe;
        const angefangen = !s.fertig && (s.eintraege !== s.stand || s.notizen.some(Boolean));
        if (angefangen) { zeigeMenue(true, true); $("frage-ja").focus(); }
        else neuesRaetsel(wunschStufe);
    });
    $("frage-ja").addEventListener("click", function () { neuesRaetsel(wunschStufe); });
    $("frage-nein").addEventListener("click", function () { zeigeMenue(false); });
    document.addEventListener("click", function (e) { if (!menue.hidden && !e.target.closest(".modus")) zeigeMenue(false); });

    $("geschafft-knopf").addEventListener("click", function () {
        if (tag) T.teile(tag, s.stufe, s.sekunden, s.tipps, melde);
        else neuesRaetsel(s.stufe);
    });

    // ---------------------------------------------------------------
    // Eingabe

    $("brett").addEventListener("click", function (e) {
        const el = e.target.closest(".zelle");
        if (!el || s.fertig) return;
        gewaehlt = +el.dataset.feld;
        zeichne();
    });
    $("zahlen").addEventListener("click", function (e) {
        const el = e.target.closest(".zahltaste");
        if (el) setze(+el.dataset.zahl);
    });
    $("notiz").addEventListener("click", function () { notizModus = !notizModus; zeichne(); });
    $("loeschen").addEventListener("click", loesche);
    $("zurueck").addEventListener("click", nimmZurueck);
    $("tipp").addEventListener("click", tipp);

    const PFEILE = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    document.addEventListener("keydown", function (e) {
        if (e.key === "Escape" && !menue.hidden) { zeigeMenue(false); if (!tag) $("stufe-knopf").focus(); return; }
        if (e.ctrlKey || e.metaKey || e.altKey || !menue.hidden || gesperrt()) return;
        if (e.target.closest && e.target.closest("input, textarea, select, [contenteditable]")) return;
        const p = PFEILE[e.key];
        if (p) {
            const r = Math.floor(gewaehlt / 9) + p[0], c = gewaehlt % 9 + p[1];
            if (r >= 0 && r < 9 && c >= 0 && c < 9) gewaehlt = r * 9 + c;
            zeichne();
            zellen[gewaehlt].focus({ preventScroll: true });
        } else if (/^[1-9]$/.test(e.key)) setze(+e.key);
        else if (e.key === "Delete" || e.key === "Backspace") loesche();
        else if (e.key === "n" || e.key === "N") { notizModus = !notizModus; zeichne(); }
        else return;
        e.preventDefault();
    });

    // ---------------------------------------------------------------
    // Los

    if (tag) {
        const gemerkt = T.liesTage(lies("sudoku-tag"))[tag];
        starte(gemerkt || T.neuerStand(T.fuerTag(tag), tag, T.heute()));
    } else {
        starte(T.liesStand(lies("sudoku-frei")) || T.neuerStand(T.frei("leicht"), null, T.heute()));
    }
    speichere();
})();
