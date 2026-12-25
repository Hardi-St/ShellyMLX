// Shelly_MLL_Sonnenaufgang.js
// ~~~~~~~~~~~~~~~~~~~~~~~~~~~
// Script fuer Shelly RGBW Gen2 (z.B. Shelly Plus RGBW PM).
// Wie Shelly_MLL_Dimmer.js (Steuerung von der MobaLedLib per ShellyMLX), zusaetzlich:
// Sonnenauf- und -untergang mit 3 Kanaelen per Taster (BLU RC Button 4, Eingang des Shelly oder MLL).
// Die Kanaele starten nacheinander (Verzoegerung und Dimmzeit pro Kanal einstellbar, siehe CFG.seq).
// Beispiel: 3 Gruppen warmweisser LEDs an der Decke an B, R und G:
//   Hoch:   Blau sofort, Rot nach 20 s, Gruen nach 40 s, jeder Kanal dimmt 60 s (bis zur Helligkeit der Taste)
//   Runter: ebenfalls Blau zuerst, dann Rot, dann Gruen
//
// Tasten 1..3:    Licht aus: Sonnenaufgang bis 128, 160 bzw. 255 (CFG.seq.buttons). Licht an: Sonnenuntergang.
//                 Waehrend der Ablauf laeuft (egal welche Taste): Umkehr.
//                 Kanaele, die noch auf ihren Start warten, bleiben bis dahin stehen.
// Taster (lang):  Alle Kanaele des Ablaufs aus (beim Loslassen, wenn mindestens bluLongMs gedrueckt)
// Taste 4:        Stufenschalter fuer dieselben Kanaele (CFG.steps): jeder Druck eine Stufe heller,
//                 nach der hellsten wieder aus. Ueberblendzeit wie im Shelly eingestellt. Lang: aus.
// MLL / Browser:  /script/<id>/mll?seq=1  hoch (&b=0..255, sonst high),  seq=0  runter,  seq=t  umschalten,  seq=x  aus
//
// Shelly Einstellungen: Profil RGBW, Standard-Ueberblendzeit (Transition) 0,
//                       "High frequency mode" einschalten (sonst pfeift das Modul).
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
//           (bis hier gemeinsam mit Shelly_MLL_Dimmer.js 0.0.9)
// 23.12.26: 0.1.0: Abgeleitet: Shelly_MLL_Sonnenaufgang.js mit Ablauf ueber 3 Kanaele (CFG.seq), bluLongMs 1000
// 23.12.26: 0.1.1: Sonnenaufgang bis 255 in 60 s, Taste 4 = Stufenschalter (CFG.steps)
// 24.12.26: 0.1.2: Laengeres Bluetooth Empfangsfenster (bleWindow/bleInterval), Takt 500 ms (tickMs)
// 24.12.26: 0.1.3: Fehler: Lief der Scanner schon, kamen keine Tasten an => immer Subscribe()
// 24.12.26: 0.1.4: Naechster Abschnitt genau zur richtigen Zeit (eigener Timer),
//                  Stufenschalter mit der Ueberblendzeit des Shelly, Quittung (blip) aus
// 24.12.26: 0.1.5: Stufenschalter als eigene Routine: ein Befehl, der Shelly blendet selbst (Transition duration)
// 24.12.26: 0.1.6: Ausschalten (lang gedrueckt) ebenfalls mit einem Befehl, der Shelly blendet selbst
// 24.12.26: 0.1.7: Tasten 1..3 = Sonnenaufgang bis 128/160/255, langer Druck erst beim Loslassen
// 24.12.26: 0.1.8: Status LED an Kanal 3 (W): pulsiert beim Dimmen (CFG.statusCh)
// 24.12.26: 0.1.9: Status LED am Ende aus, Helligkeit statusBright
// 24.12.26: 0.2.0: Revision History sortiert, statusBright 32, statusPeriodMs 4000
// 25.12.26: 0.2.1: Tasten 1..3: Licht an => Sonnenuntergang (statt zur Helligkeit der Taste), Umkehr mit jeder Taste

let VERSION = "0.2.1  25.12.26";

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
  bluLongMs: 1000,     // Lang = beim Loslassen mindestens so lange gedrueckt [ms]. Erst wenn die Taste so lange gedrueckt bleibt [ms], wird ausgeschaltet.
                       // Die Fernbedienung meldet "gehalten" (128) schon nach ca. 300 ms; wird die Taste
                       // vorher losgelassen (Meldung 4), zaehlt das als normaler kurzer Druck.
  bluHoldDetectMs: 300,// Nach dieser Zeit meldet die Fernbedienung "gehalten" (fuer die Zeitrechnung)
  blip:      false,    // Quittung bei Richtungsumkehr (Fernbedienung und MLL): Das Licht springt sofort
  blipPercent: 60,     // um so viele Prozent in die neue Richtung, die neue Rampe laeuft von dort weiter
                       // Sofort geht nur, wenn im Shelly die Standard-Ueberblendzeit (Transition) auf 0 steht,
                       // sonst springt es mit dieser Zeit.
  statusCh:  3,        // Status LED an diesem Kanal (nur RGBW Profil, 3 = W), -1 = keine.
                       // Blinkt (pulsiert) waehrend gedimmt wird, aus wenn fertig.
  statusBright: 32,    // Helligkeit der Status LED (0..255)
                       // Befehle fuer diesen Kanal (MLL) werden dann ignoriert.
  statusPeriodMs: 4000, // Waehrend einer Rampe: so oft wird gesendet und die Status LED umgeschaltet [ms] (>= 500)
  tickMs:    500,      // Takt des Scripts waehrend einer Rampe [ms] (laenger = weniger Last)
  bleInterval: 100,    // Bluetooth Empfang: alle bleInterval ms ...
  bleWindow:   90,     // ... so viele ms zuhoeren (Standard des Shelly: 30 von 320 ms)
  debug:     true,     // Ausgaben in der Script Konsole des Shelly ("Only script logs" anhaken)

  // ---- Sonnenauf-/untergang: mehrere Kanaele nacheinander per Taster ----
  seq: {
    buttons: [[1, 128], [2, 160], [3, 255]],  // Tasten der BLU Fernbedienung fuer den Ablauf: [Taste, Helligkeit oben]
                       // Tasten, die hier und bei steps fehlen, steuern weiterhin ihren Kanal einzeln.
    input:    -1,      // Eingang des Shelly (0..3) als Taster, -1 = keiner.
                       // Der Eingang muss im Shelly auf "Taster" und "entkoppelt" (detached) stehen.
    // Pro Kanal: ch = Kanal (RGBW: 0 = R, 1 = G, 2 = B, 3 = W), low = Helligkeit unten (0..255),
    //            high = Helligkeit oben fuer Eingang und MLL (die Tasten haben ihre eigene, siehe buttons)
    //            upDelay/downDelay = Start nach so vielen Sekunden, upTime/downTime = Dimmzeit [s]
    //            (die Dimmzeit gilt fuer die ganze Strecke low <-> high)
    channels: [
      { ch: 2, high: 255, low: 1, upDelay:  0, upTime: 60, downDelay:  0, downTime: 60 },   // Blau
      { ch: 0, high: 255, low: 1, upDelay: 20, upTime: 60, downDelay: 20, downTime: 60 },   // Rot
      { ch: 1, high: 255, low: 1, upDelay: 40, upTime: 60, downDelay: 40, downTime: 60 }    // Gruen
    ]
  },

  // ---- Stufenschalter: alle Kanaele des Ablaufs (seq.channels) gemeinsam in Stufen ----
  steps: {
    bluButton: 4,      // Taste der BLU Fernbedienung (1..4), 0 = keine
    levels: [0, 8, 30, 80, 160, 255],  // Aus + 5 Stufen (0..255). Jeder kurze Druck: naechste Stufe, nach der
                       // hoechsten wieder die erste. Lang gedrueckt: aus.
    time:   null       // Ueberblendzeit [s] (mindestens 0,5 s). null = Einstellung "Transition duration" des Shelly.
                       // Der Shelly blendet selbst, das Script schickt nur einen Befehl pro Stufe.
  }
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
            holdStart: 0, doneAt: 0, jumpAt: 0 });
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

let statusVal = 0;                   // Aktueller Wert der Status LED
function statusUsed() { return RGBW && CFG.statusCh >= 0 && CFG.statusCh < NCH; }

function rgbwSend(v, trMs) {
  let tr = Math.round(trMs / 100) / 10;
  let q = [];
  for (let i = 0; i < NCH; i++) {
    let x = Math.round((statusUsed() && i === CFG.statusCh) ? statusVal : v[i]);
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
  if (statusUsed()) {                // Status LED: regelmaessig senden und dabei umschalten
    let ramp = false;
    for (let i = 0; i < NCH; i++) if (i !== CFG.statusCh && ch[i].active) ramp = true;
    if (ramp) {
      let p = CFG.statusPeriodMs < 500 ? 500 : CFG.statusPeriodMs;
      if (tn - t > p) tn = t + p;
      statusVal = statusVal > 0 ? 0 : CFG.statusBright;
    }
  }
  let v = [];
  for (let i = 0; i < NCH; i++) v.push(valueAt(ch[i], tn));
  // Fertig ist ein Kanal erst, wenn seine Zeit abgelaufen ist (tick), nicht schon beim Senden des
  // letzten Abschnitts. Sonst bekaeme er bei einem neuen Befehl fuer einen anderen Kanal zu frueh
  // seinen Endwert.
  rgbwSegEnd = tn;
  rgbwSend(v, tn - t);
  // Naechsten Abschnitt genau am Ende dieses Abschnitts senden (nicht erst beim naechsten Takt,
  // sonst bleibt das Licht bis zu tickMs stehen = Ruckeln)
  if (segTimer !== null) Timer.clear(segTimer);
  segTimer = Timer.set(Math.max(tn - t, 20), false, function () { segTimer = null; tick(); });
}
let segTimer = null;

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
  for (let i = 0; i < NCH; i++) if (ch[i].active || ch[i].doneAt > 0) return true;
  if (bluQueue.length > 0 || seqPend.length > 0) return true;
  return false;
}

function tick() {
  let t = nowMs();
  if (bluQueue.length > 0) {         // Tastendruecke der Fernbedienung (vom BLE Callback vorgemerkt)
    let e = bluQueue.splice(0, 1)[0];
    if (e[0] === "in") handleInput(e[1]);
    else handleBLU(e[0], e[1]);
    return;                          // Rest im naechsten Takt (haelt den Stack klein)
  }
  for (let i = 0; i < seqPend.length; i++) {   // Verzoegerte Starts des Ablaufs
    let p = seqPend[i];
    if (t >= p.at) {
      seqPend.splice(i, 1);
      seqStartCh(p.e, p.up);
      return;                        // Ein Kanal pro Takt
    }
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
      else statusIdle();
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
  if (tickTimer === null) tickTimer = Timer.set(CFG.tickMs, true, tick);
}

// Kanal c in sec Sekunden auf target (0..255) dimmen. noSend: nur vormerken (mehrere Kanaele)
// jump: optional, zuerst in 0,5 s auf diesen Wert springen (Quittung), dann die Rampe
function fadeTo(c, target, sec, noSend, jump, shortKnots) {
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
  let minSeg = shortKnots ? 500 : 1000;   // Kuerzester Abschnitt [ms] (Shelly: Ueberblendung >= 0,5 s)
  if ((sec >= CFG.knotMinSec || shortKnots) && v0 !== target) {
    let up = target > v0;
    let p0 = percep(v0), p1 = percep(target);
    for (let j = 0; j < CFG.knots.length; j++) {
      let kv = CFG.knots[up ? j : CFG.knots.length - 1 - j];
      if ((up && kv > v0 && kv < target) || (!up && kv < v0 && kv > target)) {
        let tk = t + (percep(kv) - p0) / (p1 - p0) * dur;
        if (tk - k[k.length - 1][0] >= minSeg && t + dur - tk >= minSeg) {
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

// Status LED: Nichts zu tun => aus
function statusIdle() {
  if (!statusUsed() || statusVal === 0) return;
  statusVal = 0;
  let v = [];
  for (let i = 0; i < NCH; i++) v.push(valueAt(ch[i], nowMs()));
  rgbwSend(v, 0);                    // Ohne Zeitangabe: Shelly blendet mit seiner Einstellung
}
if (statusUsed() && ch[CFG.statusCh].v > 0) { statusVal = -1; statusIdle(); }   // Beim Start aus

// ===================== Sonnenauf-/untergang (mehrere Kanaele nacheinander) =====================
let seqPend = [];                    // Wartende Starts: { e: Eintrag aus CFG.seq.channels, up, at }
let seqUp = false;                   // Richtung des letzten Ablaufs (true = zur Helligkeit seqHigh)
let seqHigh = -1;                    // Helligkeit oben des letzten Ablaufs (-1 = high der Kanaele)

function seqRunning() {
  if (seqPend.length > 0) return true;
  let l = CFG.seq.channels;
  for (let i = 0; i < l.length; i++) if (ch[l[i].ch].active) return true;
  return false;
}

function seqHi(e) { return seqHigh >= 0 ? seqHigh : e.high; }

// Ein Kanal: up = zur Helligkeit oben (hoch oder auch herunter, z.B. von 255 auf 128), sonst auf low
function seqStartCh(e, up, noSend) {
  let s = ch[e.ch];
  let hi = seqHi(e);
  let target = up ? hi : e.low;
  let lvl = valueAt(s, nowMs());
  // Schon da, oder beim Sonnenuntergang schon dunkler (z.B. aus): nicht anheben
  if (Math.abs(lvl - target) < 0.5 || (!up && lvl < target)) {
    if (s.active) fadeTo(e.ch, lvl, 0, noSend);    // laufende Rampe anhalten
    return;
  }
  let dirUp = target > lvl;
  let sec = scaledTime(lvl, up ? e.low : hi, target, dirUp ? e.upTime : e.downTime);
  dbg("Ablauf " + (up ? "hoch" : "runter") + ": Kanal " + str(e.ch));
  fadeTo(e.ch, target, sec, noSend);
}

function seqStart(up, high) {
  if (high !== undefined) seqHigh = high;
  seqUp = up;
  seqPend = [];
  let t = nowMs();
  let l = CFG.seq.channels;
  dbg("Ablauf " + (up ? "hoch (Sonnenaufgang) bis " + str(seqHigh >= 0 ? seqHigh : l[0].high) : "runter (Sonnenuntergang)"));
  for (let i = 0; i < l.length; i++) {
    let e = l[i];
    let d = (up ? e.upDelay : e.downDelay) * 1000;
    let s = ch[e.ch];
    if (d <= 0) { seqStartCh(e, up, true); continue; }
    if (s.active) fadeTo(e.ch, valueAt(s, t), 0, true);   // Laufende Rampe anhalten bis zum eigenen Start
    seqPend.push({ e: e, up: up, at: t + d });
  }
  if (RGBW) rgbwPlan(t);
  else for (let i = 0; i < l.length; i++) if (ch[l[i].ch].active && ch[l[i].ch].segEnd === 0) lightPlan(l[i].ch, t);
  startTimer();
}

// Kurzer Druck. high: Helligkeit oben der Taste (undefined = high der Kanaele)
function seqToggle(high) {
  let h = (high === undefined) ? -1 : high;
  let up;
  if (seqRunning()) up = !seqUp;     // Waehrend des Ablaufs (egal welche Taste): Richtung umkehren
  else {                             // Sonst: Licht an => runter (Sonnenuntergang), aus => hoch bis h
    up = true;
    let l = CFG.seq.channels;
    for (let i = 0; i < l.length; i++) if (valueAt(ch[l[i].ch], nowMs()) > l[i].low + 0.5) up = false;
  }
  seqStart(up, up ? h : undefined);
}

function seqOff() {
  dbg("Ablauf: aus (Shelly blendet in " + str(stepTime()) + " s)");
  setDirect(0);
}

// Ueberblendzeit des Stufenschalters: CFG.steps.time oder die Einstellung des Shelly
function stepTime() {
  let sec = CFG.steps.time;
  if (sec === null || sec === undefined) {
    let cf = Shelly.getComponentConfig(RGBW ? "rgbw:0" : "light:0");
    sec = (cf && typeof cf.transition_duration === "number") ? cf.transition_duration : 1;
  }
  return sec < 0.5 ? 0.5 : sec;
}

// Stufenschalter: Die naechste Stufe ueber dem hellsten Kanal, nach der hoechsten wieder die erste
function stepNext() {
  // Eigene, einfache Routine: Ein Befehl ohne Zeitangabe, das Ueberblenden macht der Shelly selbst
  // mit seiner Einstellung "Transition duration" (keine Rampe, keine Knickpunkte vom Script).
  let l = CFG.seq.channels;
  let lv = CFG.steps.levels;
  let t = nowMs();
  let cur = 0;
  for (let i = 0; i < l.length; i++) {    // Ziel zaehlt (schnelles Weiterdruecken)
    let s = ch[l[i].ch];
    let v = s.active ? s.k[s.k.length - 1][1] : s.v;
    if (v > cur) cur = v;
  }
  let next = lv[0];
  for (let j = 0; j < lv.length; j++) if (lv[j] > cur + 0.5) { next = lv[j]; break; }
  dbg("Stufe: " + str(Math.round(cur)) + " -> " + str(next) + " (Shelly blendet in " + str(stepTime()) + " s)");
  setDirect(next);
}

// Alle Kanaele des Ablaufs mit einem Befehl auf next setzen, der Shelly blendet selbst
// (Stufenschalter und Ausschalten per langem Druck)
function setDirect(next) {
  let l = CFG.seq.channels;
  let t = nowMs();
  let dur = stepTime() * 1000;
  seqPend = [];
  let v = [];
  for (let i = 0; i < NCH; i++) v.push(valueAt(ch[i], t));
  for (let i = 0; i < l.length; i++) {    // Nur fuer die Anzeige (Statusabfrage) als einfache Gerade merken
    let s = ch[l[i].ch];
    s.k = [[t, v[l[i].ch]], [t + dur, next]];
    s.ki = 2; s.active = true; s.doneAt = 0; s.jumpAt = 0; s.segEnd = t + dur;
    v[l[i].ch] = next;
  }
  if (RGBW) {
    if (statusUsed()) statusVal = CFG.statusBright;  // Status LED an, bis der Shelly fertig ist (blinken geht hier nicht)
    rgbwSend(v, 0);                   // Ohne Zeitangabe: Der Shelly blendet mit seiner Einstellung
    rgbwSegEnd = t + dur;                 // tick() schliesst die Kanaele danach ab
    if (segTimer !== null) Timer.clear(segTimer);
    segTimer = Timer.set(dur + 20, false, function () { segTimer = null; tick(); });
  } else {
    let pct = Math.round(next * 100 / 255);
    if (next > 0 && pct < 1) pct = 1;
    for (let i = 0; i < l.length; i++)
      Shelly.call("Light.Set", pct === 0 ? { id: l[i].ch, on: false } : { id: l[i].ch, on: true, brightness: pct });
  }
  startTimer();
}

// Eingang des Shelly als Taster (Ereignisse vom Shelly, ebenfalls ueber die Warteschlange)
function handleInput(ev) {
  dbg("Eingang " + str(CFG.seq.input) + ": " + ev);
  if (ev === "single_push") seqToggle();
  else if (ev === "long_push") seqOff();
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

  if (q.seq !== undefined) {         // Sonnenauf-/untergang von der MLL oder dem Browser
    dbg("MLL: seq=" + q.seq);
    let hb = toNum(q.b);
    if (q.seq === "1") seqStart(true, (hb !== null && hb >= 0 && hb <= 255) ? hb : -1);
    else if (q.seq === "0") seqStart(false);
    else if (q.seq === "t") seqToggle();
    else if (q.seq === "x") seqOff();
    else return reply(res, 400, "seq=1 (hoch), 0 (runter), t (umschalten), x (aus)");
    return reply(res, 200, "OK");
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
  let seqHighOfBtn = -1;             // Taste fuer den Sonnenaufgang? => deren Helligkeit
  for (let i = 0; i < CFG.seq.buttons.length; i++) if (CFG.seq.buttons[i][0] === c + 1) seqHighOfBtn = CFG.seq.buttons[i][1];
  let isGroup = seqHighOfBtn >= 0 || c === CFG.steps.bluButton - 1;
  let t = nowMs();
  // Die Fernbedienung meldet einen Druck uneinheitlich: "gehalten" (128) schon nach ca. 300 ms,
  // beim Loslassen dann "kurz" (1) oder "lang" (4). Darum misst das Script selbst:
  //   128      : Uhr starten
  //   1 oder 4 : Loslassen. Mindestens bluLongMs seit dem Druecken => lang (aus), sonst kurz.
  // Entschieden wird erst beim Loslassen: Geht die Meldung "losgelassen" verloren, passiert nichts
  // (frueher: Aus nach bluLongMs ohne "losgelassen" => beim schnellen Druecken manchmal ungewollt aus).
  if (type === 0x80) { s.holdStart = t; return; }   // "gehalten": Uhr starten
  if (type === 1 || type === 4) {    // Loslassen
    let held = s.holdStart > 0 ? t - s.holdStart + CFG.bluHoldDetectMs : 0;
    s.holdStart = 0;
    if (held >= CFG.bluLongMs && held < 6000) {   // Laenger: altes "gehalten" ohne "losgelassen" => ignorieren
      dbg("  lang gedrueckt (ca. " + str(held) + " ms) => aus");
      if (isGroup) seqOff();
      else fadeTo(c, 0, 0.8);
      return;
    }
    if (held > 0) dbg("  losgelassen nach ca. " + str(held) + " ms => kurzer Druck");
    type = 1;
  }
  if (seqHighOfBtn >= 0) {           // Taste fuer den Sonnenauf-/untergang
    if (type === 1) seqToggle(seqHighOfBtn);
    return;
  }
  if (c === CFG.steps.bluButton - 1) { // Taste fuer den Stufenschalter
    if (type === 1) stepNext();
    return;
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

let scanOk = true;
if (CFG.useBLU) {
  Shelly.call("KVS.Get", { key: KVS_KEY }, function (res) {
    if (res && res.value) savedMac = res.value;
    else blink(1, 30);               // Lernmodus: Kanal 1 blinkt einmal
  });

  function onScan(ev, res) {
    if (ev !== BLE.Scanner.SCAN_RESULT || !res || !res.service_data || !res.service_data.fcd2) return;
    if (!savedMac) {                 // Ersten BLU RC Button 4 einlernen
      if (isFourButtonPacket(res.service_data.fcd2)) {
        savedMac = res.addr;
        Shelly.call("KVS.Set", { key: KVS_KEY, value: savedMac });
        blink(2, 80);                // Bestaetigung: Kanal 1 blinkt zweimal
      }
      return;
    }
    if (res.addr === savedMac) parseBTHome(res.service_data.fcd2);
  }
  // Immer anmelden. Den Scanner nur starten, wenn er noch nicht laeuft (z.B. schon von der Firmware
  // oder einem anderen Script gestartet; dann gelten dessen Zeiten).
  BLE.Scanner.Subscribe(onScan);
  if (BLE.Scanner.isRunning()) scanOk = false;
  else {
    scanOk = !!BLE.Scanner.Start({ duration_ms: BLE.Scanner.INFINITE_SCAN, active: false,
                                   interval_ms: CFG.bleInterval, window_ms: CFG.bleWindow });
    if (!scanOk) BLE.Scanner.Start({ duration_ms: BLE.Scanner.INFINITE_SCAN, active: false });  // Notfalls Standard
  }
}

if (CFG.seq.input >= 0) {
  Shelly.addEventHandler(function (ev) {
    if (ev && ev.component === "input:" + str(CFG.seq.input) && ev.info &&
        (ev.info.event === "single_push" || ev.info.event === "long_push")) {
      bluQueue.push(["in", ev.info.event]);
      startTimer();
    }
  });
}

if (CFG.useBLU) {
  // Laeuft der Scanner schon (z.B. von der Firmware gestartet), dann gelten dessen Zeiten
  if (!scanOk) print("Hinweis: Bluetooth Scanner lief schon (Firmware oder anderes Script), Empfangsfenster unveraendert");
  else dbg("Bluetooth Empfang: " + str(CFG.bleWindow) + " von " + str(CFG.bleInterval) + " ms");
}

print("Shelly_MLL_Sonnenaufgang " + VERSION + " gestartet. Profil: " + (RGBW ? "rgbw" : "light") +
      "  Endpoint: /script/" + str(Shelly.getCurrentScriptId()) + "/" + CFG.endpoint);
