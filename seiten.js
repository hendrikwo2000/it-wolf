// Nuetzliche Seiten: Favoriten, Suche, Zaehler (Entwurf D, 02.12.2026).
//
// Favoriten liegen wie bisher im localStorage unter "fav-<data-id>" - wer
// schon Favoriten hatte, behaelt sie. Der alte Favoriten-Code in index.js
// sucht nach .card und den alten IDs und laeuft hier ins Leere; das ist
// gewollt und harmlos.
//
// Admin-Seiten stecken in .eintrag-Huellen mit toggleSecret/toggleEntwickler.
// index.js schaltet deren style.display zwischen "none" und "block" um. Ein
// MutationObserver bekommt das mit und zaehlt neu.

(function () {
    const main = document.querySelector("main.bloecke");
    if (!main) return;

    const reihe = document.getElementById("favoriten-reihe");
    const favBlock = document.getElementById("favoriten");
    const favZahl = document.getElementById("favoriten-zahl");
    const suche = document.getElementById("seitensuche");
    const nichts = document.getElementById("nichts-gefunden");
    const eintraege = Array.from(main.querySelectorAll(".kategorie .eintrag"));

    function istFavorit(id) {
        try { return localStorage.getItem("fav-" + id) === "true"; } catch (e) { return false; }
    }

    function favoritSetzen(id, an) {
        try { localStorage.setItem("fav-" + id, an ? "true" : "false"); } catch (e) { /* privat */ }
    }

    // Admin versteckt (inline display:none von index.js), unabhaengig von der Suche.
    function freigeschaltet(eintrag) {
        return eintrag.style.display !== "none";
    }

    function sichtbar(eintrag) {
        return freigeschaltet(eintrag) && !eintrag.classList.contains("weg");
    }

    function sterneSetzen() {
        main.querySelectorAll(".favstern").forEach(function (stern) {
            const halter = stern.closest("[data-id]");
            if (!halter) return;
            const an = istFavorit(halter.dataset.id);
            stern.setAttribute("aria-pressed", an ? "true" : "false");
            stern.setAttribute("aria-label", an ? "Favorit entfernen" : "Als Favorit merken");
        });
    }

    function favoritenZeichnen() {
        reihe.textContent = "";
        let anzahl = 0;
        eintraege.forEach(function (eintrag) {
            const zeile = eintrag.querySelector(".zeile");
            const id = zeile.dataset.id;
            if (!istFavorit(id) || !freigeschaltet(eintrag)) return;
            anzahl++;
            const link = zeile.querySelector(".zeile-link");
            const pille = document.createElement("div");
            pille.className = "favpille";
            pille.dataset.id = id;
            const a = document.createElement("a");
            a.href = link.href;
            a.target = "_blank";
            a.rel = "noopener";
            a.appendChild(zeile.querySelector(".vorschau").cloneNode(true));
            const name = document.createElement("span");
            name.textContent = zeile.querySelector(".zeile-text b").textContent;
            a.appendChild(name);
            pille.appendChild(a);
            pille.appendChild(zeile.querySelector(".favstern").cloneNode(true));
            reihe.appendChild(pille);
        });
        favZahl.textContent = anzahl ? String(anzahl) : "";
        favBlock.hidden = anzahl === 0;
        sterneSetzen();
    }

    // Untergruppen und Kategorien ohne sichtbaren Eintrag ausblenden, Zaehler setzen.
    function aufraeumen() {
        let gesamt = 0;
        main.querySelectorAll(".kategorie").forEach(function (kat) {
            let inKat = 0;
            let freiInKat = 0;
            kat.querySelectorAll(".untergruppe").forEach(function (gruppe) {
                const liste = Array.from(gruppe.querySelectorAll(".eintrag"));
                const n = liste.filter(sichtbar).length;
                gruppe.hidden = n === 0;
                inKat += n;
                freiInKat += liste.filter(freigeschaltet).length;
            });
            kat.hidden = inKat === 0;
            const zahl = kat.querySelector(".kategorie-zahl");
            if (zahl) zahl.textContent = freiInKat + (freiInKat === 1 ? " Seite" : " Seiten");
            gesamt += inKat;
        });
        nichts.hidden = gesamt !== 0;
        // Die Leiste zeigt nur Kategorien, die noch da sind.
        document.querySelectorAll(".leiste [data-sprung]").forEach(function (b) {
            const ziel = document.getElementById(b.dataset.sprung);
            b.hidden = !!(ziel && ziel.hidden);
        });
        if (window.alleLinsen) window.alleLinsen();
    }

    function filtern() {
        const wort = suche.value.trim().toLowerCase();
        eintraege.forEach(function (eintrag) {
            const text = eintrag.textContent.toLowerCase();
            eintrag.classList.toggle("weg", !!wort && !text.includes(wort));
        });
        aufraeumen();
        // Waehrend der Suche sollen alle Treffer sofort zu sehen sein.
        if (wort && window.einflugNachziehen) window.einflugNachziehen(main);
    }

    main.addEventListener("click", function (e) {
        const stern = e.target.closest(".favstern");
        if (!stern) return;
        e.preventDefault();
        const id = stern.closest("[data-id]").dataset.id;
        favoritSetzen(id, !istFavorit(id));
        favoritenZeichnen();
    });

    if (suche) {
        suche.addEventListener("input", filtern);
        suche.addEventListener("keydown", function (e) {
            if (e.key === "Escape") { suche.value = ""; filtern(); suche.blur(); }
        });
        document.addEventListener("keydown", function (e) {
            const tag = (document.activeElement && document.activeElement.tagName) || "";
            if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(tag)) {
                e.preventDefault();
                suche.focus();
            }
        });
    }

    // Admin an/aus (index.js) -> neu zaehlen und Favoriten neu zeichnen.
    const beobachter = new MutationObserver(function () {
        aufraeumen();
        favoritenZeichnen();
    });
    main.querySelectorAll(".eintrag.admin").forEach(function (e) {
        beobachter.observe(e, { attributes: true, attributeFilter: ["style"] });
    });

    aufraeumen();
    favoritenZeichnen();
})();
