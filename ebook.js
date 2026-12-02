// E-Book: Schritt-Fuehrung Download -> Passwort -> Lesen und das kippende
// Buch (Entwurf D, 02.12.2026).
//
// Die Formulare selbst gehoeren weiter index.js (resetForm1/resetForm) und
// rezensionen.js. Hier wird nur angezeigt, welcher Schritt dran ist.

(function () {
    const stepper = document.getElementById("stepper");
    if (!stepper) return;

    const knoepfe = stepper.querySelectorAll(".stufe-knopf");
    const stufen = stepper.querySelectorAll(".stufe");
    const fertig = new Set();
    const HAKEN = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

    function zeigen(nr) {
        nr = String(nr);
        knoepfe.forEach(function (k) {
            const n = k.dataset.stufe;
            k.classList.toggle("an", n === nr);
            k.classList.toggle("fertig", fertig.has(n));
            k.querySelector("b").innerHTML = fertig.has(n) ? HAKEN : n;
            k.setAttribute("aria-current", n === nr ? "step" : "false");
        });
        stufen.forEach(function (s) {
            s.classList.toggle("an", s.dataset.stufe === nr);
        });
        // Turnstile legt in einem versteckten Kasten evtl. kein iframe an -
        // sobald der Passwort-Schritt sichtbar ist, neu zeichnen (wie bei den
        // Modals im Impressum, siehe index.js).
        if (nr === "2" && typeof turnstileZeichnen === "function") turnstileZeichnen();
    }

    stepper.addEventListener("click", function (e) {
        const k = e.target.closest(".stufe-knopf");
        if (k) zeigen(k.dataset.stufe);
    });

    // Download geklickt -> Schritt 1 erledigt, weiter zum Passwort.
    const download = document.getElementById("ebook-download");
    if (download) {
        download.addEventListener("click", function () {
            fertig.add("1");
            setTimeout(function () { zeigen("2"); }, 400);
        });
    }

    // Passwort erschienen (resetForm1 in index.js blendet #passwort-kasten
    // ein) -> Schritt 2 erledigt. Das Passwort bleibt stehen, damit man es
    // abschreiben kann; weiter geht es erst per Knopf.
    const kasten = document.getElementById("passwort-kasten");
    const weiter = document.getElementById("weiter-lesen");
    if (kasten && weiter) {
        new MutationObserver(function () {
            if (kasten.style.display !== "none") {
                fertig.add("1");
                fertig.add("2");
                weiter.hidden = false;
                zeigen("2");
            }
        }).observe(kasten, { attributes: true, attributeFilter: ["style"] });
        weiter.addEventListener("click", function () { zeigen("3"); });
    }

    // Der Hero-Knopf "E-Book holen" und alte Links auf #ebook starten bei 1.
    zeigen("1");
})();

// Das Buch kippt leicht mit dem Mauszeiger - nur mit echter Maus und ohne
// reduzierte Bewegung.
(function () {
    const buch = document.querySelector("[data-kipp]");
    if (!buch) return;
    if (!window.matchMedia("(hover: hover)").matches) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let geplant = false;
    // Ruhiger Modus (Impressum) kann jederzeit an- und ausgehen - pro Bild pruefen.
    const ruhig = () => document.documentElement.classList.contains("ruhig");
    let x = 0;
    let y = 0;
    window.addEventListener("pointermove", function (e) {
        x = e.clientX / window.innerWidth - 0.5;
        y = e.clientY / window.innerHeight - 0.5;
        if (geplant || ruhig()) return;
        geplant = true;
        requestAnimationFrame(function () {
            buch.style.setProperty("--dreh-y", (-22 + x * 18).toFixed(1) + "deg");
            buch.style.setProperty("--dreh-x", (6 - y * 10).toFixed(1) + "deg");
            geplant = false;
        });
    }, { passive: true });
})();
