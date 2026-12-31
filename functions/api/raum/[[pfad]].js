// Weiche zu den Spielraeumen (Spiele gegen Freunde).
//
//   POST /api/raum/neu            {spiel?: "ttt"|"vier"|"schiffe"|"reversi"|"muehle"|"kaese"|"code"} -> {code}  (ein Raum gilt fuer alle Spiele)
//   GET  /api/raum/<CODE>         -> {existiert, spiel, frei, namen}
//   GET  /api/raum/<CODE>/ws      WebSocket in den Raum (?id=...&name=...)
//
// Die Raeume selbst sind Durable Objects im eigenen Worker "it-wolf-spiele"
// (Ordner Claude-Code/spiele-server). Pages kann keine Durable Objects selbst
// betreiben, bindet sie aber als SPIELRAUM ein (Pages-Einstellungen ->
// Bindungen, script_name = it-wolf-spiele).

const CODE_ZEICHEN = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_MUSTER = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}$/;
const SPIELE = ["ttt", "vier", "schiffe", "reversi", "muehle", "kaese", "code"];

function json(daten, status = 200) {
    return new Response(JSON.stringify(daten), {
        status,
        headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
    });
}

function neuerCode() {
    const zahlen = new Uint32Array(5);
    crypto.getRandomValues(zahlen);
    return Array.from(zahlen, (z) => CODE_ZEICHEN[z % CODE_ZEICHEN.length]).join("");
}

function raum(env, code) {
    return env.SPIELRAUM.get(env.SPIELRAUM.idFromName(code));
}

export async function onRequest({ request, env, params }) {
    if (!env.SPIELRAUM) return json({ fehler: "Spielraeume sind gerade nicht erreichbar." }, 503);

    const pfad = Array.isArray(params.pfad) ? params.pfad : [params.pfad].filter(Boolean);

    // Neuen Raum anlegen. Bei einer (sehr seltenen) Kollision neuer Code.
    if (pfad.length === 1 && pfad[0] === "neu" && request.method === "POST") {
        const daten = await request.json().catch(() => ({}));
        if (daten.spiel !== undefined && !SPIELE.includes(daten.spiel)) return json({ fehler: "Unbekanntes Spiel." }, 400);
        for (let versuch = 0; versuch < 5; versuch++) {
            const code = neuerCode();
            const antwort = await raum(env, code).fetch("https://raum/anlegen", {
                method: "POST",
                body: JSON.stringify({ spiel: daten.spiel, code }),
            });
            if (antwort.status === 201) return json({ code }, 201);
            if (antwort.status !== 409) return json({ fehler: "Raum konnte nicht angelegt werden." }, 500);
        }
        return json({ fehler: "Kein freier Code gefunden." }, 500);
    }

    const code = String(pfad[0] || "").toUpperCase();
    if (!CODE_MUSTER.test(code)) return json({ fehler: "Ungültiger Code." }, 400);

    if (pfad.length === 1 && request.method === "GET") {
        return raum(env, code).fetch("https://raum/info");
    }

    if (pfad.length === 2 && pfad[1] === "ws") {
        // Anfrage samt Upgrade-Kopfzeile unveraendert durchreichen.
        const url = new URL(request.url);
        return raum(env, code).fetch(new Request("https://raum/ws" + url.search, request));
    }

    return json({ fehler: "Nicht gefunden." }, 404);
}
