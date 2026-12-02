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
    // Immer frisch suchen: "Meine Seiten" kann Eintraege dazubekommen.
    const alleEintraege = () => Array.from(main.querySelectorAll(".kategorie .eintrag"));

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
        alleEintraege().forEach(function (eintrag) {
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
            // "Meine Seiten" bleibt auch leer stehen (dort sitzt der Hinzufuegen-
            // Knopf) - ausser waehrend einer Suche ohne Treffer darin.
            const suchtGerade = !!(suche && suche.value.trim());
            kat.hidden = inKat === 0 && (!kat.classList.contains("eigene") || suchtGerade);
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
        alleEintraege().forEach(function (eintrag) {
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
        // Am Handy ist die Suche nur eine Lupe (bloecke.css) - mit Text darin
        // bleibt sie aufgeklappt, auch wenn die Tastatur zugeht.
        const kapsel = suche.closest(".suche");
        const merken = () => { if (kapsel) kapsel.classList.toggle("hat-text", !!suche.value.trim()); };
        suche.addEventListener("input", merken);
        suche.addEventListener("input", filtern);
        suche.addEventListener("keydown", function (e) {
            if (e.key === "Escape") { suche.value = ""; merken(); filtern(); suche.blur(); }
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

    // ---------------------------------------------------------------
    // Meine Seiten: eigene Links im localStorage "eigene-seiten".
    // Alles per textContent/DOM - der Text kommt vom Nutzer.

    const SPEICHER = "eigene-seiten";
    const zeilenEigene = document.getElementById("eigene-zeilen");
    const neuKnopf = document.getElementById("eigene-neu");
    const formKarte = document.getElementById("eigene-form");
    const formular = document.getElementById("eigene-formular");
    const fehler = document.getElementById("eigene-fehler");
    const steuerung = main.querySelector(".eigene-steuerung");
    const vorlageStern = main.querySelector(".kategorie .favstern");
    const vorlagePfeil = main.querySelector(".kategorie .zeile-pfeil");

    function eigeneLesen() {
        try {
            const daten = JSON.parse(localStorage.getItem(SPEICHER) || "[]");
            return Array.isArray(daten) ? daten.filter((e) => e && e.id && e.name && e.url) : [];
        } catch (e) {
            return [];
        }
    }

    function eigeneSchreiben(liste) {
        try { localStorage.setItem(SPEICHER, JSON.stringify(liste)); } catch (e) { /* privat */ }
    }

    // Nur http(s). "beispiel.de" wird zu "https://beispiel.de".
    function linkPruefen(roh) {
        let text = String(roh || "").trim();
        if (!text) return null;
        if (!/^[a-z][a-z0-9+.-]*:/i.test(text)) text = "https://" + text;
        try {
            const u = new URL(text);
            if (u.protocol !== "https:" && u.protocol !== "http:") return null;
            if (!u.hostname.includes(".")) return null;
            return u.href;
        } catch (e) {
            return null;
        }
    }

    function eigenenEintragBauen(e) {
        const huelle = document.createElement("div");
        huelle.className = "eintrag eigen";
        const zeile = document.createElement("div");
        zeile.className = "zeile";
        zeile.dataset.id = "eigen-" + e.id;

        const a = document.createElement("a");
        a.className = "zeile-link";
        a.href = e.url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        const vorschau = document.createElement("span");
        vorschau.className = "vorschau buchstabe";
        vorschau.textContent = e.name.trim().charAt(0).toUpperCase();
        const text = document.createElement("span");
        text.className = "zeile-text";
        const b = document.createElement("b");
        b.textContent = e.name;
        const unter = document.createElement("span");
        let host = "";
        try { host = new URL(e.url).hostname.replace(/^www\./, ""); } catch (x) { host = e.url; }
        unter.textContent = e.text || host;
        text.append(b, unter);
        a.append(vorschau, text);
        if (vorlagePfeil) a.appendChild(vorlagePfeil.cloneNode(true));

        const weg = document.createElement("button");
        weg.type = "button";
        weg.className = "entfernen";
        weg.setAttribute("aria-label", e.name + " entfernen");
        weg.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
        weg.addEventListener("click", () => {
            if (!window.confirm("„" + e.name + "“ aus „Meine Seiten“ entfernen?")) return;
            eigeneSchreiben(eigeneLesen().filter((x) => x.id !== e.id));
            try { localStorage.removeItem("fav-eigen-" + e.id); } catch (x) { /* privat */ }
            eigeneZeichnen();
        });

        zeile.appendChild(a);
        if (vorlageStern) zeile.appendChild(vorlageStern.cloneNode(true));
        zeile.appendChild(weg);
        huelle.appendChild(zeile);
        return huelle;
    }

    function eigeneZeichnen() {
        if (!zeilenEigene) return;
        zeilenEigene.replaceChildren(...eigeneLesen().map(eigenenEintragBauen));
        filtern();
        favoritenZeichnen();
    }

    function formZeigen(an) {
        formKarte.hidden = !an;
        neuKnopf.setAttribute("aria-expanded", an ? "true" : "false");
        fehler.hidden = true;
        if (an) document.getElementById("eigene-name").focus();
        else formular.reset();
    }

    if (neuKnopf && formular) {
        neuKnopf.addEventListener("click", () => formZeigen(formKarte.hidden));
        document.getElementById("eigene-abbrechen").addEventListener("click", () => formZeigen(false));
        formular.addEventListener("submit", (ev) => {
            ev.preventDefault();
            const name = document.getElementById("eigene-name").value.trim();
            const url = linkPruefen(document.getElementById("eigene-link").value);
            const text = document.getElementById("eigene-text").value.trim();
            if (!name || !url) {
                fehler.textContent = !name ? "Bitte einen Namen eingeben." : "Der Link sieht nicht gültig aus (z. B. beispiel.de).";
                fehler.hidden = false;
                return;
            }
            const liste = eigeneLesen();
            liste.push({ id: Date.now().toString(36), name: name, url: url, text: text });
            eigeneSchreiben(liste);
            formZeigen(false);
            eigeneZeichnen();
        });
    }

    // Waehrend einer Suche gibt es nichts hinzuzufuegen.
    if (suche && steuerung) {
        suche.addEventListener("input", () => {
            const sucht = !!suche.value.trim();
            steuerung.hidden = sucht;
            if (sucht) formKarte.hidden = true;
        });
    }

    eigeneZeichnen();
    aufraeumen();
    favoritenZeichnen();
})();
