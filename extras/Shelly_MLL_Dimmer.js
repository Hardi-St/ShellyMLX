// Shelly_MLL_Dimmer.js
// ~~~~~~~~~~~~~~~~~~~~
// Script fuer Shelly RGBW Gen2 (z.B. Shelly Plus RGBW PM).
// Gleichmaessiges Dimmen, gesteuert von der MobaLedLib (ShellyMLX)
// und optional zusaetzlich ueber einen Shelly BLU RC Button 4.
//
// Profil des Shelly (wird automatisch erkannt):
//  - "rgbw":  Kanal 0..3 = R, G, B, W, jeweils 0..255 (brightness fest 100 %). Empfohlen.
//  - "light": 4 einzelne Kanaele in ganzen Prozent (0 -> 1 % springt beim Einschalten).
//
// Steuerung per HTTP (von der MLL), Helligkeit 0..255 wie bei der MLL:
//   /script/<id>/mll?ch=0&b=153&t=30       Kanal 0 in 30 s auf 153
//   /script/<id>/mll?ch=0&f=1&b=153&t=30   Tempo wie "von 1 auf 153 in 30 s": Startet die Rampe bei einem
//                                          anderen Wert, wird die Zeit entsprechend angepasst
//   /script/<id>/mll?v=255,128,0,10&t=0.5  Mehrere Kanaele (ab Kanal 0), gemeinsame Zeit in s
//   /script/<id>/mll?v=255,128&tm=3000,0   ... oder eigene Zeit pro Kanal in ms (ShellyLED)
//   /script/<id>/mll?s=1                   Status: pro Kanal "aktuell,Ziel,Restzeit ms,Start" getrennt mit ;
//
// Prinzip:
//   Der Shelly blendet selbst weich ueber. Weil das Auge im Dunkeln viel empfindlicher ist,
//   wird eine lange Rampe (ab knotMinSec) an wenigen Knickpunkten (knots) an die Gamma-Kurve
//   angepasst: unten langsam, oben schneller. Dazwischen macht der Shelly eine gerade Ueberblendung.
//   ACHTUNG: transition_duration muss >= 0.5 s sein, sonst lehnt der Shelly den Aufruf ab (Fehler -103).
//   Fuer Spruenge wird transition_duration weggelassen; dann gilt die Standard-Ueberblendzeit des
//   Shelly (Einstellung "Transition"). Damit es sofort springt, dort 0 eintragen.
//
// Revision History:
// 06.12.26: Erste Version (Hardi & Claude), basiert auf dem BLU RC Button 4 Script
// 07.12.26: RGBW Profil, Helligkeit 0..255, Quittung (Zucken) bei Richtungsumkehr per Taster
// 08.12.26: Neue, einfache Rampe: Der Shelly dimmt, nur wenige Knickpunkte (Idee Hardi)
//           Sprung als Quittung bei Richtungsumkehr, Dimmzeit fuer die ganze Strecke (f=...),
//           Fernbedienung: eigene Erkennung "lang gedrueckt"
// 10.12.26: v=... mit eigener Zeit pro Kanal (tm=...), Meldung "fertig" am Ende einer Rampe
//           Leere Werte in v=... (z.B. v=,200,,) lassen den Kanal unveraendert
//           Statusabfrage s=1 fuer die Anzeige der MLL (OLED)

let VERSION = "0.0.9  10.12.26";

// ===================== Konfiguration =====================
let CFG = {
  endpoint:  "mll",    // URL: /script/<id>/mll
  knots:     [20, 128],// Knickpunkte der Rampe (Helligkeit 0..255). [] = immer gerade Ueberblendung
  knotMinSec: 10,      // Knickpunkte nur bei Dimmzeiten ab so vielen Sekunden
  gamma:     3.0,      // Lage der Knickpunkte: groesser = unten langsamer
  useBLU:    true,     // BLU RC Button 4 zusaetzlich auswerten
  bluHigh:   128,      // BLU Taste kurz: Hochdimmen auf diesen Wert (0..255) ...
  bluLow:    1,        // ... bzw. herunter auf diesen Wert (0..255) ...
  bluFade:   20,       // ... so viele Sekunden fuer die ganze Strecke bluLow <-> bluHigh
  bluLongMs: 3000,     // Erst wenn die Taste so lange gedrueckt bleibt [ms], wird ausgeschaltet.
                       // Die Fernbedienung meldet "gehalten" (128) schon nach ca. 300 ms; wird die Taste
                       // vorher losgelassen (Meldung 4), zaehlt das als normaler kurzer Druck.
  bluHoldDetectMs: 300,// Nach dieser Zeit meldet die Fernbedienung "gehalten" (fuer die Zeitrechnung)
  bluHoldIgnoreMs: 3000, // So lange nach dem Ausschalten per langem Druck wird das Loslassen ignoriert
  blip:      true,     // Quittung bei Richtungsumkehr (Fernbedienung und MLL): Das Licht springt sofort
  blipPercent: 60,     // um so viele Prozent in die neue Richtung, die neue Rampe laeuft von dort weiter
                       // Sofort geht nur, wenn im Shelly die Standard-Ueberblendzeit (Transition) auf 0 steht,
                       // sonst springt es mit dieser Zeit.
  debug:     true      // Ausgaben in der Script Konsole des Shelly ("Only script logs" anhaken)
};
// =========================================================

let NCH = 4;
let KVS_KEY = "blu_rc4_mac";
let RGBW = !!Shelly.getComponentStatus("rgbw:0");   // Profil erkennen

// Zustand pro Kanal (Helligkeit immer 0..255)
//  v      : Wert wenn keine Rampe laeuft
//  k, ki  : Rampe als Liste von Knoten [Zeit ms, Wert], ki = naechster Knoten
//  active : Rampe laeuft
//  segEnd : Light Profil: Ende der laufenden Ueberblendung dieses Kanals
let ch = [];
for (let i = 0; i < NCH; i++) {
  ch.push({ v: 0, k: [], ki: 0, active: false, segEnd: 0,
            holdStart: 0, holdDoneUntil: 0, doneAt: 0, jumpAt: 0 });
}
let rgbwSegEnd = 0;
let tickTimer = null;

function dbg(s) { if (CFG.debug) print(s); }
function nowMs() { return Shelly.getUptimeMs(); }
function str(v) { return JSON.stringify(v); }
function r1(x) { return Math.round(x * 10) / 10; }

// Aktueller Wert von Kanal s zum Zeitpunkt t (gerade Linie zwischen den Knoten)
function valueAt(s, t) {
  if (!s.active) return s.v;
  let k = s.k;
  for (let i = 1; i < k.length; i++) {
    if (t < k[i][0]) {               // Bei gleichen Zeiten gilt der letzte Knoten
      let d = k[i][0] - k[i - 1][0];
      if (d <= 0) return k[i][1];
      let f = (t - k[i - 1][0]) / d;
      if (f < 0) f = 0;
      return k[i - 1][1] + (k[i][1] - k[i - 1][1]) * f;
    }
  }
  return k[k.length - 1][1];
}

function percep(v) { return v <= 0 ? 0.0 : Math.pow(v / 255.0, 1.0 / CFG.gamma); }

// ===================== Ausgabe =====================
function lightSend(c, v, trMs) {
  let tr = Math.round(trMs / 100) / 10;
  let pct = Math.round(v * 100 / 255);
  if (v > 0 && pct < 1) pct = 1;
  let a = pct === 0 ? { id: c, on: false } : { id: c, on: true, brightness: pct };
  if (tr >= 0.5) a.transition_duration = tr;   // Kuerzer: Standard-Ueberblendzeit des Shelly (Sprung)
  Shelly.call("Light.Set", a);
}

function rgbwSend(v, trMs) {
  let tr = Math.round(trMs / 100) / 10;
  let q = [];
  for (let i = 0; i < NCH; i++) {
    let x = Math.round(v[i]);
    q.push(x < 0 ? 0 : (x > 255 ? 255 : x));
  }
  // Nie ausschalten, nur auf 0 setzen (sonst blitzt der Shelly beim Einschalten mit alten Werten auf)
  let a = { id: 0, on: true, brightness: 100, rgb: [q[0], q[1], q[2]], white: q[3] };
  if (tr >= 0.5) a.transition_duration = tr;   // Kuerzer: Standard-Ueberblendzeit des Shelly (Sprung)
  Shelly.call("RGBW.Set", a);
}

// Naechsten Abschnitt ausgeben
// RGBW: Ein Aufruf fuer alle Kanaele mit einer gemeinsamen Ueberblendzeit. Er geht bis zum naechsten
//       Knoten irgendeines Kanals; die anderen Kanaele bekommen ihren Zwischenwert auf ihrer Geraden.
function rgbwPlan(t) {
  let tn = -1;
  for (let i = 0; i < NCH; i++) {    // Naechster Knoten (nach t) irgendeines Kanals
    let s = ch[i];
    if (!s.active) continue;
    for (let j = 1; j < s.k.length; j++) {
      if (s.k[j][0] > t + 50) {
        if (tn < 0 || s.k[j][0] < tn) tn = s.k[j][0];
        break;
      }
    }
  }
  if (tn < 0) {                      // Alle Rampen sind am Ziel (oder sehr kurz)
    for (let i = 0; i < NCH; i++) if (ch[i].active) tn = t;
    if (tn < 0) return;
  }
  // Abschnitte unter 0,5 s wuerden ohne Ueberblendung gesendet (= Sprung). Gewollt ist das nur
  // bei einer Quittung (jumpAt) oder wenn eine Rampe insgesamt so kurz ist.
  if (tn - t < 500) {
    let wanted = false;
    for (let i = 0; i < NCH; i++) {
      let s = ch[i];
      if (s.active && (s.jumpAt === tn || s.k[s.k.length - 1][0] - s.k[0][0] < 500)) wanted = true;
    }
    if (!wanted) tn = t + 500;
  }
  let v = [];
  for (let i = 0; i < NCH; i++) v.push(valueAt(ch[i], tn));
  // Fertig ist ein Kanal erst, wenn seine Zeit abgelaufen ist (tick), nicht schon beim Senden des
  // letzten Abschnitts. Sonst bekaeme er bei einem neuen Befehl fuer einen anderen Kanal zu frueh
  // seinen Endwert.
  rgbwSegEnd = tn;
  rgbwSend(v, tn - t);
}

// Light: Jeder Kanal hat seine eigene Ueberblendung von Knoten zu Knoten
function lightPlan(c, t) {
  let s = ch[c];
  if (!s.active || s.ki >= s.k.length) return;
  let kn = s.k[s.ki];
  s.ki++;
  s.segEnd = kn[0];
  lightSend(c, kn[1], kn[0] - t);
}

// ===================== Ablauf =====================
function anyBusy() {
  for (let i = 0; i < NCH; i++) if (ch[i].active || ch[i].holdStart > 0 || ch[i].doneAt > 0) return true;
  if (bluQueue.length > 0) return true;
  return false;
}

function tick() {
  let t = nowMs();
  for (let c = 0; c < NCH; c++) {    // Taste lange genug gehalten => aus
    let s = ch[c];
    if (s.holdStart > 0 && t - s.holdStart + CFG.bluHoldDetectMs >= CFG.bluLongMs) {
      s.holdStart = 0;
      s.holdDoneUntil = t + CFG.bluHoldIgnoreMs;  // Das Loslassen danach gehoert noch zu diesem Druck
      dbg("  lang gedrueckt (" + str(CFG.bluLongMs) + " ms) => aus");
      fadeTo(c, 0, 0.8);
      return;
    }
  }
  if (bluQueue.length > 0) {         // Tastendruecke der Fernbedienung (vom BLE Callback vorgemerkt)
    let e = bluQueue.splice(0, 1)[0];
    handleBLU(e[0], e[1]);
    return;                          // Rest im naechsten Takt (haelt den Stack klein)
  }
  for (let c = 0; c < NCH; c++) {    // Meldung am Ende einer Rampe
    let s = ch[c];
    if (s.doneAt > 0 && t >= s.doneAt) {
      s.doneAt = 0;
      dbg("  Kanal " + str(c) + " fertig: " + str(Math.round(valueAt(s, t))));
    }
  }
  if (RGBW) {
    if (t >= rgbwSegEnd) {
      for (let c = 0; c < NCH; c++) {  // Kanaele, deren letzter Abschnitt gesendet und abgelaufen ist
        let s = ch[c];
        let end = s.active ? s.k[s.k.length - 1][0] : 0;
        if (s.active && end <= rgbwSegEnd && t >= end) { s.v = s.k[s.k.length - 1][1]; s.active = false; }
      }
      let any = false;
      for (let c = 0; c < NCH; c++) if (ch[c].active) any = true;
      if (any) rgbwPlan(t);
    }
  } else {
    for (let c = 0; c < NCH; c++) {
      let s = ch[c];
      if (!s.active || t < s.segEnd) continue;
      if (s.ki >= s.k.length) { s.v = s.k[s.k.length - 1][1]; s.active = false; }
      else lightPlan(c, t);
    }
  }
  if (!anyBusy() && tickTimer !== null) {
    Timer.clear(tickTimer);
    tickTimer = null;
  }
}

function startTimer() {
  if (tickTimer === null) tickTimer = Timer.set(250, true, tick);
}

// Kanal c in sec Sekunden auf target (0..255) dimmen. noSend: nur vormerken (mehrere Kanaele)
// jump: optional, zuerst in 0,5 s auf diesen Wert springen (Quittung), dann die Rampe
function fadeTo(c, target, sec, noSend, jump) {
  let s = ch[c];
  let t = nowMs();
  let v0 = valueAt(s, t);            // Start am aktuellen Wert (auch mitten in einer Rampe)
  let k = [[t, v0]];
  s.jumpAt = 0;
  if (jump !== undefined) {
    t += 300;                        // Sprung (ohne Ueberblendung), danach die Rampe
    v0 = jump;
    k.push([t, v0]);
    s.jumpAt = t;
  }
  let dur = sec * 1000;
  if (dur < 0) dur = 0;
  let info = "";
  if (sec >= CFG.knotMinSec && v0 !== target) {
    let up = target > v0;
    let p0 = percep(v0), p1 = percep(target);
    for (let j = 0; j < CFG.knots.length; j++) {
      let kv = CFG.knots[up ? j : CFG.knots.length - 1 - j];
      if ((up && kv > v0 && kv < target) || (!up && kv < v0 && kv > target)) {
        let tk = t + (percep(kv) - p0) / (p1 - p0) * dur;
        if (tk - k[k.length - 1][0] >= 1000 && t + dur - tk >= 1000) {
          k.push([tk, kv]);
          info += " " + str(r1((tk - t) / 1000)) + "s:" + str(kv);
        }
      }
    }
  }
  k.push([t + dur, target]);
  s.k = k;
  s.ki = 1;
  s.active = true;
  s.doneAt = k[k.length - 1][0] + 1;  // fuer die Meldung "fertig"
  s.segEnd = 0;
  dbg("  Kanal " + str(c) + ": " + (jump !== undefined ? "Sprung auf " : "") + str(Math.round(v0)) + " -> " +
      str(Math.round(target)) + " in " + str(sec) + " s" +
      (info !== "" ? "  Knicke" + info : ""));
  if (!noSend) {
    if (RGBW) rgbwPlan(k[0][0]);
    else      lightPlan(c, k[0][0]);
  }
  startTimer();
}

// Wie fadeTo, aber bei Richtungsumkehr einer laufenden Rampe mit Quittung (Sprung um blipPercent)
// Dimmzeit sec gilt fuer die Strecke from -> target. Startet die Rampe bei lvl, wird die Zeit anteilig
// (wahrnehmungsgerecht) angepasst, das Tempo bleibt gleich.
function scaledTime(lvl, from, target, sec) {
  if (from === undefined || from === null) return sec;
  let d = percep(target) - percep(from);
  if (d === 0) return sec;
  // Abstand in beide Richtungen: Liegt lvl ausserhalb der Strecke (auch "hinter" dem Ziel),
  // wird mit demselben Tempo gedimmt, hoechstens aber die volle Zeit.
  let f = Math.abs((percep(target) - percep(lvl)) / d);
  if (f > 1) f = 1;
  return Math.round(sec * f * 10) / 10;
}

function fadeWithBlip(c, target, sec, from) {
  let s = ch[c];
  let lvl = valueAt(s, nowMs());
  if (CFG.blip && s.active && sec >= 1) {
    let rampUp = s.k[s.k.length - 1][1] > s.k[0][1];
    let up = target > lvl;
    if (up !== rampUp) {
      let d = Math.max(lvl * CFG.blipPercent / 100, 3);
      let j = up ? Math.min(lvl + d, 255) : Math.max(lvl - d, 0);
      if ((up && j > target) || (!up && j < target)) j = target;
      dbg("  Umkehr, Quittung: " + str(Math.round(lvl)) + " -> " + str(Math.round(j)));
      return fadeTo(c, target, scaledTime(j, from, target, sec), false, j);
    }
  }
  fadeTo(c, target, scaledTime(lvl, from, target, sec));
}

// Aktuellen Zustand beim Start uebernehmen
if (RGBW) {
  let st = Shelly.getComponentStatus("rgbw:0");
  if (st && st.output) {
    let b = st.brightness / 100.0;
    for (let i = 0; i < 3; i++) ch[i].v = st.rgb[i] * b;
    ch[3].v = st.white;
  }
} else {
  for (let i = 0; i < NCH; i++) {
    let st = Shelly.getComponentStatus("light:" + str(i));
    if (st && st.output) ch[i].v = st.brightness * 2.55;
  }
}

// ===================== HTTP Schnittstelle fuer die MLL =====================
function parseQuery(q) {
  let r = {};
  if (!q) return r;
  let parts = q.split("&");
  for (let i = 0; i < parts.length; i++) {
    let kv = parts[i].split("=");
    if (kv.length === 2) r[kv[0]] = kv[1];
  }
  return r;
}

function toNum(s) {                  // Zahl oder null (auch bei Unsinn, ohne Absturz)
  if (s === undefined || s === "") return null;
  let v = null;
  try { v = JSON.parse(s); } catch (e) { return null; }
  return typeof v === "number" ? v : null;
}

function reply(res, code, body) {
  res.code = code;
  res.body = body;
  res.send();
}

HTTPServer.registerEndpoint(CFG.endpoint, function (req, res) {
  let q = parseQuery(req.query);

  if (q.s !== undefined) {           // Statusabfrage (Anzeige auf dem OLED der MLL)
    let tn = nowMs();
    let out = "";
    for (let i = 0; i < NCH; i++) {
      let s = ch[i];
      let last = s.active ? s.k[s.k.length - 1] : null;
      let rest = last ? Math.max(0, Math.round(last[0] - tn)) : 0;
      out += (i ? ";" : "") + str(Math.round(valueAt(s, tn))) + "," +
             str(Math.round(last ? last[1] : s.v)) + "," + str(rest) + "," +
             str(Math.round(s.active ? s.k[0][1] : s.v));
    }
    return reply(res, 200, out);
  }

  let t = toNum(q.t);
  if (t === null || t < 0) t = 0;

  if (q.v !== undefined) {           // Direkte Werte aller Kanaele (0..255)
    let v = q.v.split(",");
    if (v.length < 1 || v.length > NCH) return reply(res, 400, "v=r,g,b,w (0..255)");
    let vals = [];
    for (let i = 0; i < v.length; i++) {
      if (v[i] === "") { vals.push(null); continue; }    // leer: Kanal unveraendert lassen
      let x = toNum(v[i]);
      if (x === null || x < 0 || x > 255) return reply(res, 400, "v=r,g,b,w (0..255)");
      vals.push(x);
    }
    let tms = q.tm !== undefined ? q.tm.split(",") : [];   // optional: Zeit pro Kanal in ms
    dbg("MLL: v=" + q.v + (q.tm !== undefined ? " tm=" + q.tm : " in " + str(t) + " s"));
    let any = false;
    for (let i = 0; i < vals.length; i++) {
      if (vals[i] === null) continue;
      let s = ch[i];
      let goal = s.active ? s.k[s.k.length - 1][1] : s.v;
      if (Math.round(goal) === vals[i]) continue;          // Unveraendert: laufende Rampe nicht neu starten
      let sec = t;
      if (i < tms.length) { let ms = toNum(tms[i]); sec = (ms !== null && ms > 0) ? ms / 1000 : 0; }
      fadeTo(i, vals[i], sec, true);
      any = true;
    }
    let tn = nowMs();
    if (any) {
      if (RGBW) rgbwPlan(tn);
      else for (let i = 0; i < vals.length; i++) if (ch[i].active && ch[i].segEnd === 0) lightPlan(i, tn);
    }
    return reply(res, 200, "OK");
  }

  let c = toNum(q.ch);
  let b = toNum(q.b);
  let f = toNum(q.f);                // optional: Startwert der Strecke, fuer die t gilt
  if (f !== null && (f < 0 || f > 255)) f = null;   // ungueltig: wie ohne f
  if (c === null || b === null || c < 0 || c >= NCH || b < 0 || b > 255) {
    return reply(res, 400, "Usage: ?ch=0..3&b=0..255&t=s[&f=0..255]  oder  ?v=r,g,b,w&t=s");
  }
  dbg("MLL: Kanal " + str(c) + " -> " + str(b) + " in " + str(t) + " s" + (f !== null ? " (Strecke ab " + str(f) + ")" : ""));
  fadeWithBlip(c, b, t, f);
  reply(res, 200, "OK");
});

// ===================== BLU RC Button 4 (optional) =====================
// Kurz:    Hoch- bzw. Runterdimmen (bluHigh <-> bluLow) in bluFade Sekunden, waehrend einer Rampe: Umkehr
// Doppelt: 255 in 1,5 s
// Lang:    Aus (erst nach bluLongMs, kuerzer gehalten zaehlt als kurzer Druck)
let savedMac = null;
let lastPid = -1;

function blink(times, bright) {      // Kanal 0 blinkt (nur ein Timer gleichzeitig aktiv)
  let n = 0;
  function step() {
    let on = (n % 2) === 0;
    if (RGBW) Shelly.call("RGBW.Set", { id: 0, on: true, brightness: 100, rgb: [on ? bright : 0, 0, 0], white: 0, transition_duration: 0.5 });
    else      Shelly.call("Light.Set", { id: 0, on: on, brightness: 30, transition_duration: 0.5 });
    n++;
    if (n < times * 2) Timer.set(700, false, step);
  }
  step();
}

function handleBLU(c, type) {
  let s = ch[c];
  dbg("BLU Taste " + str(c + 1) + " Typ " + str(type));
  let t = nowMs();
  // Die Fernbedienung meldet einen Druck uneinheitlich: "gehalten" (128) schon nach ca. 300 ms,
  // beim Loslassen dann "kurz" (1) oder "lang" (4). Darum misst das Script selbst:
  //   128      : Uhr starten. Nach bluLongMs (Taste noch gedrueckt) schaltet tick() aus.
  //   1 oder 4 : Loslassen. Uhr stoppen; hat sie noch nicht ausgeschaltet => kurzer Druck.
  if (type === 0x80) {
    if (s.holdStart === 0 && t >= s.holdDoneUntil) { s.holdStart = t; startTimer(); }
    return;
  }
  if (type === 1 || type === 4) {
    let held = s.holdStart > 0 ? t - s.holdStart + CFG.bluHoldDetectMs : 0;
    s.holdStart = 0;
    if (t < s.holdDoneUntil) {       // Loslassen nach dem Ausschalten per langem Druck
      s.holdDoneUntil = 0;
      dbg("  losgelassen (war schon aus)");
      return;
    }
    if (held > 0) dbg("  losgelassen nach ca. " + str(held) + " ms => kurzer Druck");
    type = 1;
  }
  if (type === 1) {
    // Laufende Rampe umkehren, sonst: unten => heller, oben => dunkler
    let lvl = valueAt(s, nowMs());
    let rampUp = s.active && s.k[s.k.length - 1][1] > s.k[0][1];
    let up = s.active ? !rampUp : (lvl <= CFG.bluLow + 0.5);
    let target = up ? CFG.bluHigh : CFG.bluLow;
    dbg("  Dim " + (up ? "heller" : "dunkler") + ": " + str(Math.round(lvl)) + " -> " + str(target) +
        (s.active ? " (Umkehr)" : ""));
    fadeWithBlip(c, target, CFG.bluFade, up ? CFG.bluLow : CFG.bluHigh);
  } else if (type === 2) {
    fadeTo(c, 255, 1.5);
  }
}

// Tastendruecke nur vormerken; tick() fuehrt sie mit frischem Stack aus.
// Direkt aus dem BLE Callback wird die Aufruftiefe zu gross ("Too much recursion").
let bluQueue = [];

function parseBTHome(raw) {
  let pid = raw.charCodeAt(2);
  if (pid === lastPid) return;
  lastPid = pid;
  let btnIndex = 0;
  for (let i = 1; i < raw.length - 1; i++) {
    if (raw.charCodeAt(i) === 0x3A) {
      let val = raw.charCodeAt(i + 1);
      if (btnIndex < NCH && val !== 0) {
        bluQueue.push([btnIndex, val]);
        startTimer();
      }
      btnIndex++;
      i++;
    }
  }
}

function isFourButtonPacket(raw) {
  let count = 0;
  for (let i = 0; i < raw.length; i++) {
    if (raw.charCodeAt(i) === 0x3A) count++;
  }
  return count === 4;
}

if (CFG.useBLU) {
  Shelly.call("KVS.Get", { key: KVS_KEY }, function (res) {
    if (res && res.value) savedMac = res.value;
    else blink(1, 30);               // Lernmodus: Kanal 1 blinkt einmal
  });

  BLE.Scanner.Start({ duration_ms: BLE.Scanner.INFINITE_SCAN, active: false }, function (ev, res) {
    if (!res || !res.service_data || !res.service_data.fcd2) return;
    if (!savedMac) {                 // Ersten BLU RC Button 4 einlernen
      if (isFourButtonPacket(res.service_data.fcd2)) {
        savedMac = res.addr;
        Shelly.call("KVS.Set", { key: KVS_KEY, value: savedMac });
        blink(2, 80);                // Bestaetigung: Kanal 1 blinkt zweimal
      }
      return;
    }
    if (res.addr === savedMac) parseBTHome(res.service_data.fcd2);
  });
}

print("Shelly_MLL_Dimmer " + VERSION + " gestartet. Profil: " + (RGBW ? "rgbw" : "light") +
      "  Endpoint: /script/" + str(Shelly.getCurrentScriptId()) + "/" + CFG.endpoint);
