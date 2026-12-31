/*
  Gatter-Seite: Schaltplan ohne Beschriftung, aus Messungen erschliesst man die
  Gatterarten. Regeln und Tipps: gatter-logik.js, alles Gemeinsame der
  Knobel-Seiten: raetsel-rahmen.js. Eigen sind der gezeichnete Plan, die
  Messungen und die Notizen (Bitmasken je Gatter).
*/
(function () {
    "use strict";

    const L = GatterLogik;
    const $ = function (id) { return document.getElementById(id); };
    const B = 340, H = 300, GB = 48, GH = 58;       // Zeichenflaeche und Gatter
    let notizModus = false;
    let messung = 0;                                // im Plan gezeigte Messung

    const artenDes = function (plan) { return [1, 2, 3, 4, 5].slice(0, plan.arten); };
    const symbol = function (z) { return L.ARTEN[z].symbol + (L.ARTEN[z].kreis ? "○" : ""); };

    // ---------------------------------------------------------------
    // Plan zeichnen. Jede Leitung laeuft waagerecht aus ihrer Quelle, in einer
    // eigenen Spur senkrecht und dann waagerecht zu den Gattern.

    function hoehen(n) { return Array.from({ length: n }, function (_, i) { return n === 4 ? [20, 108, 192, 280][i] : (i + 0.5) * H / n; }); }

    function lege(plan) {
        const ort = [];                             // je Leitung: Quelle x, y
        const x0 = 28, lampeX = B - 16;
        const frei = lampeX - 13 - x0 - plan.spalten.length * GB;
        const gewicht = plan.spalten.map(function (_, i) { return i === 0 ? plan.ein + 0.5 : plan.spalten[i - 1] + 2; }).concat(2.5);
        const summe = gewicht.reduce(function (a, b) { return a + b; });
        hoehen(plan.ein).forEach(function (y) { ort.push({ x: x0, y: y, spalte: 0 }); });
        const gatter = [];
        let x = x0;
        plan.spalten.forEach(function (n, s) {
            x += frei * gewicht[s] / summe;
            hoehen(n).forEach(function (y) {
                gatter.push({ x: x, y: y, spalte: s });
                ort.push({ x: x + GB, y: y, spalte: s + 1 });
            });
            x += GB;
        });
        return { ort: ort, gatter: gatter, lampeX: lampeX };
    }

    function zeichnePlan(plan) {
        const o = lege(plan), ein = plan.ein, teile = [];
        const pins = o.ort.map(function () { return []; });
        plan.g.forEach(function (e, i) {
            // Obere Leitung an den oberen Anschluss, dann kreuzt sich weniger
            e.slice().sort(function (a, b) { return o.ort[a].y - o.ort[b].y; }).forEach(function (l, k) {
                pins[l].push({ x: o.gatter[i].x, y: o.gatter[i].y + (k ? 14 : -14) });
            });
        });
        const lampen = plan.spalten[plan.spalten.length - 1];
        o.ort.forEach(function (q, l) {
            const pruef = plan.sicht.indexOf(l) >= lampen;
            const mit = o.ort.filter(function (x) { return x.spalte === q.spalte; });
            const spur = q.x + (pruef || mit.some(function (x) { return plan.sicht.indexOf(o.ort.indexOf(x)) >= lampen; }) ? 26 : 12) + mit.indexOf(q) * 6;
            let d = "", punkte = "";
            if (!pins[l].length) d = "M" + q.x + " " + q.y + "H" + (o.lampeX - 13);
            else {
                const ys = pins[l].map(function (p) { return p.y; }).concat(q.y), oben = Math.min.apply(null, ys), unten = Math.max.apply(null, ys);
                d = "M" + q.x + " " + q.y + "H" + spur + "M" + spur + " " + oben + "V" + unten
                    + pins[l].map(function (p) { return "M" + spur + " " + p.y + "H" + p.x; }).join("");
                punkte = ys.filter(function (y) { return y !== oben && y !== unten; })
                    .map(function (y) { return '<circle class="knoten" cx="' + spur + '" cy="' + y + '" r="3"/>'; }).join("");
            }
            teile.push('<g class="leitung" data-leitung="' + l + '"><path d="' + d + '"/>' + punkte
                + (pruef ? '<circle class="pruef" cx="' + (q.x + 16) + '" cy="' + q.y + '" r="7"/><text class="pruef-name" x="' + (q.x + 16) + '" y="' + (q.y + 18) + '">P</text>' : "")
                + '<text class="wert" x="' + (q.x + (pruef ? 16 : l < ein ? 6 : 9)) + '" y="' + (q.y + (pruef ? 3.5 : -7)) + '"></text>'
                + (l < ein ? '<text class="ein-name" x="13" y="' + (q.y + 6) + '">' + "ABCD"[l] + "</text>" : "")
                + (pins[l].length ? "" : '<g class="lampe" transform="translate(' + o.lampeX + " " + q.y + ')"><circle r="13"/><path d="M-9-9L9 9M9-9L-9 9"/></g>')
                + "</g>");
        });
        o.gatter.forEach(function (g, i) {
            teile.push('<g class="zelle gatter-feld" role="button" data-feld="' + i + '" transform="translate(' + g.x + " " + (g.y - GH / 2) + ')">'
                + '<rect class="kasten" width="' + GB + '" height="' + GH + '" rx="7"/><text class="nr" x="6" y="13">' + (i + 1) + "</text>"
                + '<text class="art" x="' + GB / 2 + '" y="' + (GH / 2 + 9) + '"></text><text class="gatter-notiz" x="' + GB / 2 + '"></text>'
                + '<circle class="kreis" cx="' + (GB + 4) + '" cy="' + GH / 2 + '" r="4"/></g>');
        });
        return '<svg viewBox="0 0 ' + B + " " + H + '">' + teile.join("") + "</svg>";
    }

    // vollbild.css passt den Plan in den Platz ueber den Messungen ein
    new ResizeObserver(function () {
        $("brett").style.setProperty("--tabelle", $("messungen").offsetHeight + "px");
    }).observe($("messungen"));

    // ---------------------------------------------------------------
    // Messungen: je Messung ein Knopf, untereinander ihre Werte

    function namenDerSicht(plan) {
        const n = plan.spalten[plan.spalten.length - 1];
        return plan.sicht.map(function (_, i) { return i >= n ? "P" : n > 1 ? "L" + (i + 1) : "L"; });
    }

    function baueMessungen(plan) {
        const sicht = namenDerSicht(plan), ein = Array.from("ABCD".slice(0, plan.ein));
        const spalte = function (kopf, a, b) {
            return "<b>" + kopf + "</b>" + a.map(function (x) { return "<span>" + x + "</span>"; }).join("")
                + b.map(function (x, i) { return '<span class="aus' + (i ? "" : " erste") + '">' + x + "</span>"; }).join("");
        };
        $("messungen").innerHTML = '<div class="messung-namen" aria-hidden="true">' + spalte("", ein, sicht) + "</div>"
            + plan.mess.map(function (m, i) {
                const text = "Messung " + (i + 1) + ": " + ein.map(function (x, k) { return x + " " + m[0][k]; })
                    .concat(sicht.map(function (x, k) { return x.replace("L", "Lampe ").replace("P", "Prüfpunkt").trim() + " " + m[1][k]; })).join(", ");
                return '<button type="button" class="messung" data-messung="' + i + '" data-text="' + text + '">' + spalte(i + 1, Array.from(m[0]), Array.from(m[1])) + "</button>";
            }).join("");
    }

    function baueTasten(plan) {
        $("zahlen").style.setProperty("--arten", plan.arten);
        $("zahlen").innerHTML = artenDes(plan).map(function (z) {
            return '<button type="button" class="zahltaste" data-zahl="' + z + '"><span>' + symbol(z) + "</span><small>" + L.ARTEN[z].name + "</small></button>";
        }).join("");
        $("arten").innerHTML = artenDes(plan).map(function (z) {
            return "<li><b>" + symbol(z) + " " + L.ARTEN[z].name + "</b> liefert " + L.ARTEN[z].satz + ".</li>";
        }).join("");
    }

    function zeichneRest() {
        const s = R.stand, w = L.werte(s.plan, s.eintraege, messung), falsch = L.verstoesse(s.plan, s.eintraege);
        document.querySelectorAll("#brett .leitung").forEach(function (el) {
            const x = w[+el.dataset.leitung];
            el.classList.toggle("an", x === 1);
            el.classList.toggle("aus", x === 0);
            el.querySelector(".wert").textContent = x === null ? "" : x;
        });
        document.querySelectorAll(".messung").forEach(function (el, i) {
            el.setAttribute("aria-pressed", String(i === messung));
            el.classList.toggle("passt-nicht", falsch.includes(i));
            el.setAttribute("aria-label", el.dataset.text + (falsch.includes(i) ? ", passt nicht zu deinen Gattern" : ""));
        });
        $("notiz").setAttribute("aria-pressed", String(notizModus));
    }

    // ---------------------------------------------------------------

    const R = RaetselRahmen({
        art: "gatter",
        start: "Tippe ein Gatter an und wähle seine Art. Tippe auf eine Messung, dann zeigt der Plan ihre Werte.",
        merkt: ["notizen"],
        leer: ".",
        baue: function (s) {
            messung = 0;
            $("brett").innerHTML = zeichnePlan(s.plan);
            const mass = $("brett").firstChild.viewBox.baseVal;
            $("brett").style.setProperty("--form", mass.width / mass.height);
            baueMessungen(s.plan);
            baueTasten(s.plan);
            return Array.from(document.querySelectorAll("#brett .zelle"));
        },
        ort: function (i) { return "Gatter " + (i + 1); },
        nachbar: function (i, dr, dc) {
            const g = lege(R.stand.plan).gatter;
            const ziele = g.map(function (x, k) { return k; }).filter(function (k) {
                return dc ? g[k].spalte === g[i].spalte + dc : g[k].spalte === g[i].spalte && k === i + dr;
            });
            return ziele.length ? ziele.reduce(function (a, b) { return Math.abs(g[b].y - g[i].y) < Math.abs(g[a].y - g[i].y) ? b : a; }) : i;
        },
        fehler: function () { return []; },
        inhalt: function (i) {
            const s = R.stand, n = artenDes(s.plan).filter(function (z) { return s.notizen[i] & L.bit(z); });
            return s.eintraege[i] !== "." ? L.ARTEN[s.eintraege[i]].name
                : n.length ? "Notizen " + n.map(function (z) { return L.ARTEN[z].name; }).join(" ") : "leer";
        },
        zeichneFeld: function (el, i) {
            const s = R.stand, z = s.eintraege[i];
            const n = z === "." ? artenDes(s.plan).filter(function (x) { return s.notizen[i] & L.bit(x); }).map(symbol) : [];
            el.querySelector(".art").textContent = z !== "." ? L.ARTEN[z].symbol : n.length ? "" : "?";
            // Hoechstens zwei Notizen je Zeile, sonst passen sie nicht ins Gatter
            const zeilen = [n.slice(0, 2), n.slice(2, 4), n.slice(4)].filter(function (x) { return x.length; });
            el.querySelector(".gatter-notiz").innerHTML = zeilen.map(function (x, k) {
                return '<tspan x="' + GB / 2 + '" y="' + (GH / 2 + 6 + (k - (zeilen.length - 1) / 2) * 14) + '">' + x.join(" ") + "</tspan>";
            }).join("");
            el.classList.toggle("leer", z === ".");
            el.classList.toggle("umgekehrt", z !== "." && L.ARTEN[z].kreis);
        },
        zeichneRest: zeichneRest,
        taste: function (e) {
            if (/^[1-5]$/.test(e.key) && +e.key <= R.stand.plan.arten) setze(+e.key);
            else if (e.key === "Delete" || e.key === "Backspace") loesche();
            else if (e.key === "n" || e.key === "N") schalteNotiz();
            else return false;
            return true;
        },
        falsch: function (z) { return "Das markierte " + L.ARTEN[z].name + " gehört nicht hierher. Noch einmal „Tipp“ löscht es."; },
        denkschritt: function () {
            const s = R.stand, v = L.naechsterSchritt(s.plan, s.eintraege, s.gestrichen);
            if (v.messung !== undefined) messung = v.messung;
            v.danach = v.setzt ? "Noch einmal „Tipp“ setzt es ein."
                : streichtNotizen(v) ? "Noch einmal „Tipp“ streicht das aus deinen Notizen." : "Noch einmal „Tipp“ zeigt den nächsten Schritt.";
            return v;
        },
        trageEin: trageEin,
        // Gestrichenes merkt sich der Tippgeber auch ohne Notizen, sonst kaeme
        // immer wieder derselbe Tipp.
        fuehreAus: function (v) {
            const s = R.stand, sichtbar = streichtNotizen(v);
            if (sichtbar) R.merke();
            v.streicht.forEach(function (x) {
                s.gestrichen[x.feld] |= L.bit(x.zahl);
                s.notizen[x.feld] &= ~L.bit(x.zahl);
            });
            return sichtbar ? "Gestrichen. Findest du jetzt den nächsten Schritt?" : null;
        },
    });
    if (!R) return;

    function streichtNotizen(v) {
        return v.streicht.some(function (x) { return R.stand.notizen[x.feld] & L.bit(x.zahl); });
    }

    function trageEin(i, z) {
        R.setzeZeichen(i, String(z));
        R.stand.notizen[i] = 0;
    }

    function setze(z) {
        const s = R.stand, i = R.gewaehlt;
        if (R.gesperrt()) return;
        if (R.vorgabe(i)) { R.melde("Dieses Gatter ist vorgegeben. Wähle ein anderes."); return; }
        if (notizModus) {
            if (s.eintraege[i] !== ".") { R.melde("Lösche erst das Gatter, dann kannst du hier Notizen machen."); return; }
            R.merke();
            s.notizen[i] ^= L.bit(z);
        } else {
            R.merke();
            if (s.eintraege[i] === String(z)) R.setzeZeichen(i, ".");
            else trageEin(i, z);
        }
        R.nachZug();
    }

    function loesche() {
        const s = R.stand, i = R.gewaehlt;
        if (R.gesperrt() || R.vorgabe(i) || (s.eintraege[i] === "." && !s.notizen[i])) return;
        R.merke();
        R.setzeZeichen(i, ".");
        s.notizen[i] = 0;
        R.nachZug();
    }

    function schalteNotiz() { notizModus = !notizModus; R.zeichne(); }

    $("zahlen").addEventListener("click", function (e) {
        const el = e.target.closest(".zahltaste");
        if (el) setze(+el.dataset.zahl);
    });
    $("messungen").addEventListener("click", function (e) {
        const el = e.target.closest(".messung");
        if (el) { messung = +el.dataset.messung; R.zeichne(); }
    });
    $("notiz").addEventListener("click", schalteNotiz);
    $("loeschen").addEventListener("click", loesche);

    R.los();
})();
