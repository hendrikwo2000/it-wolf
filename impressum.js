// Impressum: Schalter-Anzeige, Mail kopieren, Anlass-Knoepfe, Netz-Vorschau
// (Umbau Entwurf D, 02.12.2026).
//
// Die eigentlichen Funktionen bleiben in index.js: activ() (Farbschema),
// netzon() (Netz), auslesen() (Name/Admin). Hier wird nur angezeigt, in
// welchem Zustand sie gerade sind.

(function () {
    const $ = (id) => document.getElementById(id);
    const lies = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };

    // ---------------------------------------------------------------
    // Schalter: Zustand aus dem localStorage, den index.js schreibt.

    const farbe = $("schalter-farbe");
    const netz = $("schalter-netz");

    function farbeAnzeigen() {
        if (farbe) farbe.setAttribute("aria-checked", lies("individuell_pegel") === "true" ? "true" : "false");
    }

    function netzAnzeigen() {
        const an = lies("netzpegel") === "true";
        if (netz) netz.setAttribute("aria-checked", an ? "true" : "false");
        vorschauAn = an;
        vorschauMalen();
    }

    // activ() und netzon() setzen ihren Pegel erst nach 10 ms (setTimeout in
    // index.js) - den Speicher aber sofort. Kurz warten schadet trotzdem nicht.
    if (farbe) farbe.addEventListener("click", () => setTimeout(farbeAnzeigen, 30));
    if (netz) netz.addEventListener("click", () => setTimeout(netzAnzeigen, 30));

    // ---------------------------------------------------------------
    // Farb-Vorlagen: setzen Hintergrund + Schrift und schalten den
    // individuellen Modus ein (activ() aus index.js).
    //
    // Falle: individuell() in index.js liest die Farben aus Konstanten, die
    // beim Laden gesetzt wurden - nach activ() stuenden also die ALTEN Farben
    // da. Deshalb werden die Variablen danach hier selbst gesetzt, genau die,
    // die individuell() auch setzt.

    const wurzel = document.documentElement.style;
    function farbenAnwenden(hinter, schrift) {
        wurzel.setProperty("--backg", hinter);
        wurzel.setProperty("--linkc", schrift);
        ["--circle-color", "--line-color", "--popupborder", "--stern-color", "--herz-color"].forEach((v) => wurzel.setProperty(v, schrift));
    }

    function vorlagenMarkieren() {
        const an = lies("individuell_pegel") === "true";
        const h = (lies("hintergrund") || "").toLowerCase();
        const sch = (lies("schrift") || "").toLowerCase();
        document.querySelectorAll("[data-vorlage-hinter]").forEach((b) => {
            const passt = an && b.dataset.vorlageHinter === h && b.dataset.vorlageSchrift === sch;
            b.setAttribute("aria-pressed", passt ? "true" : "false");
        });
    }

    document.querySelectorAll("[data-vorlage-hinter]").forEach((b) => {
        b.addEventListener("click", () => {
            const hinter = b.dataset.vorlageHinter;
            const schrift = b.dataset.vorlageSchrift;
            try {
                localStorage.setItem("hintergrund", hinter);
                localStorage.setItem("schrift", schrift);
            } catch (e) { /* privat */ }
            const p1 = $("color-picker");
            const p2 = $("color-picker1");
            if (p1) p1.value = hinter;
            if (p2) p2.value = schrift;
            if (lies("individuell_pegel") !== "true" && typeof activ === "function") activ();
            // activ() setzt seinen Pegel erst nach 10 ms - danach drueberschreiben.
            setTimeout(() => {
                farbenAnwenden(hinter, schrift);
                farbeAnzeigen();
                vorlagenMarkieren();
                vorschauMalen();
            }, 30);
        });
    });
    // Farbschema-Schalter oder Farbwaehler geaendert -> Markierung nachziehen.
    if (farbe) farbe.addEventListener("click", () => setTimeout(vorlagenMarkieren, 40));
    ["color-picker", "color-picker1"].forEach((id) => {
        const el = $(id);
        if (el) el.addEventListener("input", () => setTimeout(vorlagenMarkieren, 20));
    });

    // ---------------------------------------------------------------
    // Akzentfarbe (bloecke.js wendet sie beim Laden an)

    function akzenteMarkieren() {
        const jetzt = (lies("akzent") || "").toLowerCase();
        document.querySelectorAll("[data-akzent]").forEach((b) => {
            b.setAttribute("aria-pressed", b.dataset.akzent.toLowerCase() === jetzt ? "true" : "false");
        });
    }
    document.querySelectorAll("[data-akzent]").forEach((b) => {
        b.addEventListener("click", () => {
            const f = b.dataset.akzent;
            try {
                if (f) localStorage.setItem("akzent", f); else localStorage.removeItem("akzent");
            } catch (e) { /* privat */ }
            if (window.akzentAnwenden) window.akzentAnwenden(f);
            akzenteMarkieren();
        });
    });

    // ---------------------------------------------------------------
    // Ruhiger Modus

    const ruhig = $("schalter-ruhig");
    function ruhigAnzeigen() {
        if (ruhig) ruhig.setAttribute("aria-checked", lies("ruhig") === "true" ? "true" : "false");
    }
    if (ruhig) {
        ruhig.addEventListener("click", () => {
            const an = lies("ruhig") !== "true";
            try { localStorage.setItem("ruhig", an ? "true" : "false"); } catch (e) { /* privat */ }
            document.documentElement.classList.toggle("ruhig", an);
            ruhigAnzeigen();
            if (window.alleLinsen) window.alleLinsen();
        });
    }

    // ---------------------------------------------------------------
    // Namensfeld: zeigt immer den gespeicherten Namen.
    //
    // Frueher sass das Feld in einem Popup, das sich nach dem Uebernehmen
    // schloss. Jetzt steht es offen in der Karte - und wer sich mit dem
    // Rezensions-Passwort anmeldet, haette sein Passwort danach sichtbar im
    // Feld stehen. Deshalb: sobald auslesen() (index.js) die Ueberschrift
    // neu schreibt, kommt ins Feld, was wirklich gespeichert ist ("Admin"
    // bzw. der Name) - nie die Eingabe selbst.

    const namee = $("namee");
    const kopf = $("headline");
    function nameZeigen() {
        if (namee) namee.value = lies("head") || "";
    }
    if (namee && kopf) {
        new MutationObserver(nameZeigen).observe(kopf, { childList: true, characterData: true, subtree: true });
        nameZeigen();
    }

    // ---------------------------------------------------------------
    // Mail kopieren + Anlass vorbelegen

    const kopieren = $("mail-kopieren");
    if (kopieren) {
        kopieren.addEventListener("click", async () => {
            try {
                await navigator.clipboard.writeText("kontakt@it-wolf.org");
                kopieren.textContent = "Kopiert ✓";
            } catch (e) {
                kopieren.textContent = "Nicht möglich";
            }
            setTimeout(() => { kopieren.textContent = "Kopieren"; }, 1600);
        });
    }

    document.querySelectorAll("[data-anlass]").forEach((b) => {
        b.addEventListener("click", () => {
            document.querySelectorAll("[data-anlass]").forEach((x) => x.classList.toggle("an", x === b));
            const feld = $("kontakt-nachricht");
            if (!feld) return;
            // Nur vorbelegen, wenn noch nichts Eigenes drinsteht.
            const alleAnlaesse = Array.from(document.querySelectorAll("[data-anlass]")).map((x) => x.dataset.anlass);
            if (!feld.value || alleAnlaesse.includes(feld.value)) feld.value = b.dataset.anlass;
            feld.focus();
        });
    });

    // ---------------------------------------------------------------
    // Netz-Vorschau: kleine Miniatur des Hintergrunds in der Karte.
    // Blass und still, solange das Netz aus ist; laeuft, wenn es an ist.

    const cv = $("netz-vorschau");
    const cx = cv ? cv.getContext("2d") : null;
    let punkte = [];
    let vorschauAn = false;
    let laeuft = false;

    function vorschauGroesse() {
        if (!cv) return;
        const d = window.devicePixelRatio || 1;
        const w = cv.clientWidth;
        const h = cv.clientHeight;
        if (!w || !h) return;
        cv.width = w * d;
        cv.height = h * d;
        cx.setTransform(d, 0, 0, d, 0, 0);
        punkte = Array.from({ length: Math.max(8, Math.round(w / 22)) }, () => ({
            x: Math.random() * w, y: Math.random() * h,
            vx: (Math.random() - 0.5) * 0.4, vy: (Math.random() - 0.5) * 0.4,
        }));
    }

    function vorschauMalen() {
        if (!cx) return;
        const w = cv.clientWidth;
        const h = cv.clientHeight;
        const farbeText = getComputedStyle(document.documentElement).getPropertyValue("--linkc").trim() || "#888";
        const bewegen = vorschauAn && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        cx.clearRect(0, 0, w, h);
        cx.fillStyle = farbeText;
        cx.strokeStyle = farbeText;
        punkte.forEach((p) => {
            if (bewegen) {
                p.x += p.vx;
                p.y += p.vy;
                if (p.x < 0 || p.x > w) p.vx *= -1;
                if (p.y < 0 || p.y > h) p.vy *= -1;
            }
            cx.globalAlpha = vorschauAn ? 0.7 : 0.25;
            cx.beginPath();
            cx.arc(p.x, p.y, 1.6, 0, Math.PI * 2);
            cx.fill();
        });
        for (let i = 0; i < punkte.length; i++) {
            for (let j = i + 1; j < punkte.length; j++) {
                const a = punkte[i];
                const b = punkte[j];
                const dist = Math.hypot(a.x - b.x, a.y - b.y);
                if (dist < 70) {
                    cx.globalAlpha = (1 - dist / 70) * (vorschauAn ? 0.5 : 0.15);
                    cx.lineWidth = 0.6;
                    cx.beginPath();
                    cx.moveTo(a.x, a.y);
                    cx.lineTo(b.x, b.y);
                    cx.stroke();
                }
            }
        }
        cx.globalAlpha = 1;
        if (bewegen && !laeuft) {
            laeuft = true;
            requestAnimationFrame(() => { laeuft = false; vorschauMalen(); });
        }
    }

    vorschauGroesse();
    window.addEventListener("resize", () => { vorschauGroesse(); vorschauMalen(); });
    // Farbwechsel (Darkmode-Knopf) -> Vorschau in neuer Farbe nachmalen.
    document.addEventListener("click", (e) => {
        if (e.target.closest("#mode")) setTimeout(vorschauMalen, 600);
    });
    ["color-picker", "color-picker1"].forEach((id) => {
        const el = $(id);
        if (el) el.addEventListener("input", () => setTimeout(vorschauMalen, 20));
    });

    farbeAnzeigen();
    netzAnzeigen();
    vorlagenMarkieren();
    akzenteMarkieren();
    ruhigAnzeigen();
})();
