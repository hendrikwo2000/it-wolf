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
        const stand = T.liesTage(lies("sudoku-tag"))[tag];
        const n = T.serieAnzeige(T.liesSerie(lies("raetsel-serie")), tag);
        const serie = n ? " " + T.serienText(n) + "." : "";
        const fertig = !!stand && stand.fertig;
        const angefangen = !!stand && !fertig && (stand.eintraege !== stand.stand || stand.notizen.some(Boolean));

        $("tag-datum").textContent = "Rätsel des Tages, " + T.kurzesDatum(tag);
        $("tag-titel").textContent = T.ARTEN[r.art];
        $("tag-text").textContent = (fertig
            ? "Geschafft in " + T.zeitText(stand.sekunden) + ", " + T.tippText(stand.tipps) + "."
            : T.STUFEN[r.stufe] + ".") + serie;
        $("tag-knopf").hidden = fertig;
        $("tag-knopf").textContent = angefangen ? "Weiter" : "Lösen";
        $("tag-teilen").hidden = !fertig;
        $("tag-teilen").onclick = function () {
            T.teile(tag, stand.stufe, stand.sekunden, stand.tipps, function (text) { $("tag-meldung").textContent = text; });
        };
        $("tag-mini").innerHTML = Array.from(stand ? stand.eintraege : r.stand, function (z) {
            return z === "0" ? "<i></i>" : '<i class="belegt"></i>';
        }).join("");

        const frei = T.liesStand(lies("sudoku-frei"));
        const freiOffen = !!frei && !frei.fertig && (frei.eintraege !== frei.stand || frei.notizen.some(Boolean));
        $("sudoku-text").textContent = freiOffen
            ? "Weiterspielen: " + T.STUFEN[frei.stufe] + ", " + T.zeitText(frei.sekunden)
            : "Drei Stufen, immer ohne Raten lösbar";

        const raum = lies("spiele-raum");
        $("raum-offen").hidden = !raum;
        if (raum) $("raum-text").textContent = "Raum " + raum + " ist noch offen";
    }

    zeichne();
    // Zurueck-Taste und Tagwechsel: der Stand kann sich geaendert haben.
    window.addEventListener("pageshow", function (e) { if (e.persisted) zeichne(); });
    document.addEventListener("visibilitychange", function () { if (!document.hidden) zeichne(); });
})();
