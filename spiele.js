// Spiele-Seite: Vier gewinnt und Schiffe versenken gegen den Computer.
// Tic Tac Toe laeuft unveraendert ueber tictactoe.js (gleiche IDs wie frueher
// im Impressum, damit der Punktestand im Local Storage weitergilt).
//
// Beide Spiele sind in sich geschlossen (je eine IIFE) und reden mit der Seite
// nur ueber ihre IDs. Schwierigkeit kommt ueber das Ereignis "wahl", das
// bloecke.js am Wahlfeld feuert.

(function () {
    "use strict";

    // ---------------------------------------------------------------
    // Gemeinsames

    function ladeStand(schluessel, leer) {
        try {
            const roh = localStorage.getItem(schluessel);
            if (roh) {
                const s = JSON.parse(roh);
                const stand = {};
                Object.keys(leer).forEach(function (k) { stand[k] = +s[k] || 0; });
                return stand;
            }
        } catch (e) { /* Local Storage gesperrt -> bei 0 anfangen */ }
        return Object.assign({}, leer);
    }

    function speichereStand(schluessel, stand) {
        try { localStorage.setItem(schluessel, JSON.stringify(stand)); } catch (e) { }
    }

    function zufall(liste) {
        return liste[Math.floor(Math.random() * liste.length)];
    }

    function aufWahl(id, rueckruf) {
        const feld = document.getElementById(id);
        if (!feld) return;
        feld.addEventListener("wahl", function (e) {
            rueckruf(e.detail && e.detail.dataset ? e.detail.dataset.wert : null);
        });
        // Falls bloecke.js das Ereignis nicht feuert: Klick direkt auswerten.
        feld.addEventListener("click", function (e) {
            const knopf = e.target.closest("button[data-wert]");
            if (knopf) rueckruf(knopf.dataset.wert);
        });
    }

    // ---------------------------------------------------------------
    // Vier gewinnt
    //
    // Feld: 6 Zeilen x 7 Spalten, Zeile 0 ist oben. 0 = leer, 1 = du, 2 = Computer.
    // Computer: Negamax mit Alpha-Beta-Schnitt; die Suchtiefe ist die
    // Schwierigkeit. Einfach zieht zusaetzlich oft zufaellig.

    (function vierGewinnt() {
        const brett = document.getElementById("vier-brett");
        if (!brett) return;

        const ZEILEN = 6, SPALTEN = 7;
        const TIEFE = { einfach: 2, mittel: 5, schwer: 7 };
        const SPEICHER = "vier-scores";
        const info = document.getElementById("vier-info");

        let feld, amZug, vorbei, timer = null;
        let stufe = "mittel";
        let stand = ladeStand(SPEICHER, { sieg: 0, remis: 0, niederlage: 0 });

        // Zellen einmal anlegen, danach nur noch Klassen setzen.
        const zellen = [];
        for (let z = 0; z < ZEILEN; z++) {
            zellen.push([]);
            for (let s = 0; s < SPALTEN; s++) {
                const zelle = document.createElement("button");
                zelle.type = "button";
                zelle.className = "vier-zelle";
                zelle.dataset.spalte = s;
                zelle.setAttribute("aria-label", "Spalte " + (s + 1));
                zelle.addEventListener("click", function () { spielerZug(s); });
                zelle.addEventListener("mouseenter", function () { markiereSpalte(s); });
                brett.appendChild(zelle);
                zellen[z].push(zelle);
            }
        }
        brett.addEventListener("mouseleave", function () { markiereSpalte(-1); });

        function markiereSpalte(spalte) {
            for (let z = 0; z < ZEILEN; z++)
                for (let s = 0; s < SPALTEN; s++)
                    zellen[z][s].classList.toggle("spalte-hover", s === spalte);
        }

        function zeigeStand() {
            document.getElementById("vier-sieg").textContent = stand.sieg;
            document.getElementById("vier-remis").textContent = stand.remis;
            document.getElementById("vier-niederlage").textContent = stand.niederlage;
        }

        function sperren(an) {
            brett.classList.toggle("gesperrt", an);
        }

        function neuesSpiel() {
            if (timer) { clearTimeout(timer); timer = null; }
            feld = [];
            for (let z = 0; z < ZEILEN; z++) feld.push(new Array(SPALTEN).fill(0));
            amZug = 1;
            vorbei = false;
            sperren(false);
            zellen.forEach(function (reihe) {
                reihe.forEach(function (zelle) {
                    zelle.classList.remove("sieg");
                    zelle.textContent = "";
                    zelle.setAttribute("aria-label", "Spalte " + (+zelle.dataset.spalte + 1));
                });
            });
            info.textContent = "Du bist dran – wähle eine Spalte.";
        }

        // Unterste freie Zeile einer Spalte, -1 wenn voll.
        function freieZeile(f, s) {
            for (let z = ZEILEN - 1; z >= 0; z--) if (f[z][s] === 0) return z;
            return -1;
        }

        // Liefert die vier (oder mehr) Gewinnfelder, wenn der Stein bei (z,s) eine Reihe schliesst.
        function siegReihe(f, z, s) {
            const sp = f[z][s];
            const richtungen = [[0, 1], [1, 0], [1, 1], [1, -1]];
            for (const r of richtungen) {
                const reihe = [[z, s]];
                for (const vz of [1, -1]) {
                    let zz = z + r[0] * vz, ss = s + r[1] * vz;
                    while (zz >= 0 && zz < ZEILEN && ss >= 0 && ss < SPALTEN && f[zz][ss] === sp) {
                        reihe.push([zz, ss]);
                        zz += r[0] * vz; ss += r[1] * vz;
                    }
                }
                if (reihe.length >= 4) return reihe;
            }
            return null;
        }

        function voll(f) {
            return f[0].every(function (x) { return x !== 0; });
        }

        function setzeStein(z, s, sp) {
            feld[z][s] = sp;
            const stein = document.createElement("i");
            stein.className = "stein faellt " + (sp === 1 ? "du" : "pc");
            stein.style.setProperty("--fall", z + 1);
            zellen[z][s].textContent = "";
            zellen[z][s].appendChild(stein);
            zellen[z][s].setAttribute("aria-label", "Spalte " + (s + 1) + ", " + (sp === 1 ? "dein Stein" : "Stein des Computers"));
        }

        // Nach einem Zug: Sieg, Remis oder weiter? true = Spiel vorbei.
        function pruefe(z, s) {
            const reihe = siegReihe(feld, z, s);
            if (reihe) {
                vorbei = true;
                sperren(true);
                reihe.forEach(function (p) { zellen[p[0]][p[1]].classList.add("sieg"); });
                if (feld[z][s] === 1) { stand.sieg++; info.textContent = "Du hast gewonnen!"; }
                else { stand.niederlage++; info.textContent = "Der Computer hat gewonnen."; }
            } else if (voll(feld)) {
                vorbei = true;
                sperren(true);
                stand.remis++;
                info.textContent = "Unentschieden – das Brett ist voll.";
            }
            if (vorbei) { speichereStand(SPEICHER, stand); zeigeStand(); }
            return vorbei;
        }

        function spielerZug(s) {
            if (vorbei || amZug !== 1) return;
            const z = freieZeile(feld, s);
            if (z < 0) return;
            setzeStein(z, s, 1);
            if (pruefe(z, s)) return;
            amZug = 2;
            sperren(true);
            info.textContent = "Computer überlegt …";
            // Kurze Pause, damit der eigene Stein erst sichtbar faellt.
            timer = setTimeout(computerZug, 450);
        }

        function computerZug() {
            timer = null;
            if (vorbei) return;
            const s = besteSpalte(feld, stufe);
            const z = freieZeile(feld, s);
            setzeStein(z, s, 2);
            if (pruefe(z, s)) return;
            amZug = 1;
            sperren(false);
            info.textContent = "Du bist dran.";
        }

        // --- Computer --------------------------------------------------

        // Mitte zuerst pruefen: bessere Zuege frueh -> mehr Alpha-Beta-Schnitte.
        const REIHENFOLGE = [3, 2, 4, 1, 5, 0, 6];

        function bewerteFenster(a, b, c, d, sp) {
            let eigen = 0, fremd = 0;
            for (const x of [a, b, c, d]) {
                if (x === sp) eigen++;
                else if (x !== 0) fremd++;
            }
            if (eigen && fremd) return 0;
            if (eigen === 3) return 6;
            if (eigen === 2) return 2;
            if (fremd === 3) return -5;
            if (fremd === 2) return -2;
            return 0;
        }

        // Stellungswert aus Sicht von sp.
        function bewerte(f, sp) {
            let wert = 0;
            for (let z = 0; z < ZEILEN; z++) {
                if (f[z][3] === sp) wert += 3;
                else if (f[z][3] !== 0) wert -= 3;
            }
            for (let z = 0; z < ZEILEN; z++) {
                for (let s = 0; s < SPALTEN; s++) {
                    if (s + 3 < SPALTEN) wert += bewerteFenster(f[z][s], f[z][s + 1], f[z][s + 2], f[z][s + 3], sp);
                    if (z + 3 < ZEILEN) {
                        wert += bewerteFenster(f[z][s], f[z + 1][s], f[z + 2][s], f[z + 3][s], sp);
                        if (s + 3 < SPALTEN) wert += bewerteFenster(f[z][s], f[z + 1][s + 1], f[z + 2][s + 2], f[z + 3][s + 3], sp);
                        if (s - 3 >= 0) wert += bewerteFenster(f[z][s], f[z + 1][s - 1], f[z + 2][s - 2], f[z + 3][s - 3], sp);
                    }
                }
            }
            return wert;
        }

        function suche(f, tiefe, alpha, beta, sp) {
            let best = -Infinity, offen = false;
            for (const s of REIHENFOLGE) {
                const z = freieZeile(f, s);
                if (z < 0) continue;
                offen = true;
                f[z][s] = sp;
                let wert;
                // Fruehere Siege zaehlen mehr (+tiefe), spaetere Niederlagen weniger schlimm.
                if (siegReihe(f, z, s)) wert = 100000 + tiefe;
                else if (tiefe <= 1) wert = -bewerte(f, 3 - sp);
                else wert = -suche(f, tiefe - 1, -beta, -alpha, 3 - sp);
                f[z][s] = 0;
                if (wert > best) best = wert;
                if (best > alpha) alpha = best;
                if (alpha >= beta) break;
            }
            return offen ? best : 0;
        }

        function besteSpalte(f, stufeJetzt) {
            const moeglich = REIHENFOLGE.filter(function (s) { return freieZeile(f, s) >= 0; });

            // Sofortiger Sieg wird immer gesehen, auch auf Einfach.
            for (const s of moeglich) {
                const z = freieZeile(f, s);
                f[z][s] = 2;
                const sieg = siegReihe(f, z, s);
                f[z][s] = 0;
                if (sieg) return s;
            }
            if (stufeJetzt === "einfach" && Math.random() < 0.5) return zufall(moeglich);

            const tiefe = TIEFE[stufeJetzt] || TIEFE.mittel;
            let bester = -Infinity, kandidaten = [];
            for (const s of moeglich) {
                const z = freieZeile(f, s);
                f[z][s] = 2;
                const wert = -suche(f, tiefe - 1, -Infinity, Infinity, 1);
                f[z][s] = 0;
                if (wert > bester) { bester = wert; kandidaten = [s]; }
                else if (wert === bester) kandidaten.push(s);
            }
            return zufall(kandidaten);
        }

        // --- Bedienung -------------------------------------------------

        aufWahl("vier-stufe", function (wert) {
            if (wert && TIEFE[wert]) stufe = wert;
        });
        document.getElementById("vier-neu").addEventListener("click", neuesSpiel);
        document.getElementById("vier-punkte").addEventListener("click", function () {
            stand = { sieg: 0, remis: 0, niederlage: 0 };
            speichereStand(SPEICHER, stand);
            zeigeStand();
        });

        zeigeStand();
        neuesSpiel();
    })();

    // ---------------------------------------------------------------
    // Schiffe versenken
    //
    // 10 x 10, Flotte 5-4-3-3-2, Schiffe beruehren sich nicht (auch nicht
    // schraeg). Nach einem Treffer darf man noch einmal. Um ein versenktes
    // Schiff wird automatisch Wasser markiert - dort kann keins mehr liegen.
    //
    // Computer: "Einfach" schiesst zufaellig und sucht nach einem Treffer nur
    // die Nachbarfelder ab. "Schwer" rechnet aus, auf welchem Feld die noch
    // schwimmenden Schiffe am haeufigsten liegen koennten, und verfolgt
    // Treffer entlang der Linie.

    (function schiffeVersenken() {
        const gitterGegner = document.getElementById("meer-gegner");
        const gitterDu = document.getElementById("meer-du");
        if (!gitterGegner || !gitterDu) return;

        const N = 10;
        const FLOTTE = [5, 4, 3, 3, 2];
        const SPEICHER = "schiffe-scores";
        const info = document.getElementById("schiffe-info");
        const knopfMischen = document.getElementById("schiffe-mischen");

        let stufe = "schwer";
        let stand = ladeStand(SPEICHER, { sieg: 0, niederlage: 0 });
        let du, gegner, phase, timer = null;
        // phase: "start" (vor dem ersten Schuss), "du", "computer", "vorbei"

        function nachbarn(i, schraeg) {
            const z = Math.floor(i / N), s = i % N, liste = [];
            for (let dz = -1; dz <= 1; dz++) {
                for (let ds = -1; ds <= 1; ds++) {
                    if (!dz && !ds) continue;
                    if (!schraeg && dz && ds) continue;
                    const zz = z + dz, ss = s + ds;
                    if (zz >= 0 && zz < N && ss >= 0 && ss < N) liste.push(zz * N + ss);
                }
            }
            return liste;
        }

        // Flotte zufaellig setzen, ohne Beruehrung. Klappt fast immer im ersten
        // Anlauf; bei Pech wird komplett neu begonnen.
        function neueFlotte() {
            for (;;) {
                const belegt = new Array(N * N).fill(-1);
                const schiffe = [];
                let ok = true;
                for (let nr = 0; nr < FLOTTE.length && ok; nr++) {
                    const laenge = FLOTTE[nr];
                    let gesetzt = false;
                    for (let versuch = 0; versuch < 200 && !gesetzt; versuch++) {
                        const quer = Math.random() < 0.5;
                        const z = Math.floor(Math.random() * (quer ? N : N - laenge + 1));
                        const s = Math.floor(Math.random() * (quer ? N - laenge + 1 : N));
                        const felder = [];
                        for (let k = 0; k < laenge; k++) felder.push(quer ? z * N + s + k : (z + k) * N + s);
                        const frei = felder.every(function (i) {
                            return belegt[i] < 0 && nachbarn(i, true).every(function (j) { return belegt[j] < 0; });
                        });
                        if (frei) {
                            felder.forEach(function (i) { belegt[i] = nr; });
                            schiffe.push({ felder: felder, treffer: 0 });
                            gesetzt = true;
                        }
                    }
                    if (!gesetzt) ok = false;
                }
                if (ok) {
                    // schuss: 0 = offen, 1 = Wasser, 2 = Treffer; auto = Wasser durch Versenken
                    return { belegt: belegt, schiffe: schiffe, schuss: new Array(N * N).fill(0), auto: new Array(N * N).fill(false) };
                }
            }
        }

        function schwimmend(seite) {
            return seite.schiffe.filter(function (s) { return s.treffer < s.felder.length; }).length;
        }

        // Ein Schuss auf seite. Liefert "wasser", "treffer" oder "versenkt".
        function schiesse(seite, i) {
            const nr = seite.belegt[i];
            if (nr < 0) { seite.schuss[i] = 1; return "wasser"; }
            seite.schuss[i] = 2;
            const schiff = seite.schiffe[nr];
            schiff.treffer++;
            if (schiff.treffer < schiff.felder.length) return "treffer";
            schiff.felder.forEach(function (f) {
                nachbarn(f, true).forEach(function (j) {
                    if (seite.schuss[j] === 0) { seite.schuss[j] = 1; seite.auto[j] = true; }
                });
            });
            return "versenkt";
        }

        // --- Darstellung ----------------------------------------------

        function baueGitter(gitter, klickbar) {
            gitter.textContent = "";
            for (let i = 0; i < N * N; i++) {
                const feld = document.createElement(klickbar ? "button" : "span");
                if (klickbar) {
                    feld.type = "button";
                    feld.addEventListener("click", function () { spielerSchuss(i); });
                }
                feld.className = "meer-feld";
                feld.setAttribute("aria-label", String.fromCharCode(65 + (i % N)) + (Math.floor(i / N) + 1));
                gitter.appendChild(feld);
            }
        }

        function male(gitter, seite, offen, letzter) {
            const felder = gitter.children;
            for (let i = 0; i < N * N; i++) {
                const el = felder[i];
                const nr = seite.belegt[i];
                const versenkt = nr >= 0 && seite.schiffe[nr].treffer === seite.schiffe[nr].felder.length;
                el.className = "meer-feld";
                el.textContent = "";
                if (seite.schuss[i]) el.classList.add("beschossen");
                if (seite.schuss[i] === 2) {
                    el.classList.add(versenkt ? "versenkt" : "treffer");
                    el.textContent = "✕";
                } else if (seite.schuss[i] === 1) {
                    el.classList.add("wasser");
                    if (seite.auto[i]) el.classList.add("auto");
                } else if (nr >= 0 && offen) {
                    el.classList.add("schiff");
                }
                if (i === letzter) el.classList.add("letzter");
            }
        }

        function zeigeRest() {
            document.getElementById("schiffe-rest-gegner").textContent = "· " + schwimmend(gegner) + " von " + FLOTTE.length + " Schiffen übrig";
            document.getElementById("schiffe-rest-du").textContent = "· " + schwimmend(du) + " von " + FLOTTE.length + " Schiffen übrig";
        }

        function zeigeStand() {
            document.getElementById("schiffe-sieg").textContent = stand.sieg;
            document.getElementById("schiffe-niederlage").textContent = stand.niederlage;
        }

        function setzePhase(neu) {
            phase = neu;
            gitterGegner.parentElement.classList.toggle("gesperrt", phase === "computer" || phase === "vorbei");
            knopfMischen.disabled = phase !== "start";
        }

        // --- Ablauf ---------------------------------------------------

        function neuesSpiel() {
            if (timer) { clearTimeout(timer); timer = null; }
            du = neueFlotte();
            gegner = neueFlotte();
            male(gitterDu, du, true, -1);
            male(gitterGegner, gegner, false, -1);
            zeigeRest();
            setzePhase("start");
            info.textContent = "Du fängst an – schieß aufs Feld des Gegners.";
        }

        function mischen() {
            if (phase !== "start") return;
            du = neueFlotte();
            male(gitterDu, du, true, -1);
        }

        function ende(gewonnen) {
            setzePhase("vorbei");
            if (gewonnen) { stand.sieg++; info.textContent = "Gewonnen – du hast die ganze Flotte versenkt!"; }
            else { stand.niederlage++; info.textContent = "Verloren – der Computer hat deine Flotte versenkt."; }
            // Am Ende die restlichen gegnerischen Schiffe zeigen.
            male(gitterGegner, gegner, true, -1);
            speichereStand(SPEICHER, stand);
            zeigeStand();
        }

        function spielerSchuss(i) {
            if (phase !== "start" && phase !== "du") return;
            if (gegner.schuss[i]) return;
            if (phase === "start") setzePhase("du");
            const ergebnis = schiesse(gegner, i);
            male(gitterGegner, gegner, false, i);
            zeigeRest();
            if (!schwimmend(gegner)) { ende(true); return; }
            if (ergebnis === "versenkt") { info.textContent = "Versenkt! Du darfst noch einmal."; return; }
            if (ergebnis === "treffer") { info.textContent = "Treffer! Du darfst noch einmal."; return; }
            setzePhase("computer");
            info.textContent = "Wasser. Der Computer ist dran …";
            timer = setTimeout(computerSchuss, 700);
        }

        function computerSchuss() {
            timer = null;
            if (phase !== "computer") return;
            const i = waehleZiel();
            const ergebnis = schiesse(du, i);
            male(gitterDu, du, true, i);
            zeigeRest();
            if (!schwimmend(du)) { ende(false); return; }
            if (ergebnis !== "wasser") {
                info.textContent = ergebnis === "versenkt" ? "Der Computer hat ein Schiff versenkt …" : "Der Computer hat getroffen …";
                timer = setTimeout(computerSchuss, 800);
                return;
            }
            setzePhase("du");
            info.textContent = "Daneben. Du bist dran.";
        }

        // --- Computer --------------------------------------------------

        // Treffer auf Schiffe, die noch schwimmen.
        function offeneTreffer() {
            const liste = [];
            for (let i = 0; i < N * N; i++) {
                if (du.schuss[i] !== 2) continue;
                const s = du.schiffe[du.belegt[i]];
                if (s.treffer < s.felder.length) liste.push(i);
            }
            return liste;
        }

        function waehleZiel() {
            const offen = [];
            for (let i = 0; i < N * N; i++) if (!du.schuss[i]) offen.push(i);
            const treffer = offeneTreffer();

            if (stufe === "einfach") {
                if (treffer.length) {
                    const ziele = [];
                    treffer.forEach(function (t) {
                        nachbarn(t, false).forEach(function (j) { if (!du.schuss[j]) ziele.push(j); });
                    });
                    if (ziele.length) return zufall(ziele);
                }
                return zufall(offen);
            }

            if (treffer.length) {
                const ziele = verfolge(treffer);
                if (ziele.length) return zufall(ziele);
            }
            return dichteZiel(offen);
        }

        // Liegen mehrere Treffer in einer Linie, nur an deren Enden weiterschiessen.
        function verfolge(treffer) {
            if (treffer.length >= 2) {
                const zeilen = new Set(treffer.map(function (i) { return Math.floor(i / N); }));
                const spalten = new Set(treffer.map(function (i) { return i % N; }));
                const sortiert = treffer.slice().sort(function (a, b) { return a - b; });
                let enden = [];
                if (zeilen.size === 1) {
                    const a = sortiert[0], b = sortiert[sortiert.length - 1];
                    if (a % N > 0) enden.push(a - 1);
                    if (b % N < N - 1) enden.push(b + 1);
                } else if (spalten.size === 1) {
                    const a = sortiert[0], b = sortiert[sortiert.length - 1];
                    if (a >= N) enden.push(a - N);
                    if (b < N * (N - 1)) enden.push(b + N);
                }
                enden = enden.filter(function (j) { return !du.schuss[j]; });
                if (enden.length) return enden;
            }
            const ziele = [];
            treffer.forEach(function (t) {
                nachbarn(t, false).forEach(function (j) { if (!du.schuss[j] && ziele.indexOf(j) < 0) ziele.push(j); });
            });
            return ziele;
        }

        // Fuer jedes offene Feld zaehlen, wie viele Lagen der noch schwimmenden
        // Schiffe es abdecken koennten - das wahrscheinlichste Feld nehmen.
        function dichteZiel(offen) {
            const dichte = new Array(N * N).fill(0);
            const rest = du.schiffe.filter(function (s) { return s.treffer < s.felder.length; })
                .map(function (s) { return s.felder.length; });
            rest.forEach(function (laenge) {
                for (let z = 0; z < N; z++) {
                    for (let s = 0; s < N; s++) {
                        for (const quer of [true, false]) {
                            if (quer && s + laenge > N) continue;
                            if (!quer && z + laenge > N) continue;
                            const felder = [];
                            let passt = true;
                            for (let k = 0; k < laenge && passt; k++) {
                                const i = quer ? z * N + s + k : (z + k) * N + s;
                                if (du.schuss[i]) passt = false;
                                felder.push(i);
                            }
                            if (passt) felder.forEach(function (i) { dichte[i]++; });
                        }
                    }
                }
            });
            let max = -1, beste = [];
            offen.forEach(function (i) {
                if (dichte[i] > max) { max = dichte[i]; beste = [i]; }
                else if (dichte[i] === max) beste.push(i);
            });
            return zufall(beste.length ? beste : offen);
        }

        // --- Bedienung -------------------------------------------------

        aufWahl("schiffe-stufe", function (wert) {
            if (wert === "einfach" || wert === "schwer") stufe = wert;
        });
        knopfMischen.addEventListener("click", mischen);
        document.getElementById("schiffe-neu").addEventListener("click", neuesSpiel);

        baueGitter(gitterGegner, true);
        baueGitter(gitterDu, false);
        zeigeStand();
        neuesSpiel();
    })();
})();
