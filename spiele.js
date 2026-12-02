// Spiele-Seite: Tic Tac Toe, Vier gewinnt und Schiffe versenken.
//
// Tic Tac Toe und Vier gewinnt gehen gegen den Computer ODER gegen einen
// Freund. Gegen einen Freund laeuft das Spiel in einem Spielraum auf dem
// Server (Durable Object im Worker "it-wolf-spiele", erreichbar ueber
// /api/raum). Der Server prueft jeden Zug; die Seite zeigt nur an, was er
// zurueckschickt. Beitreten per Link (?raum=CODE) oder per Code.
//
// Schiffe versenken gibt es vorerst nur gegen den Computer.
//
// Schwierigkeit und Gegner kommen ueber das Ereignis "wahl", das bloecke.js
// am Wahlfeld feuert (plus Klick als Rueckfall).

(function () {
    "use strict";

    // ===============================================================
    // Gemeinsames

    function lies(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
    function schreib(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { } }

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

    function speichereStand(schluessel, stand) {
        schreib(schluessel, JSON.stringify(stand));
    }

    function zufall(liste) {
        return liste[Math.floor(Math.random() * liste.length)];
    }

    function aufWahl(id, rueckruf) {
        const feld = document.getElementById(id);
        if (!feld) return;
        // "wahl" und "click" kommen fuer denselben Tipp beide an - nur einmal melden.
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

    // Wahlfeld von Hand umstellen (z. B. wenn ein Link den Freund-Modus oeffnet).
    function setzeWahl(id, wert) {
        const feld = document.getElementById(id);
        if (!feld) return;
        feld.querySelectorAll("button").forEach(function (b) {
            const an = b.dataset.wert === wert;
            b.classList.toggle("an", an);
            b.setAttribute("aria-pressed", an ? "true" : "false");
        });
        if (window.linseSetzen) window.linseSetzen(feld);
    }

    function el(tag, klasse, text) {
        const e = document.createElement(tag);
        if (klasse) e.className = klasse;
        if (text !== undefined) e.textContent = text;
        return e;
    }

    function zuege(n) { return n === 1 ? "1 Zug" : n + " Zügen"; }

    // ---------------------------------------------------------------
    // Ergebnis-Karte: legt sich am Spielende ueber das Brett.
    // "Ansehen" blendet sie aus, damit man das Brett anschauen kann.

    const SYMBOLE = {
        sieg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
        niederlage: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>',
        remis: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 9.5h12M6 14.5h12"/></svg>',
    };

    function ergebnisKarte(karte) {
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
        karte.appendChild(huelle);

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
                haupt.hidden = !o.beiKnopf;
                beiHaupt = o.beiKnopf || null;
                huelle.hidden = false;
                // Einblenden neu anstossen
                huelle.classList.remove("auf");
                void huelle.offsetWidth;
                huelle.classList.add("auf");
            },
            verstecke: function () { huelle.hidden = true; },
            offen: function () { return !huelle.hidden; },
        };
    }

    // ===============================================================
    // Spielen gegen Freunde: Name, Kennung, Verbindung

    const NAME_SCHLUESSEL = "spiele-name";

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
        const n = lies(NAME_SCHLUESSEL);
        if (n) return n;
        const kopf = lies("head");
        return kopf && kopf !== "Admin" ? kopf : "";
    }

    const CODE_MUSTER = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}$/;
    function saubererCode(roh) {
        return String(roh || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5);
    }

    function raumLink(code) {
        return location.origin + location.pathname + "?raum=" + code;
    }

    // Eine WebSocket-Verbindung in einen Raum, mit Wiederverbinden.
    function Verbindung(code, name, beiNachricht, beiStatus) {
        let ws = null, absichtlich = false, versuche = 0, timer = null;

        function oeffnen() {
            const proto = location.protocol === "https:" ? "wss://" : "ws://";
            const url = proto + location.host + "/api/raum/" + code + "/ws?id=" + encodeURIComponent(spielerId()) + "&name=" + encodeURIComponent(name);
            try { ws = new WebSocket(url); } catch (e) { return spaeter(); }
            beiStatus("verbinde");
            ws.onopen = function () { versuche = 0; beiStatus("offen"); };
            ws.onmessage = function (e) {
                let n;
                try { n = JSON.parse(e.data); } catch (x) { return; }
                if (n.typ === "fehler") absichtlich = true;
                beiNachricht(n);
            };
            ws.onclose = function () {
                ws = null;
                if (absichtlich) return beiStatus("zu");
                spaeter();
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

    // ---------------------------------------------------------------
    // Freund-Bereich in der Spalte eines Spiels: erst "Spiel starten" oder
    // "Mit Code beitreten", danach Code, Teilen-Knoepfe und Status.

    const spielNamen = { ttt: "Tic Tac Toe", vier: "Vier gewinnt" };
    const steuerungen = {};   // spiel -> Steuerung (unten registriert)

    function FreundBereich(behaelter, spiel, steuerung) {
        // --- Auswahl ---
        const auswahl = el("div", "freund-auswahl");
        const nameLabel = el("label", "freund-feld");
        nameLabel.append(el("span", "feld-titel", "Dein Name"));
        const nameFeld = el("input");
        nameFeld.type = "text";
        nameFeld.maxLength = 20;
        nameFeld.placeholder = "So sieht dich dein Freund";
        nameFeld.autocomplete = "nickname";
        nameFeld.value = gespeicherterName();
        nameLabel.append(nameFeld);

        const starten = el("button", "knopf voll", "Spiel starten");
        starten.type = "button";

        const oder = el("p", "freund-oder", "oder mit Code beitreten");
        const codeZeile = el("div", "freund-code-zeile");
        const codeFeld = el("input", "freund-code-feld");
        codeFeld.type = "text";
        codeFeld.maxLength = 5;
        codeFeld.placeholder = "CODE";
        codeFeld.autocomplete = "off";
        codeFeld.setAttribute("autocapitalize", "characters");
        codeFeld.setAttribute("aria-label", "Raumcode");
        const beitreten = el("button", "knopf", "Beitreten");
        beitreten.type = "button";
        codeZeile.append(codeFeld, beitreten);

        const hinweis = el("p", "freund-hinweis");
        hinweis.setAttribute("aria-live", "polite");
        auswahl.append(nameLabel, starten, oder, codeZeile, hinweis);

        // --- Im Raum ---
        const imRaum = el("div", "freund-raum");
        imRaum.hidden = true;
        const codeKopf = el("p", "feld-titel", "Code für deinen Freund");
        const codeAnzeige = el("p", "freund-code");
        const teilen = el("div", "freund-teilen");
        const kopieren = el("button", "knopf", "Link kopieren");
        kopieren.type = "button";
        const whatsapp = el("a", "knopf", "WhatsApp");
        whatsapp.target = "_blank";
        whatsapp.rel = "noopener";
        teilen.append(kopieren, whatsapp);
        const status = el("p", "freund-status");
        const verlassen = el("button", "knopf leise", "Raum verlassen");
        verlassen.type = "button";
        imRaum.append(codeKopf, codeAnzeige, teilen, status, verlassen);

        behaelter.append(auswahl, imRaum);

        codeFeld.addEventListener("input", function () { codeFeld.value = saubererCode(codeFeld.value); });
        codeFeld.addEventListener("keydown", function (e) { if (e.key === "Enter") beitreten.click(); });
        nameFeld.addEventListener("keydown", function (e) { if (e.key === "Enter") (codeFeld.value ? beitreten : starten).click(); });

        function name() {
            const n = nameFeld.value.trim();
            if (!n) {
                hinweis.textContent = "Gib zuerst deinen Namen ein.";
                nameFeld.focus();
                return null;
            }
            schreib(NAME_SCHLUESSEL, n);
            return n;
        }

        starten.addEventListener("click", async function () {
            const n = name();
            if (!n) return;
            hinweis.textContent = "Raum wird angelegt …";
            starten.disabled = true;
            try {
                const antwort = await fetch("/api/raum/neu", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ spiel: spiel }),
                });
                const daten = await antwort.json().catch(function () { return {}; });
                if (!antwort.ok || !daten.code) throw new Error(daten.fehler || "Fehler");
                hinweis.textContent = "";
                steuerung.verbinde(daten.code, n);
            } catch (e) {
                hinweis.textContent = "Das hat nicht geklappt – versuch es gleich noch einmal.";
            }
            starten.disabled = false;
        });

        beitreten.addEventListener("click", function () {
            const code = saubererCode(codeFeld.value);
            if (!CODE_MUSTER.test(code)) {
                hinweis.textContent = "Der Code hat fünf Zeichen.";
                codeFeld.focus();
                return;
            }
            const n = name();
            if (!n) return;
            raumBeitreten(code, n, bereich);
        });

        kopieren.addEventListener("click", async function () {
            const link = raumLink(codeAnzeige.textContent);
            try {
                await navigator.clipboard.writeText(link);
                kopieren.textContent = "Kopiert ✓";
            } catch (e) {
                window.prompt("Link zum Kopieren:", link);
            }
            setTimeout(function () { kopieren.textContent = "Link kopieren"; }, 1800);
        });

        verlassen.addEventListener("click", function () { steuerung.verlasse(); });

        const bereich = {
            zeigeAuswahl: function (text, code) {
                auswahl.hidden = false;
                imRaum.hidden = true;
                hinweis.textContent = text || "";
                if (code) codeFeld.value = code;
                if (!nameFeld.value) nameFeld.focus();
            },
            zeigeRaum: function (code) {
                auswahl.hidden = true;
                imRaum.hidden = false;
                codeAnzeige.textContent = code;
                imRaum.classList.remove("komplett");
                const text = "Spiel " + spielNamen[spiel] + " mit mir auf IT Wolf: " + raumLink(code) + " (Code " + code + ")";
                whatsapp.href = "https://wa.me/?text=" + encodeURIComponent(text);
            },
            status: function (text) { status.textContent = text; },
            // Sobald beide im Raum sind, braucht es Code und Teilen nicht mehr gross.
            komplett: function (an) { imRaum.classList.toggle("komplett", an); },
            fehler: function (text) { hinweis.textContent = text; },
        };
        return bereich;
    }

    // Beitreten per Code oder Link: erst fragen, welches Spiel im Raum laeuft,
    // dann zum passenden Block springen und verbinden.
    async function raumBeitreten(code, name, meldeAn) {
        let info;
        try {
            const antwort = await fetch("/api/raum/" + code, { cache: "no-store" });
            info = await antwort.json();
        } catch (e) {
            if (meldeAn) meldeAn.fehler("Keine Verbindung – versuch es gleich noch einmal.");
            return;
        }
        if (!info || !info.existiert) {
            if (!meldeAn && steuerungen.ttt) {
                // Kam ueber einen alten Link: bei Tic Tac Toe Bescheid geben.
                steuerungen.ttt.freundModus();
                meldeAn = steuerungen.ttt.bereich;
                document.getElementById("tictactoe").scrollIntoView({ behavior: "smooth", block: "start" });
            }
            if (meldeAn) meldeAn.fehler("Diesen Code gibt es nicht (mehr).");
            return;
        }
        const steuerung = steuerungen[info.spiel];
        if (!steuerung) return;
        steuerung.freundModus();
        if (!name) {
            steuerung.bereich.zeigeAuswahl("Gib deinen Namen ein und tippe auf „Beitreten“.", code);
        } else {
            steuerung.verbinde(code, name);
        }
        const block = document.getElementById(info.spiel === "ttt" ? "tictactoe" : "viergewinnt");
        if (block) block.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    // ---------------------------------------------------------------
    // Grundgeruest fuer ein Spiel mit Computer- und Freund-Modus.
    //
    // spiel: "ttt" | "vier". Die Spiele liefern:
    //   computerNeu(), computerKlick(wert), computerStand()
    //   maleOnline(zustand)    - Brett aus dem Serverstand malen
    //   klickWert(ziel)        - welches Feld/welche Spalte geklickt wurde

    function Steuerung(spiel, teile) {
        const prefix = spiel;
        const block = document.getElementById(spiel === "ttt" ? "tictactoe" : "viergewinnt");
        const freundBehaelter = document.getElementById(prefix + "-freund");
        const info = document.getElementById(prefix + "-info");
        let modus = "computer";
        let verbindung = null, code = null, zustand = null;

        const s = {
            modus: function () { return modus; },
            zustand: function () { return zustand; },
            info: info,
        };

        function zeigeModus() {
            block.querySelectorAll(".nur-computer").forEach(function (e) { e.hidden = modus !== "computer"; });
            freundBehaelter.hidden = modus !== "freund";
            if (window.alleLinsen) setTimeout(window.alleLinsen, 0);
        }

        s.computerModus = function () {
            if (modus === "computer") return;
            modus = "computer";
            setzeWahl(prefix + "-gegner", "computer");
            if (verbindung) { verbindung.schliesse(); verbindung = null; }
            zustand = null;
            zeigeModus();
            teile.computerNeu();
        };

        s.freundModus = function () {
            if (modus === "freund") return;
            modus = "freund";
            setzeWahl(prefix + "-gegner", "freund");
            zeigeModus();
            teile.leeren();
            teile.punkte(0, 0, 0, "Du", "Freund");
            const gemerkt = lies("spiele-raum-" + spiel);
            const n = gespeicherterName();
            if (gemerkt && n) s.verbinde(gemerkt, n);
            else {
                s.bereich.zeigeAuswahl();
                info.textContent = "Starte ein Spiel oder tritt mit einem Code bei.";
            }
        };

        s.verbinde = function (neuerCode, name) {
            if (verbindung) verbindung.schliesse();
            code = neuerCode;
            zustand = null;
            schreib("spiele-raum-" + spiel, code);
            s.bereich.zeigeRaum(code);
            s.bereich.status("Verbinde …");
            info.textContent = "";
            teile.leeren();
            teile.ergebnis.verstecke();
            verbindung = Verbindung(code, name, beiNachricht, beiStatus);
        };

        s.verlasse = function () {
            if (verbindung) {
                verbindung.sende({ typ: "verlassen" });
                const v = verbindung;
                verbindung = null;
                setTimeout(function () { v.schliesse(); }, 300);
            }
            schreib("spiele-raum-" + spiel, null);
            code = null;
            zustand = null;
            teile.leeren();
            teile.ergebnis.verstecke();
            teile.punkte(0, 0, 0, "Du", "Freund");
            s.bereich.zeigeAuswahl();
            info.textContent = "Starte ein Spiel oder tritt mit einem Code bei.";
        };

        function beiStatus(st) {
            if (st === "getrennt") s.bereich.status("Verbindung unterbrochen – verbinde neu …");
            else if (st === "verbinde" && !zustand) s.bereich.status("Verbinde …");
        }

        function beiNachricht(n) {
            if (n.typ === "fehler") {
                schreib("spiele-raum-" + spiel, null);
                verbindung = null;
                code = null;
                teile.leeren();
                s.bereich.zeigeAuswahl(n.text);
                info.textContent = "";
                return;
            }
            if (n.typ !== "zustand") return;
            const vorher = zustand;
            zustand = n;
            zeigeOnline(n, vorher);
        }

        function zeigeOnline(z, vorher) {
            const du = z.du, gegner = 1 - du;
            const gName = z.namen[gegner] || "Freund";
            teile.punkte(z.stand[du], z.stand[2], z.stand[gegner], "Du", gName, du);
            teile.maleOnline(z, vorher);

            // Status unter dem Code
            s.bereich.komplett(!!z.namen[gegner]);
            if (!z.namen[gegner]) s.bereich.status("Warte auf deinen Freund – schick ihm den Link oder den Code.");
            else s.bereich.status(z.online[gegner] ? gName + " ist da." : gName + " ist gerade nicht online – das Spiel bleibt gespeichert.");

            // Zeile unter dem Punktestand
            if (z.status === "warten") info.textContent = "Noch allein im Raum.";
            else if (z.status === "laeuft") info.textContent = z.amZug === du ? "Du bist dran." : gName + " ist dran …";
            else info.textContent = "";

            // Ergebnis-Karte nur beim Wechsel auf "vorbei" oeffnen - nicht bei
            // jedem Online/Offline-Update erneut, sonst kaeme "Ansehen" nie durch.
            if (z.status === "vorbei" && z.ergebnis) {
                if (!vorher || vorher.status !== "vorbei") {
                    const art = z.ergebnis.sieger === -1 ? "remis" : z.ergebnis.sieger === du ? "sieg" : "niederlage";
                    teile.ergebnis.zeige({
                        art: art,
                        titel: art === "sieg" ? "Gewonnen!" : art === "niederlage" ? gName + " gewinnt" : "Unentschieden",
                        zeile: "nach " + zuege(z.zuege) + " · Du " + z.stand[du] + " : " + z.stand[gegner] + " " + gName,
                        knopf: "Revanche",
                        beiKnopf: function () { if (verbindung) verbindung.sende({ typ: "revanche" }); },
                    });
                }
            } else {
                teile.ergebnis.verstecke();
            }
        }

        // Klick aufs Brett
        s.klick = function (wert) {
            if (modus === "computer") return teile.computerKlick(wert);
            const z = zustand;
            if (!z || z.status !== "laeuft" || z.amZug !== z.du || !verbindung) return;
            if (!teile.erlaubt(z, wert)) return;
            verbindung.sende({ typ: "zug", wert: wert });
        };

        aufWahl(prefix + "-gegner", function (wert) {
            if (wert === "freund") s.freundModus();
            else if (wert === "computer") s.computerModus();
        });

        s.bereich = FreundBereich(freundBehaelter, spiel, s);
        steuerungen[spiel] = s;
        return s;
    }

    // ===============================================================
    // Tic Tac Toe

    (function ticTacToe() {
        const brettEl = document.getElementById("board");
        if (!brettEl) return;

        const REIHEN = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
        const SPEICHER = "tictactoe-scores";   // derselbe Schluessel wie frueher im Impressum
        const info = document.getElementById("ttt-info");

        let brett, vorbei, gesperrt, timer = null, anzahl = 0;
        let stufe = "unschlagbar";
        let stand = ladeStand(SPEICHER, { win: 0, loss: 0, draw: 0 });

        const zellen = [];
        for (let i = 0; i < 9; i++) {
            const c = el("div", "cell");
            c.setAttribute("role", "gridcell");
            c.addEventListener("click", function () { steuerung.klick(i); });
            brettEl.appendChild(c);
            zellen.push(c);
        }
        const ergebnis = ergebnisKarte(document.getElementById("ttt-karte"));

        function sperre(an) {
            gesperrt = an;
            brettEl.classList.toggle("locked", an);
        }

        // Brett aus einer Liste von Symbolen ("", "X", "O") malen. Nur neue
        // Symbole bekommen die Pop-Animation.
        function male(symbole, siegReihe) {
            symbole.forEach(function (sym, i) {
                const c = zellen[i];
                const jetzt = c.dataset.sym || "";
                if (jetzt !== sym) {
                    c.textContent = "";
                    if (sym) {
                        const m = el("span", "tic-mark", sym);
                        c.appendChild(m);
                    }
                    c.dataset.sym = sym;
                }
                c.classList.toggle("placed", !!sym);
                c.classList.toggle("cell--win", !!siegReihe && siegReihe.indexOf(i) >= 0);
            });
            const alt = document.getElementById("win-line-svg");
            if (siegReihe) {
                if (!alt) zeichneLinie(siegReihe);
            } else if (alt) {
                alt.remove();
            }
        }

        function siegVon(b, sym) {
            for (const r of REIHEN) if (r.every(function (i) { return b[i] === sym; })) return r;
            return null;
        }

        // --- gegen den Computer ---------------------------------------

        function computerNeu() {
            if (timer) { clearTimeout(timer); timer = null; }
            brett = new Array(9).fill("");
            vorbei = false;
            anzahl = 0;
            sperre(false);
            male(brett, null);
            ergebnis.verstecke();
            info.textContent = "Du bist dran.";
            zeigeComputerStand();
        }

        function zeigeComputerStand() {
            punkte(stand.win, stand.draw, stand.loss, "Du", "Computer");
        }

        function computerKlick(i) {
            if (vorbei || gesperrt || brett[i]) return;
            brett[i] = "X";
            anzahl++;
            male(brett, null);
            if (pruefe()) return;
            sperre(true);
            info.textContent = "Computer überlegt …";
            timer = setTimeout(computerZug, 450);
        }

        function computerZug() {
            timer = null;
            if (vorbei) return;
            const zug = (stufe === "einfach" && Math.random() < 0.6) ? zufallsZug() : besterZug();
            brett[zug] = "O";
            anzahl++;
            male(brett, null);
            if (pruefe()) return;
            sperre(false);
            info.textContent = "Du bist dran.";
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
            zeigeComputerStand();
            info.textContent = "";
            // Kurz warten, damit die Gewinnlinie erst gezeichnet wird.
            setTimeout(function () {
                if (!vorbei || steuerung.modus() !== "computer") return;
                ergebnis.zeige({
                    art: art,
                    titel: art === "sieg" ? "Gewonnen!" : art === "niederlage" ? "Der Computer gewinnt" : "Unentschieden",
                    zeile: "nach " + zuege(anzahl) + " · Du " + stand.win + " : " + stand.loss + " Computer",
                    knopf: "Nochmal",
                    beiKnopf: computerNeu,
                });
            }, art === "remis" ? 250 : 700);
            return true;
        }

        function zufallsZug() {
            const frei = [];
            brett.forEach(function (f, i) { if (!f) frei.push(i); });
            return zufall(frei);
        }

        // Minimax wie bisher: erst gewinnen, dann blocken, sonst durchrechnen.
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
            let best = -Infinity, zuege = [];
            for (let i = 0; i < 9; i++) {
                if (brett[i]) continue;
                brett[i] = "O";
                const w = minimax(false, 0);
                brett[i] = "";
                if (w > best) { best = w; zuege = [i]; }
                else if (w === best) zuege.push(i);
            }
            return zufall(zuege);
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

        // --- Anzeige gemeinsam ------------------------------------------

        // du/gegner-Symbol: gegen den Computer X/O, online je nach Platz.
        function punkte(du, remis, gegner, nDu, nGegner, platz) {
            document.getElementById("ttt-p-du").textContent = du;
            document.getElementById("ttt-p-remis").textContent = remis;
            document.getElementById("ttt-p-gegner").textContent = gegner;
            document.getElementById("ttt-n-du").textContent = nDu;
            document.getElementById("ttt-n-gegner").textContent = nGegner;
            const ich = platz === 1 ? "O" : "X";
            document.getElementById("ttt-s-du").textContent = ich;
            document.getElementById("ttt-s-gegner").textContent = ich === "X" ? "O" : "X";
        }

        // Gewinnlinie ueber den drei Symbolen (aus tictactoe.js uebernommen).
        function zeichneLinie(reihe) {
            const rect = brettEl.getBoundingClientRect();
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

        const steuerung = Steuerung("ttt", {
            ergebnis: ergebnis,
            computerNeu: computerNeu,
            computerKlick: computerKlick,
            punkte: punkte,
            leeren: function () {
                if (timer) { clearTimeout(timer); timer = null; }
                vorbei = true;
                male(new Array(9).fill(""), null);
                sperre(true);
                ergebnis.verstecke();
            },
            erlaubt: function (z, i) { return z.brett[i] === -1; },
            maleOnline: function (z, vorher) {
                const symbole = z.brett.map(function (p) { return p === -1 ? "" : p === 0 ? "X" : "O"; });
                // Neue Runde: Linie und Animationen sauber zuruecksetzen.
                if (vorher && vorher.status === "vorbei" && z.status !== "vorbei") male(new Array(9).fill(""), null);
                male(symbole, z.status === "vorbei" && z.ergebnis ? z.ergebnis.reihe : null);
                sperre(!(z.status === "laeuft" && z.amZug === z.du));
            },
        });

        aufWahl("ttt-stufe", function (wert) {
            if (wert === "einfach" || wert === "unschlagbar") { stufe = wert; computerNeu(); }
        });
        document.getElementById("ttt-neu").addEventListener("click", computerNeu);
        document.getElementById("ttt-punkte").addEventListener("click", function () {
            stand = { win: 0, loss: 0, draw: 0 };
            speichereStand(SPEICHER, stand);
            zeigeComputerStand();
        });

        computerNeu();
    })();

    // ===============================================================
    // Vier gewinnt
    //
    // Feld: 6 Zeilen x 7 Spalten, Zeile 0 oben. Gegen den Computer:
    // 0 = leer, 1 = du, 2 = Computer. Der Computer rechnet per Negamax mit
    // Alpha-Beta-Schnitt; die Suchtiefe ist die Schwierigkeit.

    (function vierGewinnt() {
        const brettEl = document.getElementById("vier-brett");
        if (!brettEl) return;

        const ZEILEN = 6, SPALTEN = 7;
        const TIEFE = { einfach: 2, mittel: 5, schwer: 7 };
        const SPEICHER = "vier-scores";
        const info = document.getElementById("vier-info");

        let feld, vorbei, timer = null, anzahl = 0;
        let stufe = "mittel";
        let stand = ladeStand(SPEICHER, { sieg: 0, remis: 0, niederlage: 0 });

        const zellen = [];
        for (let z = 0; z < ZEILEN; z++) {
            zellen.push([]);
            for (let s = 0; s < SPALTEN; s++) {
                const zelle = el("button", "vier-zelle");
                zelle.type = "button";
                zelle.dataset.spalte = s;
                zelle.setAttribute("aria-label", "Spalte " + (s + 1));
                zelle.addEventListener("click", function () { steuerung.klick(s); });
                zelle.addEventListener("mouseenter", function () { markiereSpalte(s); });
                brettEl.appendChild(zelle);
                zellen[z].push(zelle);
            }
        }
        brettEl.addEventListener("mouseleave", function () { markiereSpalte(-1); });
        const ergebnis = ergebnisKarte(document.getElementById("vier-karte"));

        function markiereSpalte(spalte) {
            for (let z = 0; z < ZEILEN; z++)
                for (let s = 0; s < SPALTEN; s++)
                    zellen[z][s].classList.toggle("spalte-hover", s === spalte);
        }

        function sperre(an) {
            brettEl.classList.toggle("gesperrt", an);
        }

        // Brett malen. werte[z][s]: 0 leer, "du" oder "pc". Nur der Stein auf
        // "neu" (Index z*7+s) faellt animiert hinein.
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

        function punkte(du, remis, gegner, nDu, nGegner) {
            document.getElementById("vier-p-du").textContent = du;
            document.getElementById("vier-p-remis").textContent = remis;
            document.getElementById("vier-p-gegner").textContent = gegner;
            document.getElementById("vier-n-du").textContent = nDu;
            document.getElementById("vier-n-gegner").textContent = nGegner;
        }

        // --- gegen den Computer ---------------------------------------

        function computerNeu() {
            if (timer) { clearTimeout(timer); timer = null; }
            feld = leer();
            vorbei = false;
            anzahl = 0;
            sperre(false);
            male(alsWerte(feld), -1, null);
            ergebnis.verstecke();
            info.textContent = "Du bist dran – wähle eine Spalte.";
            zeigeComputerStand();
        }

        function zeigeComputerStand() {
            punkte(stand.sieg, stand.remis, stand.niederlage, "Du", "Computer");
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
            zeigeComputerStand();
            info.textContent = "";
            setTimeout(function () {
                if (!vorbei || steuerung.modus() !== "computer") return;
                ergebnis.zeige({
                    art: art,
                    titel: art === "sieg" ? "Gewonnen!" : art === "niederlage" ? "Der Computer gewinnt" : "Unentschieden",
                    zeile: "nach " + zuege(anzahl) + " · Du " + stand.sieg + " : " + stand.niederlage + " Computer",
                    knopf: "Nochmal",
                    beiKnopf: computerNeu,
                });
            }, 900);
            return true;
        }

        function computerKlick(s) {
            if (vorbei || brettEl.classList.contains("gesperrt")) return;
            const z = freieZeile(feld, s);
            if (z < 0) return;
            setze(z, s, 1);
            if (pruefe(z, s)) return;
            sperre(true);
            info.textContent = "Computer überlegt …";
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
            info.textContent = "Du bist dran.";
        }

        // --- Computer --------------------------------------------------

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

        // --- Steuerung -------------------------------------------------

        const steuerung = Steuerung("vier", {
            ergebnis: ergebnis,
            computerNeu: computerNeu,
            computerKlick: computerKlick,
            punkte: punkte,
            leeren: function () {
                if (timer) { clearTimeout(timer); timer = null; }
                vorbei = true;
                male(alsWerte(leer()), -1, null);
                sperre(true);
                ergebnis.verstecke();
            },
            erlaubt: function (z, s) { return z.brett[s] === -1; },
            maleOnline: function (z, vorher) {
                const werte = [];
                for (let r = 0; r < ZEILEN; r++) {
                    werte.push([]);
                    for (let s = 0; s < SPALTEN; s++) {
                        const p = z.brett[r * SPALTEN + s];
                        werte[r].push(p === -1 ? 0 : p === z.du ? "du" : "pc");
                    }
                }
                // Nur ein wirklich neuer Zug faellt animiert; beim ersten Laden nicht.
                const neu = vorher && vorher.zuege !== z.zuege ? z.letzter : -1;
                male(werte, neu, z.status === "vorbei" && z.ergebnis ? z.ergebnis.reihe : null);
                sperre(!(z.status === "laeuft" && z.amZug === z.du));
            },
        });

        aufWahl("vier-stufe", function (wert) {
            if (wert && TIEFE[wert]) stufe = wert;
        });
        document.getElementById("vier-neu").addEventListener("click", computerNeu);
        document.getElementById("vier-punkte").addEventListener("click", function () {
            stand = { sieg: 0, remis: 0, niederlage: 0 };
            speichereStand(SPEICHER, stand);
            zeigeComputerStand();
        });

        computerNeu();
    })();

    // ===============================================================
    // Schiffe versenken (gegen den Computer)
    //
    // 10 x 10, Flotte 5-4-3-3-2, Schiffe beruehren sich nicht (auch nicht
    // schraeg). Nach einem Treffer darf man noch einmal. Um ein versenktes
    // Schiff wird automatisch Wasser markiert.
    //
    // Computer: "Einfach" schiesst zufaellig und sucht nach einem Treffer nur
    // die Nachbarfelder ab. "Schwer" rechnet aus, wo die noch schwimmenden
    // Schiffe am haeufigsten liegen koennten, und verfolgt Treffer entlang
    // der Linie.

    (function schiffeVersenken() {
        const gitterGegner = document.getElementById("meer-gegner");
        const gitterDu = document.getElementById("meer-du");
        if (!gitterGegner || !gitterDu) return;

        const N = 10;
        const FLOTTE = [5, 4, 3, 3, 2];
        const SPEICHER = "schiffe-scores";
        const info = document.getElementById("schiffe-info");
        const knopfMischen = document.getElementById("schiffe-mischen");
        const ergebnis = ergebnisKarte(document.getElementById("schiffe-karte"));

        let stufe = "schwer";
        let stand = ladeStand(SPEICHER, { sieg: 0, niederlage: 0 });
        let du, gegner, phase, timer = null, schuesse = 0, treffer = 0;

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
            document.getElementById("schiffe-rest-gegner").textContent = "· " + schwimmend(gegner) + " von " + FLOTTE.length + " Schiffen übrig";
            document.getElementById("schiffe-rest-du").textContent = "· " + schwimmend(du) + " von " + FLOTTE.length + " Schiffen übrig";
        }

        function zeigeStand() {
            document.getElementById("schiffe-sieg").textContent = stand.sieg;
            document.getElementById("schiffe-niederlage").textContent = stand.niederlage;
        }

        function setzePhase(neu) {
            phase = neu;
            gitterGegner.parentElement.classList.toggle("gesperrt", phase === "computer" || phase === "vorbei");
            knopfMischen.disabled = phase !== "start";
        }

        function neuesSpiel() {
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
            info.textContent = "Du fängst an – schieß aufs Feld des Gegners.";
        }

        function mischen() {
            if (phase !== "start") return;
            du = neueFlotte();
            male(gitterDu, du, true, -1);
        }

        function ende(gewonnen) {
            setzePhase("vorbei");
            if (gewonnen) stand.sieg++; else stand.niederlage++;
            info.textContent = gewonnen ? "Gewonnen – du hast die ganze Flotte versenkt." : "Verloren – der Computer hat deine Flotte versenkt.";
            male(gitterGegner, gegner, true, -1);
            speichereStand(SPEICHER, stand);
            zeigeStand();
            const quote = schuesse ? Math.round(treffer / schuesse * 100) : 0;
            setTimeout(function () {
                if (phase !== "vorbei") return;
                ergebnis.zeige({
                    art: gewonnen ? "sieg" : "niederlage",
                    titel: gewonnen ? "Gewonnen!" : "Der Computer gewinnt",
                    zeile: schuesse + " Schüsse · " + quote + " % Treffer · Du " + stand.sieg + " : " + stand.niederlage + " Computer",
                    knopf: "Nochmal",
                    beiKnopf: neuesSpiel,
                });
            }, 700);
        }

        function spielerSchuss(i) {
            if (phase !== "start" && phase !== "du") return;
            if (gegner.schuss[i]) return;
            if (phase === "start") setzePhase("du");
            const ergebnisSchuss = schiesse(gegner, i);
            schuesse++;
            if (ergebnisSchuss !== "wasser") treffer++;
            male(gitterGegner, gegner, false, i);
            zeigeRest();
            if (!schwimmend(gegner)) { ende(true); return; }
            if (ergebnisSchuss === "versenkt") { info.textContent = "Versenkt! Du darfst noch einmal."; return; }
            if (ergebnisSchuss === "treffer") { info.textContent = "Treffer! Du darfst noch einmal."; return; }
            setzePhase("computer");
            info.textContent = "Wasser. Der Computer ist dran …";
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
                info.textContent = e === "versenkt" ? "Der Computer hat ein Schiff versenkt …" : "Der Computer hat getroffen …";
                timer = setTimeout(computerSchuss, 800);
                return;
            }
            setzePhase("du");
            info.textContent = "Daneben. Du bist dran.";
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

        aufWahl("schiffe-stufe", function (wert) {
            if (wert === "einfach" || wert === "schwer") stufe = wert;
        });
        knopfMischen.addEventListener("click", mischen);
        document.getElementById("schiffe-neu").addEventListener("click", neuesSpiel);

        baueGitter(gitterGegner, true);
        baueGitter(gitterDu, false);
        zeigeStand();
        neuesSpiel();
    })();

    // ===============================================================
    // Beim Laden: Einladungslink (?raum=CODE) oder ein offener Raum von
    // frueher.

    (function start() {
        const params = new URLSearchParams(location.search);
        const code = saubererCode(params.get("raum"));
        if (CODE_MUSTER.test(code)) {
            // Code aus der Adresse nehmen, damit ein Neuladen nicht erneut
            // "beitritt" - der Raum ist danach ohnehin gemerkt.
            params.delete("raum");
            const rest = params.toString();
            history.replaceState(null, "", location.pathname + (rest ? "?" + rest : "") + location.hash);
            raumBeitreten(code, gespeicherterName(), null);
            return;
        }
        Object.keys(steuerungen).forEach(function (spiel) {
            if (lies("spiele-raum-" + spiel) && gespeicherterName()) steuerungen[spiel].freundModus();
        });
    })();
})();
