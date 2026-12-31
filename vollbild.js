// Spielseiten im Vollbild: Fragezeichen oeffnet die Anleitung, darin auch der
// Wechsel Hell/Dunkel (der Seitenkopf mit der Sonne ist hier ausgeblendet).
(function () {
    "use strict";
    const blatt = document.getElementById("anleitung");

    document.getElementById("anleitung-knopf").addEventListener("click", function () { blatt.showModal(); });
    document.getElementById("anleitung-zu").addEventListener("click", function () { blatt.close(); });
    document.getElementById("anleitung-thema").addEventListener("click", function () { switchmode(); });

    // Tipp neben das Blatt schliesst es
    blatt.addEventListener("click", function (e) {
        if (e.target !== blatt) return;
        const r = blatt.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) blatt.close();
    });

    // Tasten gehoeren solange dem Blatt, nicht dem Spiel dahinter
    blatt.addEventListener("keydown", function (e) { e.stopPropagation(); });
})();
