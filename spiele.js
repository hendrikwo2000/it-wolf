// Spiele-Seite: Tic Tac Toe, Vier gewinnt und Schiffe versenken.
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
    // Ergebnis-Karte: legt sich am Spielende ueber das Brett.

    const SYMBOLE = {
        sieg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
        niederlage: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>',
        remis: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 9.5h12M6 14.5h12"/></svg>',
    };

    function ergebnisKarte(flaeche) {
        const huelle = el("div", "spielende");
        huelle.hidden = true;
        const inhalt = el("div", "spielende-inhalt");
        inhalt.setAttribute("role", "status");
        const symbol = el("span", "spielende-symbol");
        const titel = el("h3", "spielende-titel");
        const zeile = el("p", "spielende-zeile");
        const knoepfe = el("div", "spielende-knoepfe");
        const haupt = el("button", "knopf voll");
        haupt.type = "button";
        const ansehen = el("button", "knopf", "Ansehen");
        ansehen.type = "button";
        knoepfe.append(haupt, ansehen);
        inhalt.append(symbol, titel, zeile, knoepfe);
        huelle.appendChild(inhalt);
        flaeche.appendChild(huelle);

        let beiHaupt = null;
        haupt.addEventListener("click", function () { if (beiHaupt) beiHaupt(); });
        ansehen.addEventListener("click", function () { huelle.hidden = true; });

        return {
            zeige: function (o) {
                huelle.dataset.art = o.art;
                symbol.innerHTML = SYMBOLE[o.art] || "";
                titel.textContent = o.titel;
                zeile.textContent = o.zeile || "";
                haupt.textContent = o.knopf || "Nochmal";
                beiHaupt = o.beiKnopf || null;
                huelle.hidden = false;
                huelle.classList.remove("auf");
                void huelle.offsetWidth;
                huelle.classList.add("auf");
            },
            verstecke: function () { huelle.hidden = true; },
        };
    }

    // ===============================================================
    // App: Gegner, Spielwahl, Zeilen

    const REGELN = {
        ttt: "Drei in einer Reihe gewinnen – waagerecht, senkrecht oder schräg.",
        vier: "Steine von oben einwerfen, vier in einer Reihe gewinnen – waagerecht, senkrecht oder schräg. Deine Steine sind die vollen.",
        schiffe: "Fünf Schiffe pro Seite, die sich nicht berühren. Nach einem Treffer darfst du noch einmal. Vor dem Start kannst du deine Flotte neu mischen.",
    };

    const haupt = document.querySelector("main.spiele");
    const wGegner = $("w-gegner");
    const wSpiel = $("w-spiel");

    const app = {
        gegner: "computer",
        spiel: ["ttt", "vier", "schiffe"].indexOf(lies("spiele-spiel")) >= 0 ? lies("spiele-spiel") : "ttt",
        raum: null,      // { code, name, verbindung, zustand }
    };
    const spiele = {};   // ttt / vier / schiffe, unten registriert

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
        const imSpiel = flaeche === "ttt" || flaeche === "vier" || flaeche === "schiffe";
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

        ["ttt", "vier", "schiffe", "start", "warten"].forEach(function (f) { $("flaeche-" + f).hidden = f !== flaeche; });
        $("zugpille-reihe").hidden = !imSpiel;
        $("zugzeile").hidden = !imSpiel;
        $("regel").hidden = !imSpiel;
        $("regel").textContent = imSpiel ? REGELN[app.spiel] : "";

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
        zug.textContent = t.zug || " ";
        zug.dataset.art = t.art || "du";
        // Gegen einen Freund: Brett blass, solange der andere dran ist.
        ["ttt", "vier"].forEach(function (s) {
            $("flaeche-" + s).classList.toggle("wartet", app.gegner === "freund" && t.art === "warten");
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

    function onlineTexte() {
        const z = app.raum && app.raum.zustand;
        if (!z) return {};
        const sp = z.spiele[app.spiel];
        if (!sp) return {};
        const du = z.du, gName = gegnerName() || "Freund";
        if (app.spiel === "schiffe") return schiffeTexte(sp, du, gName);
        let zug, art = "du";
        if (sp.status === "vorbei" && sp.ergebnis) {
            art = "ende";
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
            art = "ende";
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
            stupser(sp.bereit[du] ? "Warte, bis " + gegnerName() + " bereit ist." : "Misch deine Flotte und tippe auf „Bereit“.");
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
        ["ttt", "vier", "schiffe"].forEach(function (s) {
            spiele[s].maleOnline(z.spiele[s], z.du, vorher && vorher.spiele[s], !!gegnerName());
        });
        // Ergebnis-Karte nur beim Wechsel auf "vorbei" (oder beim Hinwechseln
        // zu einem beendeten Spiel) oeffnen - nicht bei jedem Online-Update,
        // sonst kaeme "Ansehen" nie durch.
        const sp = z.spiele[z.aktiv];
        const spAlt = vorher && vorher.aktiv === z.aktiv ? vorher.spiele[z.aktiv] : null;
        const karte = spiele[z.aktiv].ergebnis;
        if (sp.status === "vorbei" && sp.ergebnis) {
            if (!spAlt || spAlt.status !== "vorbei") {
                const du = z.du, gName = gegnerName() || "Freund";
                const art = sp.ergebnis.sieger === -1 ? "remis" : sp.ergebnis.sieger === du ? "sieg" : "niederlage";
                karte.zeige({
                    art: art,
                    titel: art === "sieg" ? "Gewonnen!" : art === "niederlage" ? gName + " gewinnt" : "Unentschieden",
                    zeile: (z.aktiv === "schiffe" ? schuesseZeile(sp, du) : "nach " + zuege(sp.zuege)) + " · Du " + sp.stand[du] + " : " + sp.stand[1 - du] + " " + gName,
                    knopf: "Revanche",
                    beiKnopf: function () { if (app.raum && app.raum.verbindung) app.raum.verbindung.sende({ typ: "revanche", spiel: app.spiel }); },
                });
            }
        } else {
            karte.verstecke();
        }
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

        let brett, vorbei, gesperrt, timer = null, anzahl = 0, zug = "", zugArt = "du", letzteReihe = null;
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
        const ergebnis = ergebnisKarte($("flaeche-ttt"));

        function sperre(an) {
            gesperrt = an;
            brettEl.classList.toggle("locked", an);
        }

        function setzeText(t, art) { zug = t; zugArt = art || "du"; meldeTexte("ttt"); }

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
            ergebnis.verstecke();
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
            setzeText(art === "sieg" ? "Du hast gewonnen" : art === "niederlage" ? "Der Computer gewinnt" : "Unentschieden", "ende");
            setTimeout(function () {
                if (!vorbei || app.gegner !== "computer") return;
                ergebnis.zeige({
                    art: art,
                    titel: art === "sieg" ? "Gewonnen!" : art === "niederlage" ? "Der Computer gewinnt" : "Unentschieden",
                    zeile: "nach " + zuege(anzahl) + " · Du " + stand.win + " : " + stand.loss + " Computer",
                    knopf: "Nochmal",
                    beiKnopf: neu,
                });
            }, art === "remis" ? 250 : 700);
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
            ergebnis: ergebnis,
            neu: neu,
            linieNachziehen: linieNachziehen,
            pausiere: function () { if (timer) { clearTimeout(timer); timer = null; } vorbei = true; ergebnis.verstecke(); },
            leeren: function () { onlineSp = null; male(new Array(9).fill(""), null); sperre(true); ergebnis.verstecke(); },
            texte: function () {
                return { zug: zug, art: zugArt, vorbei: !!vorbei, stand: ["Du " + stand.win, "Remis " + stand.draw, "Computer " + stand.loss] };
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
        const TIEFE = { einfach: 2, mittel: 5, schwer: 7 };
        const SPEICHER = "vier-scores";

        let feld, vorbei, timer = null, anzahl = 0, zug = "", zugArt = "du";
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
        const ergebnis = ergebnisKarte($("flaeche-vier"));

        function markiereSpalte(spalte) {
            for (let z = 0; z < ZEILEN; z++)
                for (let s = 0; s < SPALTEN; s++)
                    zellen[z][s].classList.toggle("spalte-hover", s === spalte);
        }

        function sperre(an) { brettEl.classList.toggle("gesperrt", an); }
        function setzeText(t, art) { zug = t; zugArt = art || "du"; meldeTexte("vier"); }

        // werte[z][s]: 0, "du" oder "pc". Nur der Stein auf "neu" faellt.
        function male(werte, neu, siegFelder) {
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
                            }
                            zelle.appendChild(stein);
                        }
                        zelle.dataset.stein = w;
                        zelle.setAttribute("aria-label", "Spalte " + (s + 1) + (w ? (w === "du" ? ", dein Stein" : ", Stein des Gegners") : ""));
                    }
                    zelle.classList.toggle("sieg", !!siegFelder && siegFelder.indexOf(z * SPALTEN + s) >= 0);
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
            ergebnis.verstecke();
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
            setzeText(art === "sieg" ? "Du hast gewonnen" : art === "niederlage" ? "Der Computer gewinnt" : "Unentschieden", "ende");
            setTimeout(function () {
                if (!vorbei || app.gegner !== "computer") return;
                ergebnis.zeige({
                    art: art,
                    titel: art === "sieg" ? "Gewonnen!" : art === "niederlage" ? "Der Computer gewinnt" : "Unentschieden",
                    zeile: "nach " + zuege(anzahl) + " · Du " + stand.sieg + " : " + stand.niederlage + " Computer",
                    knopf: "Nochmal",
                    beiKnopf: neu,
                });
            }, 900);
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
            ergebnis: ergebnis,
            neu: neu,
            pausiere: function () { if (timer) { clearTimeout(timer); timer = null; } vorbei = true; ergebnis.verstecke(); },
            leeren: function () { onlineSp = null; male(alsWerte(leer()), -1, null); sperre(true); ergebnis.verstecke(); },
            texte: function () {
                return { zug: zug, art: zugArt, vorbei: !!vorbei, stand: ["Du " + stand.sieg, "Remis " + stand.remis, "Computer " + stand.niederlage] };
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
        const ergebnis = ergebnisKarte($("flaeche-schiffe"));

        let stufe = "schwer";
        let stand = ladeStand(SPEICHER, { sieg: 0, niederlage: 0 });
        let du, gegner, phase, timer = null, schuesse = 0, treffer = 0, zug = "", zugArt = "du";
        let onlineSp = null, onlineDu = 0;   // gegen einen Freund: Ansicht vom Server

        function setzeText(t, art) { zug = t; zugArt = art || "du"; meldeTexte("schiffe"); }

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
            ergebnis.verstecke();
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
            setzeText(gewonnen ? "Du hast gewonnen" : "Der Computer gewinnt", "ende");
            male(gitterGegner, gegner, true, -1);
            speichereStand(SPEICHER, stand);
            const quote = schuesse ? Math.round(treffer / schuesse * 100) : 0;
            setTimeout(function () {
                if (phase !== "vorbei") return;
                ergebnis.zeige({
                    art: gewonnen ? "sieg" : "niederlage",
                    titel: gewonnen ? "Gewonnen!" : "Der Computer gewinnt",
                    zeile: schuesse + " Schüsse · " + quote + " % Treffer · Du " + stand.sieg + " : " + stand.niederlage + " Computer",
                    knopf: "Nochmal",
                    beiKnopf: neu,
                });
            }, 700);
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
            ergebnis: ergebnis,
            neu: neu,
            pausiere: function () { if (timer) { clearTimeout(timer); timer = null; } setzePhase("vorbei"); ergebnis.verstecke(); },
            leeren: function () { onlineSp = null; },
            texte: function () {
                return { zug: zug, art: zugArt, vorbei: phase === "vorbei", stand: ["Du " + stand.sieg, "Computer " + stand.niederlage] };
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
        if (lies("spiele-raum") && gespeicherterName()) {
            freundModus();
            return;
        }
        ansicht();
    })();
})();
