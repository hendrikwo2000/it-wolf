// Tools: Kalorienrechner, Progressrechner, Quiz (Umbau Entwurf D, 02.12.2026).
//
// Komplett neu geschrieben. Die Rechenwege sind dieselben wie vorher:
// - Kalorien: Harris-Benedict, mal Aktivitaetsfaktor; Eiweiss 2 g/kg,
//   Fett 1 g/kg, Rest Kohlenhydrate; Abnehmen/Zunehmen = -/+ 400 kcal und
//   entsprechend -/+ 100 g Kohlenhydrate.
// - Progress: 1RM nach Brzycki (Gewicht * 36 / (37 - Wiederholungen)).
// Die alte Fassung hatte calculateProgression() und updateProgressBar()
// doppelt definiert und haengte an Bootstrap-Popovers; beides ist weg.
//
// Die Wahlfelder (Geschlecht, Aktivitaet, Ziel) schaltet bloecke.js um und
// meldet das per Ereignis "wahl".

(function () {
    const $ = (id) => document.getElementById(id);
    const zahlDe = (n, stellen = 0) =>
        Number(n).toLocaleString("de-DE", { minimumFractionDigits: stellen, maximumFractionDigits: stellen });

    // Zahlen laufen kurz hoch statt zu springen.
    function zaehlen(el, ziel) {
        const von = parseInt(String(el.dataset.wert || "0"), 10) || 0;
        el.dataset.wert = String(ziel);
        const reduziert = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (von === ziel || reduziert) {
            el.textContent = zahlDe(ziel);
            return;
        }
        const t0 = performance.now();
        cancelAnimationFrame(el._lauf);
        const schritt = (t) => {
            const p = Math.min((t - t0) / 450, 1);
            const e = 1 - Math.pow(1 - p, 3);
            el.textContent = zahlDe(Math.round(von + (ziel - von) * e));
            if (p < 1) el._lauf = requestAnimationFrame(schritt);
        };
        el._lauf = requestAnimationFrame(schritt);
        // Falls kein Bild gemalt wird (Tab im Hintergrund), trotzdem ankommen.
        setTimeout(() => { el.textContent = zahlDe(ziel); }, 600);
    }

    // ---------------------------------------------------------------
    // Kalorienrechner

    const AKTIV = [
        "<b>Kaum aktiv</b> – Arbeiten am Schreibtisch, wenig Bewegung im Alltag.",
        "<b>Leicht aktiv</b> – 1–3 × Sport pro Woche oder viel zu Fuß.",
        "<b>Mäßig aktiv</b> – 3–5 × Sport pro Woche.",
        "<b>Sehr aktiv</b> – 6–7 × Sport pro Woche oder körperliche Arbeit.",
        "<b>Extrem aktiv</b> – harte körperliche Arbeit plus tägliches Training.",
    ];

    const kal = $("kalorienrechner");
    if (kal) {
        const gewaehlt = (feld) => kal.querySelector(`[data-feld="${feld}"] .an`);

        function kalorien() {
            const aktivKnoepfe = Array.from(kal.querySelectorAll('[data-feld="aktiv"] button'));
            const stufe = aktivKnoepfe.indexOf(gewaehlt("aktiv"));
            $("aktiv-text").innerHTML = AKTIV[stufe] || "";

            const alter = parseFloat($("alter").value);
            const gewicht = parseFloat($("gewicht").value);
            const groesse = parseFloat($("groesse").value);
            const gueltig = alter >= 10 && alter <= 100 && gewicht >= 30 && gewicht <= 300 && groesse >= 100 && groesse <= 250;
            ["alter", "gewicht", "groesse"].forEach((id) => {
                const v = parseFloat($(id).value);
                const el = $(id);
                el.closest(".zahl").classList.toggle("falsch", !(v >= +el.min && v <= +el.max));
            });
            if (!gueltig) {
                ["r-kcal", "r-eiweiss", "r-kh", "r-fett"].forEach((id) => {
                    $(id).textContent = "–";
                    $(id).dataset.wert = "0";
                });
                return;
            }

            const grundumsatz = gewaehlt("geschlecht").dataset.wert === "m"
                ? 66.5 + 13.7 * gewicht + 5.0 * groesse - 6.8 * alter
                : 655.1 + 9.6 * gewicht + 1.8 * groesse - 4.7 * alter;
            const gesamt = Math.round(grundumsatz * parseFloat(gewaehlt("aktiv").dataset.wert));
            const ziel = parseInt(gewaehlt("ziel").dataset.wert, 10);
            const eiweiss = Math.round(gewicht * 2);
            const fett = Math.round(gewicht);
            const kh = Math.round((gesamt - (eiweiss * 4 + fett * 9)) / 4) + ziel / 4;

            zaehlen($("r-kcal"), gesamt + ziel);
            zaehlen($("r-eiweiss"), eiweiss);
            zaehlen($("r-kh"), kh);
            zaehlen($("r-fett"), fett);
            $("b-eiweiss").style.flexGrow = eiweiss * 4;
            $("b-kh").style.flexGrow = Math.max(kh, 0) * 4;
            $("b-fett").style.flexGrow = fett * 9;
        }

        kal.addEventListener("input", kalorien);
        kal.addEventListener("wahl", kalorien);
        kalorien();
    }

    // ---------------------------------------------------------------
    // Progressrechner

    const prog = $("progressrechner");
    if (prog) {
        const einsRm = (g, w) => (g * 36) / (37 - w);

        function progress() {
            const ag = parseFloat($("alt-gewicht").value);
            const aw = parseInt($("alt-wdh").value, 10);
            const ng = parseFloat($("neu-gewicht").value);
            const nw = parseInt($("neu-wdh").value, 10);
            // Brzycki kippt ab 37 Wiederholungen (Division durch 0) - darueber
            // ist die Schaetzung ohnehin sinnlos.
            const gut = ag > 0 && ng > 0 && aw > 0 && aw < 37 && nw > 0 && nw < 37;
            const pz = $("p-prozent");
            if (!gut) {
                pz.textContent = "–";
                pz.className = "";
                $("p-text").textContent = "Bitte gültige Zahlen eingeben (1–36 Wiederholungen).";
                $("p-alt").textContent = "–";
                $("p-neu").textContent = "–";
                return;
            }
            const a = einsRm(ag, aw);
            const n = einsRm(ng, nw);
            const p = ((n - a) / a) * 100;
            pz.textContent = (p >= 0 ? "+" : "−") + zahlDe(Math.abs(p), 1) + " %";
            pz.className = p >= 0 ? "plus" : "minus";
            $("p-text").textContent = p >= 0 ? "Fortschritt – du bist stärker geworden" : "Rückschritt – kein Drama, passiert";
            $("p-alt").textContent = zahlDe(a, 1) + " kg";
            $("p-neu").textContent = zahlDe(n, 1) + " kg";
        }

        prog.addEventListener("input", progress);
        progress();
    }

    // ---------------------------------------------------------------
    // Quiz

    const FRAGEN = [
        ["Wie viele Liter Wasser sollte ich am Tag trinken?", ["0 L", "1 L", "2–3 L", "10 L"], 2],
        ["Wie oft Krafttraining als Anfänger pro Woche?", ["1 ×", "2–3 ×", "5–6 ×", "7 ×"], 1],
        ["Wie viele Stunden sollte ich pro Nacht schlafen?", ["1 h", "3–6 h", "7–9 h", "12 h"], 2],
        ["Welche Makronährstoffe haben den höchsten thermischen Effekt?", ["Fette", "Kohlenhydrate", "Proteine", "Ballaststoffe"], 2],
        ["Welches Hormon ist entscheidend für Muskelaufbau?", ["Cortisol", "Testosteron", "Insulin", "Melatonin"], 1],
        ["Welche Superfoods enthalten die meisten Antioxidantien?", ["Kartoffeln", "Heidelbeeren", "Weizenbrot", "Gurken"], 1],
        ["Warum ist Schlaf so wichtig für den Muskelaufbau?", ["Schlaf hat keinen Einfluss", "Schlaf fördert die Regeneration und Testosteronproduktion", "Schlaf verringert die Muskelmasse", "Schlaf ist nur für Ausdauersportler wichtig"], 1],
        ["Wie kann ein starkes soziales Umfeld beim Erreichen von Gesundheitszielen helfen?", ["Durch gegenseitige Motivation und Unterstützung", "Durch Ablenkung vom Training", "Durch mehr soziale Verpflichtungen, die das Training erschweren", "Durch ständigen Wettbewerb, der zu Übertraining führt"], 0],
        ["Welche Regenerationsmethode wird oft unterschätzt?", ["Massage", "Ernährung", "Aktive Erholung wie Spaziergänge oder leichtes Radfahren", "Keine Bewegung nach dem Training"], 2],
        ["Welche soziale Gewohnheit kann die körperliche und geistige Gesundheit verbessern?", ["Regelmäßige Diskussionen über Ernährung", "Ein aktives soziales Umfeld mit Bewegung und gesundem Lebensstil", "Gemeinsames Fast-Food-Essen mit Freunden", "Stundenlanges Scrollen durch Social Media"], 1],
    ];

    const karte = $("quiz-karte");
    if (karte) {
        let nr = 0;
        let punkte = 0;

        // Alles per DOM statt innerHTML-Strings: die Fragen sind zwar fest, aber
        // so bleibt die Datei frei von Markup-Bau mit Text.
        function el(tag, klasse, text) {
            const e = document.createElement(tag);
            if (klasse) e.className = klasse;
            if (text !== undefined) e.textContent = text;
            return e;
        }

        function ende() {
            const pr = Math.round((punkte / FRAGEN.length) * 100);
            const satz = pr === 100 ? "Volle Punktzahl – du könntest das E-Book selbst schreiben."
                : pr >= 70 ? "Stark! Da sitzt schon einiges."
                : "Übung macht den Meister – im E-Book stehen alle Antworten.";
            const box = el("div", "quiz-ende quiz-wechsel");
            box.appendChild(el("p", "kicker", "Ergebnis"));
            box.appendChild(el("b", "", punkte + " / " + FRAGEN.length));
            box.appendChild(el("p", "", satz));
            const nochmal = el("button", "knopf", "Quiz wiederholen");
            nochmal.type = "button";
            nochmal.addEventListener("click", () => { nr = 0; punkte = 0; zeichnen(); });
            box.appendChild(nochmal);
            karte.replaceChildren(box);
        }

        function zeichnen() {
            if (nr >= FRAGEN.length) return ende();
            const [frage, antworten, richtig] = FRAGEN[nr];

            const kopf = el("div", "quiz-kopf");
            kopf.appendChild(el("span", "", "Frage " + (nr + 1) + " von " + FRAGEN.length));
            const stand = el("span", "", punkte + (punkte === 1 ? " Punkt" : " Punkte"));
            kopf.appendChild(stand);

            const leiste = el("div", "quiz-fortschritt");
            const balken = el("i");
            balken.style.width = (nr / FRAGEN.length) * 100 + "%";
            leiste.appendChild(balken);

            const inhalt = el("div", "quiz-wechsel");
            inhalt.appendChild(el("p", "quiz-frage", frage));
            const liste = el("div", "quiz-antworten");
            const knoepfe = antworten.map((text, i) => {
                const b = el("button", "quiz-antwort");
                b.type = "button";
                b.appendChild(el("i", "", "ABCD"[i]));
                b.appendChild(el("span", "", text));
                liste.appendChild(b);
                return b;
            });
            inhalt.appendChild(liste);

            const fuss = el("div", "quiz-fuss");
            const weiter = el("button", "knopf voll", nr === FRAGEN.length - 1 ? "Ergebnis zeigen →" : "Nächste Frage →");
            weiter.type = "button";
            weiter.hidden = true;
            weiter.addEventListener("click", () => { nr++; zeichnen(); });
            fuss.appendChild(weiter);

            knoepfe.forEach((b, i) => b.addEventListener("click", () => {
                knoepfe.forEach((x, j) => {
                    x.disabled = true;
                    x.classList.add(j === richtig ? "richtig" : j === i ? "falsch" : "blass");
                });
                if (i === richtig) punkte++;
                stand.textContent = punkte + (punkte === 1 ? " Punkt" : " Punkte");
                weiter.hidden = false;
                weiter.focus({ preventScroll: true });
            }));

            karte.replaceChildren(kopf, leiste, inhalt, fuss);
            requestAnimationFrame(() => { balken.style.width = ((nr + 1) / FRAGEN.length) * 100 + "%"; });
        }

        zeichnen();
    }
})();
