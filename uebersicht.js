/*
  Uebersicht der Spiele: fuellt die Karte "Raetsel des Tages", merkt
  angefangene Raetsel und zeigt einen noch offenen Duell-Raum.
*/
(function () {
    "use strict";

    const T = Tagesraetsel;
    const $ = function (id) { return document.getElementById(id); };
    function lies(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }

    function zeichne() {
        const tag = T.heute(), r = T.fuerTag(tag);
        const stand = T.liesTage(lies(r.art + "-tag"), r.art)[tag];
        const n = T.serieAnzeige(T.liesSerie(lies("raetsel-serie")), tag);
        const serie = n ? " " + T.serienText(n) + "." : "";
        const fertig = !!stand && stand.fertig;

        $("tag-datum").textContent = "Rätsel des Tages, " + T.kurzesDatum(tag);
        $("tag-titel").textContent = T.ARTEN[r.art].name;
        $("tag-text").textContent = (fertig
            ? "Geschafft in " + T.zeitText(stand.sekunden) + ", " + T.tippText(stand.tipps) + "."
            : T.STUFEN[r.stufe] + ".") + serie;
        $("tag-knopf").hidden = fertig;
        $("tag-knopf").setAttribute("href", r.art + ".html?tag=heute");
        $("tag-knopf").textContent = T.angefangen(stand) ? "Weiter" : "Lösen";
        $("tag-teilen").hidden = !fertig;
        $("tag-teilen").onclick = function () {
            T.teile(r.art, tag, stand.stufe, stand.sekunden, stand.tipps, function (text) { $("tag-meldung").textContent = text; });
        };
        const felder = stand ? stand.eintraege : r.stand;
        $("tag-mini").style.setProperty("--n", Math.round(Math.sqrt(felder.length)));
        // Ein Schaltplan passt nicht ins kleine Gitter, dort steht das Zeichen der Kachel
        if (r.art === "gatter") $("tag-mini").innerHTML = document.querySelector('.kachel[href="gatter.html"] svg').outerHTML;
        else $("tag-mini").innerHTML = Array.from(felder, function (z) {
            return z === T.ARTEN[r.art].leer || (r.art === "nonogramm" && z === "0") ? "<i></i>" : '<i class="belegt' + (r.art === "binaer" && z === "0" ? " schwach" : "") + '"></i>';
        }).join("");

        // Kacheln: angefangene freie Raetsel statt der Beschreibung
        document.querySelectorAll(".kachel [data-art]").forEach(function (el) {
            const frei = T.liesStand(lies(el.dataset.art + "-frei"), el.dataset.art);
            el.dataset.text = el.dataset.text || el.textContent;
            el.textContent = T.angefangen(frei) ? "Weiterspielen: " + T.STUFEN[frei.stufe] + ", " + T.zeitText(frei.sekunden) : el.dataset.text;
        });

        const raum = lies("spiele-raum");
        $("raum-offen").hidden = !raum;
        if (raum) $("raum-text").textContent = "Raum " + raum + " ist noch offen";
    }

    zeichne();
    // Zurueck-Taste und Tagwechsel: der Stand kann sich geaendert haben.
    window.addEventListener("pageshow", function (e) { if (e.persisted) zeichne(); });
    document.addEventListener("visibilitychange", function () { if (!document.hidden) zeichne(); });
})();
