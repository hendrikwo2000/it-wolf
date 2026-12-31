// Spiele-Seite: Tic Tac Toe, Vier gewinnt, Schiffe versenken und seit
// 03.12.2026 Reversi, Kaesekaestchen und Codeknacker.
//
// Aufbau wie eine kleine App:
//   - die Leiste waehlt das Spiel, es ist immer nur EIN Brett sichtbar
//   - die Modus-Pille ueber dem Brett waehlt Gegner (Computer/Freund) und
//     Schwierigkeit - der Gegner gilt fuer alle Spiele
//   - gegen einen Freund gibt es EINEN Raum fuer alle Spiele: wer die Leiste
//     antippt, wechselt das Spiel fuer beide (der Server haelt jeden
//     Spielstand fest, ein angefangenes Spiel bleibt stehen)
//
// Der Raum ist ein Durable Object im Worker "it-wolf-spiele" (Ordner
// Claude-Code/spiele-server), erreichbar ueber /api/raum. Der Server prueft
// jeden Zug; die Seite zeigt nur, was er zurueckschickt.
// Seit 02.12.2026 auch Schiffe versenken gegen Freunde: die Flotten
// wuerfelt der Server, jeder mischt seine, tippt "Bereit", dann geht's los.

(function () {
    "use strict";

    // ===============================================================
    // Hilfen

    function lies(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
    function schreib(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { } }
    const $ = function (id) { return document.getElementById(id); };

    function ladeStand(schluessel, leer) {
        try {
            const roh = lies(schluessel);
            if (roh) {
                const s = JSON.parse(roh);
                const stand = {};
                Object.keys(leer).forEach(function (k) { stand[k] = +s[k] || 0; });
                return stand;
            }
        } catch (e) { /* kaputter Eintrag -> bei 0 anfangen */ }
        return Object.assign({}, leer);
    }

    function speichereStand(schluessel, stand) { schreib(schluessel, JSON.stringify(stand)); }
    function zufall(liste) { return liste[Math.floor(Math.random() * liste.length)]; }
    function zuege(n) { return n === 1 ? "1 Zug" : n + " Zügen"; }

    function el(tag, klasse, text) {
        const e = document.createElement(tag);
        if (klasse) e.className = klasse;
        if (text !== undefined) e.textContent = text;
        return e;
    }

    // "wahl" (aus bloecke.js) und "click" kommen fuer denselben Tipp beide an.
    function aufWahl(feld, rueckruf) {
        if (!feld) return;
        let zuletzt = null, wann = 0;
        function melde(knopf) {
            if (!knopf || !knopf.dataset.wert) return;
            const jetzt = Date.now();
            if (knopf === zuletzt && jetzt - wann < 300) return;
            zuletzt = knopf;
            wann = jetzt;
            rueckruf(knopf.dataset.wert);
        }
        feld.addEventListener("wahl", function (e) { melde(e.detail); });
        feld.addEventListener("click", function (e) { melde(e.target.closest("button[data-wert]")); });
    }

    function setzeAn(kasten, pruefe) {
        kasten.querySelectorAll("button").forEach(function (b) {
            const an = pruefe(b);
            b.classList.toggle("an", an);
            b.setAttribute("aria-pressed", an ? "true" : "false");
        });
    }

    // ---------------------------------------------------------------
    // Zeichen vor dem Ergebnis oben (Haken, Kreuz, Gleichzeichen).

    const SYMBOLE = {
        sieg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
        niederlage: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>',
        remis: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 9.5h12M6 14.5h12"/></svg>',
    };

    // ===============================================================
    // App: Gegner, Spielwahl, Zeilen

    const REGELN = {
        ttt: "Drei in einer Reihe gewinnen – waagerecht, senkrecht oder schräg.",
        vier: "Steine von oben einwerfen, vier in einer Reihe gewinnen – waagerecht, senkrecht oder schräg. Deine Steine sind die vollen.",
        schiffe: "Fünf Schiffe pro Seite, die sich nicht berühren. Nach einem Treffer darfst du noch einmal. Vor dem Start kannst du deine Flotte neu mischen.",
        reversi: "Setz so, dass du gegnerische Steine zwischen zwei eigene einschließt – die drehen sich um. Die Punkte zeigen, wo es geht. Wer am Ende mehr Steine hat, gewinnt.",
        muehle: "Erst setzt jeder neun Steine, dann wird entlang der Linien gezogen. Drei in einer Reihe sind eine Mühle: Nimm dem Gegner einen Stein weg, aber keinen aus einer Mühle, solange er andere hat. Mit drei Steinen darfst du springen. Wer nur noch zwei hat oder nicht ziehen kann, verliert.",
        kaese: "Abwechselnd einen Strich ziehen. Wer die vierte Seite eines Kästchens schließt, bekommt es und zieht nochmal. Vorsicht mit der dritten Seite!",
        code: "Knack den Code aus vier Zeichen in höchstens acht Versuchen. Grün = richtiges Zeichen an der richtigen Stelle, gelb = kommt im Code vor, aber an anderer Stelle, grau = kommt nicht (mehr) vor.",
        codeFreund: "Jeder legt einen Code aus vier Zeichen für den anderen fest (doppelte erlaubt), dann knackt ihr abwechselnd. Wer weniger Versuche braucht, gewinnt. Grün = richtige Stelle, gelb = kommt vor, aber an anderer Stelle, grau = kommt nicht (mehr) vor.",
    };

    // Alle Spiele in der Reihenfolge der Leiste.
    const ALLE = ["ttt", "vier", "schiffe", "reversi", "muehle", "kaese", "code"];

    const haupt = document.querySelector("main.spiele");
    const wGegner = $("w-gegner");
    const wSpiel = $("w-spiel");

    const app = {
        gegner: "computer",
        spiel: ALLE.indexOf(lies("spiele-spiel")) >= 0 ? lies("spiele-spiel") : "ttt",
        raum: null,      // { code, name, verbindung, zustand }
    };
    const spiele = {};   // je Spiel unten registriert (siehe ALLE)

    function gegnerName() {
        const z = app.raum && app.raum.zustand;
        return z ? (z.namen[1 - z.du] || "") : "";
    }

    // Welche Flaeche gerade dran ist.
    function sichtbareFlaeche() {
        if (app.gegner === "computer") return app.spiel;
        if (!app.raum) return "start";
        if (!app.raum.zustand || !gegnerName()) return "warten";
        return app.spiel;
    }

    function ansicht() {
        const flaeche = sichtbareFlaeche();
        const imSpiel = ALLE.indexOf(flaeche) >= 0;
        const freund = app.gegner === "freund";

        haupt.classList.toggle("freund", freund);
        setzeAn(wGegner, function (b) { return b.dataset.wert === app.gegner; });
        setzeAn(wSpiel, function (b) { return b.dataset.spiel === app.spiel; });

        $("kontext-computer").hidden = freund;
        document.querySelectorAll("#modus-menue .wahlfeld[data-spiel]").forEach(function (w) { w.hidden = freund || w.dataset.spiel !== app.spiel; });
        $("stufe-titel").hidden = freund;
        modusText();
        $("kontext-raum").hidden = !(freund && imSpiel);
        if ($("kontext-raum").hidden) zeigeBlatt(false);

        ALLE.concat(["start", "warten"]).forEach(function (f) { $("flaeche-" + f).hidden = f !== flaeche; });
        $("zugpille-reihe").hidden = !imSpiel;
        $("zugzeile").hidden = !imSpiel;
        $("regel").hidden = !imSpiel;
        $("regel").textContent = imSpiel ? (app.spiel === "code" && app.gegner === "freund" ? REGELN.codeFreund : REGELN[app.spiel]) : "";

        if (freund && app.raum) zeigeRaumZeile();
        zeichneZeilen();
        if (window.alleLinsen) setTimeout(window.alleLinsen, 0);
    }

    // Modus-Pille links ueber dem Brett: "Computer · Unschlagbar" bzw.
    // "Freund". Dahinter ein kleines Menue mit Gegner und Schwierigkeit.
    function modusText() {
        let text = "Freund";
        if (app.gegner === "computer") {
            const an = document.querySelector('#stufe-' + app.spiel + ' button.an');
            text = "Computer" + (an ? " · " + an.textContent : "");
        }
        $("modus-text").textContent = text;
    }

    function zeigeModusMenue(an) {
        $("modus-menue").hidden = !an;
        $("modus-knopf").setAttribute("aria-expanded", an ? "true" : "false");
    }
    $("modus-knopf").addEventListener("click", function () {
        zeigeModusMenue($("modus-menue").hidden);
    });
    // Nach einer Wahl im Menue: Text nachziehen und zuklappen.
    $("modus-menue").addEventListener("wahl", function () {
        modusText();
        zeigeModusMenue(false);
    });
    document.addEventListener("click", function (e) {
        if (!$("modus-menue").hidden && !e.target.closest(".modus")) zeigeModusMenue(false);
    });
    document.addEventListener("keydown", function (e) {
        if (e.key === "Escape" && !$("modus-menue").hidden) { zeigeModusMenue(false); $("modus-knopf").focus(); }
    });

    // Zeile ueber dem Brett (wer ist dran) und Zeile darunter (Punktestand,
    // "Nochmal"/"Revanche" sobald ein Spiel vorbei ist - auch nach "Ansehen").
    function zeichneZeilen() {
        const t = app.gegner === "computer" ? spiele[app.spiel].texte() : onlineTexte();
        const zug = $("zug");
        zug.textContent = "";
        if (SYMBOLE[t.art]) {
            const zeichen = el("span", "zug-zeichen");
            zeichen.innerHTML = SYMBOLE[t.art];
            zug.appendChild(zeichen);
        }
        zug.append(t.zug || " ");
        zug.dataset.art = t.art || "du";
        // Nach dem Spiel eine kleine Zeile darunter ("nach 23 Zuegen").
        const detail = $("zug-detail");
        detail.textContent = t.vorbei ? (t.detail || "") : "";
        detail.hidden = !detail.textContent;
        // Gegen einen Freund: Brett blass, solange der andere dran ist.
        ALLE.forEach(function (s) {
            if (s !== "schiffe") $("flaeche-" + s).classList.toggle("wartet", app.gegner === "freund" && t.art === "warten");
        });
        const stand = $("stand");
        stand.textContent = "";
        (t.stand || []).forEach(function (teil, i) {
            if (i) stand.append(" · ");
            if (i === 0) stand.append(el("b", "", teil));
            else stand.append(teil);
        });
        // Schiffe: mischen gegen den Computer immer (bis zum ersten Schuss),
        // gegen einen Freund solange man noch nicht "Bereit" getippt hat.
        const zs = app.gegner === "freund" && app.raum && app.raum.zustand;
        const sSp = zs ? zs.spiele.schiffe : null;
        const aufstellen = !!(sSp && sSp.status === "aufstellen" && !sSp.bereit[zs.du] && gegnerName());
        const schiffe = app.spiel === "schiffe";
        $("schiffe-mischen").hidden = !(schiffe && (app.gegner === "computer" || aufstellen));
        $("schiffe-bereit").hidden = !(schiffe && aufstellen);
        const nochmal = $("nochmal");
        nochmal.hidden = !t.vorbei;
        nochmal.textContent = app.gegner === "freund" ? "Revanche" : "Nochmal";
    }

    // Wie ein Spiel fuer mich ausgegangen ist: "sieg", "niederlage" oder "remis".
    function ausgangVon(sieger, du) {
        return sieger === -1 ? "remis" : sieger === du ? "sieg" : "niederlage";
    }

    function onlineTexte() {
        const z = app.raum && app.raum.zustand;
        if (!z) return {};
        const sp = z.spiele[app.spiel];
        if (!sp) return {};
        const du = z.du, gName = gegnerName() || "Freund";
        let t;
        if (app.spiel === "schiffe") t = schiffeTexte(sp, du, gName);
        else if (spiele[app.spiel].onlineTexte) t = spiele[app.spiel].onlineTexte(sp, du, gName);
        else t = standardTexte(sp, du, gName);
        // Kleine Zeile unter dem Ergebnis, je Spiel.
        if (sp.status === "vorbei" && sp.ergebnis) {
            t.detail = app.spiel === "schiffe" ? schuesseZeile(sp, du)
                : spiele[app.spiel].endZeile ? spiele[app.spiel].endZeile(sp, du, gName)
                : "nach " + zuege(sp.zuege);
        }
        return t;
    }

    function standardTexte(sp, du, gName) {
        let zug, art = "du";
        if (sp.status === "vorbei" && sp.ergebnis) {
            art = ausgangVon(sp.ergebnis.sieger, du);
            zug = sp.ergebnis.sieger === -1 ? "Unentschieden" : sp.ergebnis.sieger === du ? "Du hast gewonnen" : gName + " gewinnt";
        } else if (sp.amZug === du) {
            zug = "Du bist dran" + (app.spiel === "ttt" ? " · " + (du === 0 ? "X" : "O") : "");
        } else {
            zug = gName + " ist dran";
            art = "warten";
        }
        return {
            zug: zug, art: art, vorbei: sp.status === "vorbei",
            stand: ["Du " + sp.stand[du], "Remis " + sp.stand[2], gName + " " + sp.stand[1 - du]],
        };
    }

    // Schiffe versenken gegen einen Freund: Aufstellen, dann je nach letztem
    // Schuss ("Treffer! Du bist nochmal dran", "Max trifft - weiter dran").
    function schiffeTexte(sp, du, gName) {
        let zug, art = "du";
        const l = sp.letzter;
        if (sp.status === "aufstellen") {
            if (!sp.bereit[du]) zug = "Flotte mischen, dann „Bereit“ tippen";
            else { zug = "Warte, bis " + gName + " bereit ist"; art = "warten"; }
        } else if (sp.status === "vorbei" && sp.ergebnis) {
            art = ausgangVon(sp.ergebnis.sieger, du);
            zug = sp.ergebnis.sieger === du ? "Du hast gewonnen" : gName + " gewinnt";
        } else if (sp.amZug === du) {
            if (!l) zug = "Du fängst an – schieß aufs Feld von " + gName;
            else if (l.platz === du) zug = l.art === "versenkt" ? "Versenkt! Du bist nochmal dran" : "Treffer! Du bist nochmal dran";
            else zug = "Daneben – du bist dran";
        } else {
            art = "warten";
            if (!l) zug = gName + " fängt an";
            else if (l.platz === du) zug = "Wasser – " + gName + " ist dran";
            else zug = gName + (l.art === "versenkt" ? " versenkt ein Schiff – weiter dran" : " trifft – weiter dran");
        }
        return {
            zug: zug, art: art, vorbei: sp.status === "vorbei",
            stand: ["Du " + sp.stand[du], gName + " " + sp.stand[1 - du]],
        };
    }

    // Kurzer Hinweis unten am Bildschirm, dazu wackelt die Pille kurz.
    let hinweisZeit = null;
    function stupser(text) {
        const h = $("spiel-hinweis");
        h.textContent = text;
        h.hidden = false;
        h.classList.remove("auf");
        void h.offsetWidth;
        h.classList.add("auf");
        clearTimeout(hinweisZeit);
        hinweisZeit = setTimeout(function () { h.hidden = true; }, 1900);
        const p = $("zug");
        p.classList.remove("wackeln");
        void p.offsetWidth;
        p.classList.add("wackeln");
    }

    // Tipp aufs Brett im Raum: darf ich? Sonst freundlich sagen, warum nicht.
    function onlineErlaubt(sp, du) {
        if (!sp) return false;
        if (!gegnerName()) { stupser("Warte, bis dein Freund da ist."); return false; }
        if (sp.status === "aufstellen") {
            if (app.spiel === "code") stupser(sp.bereit[du] ? "Warte, bis " + gegnerName() + " seinen Code festgelegt hat." : "Leg zuerst deinen Geheimcode fest.");
            else stupser(sp.bereit[du] ? "Warte, bis " + gegnerName() + " bereit ist." : "Misch deine Flotte und tippe auf „Bereit“.");
            return false;
        }
        if (sp.status === "vorbei") { stupser("Das Spiel ist vorbei – tippe auf „Revanche“."); return false; }
        if (sp.amZug !== du) { stupser(gegnerName() + " ist dran – warte kurz."); return false; }
        return true;
    }

    // Texte eines Computer-Spiels haben sich geaendert.
    function meldeTexte(spiel) {
        if (app.gegner === "computer" && app.spiel === spiel) zeichneZeilen();
    }

    aufWahl(wGegner, function (wert) {
        if (wert === "freund") freundModus();
        else if (wert === "computer") computerModus();
    });

    wSpiel.addEventListener("click", function (e) {
        const knopf = e.target.closest("button[data-spiel]");
        if (!knopf) return;
        const s = knopf.dataset.spiel;
        if (s === app.spiel) return;
        app.spiel = s;
        schreib("spiele-spiel", s);
        if (app.gegner === "freund" && app.raum && app.raum.verbindung) {
            app.raum.verbindung.sende({ typ: "wechsel", spiel: s });
        }
        ansicht();
        // Gewinnlinie neu zeichnen, falls das Brett vorher versteckt war.
        if (app.gegner === "freund" && app.raum && app.raum.zustand) zeigeOnline(app.raum.zustand, null);
        else if (s === "ttt") spiele.ttt.linieNachziehen();
    });

    $("neues-spiel").addEventListener("click", function () { spiele[app.spiel].neu(); });
    $("nochmal").addEventListener("click", function () {
        if (app.gegner === "computer") spiele[app.spiel].neu();
        else if (app.raum && app.raum.verbindung) app.raum.verbindung.sende({ typ: "revanche", spiel: app.spiel });
    });

    // ===============================================================
    // Gegen einen Freund: Raum, Verbindung

    const CODE_MUSTER = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}$/;
    function saubererCode(roh) { return String(roh || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5); }
    function raumLink(code) { return location.origin + location.pathname + "?raum=" + code; }

    // Kennung dieses Browsers - damit man nach dem Neuladen auf seinen Platz
    // im Raum zurueckkommt. Kein Konto, kein Passwort.
    function spielerId() {
        let id = lies("spiele-id");
        if (!id) {
            id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2);
            schreib("spiele-id", id);
        }
        return id;
    }

    function gespeicherterName() {
        const n = lies("spiele-name");
        if (n) return n;
        const kopf = lies("head");
        return kopf && kopf !== "Admin" ? kopf : "";
    }

    // Aus der ersten Fassung (ein Raum je Spiel) den Raum uebernehmen.
    (function altesAufraeumen() {
        if (!lies("spiele-raum")) {
            const alt = lies("spiele-raum-vier") || lies("spiele-raum-ttt");
            if (alt) schreib("spiele-raum", alt);
        }
        schreib("spiele-raum-ttt", null);
        schreib("spiele-raum-vier", null);
    })();

    function Verbindung(code, name, beiNachricht, beiStatus) {
        let ws = null, absichtlich = false, versuche = 0, timer = null;

        function oeffnen() {
            const proto = location.protocol === "https:" ? "wss://" : "ws://";
            const url = proto + location.host + "/api/raum/" + code + "/ws?id=" + encodeURIComponent(spielerId()) + "&name=" + encodeURIComponent(name);
            try { ws = new WebSocket(url); } catch (e) { return spaeter(); }
            ws.onopen = function () { versuche = 0; beiStatus("offen"); };
            ws.onmessage = function (e) {
                let n;
                try { n = JSON.parse(e.data); } catch (x) { return; }
                if (n.typ === "fehler") absichtlich = true;
                beiNachricht(n);
            };
            ws.onclose = function () {
                ws = null;
                if (!absichtlich) spaeter();
            };
        }

        function spaeter() {
            beiStatus("getrennt");
            const warte = [1000, 2000, 4000, 8000, 15000][Math.min(versuche++, 4)];
            timer = setTimeout(oeffnen, warte);
        }

        // Handy aus dem Standby: sofort neu verbinden statt auf den Timer warten.
        function sichtbar() {
            if (document.visibilityState === "visible" && !ws && !absichtlich) {
                clearTimeout(timer);
                oeffnen();
            }
        }
        document.addEventListener("visibilitychange", sichtbar);
        oeffnen();

        return {
            sende: function (n) {
                if (ws && ws.readyState === 1) { ws.send(JSON.stringify(n)); return true; }
                return false;
            },
            schliesse: function () {
                absichtlich = true;
                clearTimeout(timer);
                document.removeEventListener("visibilitychange", sichtbar);
                if (ws) try { ws.close(1000); } catch (e) { }
            },
        };
    }

    const nameFeld = $("raum-name");
    const codeFeld = $("raum-code-feld");
    const hinweis = $("raum-hinweis");
    nameFeld.value = gespeicherterName();

    function nameNehmen() {
        const n = nameFeld.value.trim();
        if (!n) {
            hinweis.textContent = "Gib zuerst deinen Namen ein.";
            nameFeld.focus();
            return null;
        }
        schreib("spiele-name", n);
        return n;
    }

    function verbinde(code, name) {
        trenne();
        hinweis.textContent = "";
        schreib("spiele-raum", code);
        app.raum = { code: code, name: name, zustand: null, verbindung: null };
        app.raum.verbindung = Verbindung(code, name, beiNachricht, beiStatus);
        $("warten-text").textContent = "Verbinde …";
        ansicht();
    }

    function trenne() {
        if (app.raum && app.raum.verbindung) app.raum.verbindung.schliesse();
        app.raum = null;
    }

    function verlasse() {
        if (app.raum && app.raum.verbindung) {
            const v = app.raum.verbindung;
            v.sende({ typ: "verlassen" });
            setTimeout(function () { v.schliesse(); }, 300);
            app.raum.verbindung = null;
        }
        app.raum = null;
        schreib("spiele-raum", null);
        Object.keys(spiele).forEach(function (s) { spiele[s].leeren(); });
        ansicht();
    }

    function beiStatus(st) {
        if (!app.raum) return;
        if (st === "getrennt") {
            $("warten-text").textContent = "Verbindung unterbrochen – verbinde neu …";
            $("raum-gegner").textContent = "Verbindung unterbrochen …";
            $("raum-punkt").classList.add("abwesend");
        }
    }

    function beiNachricht(n) {
        if (!app.raum) return;
        if (n.typ === "fehler") {
            schreib("spiele-raum", null);
            app.raum = null;
            hinweis.textContent = n.text;
            ansicht();
            return;
        }
        if (n.typ !== "zustand") return;
        const vorher = app.raum.zustand;
        app.raum.zustand = n;
        if (n.aktiv !== app.spiel) { app.spiel = n.aktiv; schreib("spiele-spiel", n.aktiv); }
        $("warten-text").textContent = "Warte auf deinen Freund …";
        ansicht();
        zeigeOnline(n, vorher);
    }

    function zeigeOnline(z, vorher) {
        ALLE.forEach(function (s) {
            if (z.spiele[s]) spiele[s].maleOnline(z.spiele[s], z.du, vorher && vorher.spiele[s], !!gegnerName());
        });
    }

    function schuesseZeile(sp, du) {
        const n = sp.schuesse[du], quote = n ? Math.round(sp.treffer[du] / n * 100) : 0;
        return n + " Schüsse · " + quote + " % Treffer";
    }

    function zeigeRaumZeile() {
        const code = app.raum.code;
        $("raum-code").textContent = code;
        $("blatt-code").textContent = code;
        $("warten-code").textContent = code;
        const text = "Spiel mit mir auf IT Wolf: " + raumLink(code) + " (Code " + code + ")";
        document.querySelectorAll("[data-whatsapp]").forEach(function (a) { a.href = "https://wa.me/?text=" + encodeURIComponent(text); });
        const z = app.raum.zustand;
        if (z && gegnerName()) {
            const da = z.online[1 - z.du];
            $("raum-gegner").textContent = gegnerName() + (da ? " ist da" : " ist offline");
            $("raum-punkt").classList.toggle("abwesend", !da);
        }
    }

    function freundModus() {
        if (app.gegner === "freund") return;
        app.gegner = "freund";
        Object.keys(spiele).forEach(function (s) { spiele[s].pausiere(); });
        Object.keys(spiele).forEach(function (s) { spiele[s].leeren(); });
        const gemerkt = lies("spiele-raum");
        const n = gespeicherterName();
        if (gemerkt && n) verbinde(gemerkt, n);
        else ansicht();
    }

    function computerModus() {
        if (app.gegner === "computer") return;
        trenne();
        app.gegner = "computer";
        Object.keys(spiele).forEach(function (s) { spiele[s].neu(); });
        ansicht();
    }

    // --- Knoepfe der Startkarte und der Raumzeile -----------------------

    codeFeld.addEventListener("input", function () { codeFeld.value = saubererCode(codeFeld.value); });
    codeFeld.addEventListener("keydown", function (e) { if (e.key === "Enter") $("raum-beitreten").click(); });
    nameFeld.addEventListener("keydown", function (e) { if (e.key === "Enter") (codeFeld.value ? $("raum-beitreten") : $("raum-eroeffnen")).click(); });

    $("raum-eroeffnen").addEventListener("click", async function () {
        const n = nameNehmen();
        if (!n) return;
        const knopf = this;
        knopf.disabled = true;
        hinweis.textContent = "";
        try {
            const antwort = await fetch("/api/raum/neu", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ spiel: app.spiel }),
            });
            const daten = await antwort.json().catch(function () { return {}; });
            if (!antwort.ok || !daten.code) throw new Error(daten.fehler || "Fehler");
            verbinde(daten.code, n);
        } catch (e) {
            hinweis.textContent = "Das hat nicht geklappt – versuch es gleich noch einmal.";
        }
        knopf.disabled = false;
    });

    $("raum-beitreten").addEventListener("click", function () {
        const code = saubererCode(codeFeld.value);
        if (!CODE_MUSTER.test(code)) {
            hinweis.textContent = "Der Code hat fünf Zeichen.";
            codeFeld.focus();
            return;
        }
        const n = nameNehmen();
        if (!n) return;
        beitreten(code, n);
    });

    async function beitreten(code, name) {
        try {
            const info = await (await fetch("/api/raum/" + code, { cache: "no-store" })).json();
            if (!info || !info.existiert) { hinweis.textContent = "Diesen Code gibt es nicht (mehr)."; ansicht(); return; }
        } catch (e) {
            hinweis.textContent = "Keine Verbindung – versuch es gleich noch einmal.";
            return;
        }
        verbinde(code, name);
    }

    function zeigeBlatt(an) {
        $("raum-blatt").hidden = !an;
        $("raum-teilen").setAttribute("aria-expanded", an ? "true" : "false");
    }
    $("raum-teilen").addEventListener("click", function (e) {
        e.stopPropagation();
        zeigeBlatt($("raum-blatt").hidden);
    });
    document.addEventListener("click", function (e) {
        if (!$("raum-blatt").hidden && !e.target.closest("#raum-blatt")) zeigeBlatt(false);
    });
    $("raum-raus").addEventListener("click", verlasse);
    document.querySelectorAll("[data-verlassen]").forEach(function (k) { k.addEventListener("click", verlasse); });
    document.querySelectorAll("[data-kopieren]").forEach(function (k) {
        k.addEventListener("click", async function () {
            if (!app.raum) return;
            const link = raumLink(app.raum.code);
            const vorher = k.textContent;
            try {
                await navigator.clipboard.writeText(link);
                k.textContent = "Kopiert ✓";
            } catch (e) {
                window.prompt("Link zum Kopieren:", link);
            }
            setTimeout(function () { k.textContent = vorher; }, 1800);
        });
    });

    // ===============================================================
    // Tic Tac Toe

    (function ticTacToe() {
        const brettEl = $("board");
        const REIHEN = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
        const SPEICHER = "tictactoe-scores";   // derselbe Schluessel wie frueher im Impressum

        let brett, vorbei, gesperrt, timer = null, anzahl = 0, zug = "", zugArt = "du", zugDetail = "", letzteReihe = null;
        let stufe = "unschlagbar";
        let stand = ladeStand(SPEICHER, { win: 0, loss: 0, draw: 0 });
        let onlineSp = null, onlineDu = 0;

        const zellen = [];
        for (let i = 0; i < 9; i++) {
            const c = el("div", "cell");
            c.setAttribute("role", "gridcell");
            c.addEventListener("click", function () { klick(i); });
            brettEl.appendChild(c);
            zellen.push(c);
        }

        function sperre(an) {
            gesperrt = an;
            brettEl.classList.toggle("locked", an);
        }

        function setzeText(t, art, detail) { zug = t; zugArt = art || "du"; zugDetail = detail || ""; meldeTexte("ttt"); }

        // Brett aus Symbolen ("", "X", "O") malen; nur neue Symbole poppen.
        function male(symbole, siegReihe) {
            symbole.forEach(function (sym, i) {
                const c = zellen[i];
                if ((c.dataset.sym || "") !== sym) {
                    c.textContent = "";
                    if (sym) c.appendChild(el("span", "tic-mark", sym));
                    c.dataset.sym = sym;
                }
                c.classList.toggle("placed", !!sym);
                c.classList.toggle("cell--win", !!siegReihe && siegReihe.indexOf(i) >= 0);
            });
            letzteReihe = siegReihe;
            linieNachziehen();
        }

        function linieNachziehen() {
            const alt = $("win-line-svg");
            if (alt) alt.remove();
            if (letzteReihe) zeichneLinie(letzteReihe);
        }

        function siegVon(b, sym) {
            for (const r of REIHEN) if (r.every(function (i) { return b[i] === sym; })) return r;
            return null;
        }

        function klick(i) {
            if (app.gegner === "computer") return computerKlick(i);
            const sp = onlineSp;
            if (!onlineErlaubt(sp, onlineDu) || sp.brett[i] !== -1) return;
            if (app.raum && app.raum.verbindung) app.raum.verbindung.sende({ typ: "zug", spiel: "ttt", wert: i });
        }

        // --- gegen den Computer ---------------------------------------

        function neu() {
            if (timer) { clearTimeout(timer); timer = null; }
            brett = new Array(9).fill("");
            vorbei = false;
            anzahl = 0;
            sperre(false);
            male(brett, null);
            setzeText("Du bist dran · X");
        }

        function computerKlick(i) {
            if (vorbei) return stupser("Das Spiel ist vorbei – tippe auf „Nochmal“.");
            if (gesperrt) return stupser("Der Computer ist dran – einen Moment.");
            if (brett[i]) return;
            brett[i] = "X";
            anzahl++;
            male(brett, null);
            if (pruefe()) return;
            sperre(true);
            setzeText("Computer ist dran", "warten");
            timer = setTimeout(computerZug, 450);
        }

        function computerZug() {
            timer = null;
            if (vorbei) return;
            const zugIndex = (stufe === "einfach" && Math.random() < 0.6) ? zufallsZug() : besterZug();
            brett[zugIndex] = "O";
            anzahl++;
            male(brett, null);
            if (pruefe()) return;
            sperre(false);
            setzeText("Du bist dran · X");
        }

        function pruefe() {
            const x = siegVon(brett, "X"), o = siegVon(brett, "O");
            const voll = brett.every(function (f) { return f; });
            if (!x && !o && !voll) return false;
            vorbei = true;
            sperre(true);
            male(brett, x || o);
            let art;
            if (x) { stand.win++; art = "sieg"; }
            else if (o) { stand.loss++; art = "niederlage"; }
            else { stand.draw++; art = "remis"; }
            speichereStand(SPEICHER, stand);
            setzeText(art === "sieg" ? "Du hast gewonnen" : art === "niederlage" ? "Der Computer gewinnt" : "Unentschieden", art, "nach " + zuege(anzahl));
            return true;
        }

        function zufallsZug() {
            const frei = [];
            brett.forEach(function (f, i) { if (!f) frei.push(i); });
            return zufall(frei);
        }

        // Erst gewinnen, dann blocken, sonst Minimax.
        function besterZug() {
            for (const sym of ["O", "X"]) {
                for (let i = 0; i < 9; i++) {
                    if (brett[i]) continue;
                    brett[i] = sym;
                    const s = siegVon(brett, sym);
                    brett[i] = "";
                    if (s) return i;
                }
            }
            let best = -Infinity, kandidaten = [];
            for (let i = 0; i < 9; i++) {
                if (brett[i]) continue;
                brett[i] = "O";
                const w = minimax(false, 0);
                brett[i] = "";
                if (w > best) { best = w; kandidaten = [i]; }
                else if (w === best) kandidaten.push(i);
            }
            return zufall(kandidaten);
        }

        function minimax(oAmZug, tiefe) {
            if (siegVon(brett, "O")) return 10 - tiefe;
            if (siegVon(brett, "X")) return tiefe - 10;
            if (brett.every(function (f) { return f; })) return 0;
            let best = oAmZug ? -Infinity : Infinity;
            for (let i = 0; i < 9; i++) {
                if (brett[i]) continue;
                brett[i] = oAmZug ? "O" : "X";
                const w = minimax(!oAmZug, tiefe + 1);
                brett[i] = "";
                best = oAmZug ? Math.max(best, w) : Math.min(best, w);
            }
            return best;
        }

        // Gewinnlinie ueber den drei Symbolen. Bei verstecktem Brett (Breite 0)
        // wird sie beim naechsten Anzeigen nachgezogen.
        function zeichneLinie(reihe) {
            const rect = brettEl.getBoundingClientRect();
            if (!rect.width) return;
            const a = zellen[reihe[0]].getBoundingClientRect();
            const c = zellen[reihe[2]].getBoundingClientRect();
            let x1 = a.left + a.width / 2 - rect.left, y1 = a.top + a.height / 2 - rect.top;
            let x2 = c.left + c.width / 2 - rect.left, y2 = c.top + c.height / 2 - rect.top;
            const dx = x2 - x1, dy = y2 - y1;
            const laenge = Math.sqrt(dx * dx + dy * dy) || 1;
            const ueber = a.width * 0.3;
            x1 -= dx / laenge * ueber; y1 -= dy / laenge * ueber;
            x2 += dx / laenge * ueber; y2 += dy / laenge * ueber;
            const ns = "http://www.w3.org/2000/svg";
            const svg = document.createElementNS(ns, "svg");
            svg.id = "win-line-svg";
            svg.classList.add("win-line-svg");
            svg.setAttribute("width", rect.width);
            svg.setAttribute("height", rect.height);
            svg.setAttribute("viewBox", "0 0 " + rect.width + " " + rect.height);
            const linie = document.createElementNS(ns, "line");
            linie.setAttribute("class", "win-line");
            linie.setAttribute("x1", x1); linie.setAttribute("y1", y1);
            linie.setAttribute("x2", x2); linie.setAttribute("y2", y2);
            svg.appendChild(linie);
            brettEl.appendChild(svg);
            const strecke = Math.sqrt((x2 - x1) * (x2 - x1) + (y2 - y1) * (y2 - y1));
            linie.style.strokeDasharray = strecke;
            linie.style.strokeDashoffset = strecke;
            void linie.getBoundingClientRect();
            linie.style.transition = "stroke-dashoffset 0.65s cubic-bezier(0.4, 0, 0.2, 1)";
            linie.style.strokeDashoffset = "0";
        }

        aufWahl($("stufe-ttt"), function (wert) {
            if (wert === "einfach" || wert === "unschlagbar") { stufe = wert; neu(); }
        });

        spiele.ttt = {
            neu: neu,
            linieNachziehen: linieNachziehen,
            pausiere: function () { if (timer) { clearTimeout(timer); timer = null; } vorbei = true; },
            leeren: function () { onlineSp = null; male(new Array(9).fill(""), null); sperre(true); },
            texte: function () {
                return { zug: zug, art: zugArt, detail: zugDetail, vorbei: !!vorbei, stand: ["Du " + stand.win, "Remis " + stand.draw, "Computer " + stand.loss] };
            },
            maleOnline: function (sp, du, alt, beide) {
                onlineSp = sp;
                onlineDu = du;
                const symbole = sp.brett.map(function (p) { return p === -1 ? "" : p === 0 ? "X" : "O"; });
                if (alt && alt.status === "vorbei" && sp.status !== "vorbei") male(new Array(9).fill(""), null);
                male(symbole, sp.status === "vorbei" && sp.ergebnis ? sp.ergebnis.reihe : null);
                sperre(!(beide && sp.status === "laeuft" && sp.amZug === du));
            },
        };
        neu();
    })();

    // ===============================================================
    // Vier gewinnt (gegen den Computer: Negamax mit Alpha-Beta-Schnitt,
    // die Suchtiefe ist die Schwierigkeit)

    (function vierGewinnt() {
        const brettEl = $("vier-brett");
        const ZEILEN = 6, SPALTEN = 7;
        const FALL_BASIS = 0.34, FALL_JE_REIHE = 0.075;   // Sekunden (Fall + Nachfedern)
        const TIEFE = { einfach: 2, mittel: 5, schwer: 7 };
        const SPEICHER = "vier-scores";

        let feld, vorbei, timer = null, anzahl = 0, zug = "", zugArt = "du", zugDetail = "";
        let stufe = "mittel";
        let stand = ladeStand(SPEICHER, { sieg: 0, remis: 0, niederlage: 0 });
        let onlineSp = null, onlineDu = 0;

        const zellen = [];
        for (let z = 0; z < ZEILEN; z++) {
            zellen.push([]);
            for (let s = 0; s < SPALTEN; s++) {
                const zelle = el("button", "vier-zelle");
                zelle.type = "button";
                zelle.setAttribute("aria-label", "Spalte " + (s + 1));
                zelle.addEventListener("click", function () { klick(s); });
                zelle.addEventListener("mouseenter", function () { markiereSpalte(s); });
                brettEl.appendChild(zelle);
                zellen[z].push(zelle);
            }
        }
        brettEl.addEventListener("mouseleave", function () { markiereSpalte(-1); });

        function markiereSpalte(spalte) {
            for (let z = 0; z < ZEILEN; z++)
                for (let s = 0; s < SPALTEN; s++)
                    zellen[z][s].classList.toggle("spalte-hover", s === spalte);
        }

        function sperre(an) { brettEl.classList.toggle("gesperrt", an); }
        function setzeText(t, art, detail) { zug = t; zugArt = art || "du"; zugDetail = detail || ""; meldeTexte("vier"); }

        // werte[z][s]: 0, "du" oder "pc". Nur der Stein auf "neu" faellt.
        function male(werte, neu, siegFelder) {
            // Faellt gerade ein Stein, leuchtet die Gewinnreihe erst nach der Landung.
            let warte = 0;
            if (neu >= 0) warte = FALL_BASIS + (Math.floor(neu / SPALTEN) + 1) * FALL_JE_REIHE;
            else {
                const faellend = brettEl.querySelector(".stein.faellt");
                if (faellend) warte = parseFloat(faellend.style.getPropertyValue("--fallzeit")) || 0;
            }
            for (let z = 0; z < ZEILEN; z++) {
                for (let s = 0; s < SPALTEN; s++) {
                    const zelle = zellen[z][s];
                    const w = werte[z][s] || "";
                    if ((zelle.dataset.stein || "") !== w) {
                        zelle.textContent = "";
                        if (w) {
                            const stein = el("i", "stein " + w);
                            if (z * SPALTEN + s === neu) {
                                stein.classList.add("faellt");
                                stein.style.setProperty("--fall", z + 1);
                                stein.style.setProperty("--fallzeit", (FALL_BASIS + (z + 1) * FALL_JE_REIHE) + "s");
                                stein.addEventListener("animationend", function () { stein.classList.remove("faellt"); });
                            }
                            zelle.appendChild(stein);
                        }
                        zelle.dataset.stein = w;
                        zelle.setAttribute("aria-label", "Spalte " + (s + 1) + (w ? (w === "du" ? ", dein Stein" : ", Stein des Gegners") : ""));
                    }
                    const istSieg = !!siegFelder && siegFelder.indexOf(z * SPALTEN + s) >= 0;
                    if (istSieg && !zelle.classList.contains("sieg")) zelle.style.setProperty("--sieg-warte", warte + "s");
                    zelle.classList.toggle("sieg", istSieg);
                }
            }
        }

        function leer() {
            const f = [];
            for (let z = 0; z < ZEILEN; z++) f.push(new Array(SPALTEN).fill(0));
            return f;
        }

        function alsWerte(f) {
            return f.map(function (reihe) { return reihe.map(function (x) { return x === 1 ? "du" : x === 2 ? "pc" : 0; }); });
        }

        function klick(s) {
            if (app.gegner === "computer") return computerKlick(s);
            const sp = onlineSp;
            if (!onlineErlaubt(sp, onlineDu)) return;
            if (sp.brett[s] !== -1) return stupser("Diese Spalte ist voll.");
            if (app.raum && app.raum.verbindung) app.raum.verbindung.sende({ typ: "zug", spiel: "vier", wert: s });
        }

        // --- gegen den Computer ---------------------------------------

        function neu() {
            if (timer) { clearTimeout(timer); timer = null; }
            feld = leer();
            vorbei = false;
            anzahl = 0;
            sperre(false);
            male(alsWerte(feld), -1, null);
            setzeText("Du bist dran");
        }

        function freieZeile(f, s) {
            for (let z = ZEILEN - 1; z >= 0; z--) if (f[z][s] === 0) return z;
            return -1;
        }

        function siegReihe(f, z, s) {
            const sp = f[z][s];
            for (const r of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
                const reihe = [[z, s]];
                for (const vz of [1, -1]) {
                    let zz = z + r[0] * vz, ss = s + r[1] * vz;
                    while (zz >= 0 && zz < ZEILEN && ss >= 0 && ss < SPALTEN && f[zz][ss] === sp) {
                        reihe.push([zz, ss]);
                        zz += r[0] * vz; ss += r[1] * vz;
                    }
                }
                if (reihe.length >= 4) return reihe;
            }
            return null;
        }

        function setze(z, s, sp) {
            feld[z][s] = sp;
            anzahl++;
            male(alsWerte(feld), z * SPALTEN + s, null);
        }

        function pruefe(z, s) {
            const reihe = siegReihe(feld, z, s);
            const voll = feld[0].every(function (x) { return x !== 0; });
            if (!reihe && !voll) return false;
            vorbei = true;
            sperre(true);
            let art;
            if (reihe) {
                male(alsWerte(feld), -1, reihe.map(function (p) { return p[0] * SPALTEN + p[1]; }));
                if (feld[z][s] === 1) { stand.sieg++; art = "sieg"; } else { stand.niederlage++; art = "niederlage"; }
            } else {
                stand.remis++;
                art = "remis";
            }
            speichereStand(SPEICHER, stand);
            setzeText(art === "sieg" ? "Du hast gewonnen" : art === "niederlage" ? "Der Computer gewinnt" : "Unentschieden", art, "nach " + zuege(anzahl));
            return true;
        }

        function computerKlick(s) {
            if (vorbei) return stupser("Das Spiel ist vorbei – tippe auf „Nochmal“.");
            if (brettEl.classList.contains("gesperrt")) return stupser("Der Computer ist dran – einen Moment.");
            const z = freieZeile(feld, s);
            if (z < 0) return stupser("Diese Spalte ist voll.");
            setze(z, s, 1);
            if (pruefe(z, s)) return;
            sperre(true);
            setzeText("Computer ist dran", "warten");
            timer = setTimeout(computerZug, 450);
        }

        function computerZug() {
            timer = null;
            if (vorbei) return;
            const s = besteSpalte(feld, stufe);
            const z = freieZeile(feld, s);
            setze(z, s, 2);
            if (pruefe(z, s)) return;
            sperre(false);
            setzeText("Du bist dran");
        }

        const REIHENFOLGE = [3, 2, 4, 1, 5, 0, 6];

        function bewerteFenster(a, b, c, d, sp) {
            let eigen = 0, fremd = 0;
            for (const x of [a, b, c, d]) {
                if (x === sp) eigen++;
                else if (x !== 0) fremd++;
            }
            if (eigen && fremd) return 0;
            if (eigen === 3) return 6;
            if (eigen === 2) return 2;
            if (fremd === 3) return -5;
            if (fremd === 2) return -2;
            return 0;
        }

        function bewerte(f, sp) {
            let wert = 0;
            for (let z = 0; z < ZEILEN; z++) {
                if (f[z][3] === sp) wert += 3;
                else if (f[z][3] !== 0) wert -= 3;
            }
            for (let z = 0; z < ZEILEN; z++) {
                for (let s = 0; s < SPALTEN; s++) {
                    if (s + 3 < SPALTEN) wert += bewerteFenster(f[z][s], f[z][s + 1], f[z][s + 2], f[z][s + 3], sp);
                    if (z + 3 < ZEILEN) {
                        wert += bewerteFenster(f[z][s], f[z + 1][s], f[z + 2][s], f[z + 3][s], sp);
                        if (s + 3 < SPALTEN) wert += bewerteFenster(f[z][s], f[z + 1][s + 1], f[z + 2][s + 2], f[z + 3][s + 3], sp);
                        if (s - 3 >= 0) wert += bewerteFenster(f[z][s], f[z + 1][s - 1], f[z + 2][s - 2], f[z + 3][s - 3], sp);
                    }
                }
            }
            return wert;
        }

        function suche(f, tiefe, alpha, beta, sp) {
            let best = -Infinity, offen = false;
            for (const s of REIHENFOLGE) {
                const z = freieZeile(f, s);
                if (z < 0) continue;
                offen = true;
                f[z][s] = sp;
                let wert;
                if (siegReihe(f, z, s)) wert = 100000 + tiefe;
                else if (tiefe <= 1) wert = -bewerte(f, 3 - sp);
                else wert = -suche(f, tiefe - 1, -beta, -alpha, 3 - sp);
                f[z][s] = 0;
                if (wert > best) best = wert;
                if (best > alpha) alpha = best;
                if (alpha >= beta) break;
            }
            return offen ? best : 0;
        }

        function besteSpalte(f, stufeJetzt) {
            const moeglich = REIHENFOLGE.filter(function (s) { return freieZeile(f, s) >= 0; });
            for (const s of moeglich) {
                const z = freieZeile(f, s);
                f[z][s] = 2;
                const sieg = siegReihe(f, z, s);
                f[z][s] = 0;
                if (sieg) return s;
            }
            if (stufeJetzt === "einfach" && Math.random() < 0.5) return zufall(moeglich);
            const tiefe = TIEFE[stufeJetzt] || TIEFE.mittel;
            let bester = -Infinity, kandidaten = [];
            for (const s of moeglich) {
                const z = freieZeile(f, s);
                f[z][s] = 2;
                const wert = -suche(f, tiefe - 1, -Infinity, Infinity, 1);
                f[z][s] = 0;
                if (wert > bester) { bester = wert; kandidaten = [s]; }
                else if (wert === bester) kandidaten.push(s);
            }
            return zufall(kandidaten);
        }

        aufWahl($("stufe-vier"), function (wert) { if (wert && TIEFE[wert]) stufe = wert; });

        spiele.vier = {
            neu: neu,
            pausiere: function () { if (timer) { clearTimeout(timer); timer = null; } vorbei = true; },
            leeren: function () { onlineSp = null; male(alsWerte(leer()), -1, null); sperre(true); },
            texte: function () {
                return { zug: zug, art: zugArt, detail: zugDetail, vorbei: !!vorbei, stand: ["Du " + stand.sieg, "Remis " + stand.remis, "Computer " + stand.niederlage] };
            },
            maleOnline: function (sp, du, alt, beide) {
                onlineSp = sp;
                onlineDu = du;
                const werte = [];
                for (let r = 0; r < ZEILEN; r++) {
                    werte.push([]);
                    for (let s = 0; s < SPALTEN; s++) {
                        const p = sp.brett[r * SPALTEN + s];
                        werte[r].push(p === -1 ? 0 : p === du ? "du" : "pc");
                    }
                }
                // Nur ein wirklich neuer Zug faellt animiert; beim ersten Laden nicht.
                const neuerStein = alt && alt.zuege !== sp.zuege ? sp.letzter : -1;
                male(werte, neuerStein, sp.status === "vorbei" && sp.ergebnis ? sp.ergebnis.reihe : null);
                sperre(!(beide && sp.status === "laeuft" && sp.amZug === du));
            },
        };
        neu();
    })();

    // ===============================================================
    // Schiffe versenken (gegen den Computer und gegen Freunde)
    //
    // 10 x 10, Flotte 5-4-3-3-2, Schiffe beruehren sich nicht (auch nicht
    // schraeg). Nach einem Treffer darf man noch einmal. Um ein versenktes
    // Schiff wird automatisch Wasser markiert. "Einfach" schiesst zufaellig,
    // "Schwer" rechnet aus, wo die Schiffe am wahrscheinlichsten liegen.

    (function schiffeVersenken() {
        const gitterGegner = $("meer-gegner");
        const gitterDu = $("meer-du");
        const N = 10;
        const FLOTTE = [5, 4, 3, 3, 2];
        const SPEICHER = "schiffe-scores";
        const knopfMischen = $("schiffe-mischen");

        let stufe = "schwer";
        let stand = ladeStand(SPEICHER, { sieg: 0, niederlage: 0 });
        let du, gegner, phase, timer = null, schuesse = 0, treffer = 0, zug = "", zugArt = "du", zugDetail = "";
        let onlineSp = null, onlineDu = 0;   // gegen einen Freund: Ansicht vom Server

        function setzeText(t, art, detail) { zug = t; zugArt = art || "du"; zugDetail = detail || ""; meldeTexte("schiffe"); }

        function nachbarn(i, schraeg) {
            const z = Math.floor(i / N), s = i % N, liste = [];
            for (let dz = -1; dz <= 1; dz++) {
                for (let ds = -1; ds <= 1; ds++) {
                    if (!dz && !ds) continue;
                    if (!schraeg && dz && ds) continue;
                    const zz = z + dz, ss = s + ds;
                    if (zz >= 0 && zz < N && ss >= 0 && ss < N) liste.push(zz * N + ss);
                }
            }
            return liste;
        }

        function neueFlotte() {
            for (;;) {
                const belegt = new Array(N * N).fill(-1);
                const schiffe = [];
                let ok = true;
                for (let nr = 0; nr < FLOTTE.length && ok; nr++) {
                    const laenge = FLOTTE[nr];
                    let gesetzt = false;
                    for (let versuch = 0; versuch < 200 && !gesetzt; versuch++) {
                        const quer = Math.random() < 0.5;
                        const z = Math.floor(Math.random() * (quer ? N : N - laenge + 1));
                        const s = Math.floor(Math.random() * (quer ? N - laenge + 1 : N));
                        const felder = [];
                        for (let k = 0; k < laenge; k++) felder.push(quer ? z * N + s + k : (z + k) * N + s);
                        const frei = felder.every(function (i) {
                            return belegt[i] < 0 && nachbarn(i, true).every(function (j) { return belegt[j] < 0; });
                        });
                        if (frei) {
                            felder.forEach(function (i) { belegt[i] = nr; });
                            schiffe.push({ felder: felder, treffer: 0 });
                            gesetzt = true;
                        }
                    }
                    if (!gesetzt) ok = false;
                }
                if (ok) return { belegt: belegt, schiffe: schiffe, schuss: new Array(N * N).fill(0), auto: new Array(N * N).fill(false) };
            }
        }

        function schwimmend(seite) {
            return seite.schiffe.filter(function (s) { return s.treffer < s.felder.length; }).length;
        }

        function schiesse(seite, i) {
            const nr = seite.belegt[i];
            if (nr < 0) { seite.schuss[i] = 1; return "wasser"; }
            seite.schuss[i] = 2;
            const schiff = seite.schiffe[nr];
            schiff.treffer++;
            if (schiff.treffer < schiff.felder.length) return "treffer";
            schiff.felder.forEach(function (f) {
                nachbarn(f, true).forEach(function (j) {
                    if (seite.schuss[j] === 0) { seite.schuss[j] = 1; seite.auto[j] = true; }
                });
            });
            return "versenkt";
        }

        function baueGitter(gitter, klickbar) {
            gitter.textContent = "";
            for (let i = 0; i < N * N; i++) {
                const feld = el(klickbar ? "button" : "span", "meer-feld");
                if (klickbar) {
                    feld.type = "button";
                    feld.addEventListener("click", function () { spielerSchuss(i); });
                }
                feld.setAttribute("aria-label", String.fromCharCode(65 + (i % N)) + (Math.floor(i / N) + 1));
                gitter.appendChild(feld);
            }
        }

        function male(gitter, seite, offen, letzter) {
            const felder = gitter.children;
            for (let i = 0; i < N * N; i++) {
                const e = felder[i];
                const nr = seite.belegt[i];
                const versenkt = nr >= 0 && seite.schiffe[nr].treffer === seite.schiffe[nr].felder.length;
                e.className = "meer-feld";
                e.textContent = "";
                if (seite.schuss[i]) e.classList.add("beschossen");
                if (seite.schuss[i] === 2) {
                    e.classList.add(versenkt ? "versenkt" : "treffer");
                    e.textContent = "✕";
                } else if (seite.schuss[i] === 1) {
                    e.classList.add("wasser");
                    if (seite.auto[i]) e.classList.add("auto");
                } else if (nr >= 0 && offen) {
                    e.classList.add("schiff");
                }
                if (i === letzter) e.classList.add("letzter");
            }
        }

        function zeigeRest() {
            $("schiffe-rest-gegner").textContent = "· " + schwimmend(gegner) + " von " + FLOTTE.length + " übrig";
            $("schiffe-rest-du").textContent = "· " + schwimmend(du) + " von " + FLOTTE.length + " übrig";
        }

        function setzePhase(neuePhase) {
            phase = neuePhase;
            gitterGegner.parentElement.classList.toggle("gesperrt", phase === "computer" || phase === "vorbei");
            knopfMischen.disabled = phase !== "start";
        }

        function neu() {
            if (timer) { clearTimeout(timer); timer = null; }
            du = neueFlotte();
            gegner = neueFlotte();
            schuesse = 0;
            treffer = 0;
            male(gitterDu, du, true, -1);
            male(gitterGegner, gegner, false, -1);
            zeigeRest();
            setzePhase("start");
            setzeText("Du bist dran – schieß aufs Feld des Gegners");
        }

        function mischen() {
            if (app.gegner === "freund") {
                if (app.raum && app.raum.verbindung) app.raum.verbindung.sende({ typ: "mischen", spiel: "schiffe" });
                return;
            }
            if (phase !== "start") return;
            du = neueFlotte();
            male(gitterDu, du, true, -1);
        }

        function ende(gewonnen) {
            setzePhase("vorbei");
            if (gewonnen) stand.sieg++; else stand.niederlage++;
            const quote = schuesse ? Math.round(treffer / schuesse * 100) : 0;
            setzeText(gewonnen ? "Du hast gewonnen" : "Der Computer gewinnt", gewonnen ? "sieg" : "niederlage", schuesse + " Schüsse · " + quote + " % Treffer");
            male(gitterGegner, gegner, true, -1);
            speichereStand(SPEICHER, stand);
        }

        function spielerSchuss(i) {
            if (app.gegner === "freund") {
                if (!onlineErlaubt(onlineSp, onlineDu) || onlineSp.gegner.felder[i]) return;
                if (app.raum && app.raum.verbindung) app.raum.verbindung.sende({ typ: "zug", spiel: "schiffe", wert: i });
                return;
            }
            if (phase === "vorbei") return stupser("Das Spiel ist vorbei – tippe auf „Nochmal“.");
            if (phase === "computer") return stupser("Der Computer ist dran – einen Moment.");
            if (phase !== "start" && phase !== "du") return;
            if (gegner.schuss[i]) return;
            if (phase === "start") setzePhase("du");
            const e = schiesse(gegner, i);
            schuesse++;
            if (e !== "wasser") treffer++;
            male(gitterGegner, gegner, false, i);
            zeigeRest();
            if (!schwimmend(gegner)) { ende(true); return; }
            if (e === "versenkt") { setzeText("Versenkt! Du bist nochmal dran"); return; }
            if (e === "treffer") { setzeText("Treffer! Du bist nochmal dran"); return; }
            setzePhase("computer");
            setzeText("Wasser – der Computer ist dran", "warten");
            timer = setTimeout(computerSchuss, 700);
        }

        function computerSchuss() {
            timer = null;
            if (phase !== "computer") return;
            const i = waehleZiel();
            const e = schiesse(du, i);
            male(gitterDu, du, true, i);
            zeigeRest();
            if (!schwimmend(du)) { ende(false); return; }
            if (e !== "wasser") {
                setzeText(e === "versenkt" ? "Computer versenkt ein Schiff – er ist weiter dran" : "Computer trifft – er ist weiter dran", "warten");
                timer = setTimeout(computerSchuss, 800);
                return;
            }
            setzePhase("du");
            setzeText("Daneben – du bist dran");
        }

        function offeneTreffer() {
            const liste = [];
            for (let i = 0; i < N * N; i++) {
                if (du.schuss[i] !== 2) continue;
                const s = du.schiffe[du.belegt[i]];
                if (s.treffer < s.felder.length) liste.push(i);
            }
            return liste;
        }

        function waehleZiel() {
            const offen = [];
            for (let i = 0; i < N * N; i++) if (!du.schuss[i]) offen.push(i);
            const getroffen = offeneTreffer();
            if (stufe === "einfach") {
                if (getroffen.length) {
                    const ziele = [];
                    getroffen.forEach(function (t) {
                        nachbarn(t, false).forEach(function (j) { if (!du.schuss[j]) ziele.push(j); });
                    });
                    if (ziele.length) return zufall(ziele);
                }
                return zufall(offen);
            }
            if (getroffen.length) {
                const ziele = verfolge(getroffen);
                if (ziele.length) return zufall(ziele);
            }
            return dichteZiel(offen);
        }

        // Liegen mehrere Treffer in einer Linie, nur an deren Enden weiterschiessen.
        function verfolge(getroffen) {
            if (getroffen.length >= 2) {
                const zeilen = new Set(getroffen.map(function (i) { return Math.floor(i / N); }));
                const spalten = new Set(getroffen.map(function (i) { return i % N; }));
                const sortiert = getroffen.slice().sort(function (a, b) { return a - b; });
                let enden = [];
                const a = sortiert[0], b = sortiert[sortiert.length - 1];
                if (zeilen.size === 1) {
                    if (a % N > 0) enden.push(a - 1);
                    if (b % N < N - 1) enden.push(b + 1);
                } else if (spalten.size === 1) {
                    if (a >= N) enden.push(a - N);
                    if (b < N * (N - 1)) enden.push(b + N);
                }
                enden = enden.filter(function (j) { return !du.schuss[j]; });
                if (enden.length) return enden;
            }
            const ziele = [];
            getroffen.forEach(function (t) {
                nachbarn(t, false).forEach(function (j) { if (!du.schuss[j] && ziele.indexOf(j) < 0) ziele.push(j); });
            });
            return ziele;
        }

        // Fuer jedes offene Feld zaehlen, wie viele Lagen der noch
        // schwimmenden Schiffe es abdecken koennten.
        function dichteZiel(offen) {
            const dichte = new Array(N * N).fill(0);
            const rest = du.schiffe.filter(function (s) { return s.treffer < s.felder.length; })
                .map(function (s) { return s.felder.length; });
            rest.forEach(function (laenge) {
                for (let z = 0; z < N; z++) {
                    for (let s = 0; s < N; s++) {
                        for (const quer of [true, false]) {
                            if (quer && s + laenge > N) continue;
                            if (!quer && z + laenge > N) continue;
                            const felder = [];
                            let passt = true;
                            for (let k = 0; k < laenge && passt; k++) {
                                const i = quer ? z * N + s + k : (z + k) * N + s;
                                if (du.schuss[i]) passt = false;
                                felder.push(i);
                            }
                            if (passt) felder.forEach(function (i) { dichte[i]++; });
                        }
                    }
                }
            });
            let max = -1, beste = [];
            offen.forEach(function (i) {
                if (dichte[i] > max) { max = dichte[i]; beste = [i]; }
                else if (dichte[i] === max) beste.push(i);
            });
            return zufall(beste.length ? beste : offen);
        }

        aufWahl($("stufe-schiffe"), function (wert) {
            if (wert === "einfach" || wert === "schwer") stufe = wert;
        });
        knopfMischen.addEventListener("click", mischen);
        $("schiffe-bereit").addEventListener("click", function () {
            if (app.raum && app.raum.verbindung) app.raum.verbindung.sende({ typ: "bereit", spiel: "schiffe" });
        });

        // Gegen einen Freund: der Server schickt pro Feld einen Code
        // (0 offen, 1 Wasser, 2 Wasser automatisch, 3 Treffer, 4 versenkt,
        // 5 Schiff) - vom Gegner nur Beschossenes, ausser das Spiel ist vorbei.
        function maleCodes(gitter, felder, letzter) {
            const kinder = gitter.children;
            for (let i = 0; i < N * N; i++) {
                const e = kinder[i], c = felder[i];
                e.className = "meer-feld";
                e.textContent = "";
                if (c >= 1 && c <= 4) e.classList.add("beschossen");
                if (c === 1 || c === 2) e.classList.add("wasser");
                if (c === 2) e.classList.add("auto");
                if (c === 3 || c === 4) { e.classList.add(c === 4 ? "versenkt" : "treffer"); e.textContent = "✕"; }
                if (c === 5) e.classList.add("schiff");
                if (i === letzter) e.classList.add("letzter");
            }
        }

        baueGitter(gitterGegner, true);
        baueGitter(gitterDu, false);

        spiele.schiffe = {
            neu: neu,
            pausiere: function () { if (timer) { clearTimeout(timer); timer = null; } setzePhase("vorbei"); },
            leeren: function () { onlineSp = null; },
            texte: function () {
                return { zug: zug, art: zugArt, detail: zugDetail, vorbei: phase === "vorbei", stand: ["Du " + stand.sieg, "Computer " + stand.niederlage] };
            },
            maleOnline: function (sp, duPlatz, alt, beide) {
                onlineSp = sp;
                onlineDu = duPlatz;
                if (!sp || !sp.meine) return;
                const l = sp.letzter;
                maleCodes(gitterGegner, sp.gegner.felder, l && l.platz === duPlatz ? l.feld : -1);
                maleCodes(gitterDu, sp.meine.felder, l && l.platz !== duPlatz ? l.feld : -1);
                $("schiffe-rest-gegner").textContent = "· " + sp.gegner.rest + " von " + FLOTTE.length + " übrig";
                $("schiffe-rest-du").textContent = "· " + sp.meine.rest + " von " + FLOTTE.length + " übrig";
                gitterGegner.parentElement.classList.toggle("gesperrt", !(beide && sp.status === "laeuft" && sp.amZug === duPlatz));
                knopfMischen.disabled = !(sp.status === "aufstellen" && !sp.bereit[duPlatz]);
            },
        };
        neu();
    })();

    // ===============================================================
    // Gemeinsam fuer die drei Spiele vom 03.12.2026: Spielende gegen den
    // Computer (Stand speichern, Ergebnis oben als Text).

    function computerEnde(o) {
        // o: { art, stand, speicher, zeile, setzeText, textSieg, textNiederlage }
        speichereStand(o.speicher, o.stand);
        o.setzeText(o.art === "sieg" ? (o.textSieg || "Du hast gewonnen") : o.art === "niederlage" ? (o.textNiederlage || "Der Computer gewinnt") : "Unentschieden", o.art, o.zeile);
    }

    // ===============================================================
    // Reversi (gegen den Computer: Negamax mit Alpha-Beta, bewertet Lage
    // der Steine und Beweglichkeit; die Suchtiefe ist die Schwierigkeit,
    // "Schwer" rechnet die letzten Zuege bis zum Ende durch)

    (function reversi() {
        const brettEl = $("reversi-brett");
        const N = 8;
        const TIEFE = { einfach: 1, mittel: 3, schwer: 5 };
        const SPEICHER = "reversi-scores";
        const RICHTUNGEN = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
        // Ecken sind Gold, die Felder daneben gefaehrlich.
        const GEWICHT = [
            100, -20, 10, 5, 5, 10, -20, 100,
            -20, -50, -2, -2, -2, -2, -50, -20,
            10, -2, 1, 1, 1, 1, -2, 10,
            5, -2, 1, 0, 0, 1, -2, 5,
            5, -2, 1, 0, 0, 1, -2, 5,
            10, -2, 1, 1, 1, 1, -2, 10,
            -20, -50, -2, -2, -2, -2, -50, -20,
            100, -20, 10, 5, 5, 10, -20, 100,
        ];

        // Brett wie auf dem Server: -1 leer, sonst Platz. Gegen den Computer
        // ist 0 = du, 1 = Computer.
        let brett, amZug, vorbei, timer = null, zug = "", zugArt = "du", zugDetail = "";
        let stufe = "mittel";
        let stand = ladeStand(SPEICHER, { sieg: 0, remis: 0, niederlage: 0 });
        let onlineSp = null, onlineDu = 0;

        const zellen = [];
        for (let i = 0; i < N * N; i++) {
            const zelle = el("button", "reversi-zelle");
            zelle.type = "button";
            zelle.setAttribute("aria-label", String.fromCharCode(65 + (i % N)) + (Math.floor(i / N) + 1));
            zelle.addEventListener("click", function () { klick(i); });
            brettEl.appendChild(zelle);
            zellen.push(zelle);
        }

        function start() {
            const b = new Array(N * N).fill(-1);
            b[27] = 1; b[36] = 1; b[28] = 0; b[35] = 0;
            return b;
        }

        function dreht(b, p, feld) {
            if (b[feld] !== -1) return [];
            const z = Math.floor(feld / N), s = feld % N, alle = [];
            for (const r of RICHTUNGEN) {
                const linie = [];
                let zz = z + r[0], ss = s + r[1];
                while (zz >= 0 && zz < N && ss >= 0 && ss < N && b[zz * N + ss] === 1 - p) {
                    linie.push(zz * N + ss);
                    zz += r[0]; ss += r[1];
                }
                if (linie.length && zz >= 0 && zz < N && ss >= 0 && ss < N && b[zz * N + ss] === p) {
                    for (const x of linie) alle.push(x);
                }
            }
            return alle;
        }

        function moeglicheZuege(b, p) {
            const liste = [];
            for (let i = 0; i < N * N; i++) if (b[i] === -1 && dreht(b, p, i).length) liste.push(i);
            return liste;
        }

        function zaehle(b) {
            const n = [0, 0];
            for (const x of b) if (x >= 0) n[x]++;
            return n;
        }

        function sperre(an) { brettEl.classList.toggle("gesperrt", an); }
        function setzeText(t, art, detail) { zug = t; zugArt = art || "du"; zugDetail = detail || ""; meldeTexte("reversi"); }
        function zahlText(b, du) { const n = zaehle(b); return " · " + n[du] + " : " + n[1 - du]; }

        // Steine malen. Ein Stein, der die Farbe wechselt, dreht sich; ein
        // neuer wird gesetzt. "animiert" = false beim ersten Laden.
        function male(b, du, letzter, moeglich, animiert) {
            for (let i = 0; i < N * N; i++) {
                const zelle = zellen[i];
                const w = b[i] === -1 ? "" : b[i] === du ? "du" : "pc";
                const alt = zelle.dataset.stein || "";
                if (alt !== w) {
                    zelle.textContent = "";
                    if (w) {
                        const stein = el("i", "stein " + w);
                        if (animiert) stein.classList.add(alt ? "dreht" : "setzt");
                        zelle.appendChild(stein);
                    }
                    zelle.dataset.stein = w;
                }
                zelle.classList.toggle("letzter", i === letzter);
                zelle.classList.toggle("moeglich", moeglich.indexOf(i) >= 0);
                zelle.setAttribute("aria-label", String.fromCharCode(65 + (i % N)) + (Math.floor(i / N) + 1) + (w ? (w === "du" ? ", dein Stein" : ", Stein des Gegners") : ""));
            }
        }

        function klick(i) {
            if (app.gegner === "computer") return computerKlick(i);
            const sp = onlineSp;
            if (!onlineErlaubt(sp, onlineDu) || sp.brett[i] !== -1) return;
            if (!dreht(sp.brett, onlineDu, i).length) return stupser("Hier dreht sich nichts um – die Punkte zeigen, wo es geht.");
            if (app.raum && app.raum.verbindung) app.raum.verbindung.sende({ typ: "zug", spiel: "reversi", wert: i });
        }

        // --- gegen den Computer ---------------------------------------

        function neu() {
            if (timer) { clearTimeout(timer); timer = null; }
            brett = start();
            amZug = 0;
            vorbei = false;
            sperre(false);
            male(brett, 0, -1, moeglicheZuege(brett, 0), false);
            setzeText("Du bist dran" + zahlText(brett, 0));
        }

        function computerKlick(i) {
            if (vorbei) return stupser("Das Spiel ist vorbei – tippe auf „Nochmal“.");
            if (amZug !== 0) return stupser("Der Computer ist dran – einen Moment.");
            if (brett[i] !== -1) return;
            const d = dreht(brett, 0, i);
            if (!d.length) return stupser("Hier dreht sich nichts um – die Punkte zeigen, wo es geht.");
            setze(0, i, d);
        }

        function setze(p, feld, d) {
            brett[feld] = p;
            for (const x of d) brett[x] = p;
            const gegner = moeglicheZuege(brett, 1 - p).length;
            const selbst = gegner ? 0 : moeglicheZuege(brett, p).length;
            if (!gegner && !selbst) {
                male(brett, 0, feld, [], true);
                return ende();
            }
            amZug = gegner ? 1 - p : p;
            male(brett, 0, feld, amZug === 0 ? moeglicheZuege(brett, 0) : [], true);
            if (amZug === 0) {
                sperre(false);
                setzeText((p === 0 ? "Computer muss aussetzen – du bist nochmal dran" : "Du bist dran") + zahlText(brett, 0));
            } else {
                sperre(true);
                setzeText((p === 1 ? "Du kannst nicht ziehen – Computer ist nochmal dran" : "Computer ist dran") + zahlText(brett, 0), "warten");
                timer = setTimeout(computerZug, 550);
            }
        }

        function computerZug() {
            timer = null;
            if (vorbei) return;
            const feld = besterZug(brett, 1, stufe);
            setze(1, feld, dreht(brett, 1, feld));
        }

        function ende() {
            vorbei = true;
            sperre(true);
            const n = zaehle(brett);
            let art;
            if (n[0] > n[1]) { stand.sieg++; art = "sieg"; }
            else if (n[0] < n[1]) { stand.niederlage++; art = "niederlage"; }
            else { stand.remis++; art = "remis"; }
            computerEnde({
                art: art, stand: stand, speicher: SPEICHER, setzeText: setzeText,
                zeile: n[0] + " : " + n[1] + " Steine",
            });
        }

        function bewerte(b, p) {
            let wert = 0;
            for (let i = 0; i < N * N; i++) {
                if (b[i] === p) wert += GEWICHT[i];
                else if (b[i] === 1 - p) wert -= GEWICHT[i];
            }
            return wert + 5 * (moeglicheZuege(b, p).length - moeglicheZuege(b, 1 - p).length);
        }

        function endwert(b, p) {
            const n = zaehle(b);
            return (n[p] - n[1 - p]) * 1000;
        }

        function suche(b, p, tiefe, alpha, beta) {
            const zuege = moeglicheZuege(b, p);
            if (!zuege.length) {
                if (!moeglicheZuege(b, 1 - p).length) return endwert(b, p);
                return -suche(b, 1 - p, tiefe, -beta, -alpha);   // aussetzen
            }
            if (tiefe <= 0) return bewerte(b, p);
            zuege.sort(function (x, y) { return GEWICHT[y] - GEWICHT[x]; });
            let best = -Infinity;
            for (const m of zuege) {
                const d = dreht(b, p, m);
                b[m] = p;
                for (const x of d) b[x] = p;
                const wert = -suche(b, 1 - p, tiefe - 1, -beta, -alpha);
                b[m] = -1;
                for (const x of d) b[x] = 1 - p;
                if (wert > best) best = wert;
                if (best > alpha) alpha = best;
                if (alpha >= beta) break;
            }
            return best;
        }

        function besterZug(b, p, stufeJetzt) {
            const zuege = moeglicheZuege(b, p);
            if (stufeJetzt === "einfach" && Math.random() < 0.5) return zufall(zuege);
            let tiefe = TIEFE[stufeJetzt] || TIEFE.mittel;
            const leer = b.filter(function (x) { return x === -1; }).length;
            if (stufeJetzt === "schwer" && leer <= 8) tiefe = leer;
            // Schrittweise tiefer rechnen; ist eine Stufe schon langsam
            // (Handy), die naechste (etwa fuenfmal so teuer) auslassen.
            const anfang = performance.now();
            let kandidaten = zuege;
            for (let t = 1; t <= tiefe; t++) {
                let bester = -Infinity, liste = [];
                for (const m of zuege) {
                    const d = dreht(b, p, m);
                    b[m] = p;
                    for (const x of d) b[x] = p;
                    const wert = -suche(b, 1 - p, t - 1, -Infinity, Infinity);
                    b[m] = -1;
                    for (const x of d) b[x] = 1 - p;
                    if (wert > bester) { bester = wert; liste = [m]; }
                    else if (wert === bester) liste.push(m);
                }
                kandidaten = liste;
                if (t < tiefe && performance.now() - anfang > 220) break;
            }
            return zufall(kandidaten);
        }

        aufWahl($("stufe-reversi"), function (wert) { if (TIEFE[wert]) stufe = wert; });

        spiele.reversi = {
            neu: neu,
            pausiere: function () { if (timer) { clearTimeout(timer); timer = null; } vorbei = true; },
            leeren: function () { onlineSp = null; male(start(), 0, -1, [], false); sperre(true); },
            texte: function () {
                return { zug: zug, art: zugArt, detail: zugDetail, vorbei: !!vorbei, stand: ["Du " + stand.sieg, "Remis " + stand.remis, "Computer " + stand.niederlage] };
            },
            maleOnline: function (sp, du, alt, beide) {
                onlineSp = sp;
                onlineDu = du;
                const dran = beide && sp.status === "laeuft" && sp.amZug === du;
                const neuesSpiel = alt && alt.status === "vorbei" && sp.status !== "vorbei";
                male(sp.brett, du, sp.letzter, dran ? moeglicheZuege(sp.brett, du) : [], !!alt && !neuesSpiel);
                sperre(!dran);
            },
            onlineTexte: function (sp, du, gName) {
                const z = zahlText(sp.brett, du);
                let text, art = "du";
                if (sp.status === "vorbei" && sp.ergebnis) {
                    art = ausgangVon(sp.ergebnis.sieger, du);
                    text = sp.ergebnis.sieger === -1 ? "Unentschieden" : sp.ergebnis.sieger === du ? "Du hast gewonnen" : gName + " gewinnt";
                } else if (sp.amZug === du) {
                    text = sp.passe === 1 - du ? gName + " muss aussetzen – du bist nochmal dran" : "Du bist dran";
                } else {
                    art = "warten";
                    text = sp.passe === du ? "Du kannst nicht ziehen – " + gName + " ist dran" : gName + " ist dran";
                }
                return {
                    zug: text + (sp.status === "vorbei" ? "" : z), art: art, vorbei: sp.status === "vorbei",
                    stand: ["Du " + sp.stand[du], "Remis " + sp.stand[2], gName + " " + sp.stand[1 - du]],
                };
            },
            endZeile: function (sp, du) {
                const n = sp.ergebnis && sp.ergebnis.zahl ? sp.ergebnis.zahl : zaehle(sp.brett);
                return n[du] + " : " + n[1 - du] + " Steine";
            },
        };
        neu();
    })();

    // ===============================================================
    // Muehle (Regeln und Computer: muehle-logik.js)

    (function muehle() {
        const L = MuehleLogik;
        const brettEl = $("muehle-brett");
        const SPEICHER = "muehle-scores";
        const GRUND = {
            steine: "nur noch zwei Steine", eingesperrt: "kein Zug mehr möglich",
            stellung: "dreimal dieselbe Stellung", ruhe: L.RUHE_GRENZE + " Züge ohne Mühle",
        };
        // Zeile und Spalte im 7 x 7-Raster je Punkt
        const ORT = Array.from({ length: 24 }, function (_, i) {
            const r = i >> 3, g = 6 - r;
            return [[r, r], [r, 3], [r, g], [3, g], [g, g], [g, 3], [g, r], [3, r]][i & 7];
        });

        let partie, timer = null, fertig = null, zuegeZahl = 0, stufe = "mittel";
        let stand = ladeStand(SPEICHER, { sieg: 0, remis: 0, niederlage: 0 });
        let onlineSp = null, onlineDu = 0, onlineDran = false;
        let gewaehlt = -1;      // angetippter eigener Stein
        let halb = null;        // [von, nach]: Muehle geschlossen, Stein noch nicht genommen

        const zellen = [];
        ORT.map(function (o, i) { return { i: i, o: o }; })
            .sort(function (a, b) { return a.o[0] - b.o[0] || a.o[1] - b.o[1]; })
            .forEach(function (x) {
                const zelle = el("button", "muehle-punkt");
                zelle.type = "button";
                zelle.style.gridArea = (x.o[0] + 1) + " / " + (x.o[1] + 1);
                zelle.addEventListener("click", function () { klick(x.i); });
                zelle.addEventListener("keydown", function (e) { pfeil(e, x.i); });
                brettEl.appendChild(zelle);
                zellen[x.i] = zelle;
            });

        // Pfeiltaste: zum naechsten Punkt in dieser Richtung, der Linie nach
        function pfeil(e, i) {
            const r = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
            if (!r) return;
            e.preventDefault();
            const n = L.NACHBARN[i].find(function (j) {
                return Math.sign(ORT[j][0] - ORT[i][0]) === r[0] && Math.sign(ORT[j][1] - ORT[i][1]) === r[1];
            });
            if (n !== undefined) zellen[n].focus();
        }

        const online = function () { return app.gegner === "freund"; };
        const lage = function () { return online() ? onlineSp : partie; };
        const ich = function () { return online() ? onlineDu : 0; };
        const dran = function () { return online() ? onlineDran : !fertig && partie.amZug === 0; };

        function nenne(i) { return "ABCDEFG"[ORT[i][1]] + (ORT[i][0] + 1); }

        // Vorrat ueber dem Brett: Steine, die noch zu setzen sind, danach
        // wie viele noch auf dem Brett stehen.
        function vorrat(id, name, klasse, hand, zahl) {
            const kasten = $(id);
            kasten.textContent = "";
            kasten.appendChild(el("b", "", name));
            const reihe = el("span", "muehle-hand");
            if (hand > 0) {
                for (let i = 0; i < hand; i++) reihe.appendChild(el("i", "stein " + klasse));
                reihe.setAttribute("role", "img");
                reihe.setAttribute("aria-label", "noch " + hand + " zu setzen");
            } else reihe.textContent = zahl + (zahl === 1 ? " Stein" : " Steine");
            kasten.appendChild(reihe);
        }

        function male(animiert) {
            const sp = lage() || L.neuePartie(0), du = ich();
            const brett = sp.brett.slice(), hand = sp.hand.slice();
            const letzter = halb ? [halb[0], halb[1], -1] : sp.letzter || [-1, -1, -1];
            let ziele = [], beute = [], leuchtet = sp.muehle || [];
            if (halb) {
                if (halb[0] >= 0) brett[halb[0]] = -1; else hand[du]--;
                brett[halb[1]] = du;
                beute = L.schlagbar(brett, 1 - du);
                leuchtet = [];
                L.MUEHLEN.forEach(function (m) {
                    if (m.includes(halb[1]) && m.every(function (i) { return brett[i] === du; })) leuchtet = leuchtet.concat(m);
                });
            } else if (dran() && gewaehlt >= 0) {
                ziele = L.zuege(brett, hand, du).filter(function (z) { return z[0] === gewaehlt; }).map(function (z) { return z[1]; });
            }
            for (let i = 0; i < 24; i++) {
                const zelle = zellen[i];
                const w = brett[i] === -1 ? "" : brett[i] === du ? "du" : "pc";
                if ((zelle.dataset.stein || "") !== w) {
                    zelle.textContent = "";
                    if (w) {
                        const stein = el("i", "stein " + w);
                        if (animiert && i === letzter[1]) {
                            if (letzter[0] >= 0) {
                                stein.style.setProperty("--dx", ORT[letzter[0]][1] - ORT[i][1]);
                                stein.style.setProperty("--dy", ORT[letzter[0]][0] - ORT[i][0]);
                                stein.classList.add("zieht");
                            } else stein.classList.add("setzt");
                        }
                        zelle.appendChild(stein);
                    }
                    zelle.dataset.stein = w;
                }
                zelle.classList.toggle("letzter", i === letzter[1]);
                zelle.classList.toggle("genommen", i === letzter[2]);
                zelle.classList.toggle("gewaehlt", !halb && i === gewaehlt);
                zelle.classList.toggle("ziel", ziele.includes(i));
                zelle.classList.toggle("beute", beute.includes(i));
                zelle.classList.toggle("in-muehle", leuchtet.includes(i));
                zelle.setAttribute("aria-label", nenne(i) + (w === "du" ? ", dein Stein" : w ? ", Stein des Gegners" : ", frei")
                    + (ziele.includes(i) ? ", mögliches Ziel" : beute.includes(i) ? ", kannst du nehmen" : ""));
            }
            brettEl.classList.toggle("gesperrt", !dran());
            vorrat("muehle-du", "Du", "du", hand[du], L.aufBrett(brett, du));
            vorrat("muehle-gegner", online() ? gegnerName() || "Freund" : "Computer", "pc", hand[1 - du], L.aufBrett(brett, 1 - du));
        }

        function zeige(animiert) {
            male(animiert);
            if (app.spiel === "muehle") zeichneZeilen();
        }

        function dranText(sp, du) {
            if (halb) return "Mühle! Nimm einen Stein";
            if (sp.hand[du] > 0) return "Setz einen Stein";
            return L.aufBrett(sp.brett, du) === 3 ? "Zieh einen Stein – du darfst springen" : "Zieh einen Stein";
        }

        function klick(i) {
            if (online()) { if (!onlineErlaubt(onlineSp, onlineDu) || !onlineDran) return; }
            else if (fertig) return stupser("Das Spiel ist vorbei – tippe auf „Nochmal“.");
            else if (partie.amZug !== 0) return stupser("Der Computer ist dran – einen Moment.");
            const sp = lage(), du = ich();
            if (halb) {
                const zug = L.zuege(sp.brett, sp.hand, du).find(function (z) { return z[0] === halb[0] && z[1] === halb[1] && z[2] === i; });
                if (zug) return fuehreAus(zug);
                return stupser(sp.brett[i] === 1 - du ? "Der Stein steht in einer Mühle und ist geschützt." : "Nimm einen der markierten Steine.");
            }
            let von = -1;
            if (sp.hand[du] > 0) {
                if (sp.brett[i] !== -1) return stupser("Setz deinen Stein auf einen freien Punkt.");
            } else if (sp.brett[i] === du) {
                if (!L.zuege(sp.brett, sp.hand, du).some(function (z) { return z[0] === i; })) return stupser("Der Stein ist eingesperrt – nimm einen anderen.");
                gewaehlt = gewaehlt === i ? -1 : i;
                return zeige(false);
            } else {
                if (gewaehlt < 0) return stupser("Tippe zuerst einen deiner Steine an.");
                von = gewaehlt;
            }
            const passend = L.zuege(sp.brett, sp.hand, du).filter(function (z) { return z[0] === von && z[1] === i; });
            if (!passend.length) return stupser("Dorthin geht es nicht – die markierten Punkte sind frei.");
            if (passend[0][2] < 0) return fuehreAus(passend[0]);
            halb = [von, i];
            zeige(true);
        }

        function fuehreAus(zug) {
            gewaehlt = -1;
            halb = null;
            if (!online()) return setze(0, zug);
            // Der Server prueft und schickt den neuen Stand; bis dahin gesperrt.
            onlineDran = false;
            brettEl.classList.add("gesperrt");
            if (app.raum && app.raum.verbindung) app.raum.verbindung.sende({ typ: "zug", spiel: "muehle", wert: zug });
        }

        // --- gegen den Computer ---------------------------------------

        function halte() { if (timer) { clearTimeout(timer); timer = null; } }

        function neu() {
            halte();
            partie = L.neuePartie(0);
            fertig = null;
            zuegeZahl = 0;
            gewaehlt = -1;
            halb = null;
            zeige(false);
        }

        function setze(p, zug) {
            const r = L.ziehe(partie, p, zug);
            zuegeZahl++;
            if (r.ende) {
                const s = r.ende.sieger, art = ausgangVon(s, 0);
                stand[art]++;
                computerEnde({
                    art: art, stand: stand, speicher: SPEICHER, zeile: GRUND[r.ende.grund] + " · nach " + zuege(zuegeZahl),
                    setzeText: function (t, a, detail) { fertig = { zug: t, art: a, detail: detail }; },
                });
            } else if (partie.amZug === 1) {
                timer = setTimeout(function () { timer = null; setze(1, L.besterZug(partie, stufe)); }, 650);
            }
            zeige(true);
        }

        aufWahl($("stufe-muehle"), function (wert) { if (L.STUFEN[wert]) stufe = wert; });

        spiele.muehle = {
            neu: neu,
            pausiere: function () { halte(); },
            leeren: function () { onlineSp = null; onlineDran = false; gewaehlt = -1; halb = null; male(false); },
            texte: function () {
                const t = fertig || (partie.amZug === 0 ? { zug: dranText(partie, 0), art: "du" } : { zug: "Computer ist dran", art: "warten" });
                return { zug: t.zug, art: t.art, detail: t.detail, vorbei: !!fertig, stand: ["Du " + stand.sieg, "Remis " + stand.remis, "Computer " + stand.niederlage] };
            },
            maleOnline: function (sp, du, alt, beide) {
                // Kommt nur der Freund on- oder offline, bleibt der angefangene Zug
                if (!onlineSp || onlineSp.zuege !== sp.zuege || onlineSp.status !== sp.status || onlineDu !== du) { gewaehlt = -1; halb = null; }
                onlineSp = sp;
                onlineDu = du;
                onlineDran = beide && sp.status === "laeuft" && sp.amZug === du;
                male(!!alt && alt.zuege < sp.zuege);
                if (app.spiel === "muehle") zeichneZeilen();
            },
            onlineTexte: function (sp, du, gName) {
                const t = standardTexte(sp, du, gName);
                if (t.art === "du" && sp.status === "laeuft") t.zug = dranText(sp, du);
                return t;
            },
            endZeile: function (sp) { return GRUND[sp.ergebnis.grund] + " · nach " + zuege(sp.zuege); },
        };
        neu();
    })();

    // ===============================================================
    // Kaesekaestchen: 4 x 4 Kaestchen, Striche nummeriert wie auf dem
    // Server (waagerecht r * 4 + c, senkrecht 20 + r * 5 + c).
    // Computer: Einfach nimmt meist, was offen liegt; Mittel nimmt alles,
    // zieht sonst sichere Striche und opfert am Ende so wenig wie moeglich;
    // Schwer rechnet ab 16 offenen Strichen das Spiel exakt zu Ende (dort
    // entscheidet sich, wer die langen Ketten bekommt).

    (function kaesekaestchen() {
        const brettEl = $("kaese-brett");
        const K = 4;
        const H = K * (K + 1);          // 20 waagerechte Striche
        const STRICHE = 2 * H;          // 40
        const SPEICHER = "kaese-scores";
        const EXAKT_AB = 16;
        const POT = [];
        for (let l = 0; l < STRICHE; l++) POT.push(Math.pow(2, l));

        let st, amZug, vorbei, timer = null, zug = "", zugArt = "du", zugDetail = "", letzter = -1;
        let stufe = "mittel";
        let stand = ladeStand(SPEICHER, { sieg: 0, remis: 0, niederlage: 0 });
        let onlineSp = null, onlineDu = 0;

        function seiten(k) {
            const r = Math.floor(k / K), c = k % K, v = H + r * (K + 1) + c;
            return [r * K + c, (r + 1) * K + c, v, v + 1];
        }
        function nachbarn(l) {
            const liste = [];
            if (l < H) {
                const r = Math.floor(l / K), c = l % K;
                if (r > 0) liste.push((r - 1) * K + c);
                if (r < K) liste.push(r * K + c);
            } else {
                const r = Math.floor((l - H) / (K + 1)), c = (l - H) % (K + 1);
                if (c > 0) liste.push(r * K + c - 1);
                if (c < K) liste.push(r * K + c);
            }
            return liste;
        }
        const SEITEN = [], NACHBARN = [];
        for (let k = 0; k < K * K; k++) SEITEN.push(seiten(k));
        for (let l = 0; l < STRICHE; l++) NACHBARN.push(nachbarn(l));

        // Raster 9 x 9: Punkte, Striche, Kaestchen.
        const strichEl = new Array(STRICHE), kastenEl = new Array(K * K);
        for (let r = 0; r <= 2 * K; r++) {
            for (let c = 0; c <= 2 * K; c++) {
                if (r % 2 === 0 && c % 2 === 0) { brettEl.appendChild(el("span", "kaese-punkt")); continue; }
                if (r % 2 === 1 && c % 2 === 1) {
                    const k = ((r - 1) / 2) * K + (c - 1) / 2;
                    kastenEl[k] = el("span", "kaese-kasten");
                    brettEl.appendChild(kastenEl[k]);
                    continue;
                }
                const l = r % 2 === 0 ? (r / 2) * K + (c - 1) / 2 : H + ((r - 1) / 2) * (K + 1) + c / 2;
                const b = el("button", "kaese-strich " + (r % 2 === 0 ? "waag" : "senk"));
                b.type = "button";
                b.setAttribute("aria-label", "Strich " + (l + 1));
                b.addEventListener("click", function () { klick(l); });
                strichEl[l] = b;
                brettEl.appendChild(b);
            }
        }

        function leer() { return { linien: new Array(STRICHE).fill(-1), kaesten: new Array(K * K).fill(-1) }; }
        function zaehle(s) { const n = [0, 0]; s.kaesten.forEach(function (x) { if (x >= 0) n[x]++; }); return n; }
        function sperre(an) { brettEl.classList.toggle("gesperrt", an); }
        function setzeText(t, art, detail) { zug = t; zugArt = art || "du"; zugDetail = detail || ""; meldeTexte("kaese"); }
        function zahlText(s, du) { const n = zaehle(s); return " · " + n[du] + " : " + n[1 - du]; }

        // Zieht Strich l fuer p, liefert die Zahl der geschlossenen Kaestchen.
        function ziehe(s, p, l) {
            s.linien[l] = p;
            let neu = 0;
            NACHBARN[l].forEach(function (k) {
                if (s.kaesten[k] === -1 && SEITEN[k].every(function (x) { return s.linien[x] !== -1; })) { s.kaesten[k] = p; neu++; }
            });
            return neu;
        }

        function male(s, du, zuletzt, neuK) {
            for (let l = 0; l < STRICHE; l++) {
                strichEl[l].classList.toggle("gezogen", s.linien[l] !== -1);
                strichEl[l].classList.toggle("letzter", l === zuletzt);
            }
            for (let k = 0; k < K * K; k++) {
                const w = s.kaesten[k] === -1 ? "" : s.kaesten[k] === du ? "du" : "pc";
                const e = kastenEl[k];
                if ((e.dataset.wer || "") !== w) {
                    e.className = "kaese-kasten" + (w ? " " + w : "") + (w && neuK && neuK.indexOf(k) >= 0 ? " neu" : "");
                    e.dataset.wer = w;
                }
            }
        }

        function klick(l) {
            if (app.gegner === "computer") return computerKlick(l);
            const sp = onlineSp;
            if (!onlineErlaubt(sp, onlineDu) || sp.linien[l] !== -1) return;
            if (app.raum && app.raum.verbindung) app.raum.verbindung.sende({ typ: "zug", spiel: "kaese", wert: l });
        }

        // --- gegen den Computer ---------------------------------------

        function neu() {
            if (timer) { clearTimeout(timer); timer = null; }
            st = leer();
            amZug = 0;
            vorbei = false;
            letzter = -1;
            sperre(false);
            male(st, 0, -1, null);
            setzeText("Du bist dran" + zahlText(st, 0));
        }

        function computerKlick(l) {
            if (vorbei) return stupser("Das Spiel ist vorbei – tippe auf „Nochmal“.");
            if (amZug !== 0) return stupser("Der Computer ist dran – einen Moment.");
            if (st.linien[l] !== -1) return;
            zieheUndWeiter(0, l);
        }

        function zieheUndWeiter(p, l) {
            const vorher = st.kaesten.slice();
            const neuZahl = ziehe(st, p, l);
            letzter = l;
            const neuK = [];
            st.kaesten.forEach(function (x, k) { if (x !== vorher[k]) neuK.push(k); });
            male(st, 0, l, neuK);
            if (st.linien.every(function (x) { return x !== -1; })) return ende();
            if (!neuZahl) amZug = 1 - p;
            if (amZug === 0) {
                sperre(false);
                setzeText((neuZahl && p === 0 ? "Kästchen! Du bist nochmal dran" : "Du bist dran") + zahlText(st, 0));
            } else {
                sperre(true);
                setzeText((neuZahl && p === 1 ? "Computer bekommt ein Kästchen – weiter dran" : "Computer ist dran") + zahlText(st, 0), "warten");
                timer = setTimeout(computerZug, neuZahl && p === 1 ? 300 : 550);
            }
        }

        function computerZug() {
            timer = null;
            if (vorbei) return;
            zieheUndWeiter(1, waehle(st, stufe));
        }

        function ende() {
            vorbei = true;
            sperre(true);
            const n = zaehle(st);
            let art;
            if (n[0] > n[1]) { stand.sieg++; art = "sieg"; }
            else if (n[0] < n[1]) { stand.niederlage++; art = "niederlage"; }
            else { stand.remis++; art = "remis"; }
            computerEnde({
                art: art, stand: stand, speicher: SPEICHER, setzeText: setzeText,
                zeile: n[0] + " : " + n[1] + " Kästchen",
            });
        }

        // --- Computer-Ueberlegung -------------------------------------

        function seitenZahl(s, k) { return SEITEN[k].filter(function (x) { return s.linien[x] !== -1; }).length; }
        function schliesst(s, l) { return NACHBARN[l].some(function (k) { return seitenZahl(s, k) === 3; }); }
        // Sicher = gibt dem Gegner kein Kaestchen (keine dritte Seite).
        function sicher(s, l) { return NACHBARN[l].every(function (k) { return seitenZahl(s, k) < 2; }); }

        // Wie viele Kaestchen bekaeme der Gegner, wenn er nach Strich l
        // alles nimmt, was offen liegt?
        function opferGroesse(s, l) {
            const t = { linien: s.linien.slice(), kaesten: s.kaesten.slice() };
            ziehe(t, 1, l);
            let n = 0, weiter = true;
            while (weiter) {
                weiter = false;
                for (let x = 0; x < STRICHE; x++) {
                    if (t.linien[x] === -1 && schliesst(t, x)) { n += ziehe(t, 0, x); weiter = true; break; }
                }
            }
            return n;
        }

        function waehle(s, stufeJetzt) {
            const offen = [];
            for (let l = 0; l < STRICHE; l++) if (s.linien[l] === -1) offen.push(l);
            if (stufeJetzt === "schwer" && offen.length <= EXAKT_AB) return exakt(s, offen);
            const nimm = offen.filter(function (l) { return schliesst(s, l); });
            const sichere = offen.filter(function (l) { return sicher(s, l); });
            if (stufeJetzt === "einfach") {
                if (nimm.length && Math.random() < 0.7) return zufall(nimm);
                if (sichere.length && Math.random() < 0.6) return zufall(sichere);
                return zufall(offen);
            }
            if (nimm.length) return zufall(nimm);
            if (sichere.length) return zufall(sichere);
            let min = Infinity, beste = [];
            offen.forEach(function (l) {
                const g = opferGroesse(s, l);
                if (g < min) { min = g; beste = [l]; }
                else if (g === min) beste.push(l);
            });
            return zufall(beste);
        }

        // Exakt: Wert eines Standes = (meine - deine) Kaestchen aus dem Rest
        // des Spiels. Haengt nur davon ab, welche Striche schon liegen -
        // deshalb merken wir ihn pro Strich-Muster (hoechstens 2^16 Staende).
        function exakt(s, offen) {
            const da = s.linien.map(function (x) { return x !== -1; });
            const merk = new Map();
            let schluessel = 0;
            for (let l = 0; l < STRICHE; l++) if (da[l]) schluessel += POT[l];

            function zu(l) {
                let n = 0;
                const nb = NACHBARN[l];
                for (let i = 0; i < nb.length; i++) {
                    const sk = SEITEN[nb[i]];
                    if (da[sk[0]] && da[sk[1]] && da[sk[2]] && da[sk[3]]) n++;
                }
                return n;
            }

            function wert(key) {
                const gemerkt = merk.get(key);
                if (gemerkt !== undefined) return gemerkt;
                let best = -Infinity;
                for (let i = 0; i < offen.length; i++) {
                    const l = offen[i];
                    if (da[l]) continue;
                    da[l] = true;
                    const n = zu(l);
                    const w = n ? n + wert(key + POT[l]) : -wert(key + POT[l]);
                    da[l] = false;
                    if (w > best) best = w;
                }
                if (best === -Infinity) best = 0;
                merk.set(key, best);
                return best;
            }

            let bester = -Infinity, kandidaten = [];
            offen.forEach(function (l) {
                da[l] = true;
                const n = zu(l);
                const w = n ? n + wert(schluessel + POT[l]) : -wert(schluessel + POT[l]);
                da[l] = false;
                if (w > bester) { bester = w; kandidaten = [l]; }
                else if (w === bester) kandidaten.push(l);
            });
            return zufall(kandidaten);
        }

        aufWahl($("stufe-kaese"), function (wert) { if (["einfach", "mittel", "schwer"].indexOf(wert) >= 0) stufe = wert; });

        spiele.kaese = {
            neu: neu,
            pausiere: function () { if (timer) { clearTimeout(timer); timer = null; } vorbei = true; },
            leeren: function () { onlineSp = null; male(leer(), 0, -1, null); sperre(true); },
            texte: function () {
                return { zug: zug, art: zugArt, detail: zugDetail, vorbei: !!vorbei, stand: ["Du " + stand.sieg, "Remis " + stand.remis, "Computer " + stand.niederlage] };
            },
            maleOnline: function (sp, du, alt, beide) {
                onlineSp = sp;
                onlineDu = du;
                const frisch = alt && alt.zuege !== sp.zuege;
                male(sp, du, sp.letzter, frisch ? sp.neu : null);
                sperre(!(beide && sp.status === "laeuft" && sp.amZug === du));
            },
            onlineTexte: function (sp, du, gName) {
                const z = zahlText(sp, du);
                let text, art = "du";
                const gerade = sp.neu && sp.neu.length && sp.letzter >= 0;
                if (sp.status === "vorbei" && sp.ergebnis) {
                    art = ausgangVon(sp.ergebnis.sieger, du);
                    text = sp.ergebnis.sieger === -1 ? "Unentschieden" : sp.ergebnis.sieger === du ? "Du hast gewonnen" : gName + " gewinnt";
                } else if (sp.amZug === du) {
                    text = gerade ? "Kästchen! Du bist nochmal dran" : "Du bist dran";
                } else {
                    art = "warten";
                    text = gerade ? gName + " bekommt ein Kästchen – weiter dran" : gName + " ist dran";
                }
                return {
                    zug: text + (sp.status === "vorbei" ? "" : z), art: art, vorbei: sp.status === "vorbei",
                    stand: ["Du " + sp.stand[du], "Remis " + sp.stand[2], gName + " " + sp.stand[1 - du]],
                };
            },
            endZeile: function (sp, du) {
                const n = sp.ergebnis && sp.ergebnis.zahl ? sp.ergebnis.zahl : zaehle(sp);
                return n[du] + " : " + n[1 - du] + " Kästchen";
            },
        };
        neu();
    })();

    // ===============================================================
    // Codeknacker: 4 Stellen aus 6 Zeichen, hoechstens 10 Versuche.
    // Zeichen sind Formen statt Farben (die Seite bleibt bei ihren vier
    // Themenfarben - so funktioniert es auch im Darkmode und fuer
    // Farbenblinde). Gegen den Computer: Einfach ohne doppelte Zeichen,
    // Schwer mit. Gegen einen Freund legt jeder einen Code fest.

    (function codeknacker() {
        const STELLEN = 4, ZEICHEN = 6, VERSUCHE = 8;
        const SPEICHER = "code-scores";
        const FORMEN = [
            '<circle cx="12" cy="12" r="8"/>',
            '<path d="M12 3.5 21 19.5H3z"/>',
            '<rect x="4.5" y="4.5" width="15" height="15" rx="2"/>',
            '<path d="M12 2.5 21.5 12 12 21.5 2.5 12z"/>',
            '<path d="m12 2.8 2.7 5.9 6.4.7-4.8 4.3 1.4 6.3L12 16.8 6.3 20l1.4-6.3-4.8-4.3 6.4-.7z"/>',
            '<path d="M9 3.5h6V9h5.5v6H15v5.5H9V15H3.5V9H9z"/>',
        ];
        // Zeichensaetze: nur Anzeige - gespeichert und gesendet werden immer die
        // Nummern 0-5, jeder sieht im Raum also seinen eigenen Satz.
        const SAETZE = {
            formen: { svg: FORMEN, namen: ["Kreis", "Dreieck", "Quadrat", "Raute", "Stern", "Kreuz"] },
            zahlen: { text: ["1", "2", "3", "4", "5", "6"], namen: ["1", "2", "3", "4", "5", "6"] },
            buchstaben: { text: ["A", "B", "C", "D", "E", "F"], namen: ["A", "B", "C", "D", "E", "F"] },
            tiere: { text: ["🐶", "🐱", "🐸", "🦊", "🐼", "🐵"], namen: ["Hund", "Katze", "Frosch", "Fuchs", "Panda", "Affe"] },
        };
        const SATZ_SPEICHER = "code-satz";
        let satz = Object.keys(SAETZE).indexOf(lies(SATZ_SPEICHER)) >= 0 ? lies(SATZ_SPEICHER) : "formen";

        const flaeche = $("flaeche-code");
        const teilDu = $("code-du"), teilEr = $("code-er");
        const palette = $("code-palette");
        const knopfPruefen = $("code-pruefen"), knopfLoeschen = $("code-loeschen");

        let geheim, versuche, tipp, vorbei, zug = "", zugArt = "du", zugDetail = "";
        let stufe = "einfach";
        let stand = ladeStand(SPEICHER, { sieg: 0, niederlage: 0 });
        let onlineSp = null, onlineDu = 0, onlineName = "";

        function symbol(f) {
            const s = SAETZE[satz];
            if (s.svg) return '<svg viewBox="0 0 24 24" aria-hidden="true">' + s.svg[f] + "</svg>";
            return '<span class="code-text" aria-hidden="true">' + s.text[f] + "</span>";
        }

        function zeichenName(f) { return SAETZE[satz].namen[f]; }

        // Palette bauen - nochmal, wenn der Zeichensatz wechselt.
        function baueAuswahl() {
            flaeche.dataset.satz = satz;
            palette.textContent = "";
            for (let f = 0; f < ZEICHEN; f++) {
                const b = el("button", "code-wahl");
                b.type = "button";
                b.innerHTML = symbol(f);
                b.setAttribute("aria-label", zeichenName(f));
                b.addEventListener("click", function () { setzeZeichen(f); });
                palette.appendChild(b);
            }
            setzeAn($("code-satz"), function (b) { return b.dataset.wert === satz; });
        }

        // Rueckmeldung wie bei Wordle: je Stelle 2 = richtig, 1 = kommt an
        // anderer Stelle vor, 0 = kommt nicht (mehr) vor. Doppelte Zeichen
        // zaehlen nur so oft gelb, wie sie im Code noch uebrig sind.
        // (Genauso rechnet der Server - spiele-server/src/regeln.js.)
        function bewerte(g, t) {
            const stellen = new Array(STELLEN).fill(0);
            const uebrig = new Array(ZEICHEN).fill(0);
            let richtig = 0, fast = 0;
            for (let i = 0; i < STELLEN; i++) {
                if (g[i] === t[i]) { stellen[i] = 2; richtig++; }
                else uebrig[g[i]]++;
            }
            for (let i = 0; i < STELLEN; i++) {
                if (stellen[i] === 0 && uebrig[t[i]] > 0) { stellen[i] = 1; uebrig[t[i]]--; fast++; }
            }
            return { richtig: richtig, fast: fast, stellen: stellen };
        }

        function setzeText(t, art, detail) { zug = t; zugArt = art || "du"; zugDetail = detail || ""; meldeTexte("code"); }

        // --- Malen ----------------------------------------------------

        // wert: 2 = richtig, 1 = andere Stelle, 0 = nicht im Code (sonst ohne Farbe)
        const WERTE = [{ klasse: "nein", text: "kommt nicht vor" }, { klasse: "fast", text: "falsche Stelle" }, { klasse: "richtig", text: "richtige Stelle" }];
        function slot(f, klasse, wert) {
            const w = wert === undefined || wert === null ? null : WERTE[wert];
            const s = el("span", "code-slot" + (klasse ? " " + klasse : "") + (w ? " " + w.klasse : ""));
            if (f !== null && f !== undefined) {
                s.innerHTML = symbol(f);
                s.classList.add("voll");
                s.setAttribute("aria-label", zeichenName(f) + (w ? ", " + w.text : ""));
            }
            return s;
        }

        // Ein Teil: Kopfzeile mit Code (offen oder ????), darunter Reihen.
        //   o.titel, o.code (Array | null = verdeckt), o.versuche, o.aktiv
        //   (true = naechste Reihe zeigt den Tipp und ist antippbar),
        //   o.leere (leere Reihen bis 10 zeigen), o.nurCode (Aufstellen)
        function maleTeil(teil, o) {
            teil.textContent = "";
            const kopf = el("div", "code-kopf");
            kopf.appendChild(el("span", "code-titel", o.titel));
            const codeReihe = el("span", "code-geheim");
            for (let i = 0; i < STELLEN; i++) {
                if (o.code) codeReihe.appendChild(slot(o.code[i]));
                else { const s = slot(null, "verdeckt"); s.textContent = "?"; codeReihe.appendChild(s); }
            }
            if (!o.nurCode) kopf.appendChild(codeReihe);
            teil.appendChild(kopf);

            const reihen = el("div", "code-reihen");
            const anzahl = o.nurCode ? 1 : o.leere ? VERSUCHE : o.versuche.length;
            for (let r = 0; r < anzahl; r++) {
                const v = o.nurCode ? null : o.versuche[r];
                const aktiv = o.aktiv && (o.nurCode || r === o.versuche.length);
                const reihe = el("div", "code-reihe" + (aktiv ? " aktiv" : "") + (!v && !aktiv ? " offen" : "") + (o.nurCode ? " solo" : ""));
                if (!o.nurCode) reihe.appendChild(el("span", "code-nr", String(r + 1)));
                const slots = el("span", "code-slots");
                for (let i = 0; i < STELLEN; i++) {
                    const f = v ? v.tipp[i] : aktiv ? tipp[i] : null;
                    const s = slot(f, "", v && v.stellen ? v.stellen[i] : null);
                    if (aktiv) {
                        s.classList.add("tippbar");
                        if (f !== null) s.addEventListener("click", function () { tipp[i] = null; maleAlles(); });
                    }
                    slots.appendChild(s);
                }
                reihe.appendChild(slots);
                reihen.appendChild(reihe);
            }
            if (!o.versuche.length && o.leerText) reihen.appendChild(el("p", "code-leer", o.leerText));
            teil.appendChild(reihen);
        }

        function eingabeAn(an, knopfText) {
            flaeche.classList.toggle("gesperrt", !an);
            palette.querySelectorAll("button").forEach(function (b) { b.disabled = !an; });
            knopfLoeschen.disabled = !an || tipp.every(function (x) { return x === null; });
            knopfPruefen.disabled = !an || tipp.some(function (x) { return x === null; });
            knopfPruefen.textContent = knopfText || "Prüfen";
            $("code-eingabe").hidden = false;
        }

        function maleAlles() {
            if (app.gegner === "freund" && onlineSp) return maleOnlineAnsicht();
            teilEr.hidden = true;
            maleTeil(teilDu, { titel: "Geheimer Code", code: vorbei ? geheim : null, versuche: versuche, aktiv: !vorbei, leere: true });
            eingabeAn(!vorbei);
            $("code-eingabe").hidden = vorbei;
        }

        // --- Eingabe --------------------------------------------------

        function darfEingeben() {
            if (app.gegner === "computer") {
                if (vorbei) { stupser("Das Spiel ist vorbei – tippe auf „Nochmal“."); return false; }
                return true;
            }
            const sp = onlineSp;
            if (!sp) return false;
            if (sp.status === "aufstellen") {
                if (sp.bereit[onlineDu]) { stupser("Warte, bis " + (onlineName || "dein Freund") + " seinen Code festgelegt hat."); return false; }
                if (!gegnerName()) { stupser("Warte, bis dein Freund da ist."); return false; }
                return true;
            }
            return onlineErlaubt(sp, onlineDu);
        }

        function setzeZeichen(f) {
            if (!darfEingeben()) return;
            const i = tipp.indexOf(null);
            if (i < 0) return;
            if (app.gegner === "computer" && stufe === "einfach" && tipp.indexOf(f) >= 0) return stupser("Auf „Einfach“ kommt jedes Zeichen nur einmal vor.");
            tipp[i] = f;
            maleAlles();
        }

        function loeschen() {
            for (let i = STELLEN - 1; i >= 0; i--) {
                if (tipp[i] !== null) { tipp[i] = null; break; }
            }
            maleAlles();
        }

        function pruefen() {
            if (!darfEingeben()) return;
            if (tipp.some(function (x) { return x === null; })) return stupser("Erst alle vier Stellen füllen.");
            const t = tipp.slice();
            if (app.gegner === "freund") {
                if (!app.raum || !app.raum.verbindung) return;
                const typ = onlineSp.status === "aufstellen" ? "geheim" : "zug";
                app.raum.verbindung.sende({ typ: typ, spiel: "code", wert: t });
                tipp = [null, null, null, null];
                return;
            }
            const b = bewerte(geheim, t);
            versuche.push({ tipp: t, richtig: b.richtig, fast: b.fast, stellen: b.stellen });
            tipp = [null, null, null, null];
            if (b.richtig === STELLEN) return ende(true);
            if (versuche.length >= VERSUCHE) return ende(false);
            maleAlles();
            setzeText("Versuch " + (versuche.length + 1) + " von " + VERSUCHE);
        }

        knopfPruefen.addEventListener("click", pruefen);
        knopfLoeschen.addEventListener("click", loeschen);

        // Tastatur: 1-6 waehlt, Ruecktaste loescht, Enter prueft.
        document.addEventListener("keydown", function (e) {
            if (app.spiel !== "code" || flaeche.hidden || e.ctrlKey || e.metaKey || e.altKey) return;
            if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
            if (e.key >= "1" && e.key <= "6") { setzeZeichen(+e.key - 1); e.preventDefault(); }
            else if (e.key === "Backspace") { loeschen(); e.preventDefault(); }
            else if (e.key === "Enter" && !knopfPruefen.disabled) { pruefen(); e.preventDefault(); }
        });

        // --- gegen den Computer ---------------------------------------

        function neuerGeheimcode() {
            const g = [];
            while (g.length < STELLEN) {
                const f = Math.floor(Math.random() * ZEICHEN);
                if (stufe === "schwer" || g.indexOf(f) < 0) g.push(f);
            }
            return g;
        }

        function neu() {
            geheim = neuerGeheimcode();
            versuche = [];
            tipp = [null, null, null, null];
            vorbei = false;
            maleAlles();
            setzeText("Versuch 1 von " + VERSUCHE + " · wähle vier Zeichen");
        }

        function ende(geknackt) {
            vorbei = true;
            if (geknackt) stand.sieg++; else stand.niederlage++;
            maleAlles();
            const n = versuche.length;
            computerEnde({
                art: geknackt ? "sieg" : "niederlage", stand: stand, speicher: SPEICHER, setzeText: setzeText,
                textSieg: "Geknackt in " + (n === 1 ? "1 Versuch" : n + " Versuchen"),
                textNiederlage: "Nicht geknackt – der Code ist aufgedeckt",
                zeile: geknackt ? "" : VERSUCHE + " Versuche verbraucht",
            });
        }

        aufWahl($("stufe-code"), function (wert) {
            if (wert === "einfach" || wert === "schwer") { stufe = wert; if (app.gegner === "computer") neu(); }
        });

        aufWahl($("code-satz"), function (wert) {
            if (!SAETZE[wert] || wert === satz) return;
            satz = wert;
            schreib(SATZ_SPEICHER, wert);
            baueAuswahl();
            maleAlles();
        });

        // --- gegen einen Freund ---------------------------------------

        function maleOnlineAnsicht() {
            const sp = onlineSp, du = onlineDu, g = onlineName || "Freund";
            const beide = !!gegnerName();
            if (sp.status === "aufstellen") {
                teilEr.hidden = true;
                if (!sp.bereit[du]) {
                    maleTeil(teilDu, { titel: "Dein Geheimcode für " + g, versuche: [], aktiv: true, nurCode: true });
                    eingabeAn(beide, "Festlegen");
                } else {
                    maleTeil(teilDu, { titel: "Dein Geheimcode für " + g, code: sp.meinCode, versuche: [], aktiv: false, leere: false, leerText: "Warte, bis " + g + " seinen Code festgelegt hat …" });
                    $("code-eingabe").hidden = true;
                    flaeche.classList.add("gesperrt");
                }
                return;
            }
            const dran = beide && sp.status === "laeuft" && sp.amZug === du;
            const vorbeiJetzt = sp.status === "vorbei";
            maleTeil(teilDu, { titel: "Du knackst " + g, code: vorbeiJetzt ? sp.seinCode : null, versuche: sp.meine, aktiv: dran, leere: !vorbeiJetzt });
            teilEr.hidden = false;
            maleTeil(teilEr, { titel: g + " knackt deinen Code", code: sp.meinCode, versuche: sp.seine, aktiv: false, leere: false, leerText: "Noch kein Versuch." });
            eingabeAn(dran);
            $("code-eingabe").hidden = vorbeiJetzt;
        }

        function geknacktNach(v) {
            const i = v.findIndex(function (x) { return x.richtig === STELLEN; });
            return i < 0 ? 0 : i + 1;
        }

        spiele.code = {
            neu: neu,
            pausiere: function () { vorbei = true; },
            leeren: function () { onlineSp = null; tipp = [null, null, null, null]; },
            texte: function () {
                return { zug: zug, art: zugArt, detail: zugDetail, vorbei: !!vorbei, stand: ["Geknackt " + stand.sieg, "Nicht geknackt " + stand.niederlage] };
            },
            maleOnline: function (sp, du, alt) {
                // Neue Runde (Revanche) oder anderer Abschnitt: halbfertigen Tipp verwerfen.
                if (!alt || alt.status !== sp.status) tipp = [null, null, null, null];
                onlineSp = sp;
                onlineDu = du;
                onlineName = gegnerName();
                if (app.gegner === "freund") maleAlles();
            },
            onlineTexte: function (sp, du, gName) {
                let text, art = "du";
                const ich = sp.meine.length, er = sp.seine.length;
                if (sp.status === "aufstellen") {
                    if (!sp.bereit[du]) text = "Leg einen Code für " + gName + " fest";
                    else { text = "Warte, bis " + gName + " seinen Code festgelegt hat"; art = "warten"; }
                } else if (sp.status === "vorbei" && sp.ergebnis) {
                    art = ausgangVon(sp.ergebnis.sieger, du);
                    text = sp.ergebnis.sieger === -1 ? "Unentschieden" : sp.ergebnis.sieger === du ? "Du hast gewonnen" : gName + " gewinnt";
                } else if (sp.amZug === du) {
                    text = geknacktNach(sp.seine) ? gName + " hat geknackt – dein letzter Versuch zum Ausgleich" : "Du bist dran · Versuch " + (ich + 1) + " von " + VERSUCHE;
                } else {
                    art = "warten";
                    text = geknacktNach(sp.meine) ? "Geknackt! " + gName + " hat noch einen Versuch" : gName + " rät · Versuch " + (er + 1) + " von " + VERSUCHE;
                }
                return {
                    zug: text, art: art, vorbei: sp.status === "vorbei",
                    stand: ["Du " + sp.stand[du], "Remis " + sp.stand[2], gName + " " + sp.stand[1 - du]],
                };
            },
            endZeile: function (sp, du, gName) {
                const a = geknacktNach(sp.meine), b = geknacktNach(sp.seine);
                return "Versuche: du " + (a || "–") + ", " + gName + " " + (b || "–");
            },
        };
        baueAuswahl();
        neu();
    })();

    // ===============================================================
    // Start: Einladungslink (?raum=CODE), offener Raum von frueher oder
    // einfach gegen den Computer.

    (function start() {
        const params = new URLSearchParams(location.search);
        const code = saubererCode(params.get("raum"));
        if (CODE_MUSTER.test(code)) {
            // Code aus der Adresse nehmen - der Raum ist danach ohnehin gemerkt.
            params.delete("raum");
            const rest = params.toString();
            history.replaceState(null, "", location.pathname + (rest ? "?" + rest : "") + location.hash);
            app.gegner = "freund";
            Object.keys(spiele).forEach(function (s) { spiele[s].pausiere(); spiele[s].leeren(); });
            codeFeld.value = code;
            const n = gespeicherterName();
            if (n) beitreten(code, n);
            else hinweis.textContent = "Gib deinen Namen ein und tippe auf „Beitreten“.";
            ansicht();
            if (!n) nameFeld.focus();
            return;
        }
        // Kachel auf der Uebersicht (?spiel=vier): gegen den Computer. Ein
        // offener Raum bleibt gemerkt und das Spiel dort wird nicht umgeschaltet.
        const wunsch = params.get("spiel");
        if (ALLE.indexOf(wunsch) >= 0) {
            app.spiel = wunsch;
            schreib("spiele-spiel", wunsch);
            ansicht();
            return;
        }
        if (lies("spiele-raum") && gespeicherterName()) {
            freundModus();
            return;
        }
        ansicht();
    })();
})();
