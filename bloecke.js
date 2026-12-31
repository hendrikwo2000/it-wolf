// Gemeinsames Verhalten fuer Seiten, E-Book, Tools und Impressum (Entwurf D).
//
// - Einflug: alles mit .ein blendet beim Hereinscrollen weich ein.
// - Leiste: Knoepfe mit data-sprung springen zum Block mit dieser id; die
//   Linse folgt beim Scrollen dem Block, der gerade in der Bildschirmmitte ist.
// - Wahlfelder: dieselbe Linse unter dem gewaehlten Knopf.
//
// Haengt sich per addEventListener an, NICHT an window.onscroll - das belegt
// index.js schon (Go-to-Top-Knopf).

(function () {
    // Startzustand "unsichtbar" nur mit JavaScript, siehe bloecke.css.
    document.documentElement.classList.add("js-bloecke");

    // ---------------------------------------------------------------
    // Persoenliche Einstellungen aus dem Impressum - hier und nicht in
    // index.js, weil diese Datei synchron im <head> laeuft: so blitzt beim
    // Laden nichts in der falschen Farbe oder mit Animation auf.

    const lies = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };

    // Ruhiger Modus: keine Einflug-/Kipp-Animationen, kompaktere Abstaende.
    if (lies("ruhig") === "true") document.documentElement.classList.add("ruhig");

    // Akzentfarbe: faerbt Karten- und Hover-Ton (--them/--hovg) ueberall um,
    // ueber --akzent auch das Netz im hellen Modus.
    // Die Anteile entsprechen den Standardwerten aus index.css (#0692e3 mit
    // 17 bzw. 2a Alpha = ca. 9 % und 16,5 %).
    window.akzentAnwenden = function (farbe) {
        const r = document.documentElement.style;
        if (!farbe || !/^#[0-9a-f]{6}$/i.test(farbe)) {
            r.removeProperty("--akzent");
            r.removeProperty("--them");
            r.removeProperty("--hovg");
            return;
        }
        r.setProperty("--akzent", farbe);
        r.setProperty("--them", "color-mix(in srgb, " + farbe + " 9%, transparent)");
        r.setProperty("--hovg", "color-mix(in srgb, " + farbe + " 16.5%, transparent)");
    };
    window.akzentAnwenden(lies("akzent"));

    // ---------------------------------------------------------------
    // Linse

    function linseSetzen(kasten) {
        if (!kasten) return;
        const an = kasten.querySelector("button.an");
        const linse = kasten.querySelector(".linse");
        if (!linse) return;
        if (!an || an.offsetParent === null) {
            linse.style.width = "0";
            return;
        }
        linse.style.left = an.offsetLeft + "px";
        linse.style.width = an.offsetWidth + "px";
        // In der schmalen Leiste am Handy den aktiven Knopf sichtbar halten.
        if (kasten.scrollWidth > kasten.clientWidth) {
            const mitte = an.offsetLeft - (kasten.clientWidth - an.offsetWidth) / 2;
            kasten.scrollTo({ left: mitte, behavior: "smooth" });
        }
    }

    function alleLinsen() {
        document.querySelectorAll(".bloecke .segment, .bloecke .wahlfeld").forEach(linseSetzen);
    }

    // Fuer die Seitenskripte (rechner.js usw.).
    window.linseSetzen = linseSetzen;
    window.alleLinsen = alleLinsen;

    // Wahlfelder: Klick setzt .an und schiebt die Linse. Wer mehr braucht,
    // hoert selbst auf "wahl" (Ereignis am Wahlfeld, detail = Knopf).
    document.addEventListener("click", function (e) {
        const knopf = e.target.closest(".bloecke .wahlfeld button");
        if (!knopf) return;
        const feld = knopf.closest(".wahlfeld");
        feld.querySelectorAll("button").forEach(function (b) {
            const an = b === knopf;
            b.classList.toggle("an", an);
            b.setAttribute("aria-pressed", an ? "true" : "false");
        });
        linseSetzen(feld);
        feld.dispatchEvent(new CustomEvent("wahl", { detail: knopf, bubbles: true }));
    });

    // ---------------------------------------------------------------
    // Leiste: Sprung + mitlaufende Markierung

    document.addEventListener("click", function (e) {
        const knopf = e.target.closest("[data-sprung]");
        if (!knopf) return;
        const ziel = document.getElementById(knopf.dataset.sprung);
        if (ziel) ziel.scrollIntoView({ behavior: "smooth", block: "start" });
    });

    // Nur bei echtem Wechsel arbeiten - der Scroll-Hoerer unten feuert am
    // Seitenende bei jedem Bild, und linseSetzen scrollt am Handy die Leiste.
    let aktiv = null;
    function markieren(id) {
        if (id === aktiv) return;
        aktiv = id;
        document.querySelectorAll(".leiste [data-sprung]").forEach(function (b) {
            b.classList.toggle("an", b.dataset.sprung === id);
        });
        document.querySelectorAll(".leiste .segment").forEach(linseSetzen);
    }

    function spaeherStarten() {
        const ziele = [];
        document.querySelectorAll(".leiste [data-sprung]").forEach(function (b) {
            const el = document.getElementById(b.dataset.sprung);
            if (el) ziele.push(el);
        });
        if (!ziele.length) return;
        if (!("IntersectionObserver" in window)) return;
        const io = new IntersectionObserver(function (eintraege) {
            eintraege.forEach(function (x) {
                if (x.isIntersecting) markieren(x.target.id);
            });
        }, { rootMargin: "-35% 0px -55% 0px" });
        ziele.forEach(function (z) { io.observe(z); });

        // Ganz unten erreicht der letzte (kurze) Block die Mitte nie.
        // Hoechstens einmal pro Bild pruefen.
        let geplant = false;
        window.addEventListener("scroll", function () {
            if (geplant) return;
            geplant = true;
            requestAnimationFrame(function () {
                geplant = false;
                const unten = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
                if (unten) markieren(ziele[ziele.length - 1].id);
                // Ueber dem ersten Block gilt der erste (z. B. nach einer Suche).
                else if (ziele[0].getBoundingClientRect().top > window.innerHeight * 0.45) markieren(ziele[0].id);
            });
        }, { passive: true });
    }

    // ---------------------------------------------------------------
    // Einflug

    function einflugStarten() {
        const alle = document.querySelectorAll(".bloecke .ein");
        if (!("IntersectionObserver" in window)) {
            alle.forEach(function (e) { e.classList.add("da"); });
            return;
        }
        const io = new IntersectionObserver(function (eintraege) {
            eintraege.forEach(function (x) {
                if (x.isIntersecting) {
                    x.target.classList.add("da");
                    io.unobserve(x.target);
                }
            });
        }, { rootMargin: "0px 0px -8% 0px" });
        alle.forEach(function (e) { io.observe(e); });
        // Notnagel, falls der Observer nicht liefert (z. B. Vorschau-Bilder).
        setTimeout(function () {
            alle.forEach(function (e) { e.classList.add("da"); });
        }, 2000);
    }

    // Fuer nachtraeglich gezeichnete Elemente (Rezensionen, Quiz ...).
    window.einflugNachziehen = function (wurzel) {
        (wurzel || document).querySelectorAll(".ein:not(.da)").forEach(function (e) {
            e.classList.add("da");
        });
    };

    function start() {
        einflugStarten();
        spaeherStarten();
        alleLinsen();
        // Schriften koennen nachladen und Knopfbreiten aendern.
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(alleLinsen);
        window.addEventListener("resize", alleLinsen);
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", start);
    } else {
        start();
    }
})();
