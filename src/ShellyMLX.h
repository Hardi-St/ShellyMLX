/*
 ShellyMLX: MobaLedLib Extension zur Steuerung eines Shelly RGBW (Gen2, z.B. Shelly Plus RGBW PM)
 ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

 Copyright (C) 2026  Hardi Stengelin: MobaLedLib@gmx.de

 This library is free software; you can redistribute it and/or
 modify it under the terms of the GNU Lesser General Public
 License as published by the Free Software Foundation; either
 version 2.1 of the License, or (at your option) any later version.

 Funktionsweise
 --------------
 Die MLL schickt dem Shelly nur das Ziel, z.B. "Kanal x in t Sekunden auf y % dimmen".
 Die eigentliche Rampe (gammakorrigiert, ohne sichtbare Stufen) rechnet das Script
 "extras/Shelly_MLL_Dimmer.js" auf dem Shelly. Dadurch
  - braucht die MLL nur ein HTTP Telegramm pro Schaltvorgang
  - laeuft das Dimmen auch dann sauber weiter wenn das WLAN kurz hakt
  - kann der BLU RC Button 4 Funktaster parallel weiter verwendet werden

 Telegramme:  http://<Shelly>/script/<SHELLY_SCRIPT_ID>/mll?ch=<Kanal>&f=<von>&b=<bis 0..255>&t=<Zeit s>
              http://<Shelly>/script/<SHELLY_SCRIPT_ID>/mll?v=<W0>,<W1>,..&tm=<Zeit0 ms>,<Zeit1 ms>,..

 Die HTTP Kommunikation laeuft in loop2() (zweiter Kern des ESP32). Die LED Ausgabe der
 MLL wird dadurch nicht blockiert.

 Befehle in der Excel Tabelle (Prog_Generator):

   ShellyFade(InCh, Shelly_Name, Shelly_Ch, Bright_From, Bright, FadeTime)
     Sendet nur wenn der Eingang eingeschaltet wird. FadeTime gilt fuer die Strecke Bright_From -> Bright.
     Startet die Rampe bei einem anderen Wert (z.B. mitten in einer anderen Rampe), passt der Shelly
     die Zeit an, das Tempo bleibt gleich. Mehrere Zeilen pro Kanal:
       Tag        "Deckenlicht", 0,   1, 153, 30  => hochdimmen (0..255 wie bei der MLL)
       Nacht      "Deckenlicht", 0, 153,   1, 30  => auf Minimum herunterdimmen
       Aus_Taster "Deckenlicht", 0,   0,   0,  0  => aus

   ShellyLED(LED, Shelly_Name, Channels, TimeFactor)
     Steuerung ueber das leds[] Array (Farbtest, Pattern_Configurator). Pro Shelly Kanal zwei Werte
     hintereinander: Helligkeit 0..255 und Dimmzeit 0..255 x TimeFactor [ms] (0 = sofort).
     Die Werte beginnen beim Rot der LED und belegen 2 x Channels Kanaele der MLL.
     Der Prog_Generator reserviert 3 LEDs (reicht fuer 4 Kanaele) und bestimmt die LED Nummer
     (auch mit "LED Kanal" = LED Strang im Dialog).
     Es koennen reale LEDs sein (dann sieht man die Werte an der WS2812) oder "virtuelle" am Ende der Kette.

 Shelly_IP:
   - IP Adresse:  "10.30.56.65"
   - Name:        "Deckenlicht" oder "Deckenlicht.local"  (Ohne Punkt wird ".local" angehaengt,
                  die Adresse wird per mDNS gesucht)
   - Tipp: Einmal per #define in der Excel Tabelle festlegen und dann ueberall den Namen benutzen:
                  #define DECKENLICHT "Deckenlicht"     =>  ShellyFade(#InCh, DECKENLICHT, 0, 1, 153, 30)
                  Anfuehrungszeichen sind nicht noetig: ShellyFade(#InCh, Deckenlicht, 0, 1, 153, 30)

 WLAN
 ----
  - Wird die RealTimeClockMLX (mit WPS) benutzt, dann baut diese das WLAN auf.
    ShellyMLX wartet einfach bis die Verbindung steht.
  - Sonst in der Excel Tabelle:
      #define SHELLY_WIFI_SSID "MeinWLAN"
      #define SHELLY_WIFI_PWD  "Geheim"
  - Ohne beides wird nach SHELLY_WIFI_WAIT_MS ein WiFi.begin() mit den im ESP32
    gespeicherten Zugangsdaten versucht (falls der ESP schon mal verbunden war).
  - Neue MLL Oberflaeche (ab 3.6): Das WLAN wird dort eingerichtet (Zugangsdaten ueber USB)
    und vom Sketch gestartet. Ist das WLAN beim Start schon aktiv, dann laesst ShellyMLX es
    in Ruhe, auch wenn SHELLY_WIFI_SSID definiert ist. Als mDNS Name wird dann der Hostname
    des Sketches benutzt (stoert OTA nicht).

 Optionale #defines (Excel Tabelle):
   SHELLY_SCRIPT_ID        ID des Scripts auf dem Shelly (Default 1)
   SHELLY_MDNS_NAME        mDNS Name des ESP32 (Default: Hostname des Sketches, sonst "MobaLedLib")
   SHELLY_HTTP_TIMEOUT_MS  Default 1500
   SHELLY_RETRY_MS         Wiederholung bei Fehler, Default 3000
   SHELLY_DEBUG            Ausgaben auf der seriellen Schnittstelle
   SHELLY_OLED             Statusanzeige auf dem OLED der Platine (I2C, SDA 21, SCL 22):
                             #define SHELLY_OLED 2   0.96" SH1106 (ESP32 Mainboard, Standard)
                             #define SHELLY_OLED 1   SSD1306 (Software I2C)
                           Wie OLED_TYP der MLL Zentrale. Nur eine der beiden Anzeigen benutzen.
   SHELLY_OLED_POLL_MS     OLED: Abstand der Statusabfragen, Default 1000
   SHELLY_POLL_FAILS       OLED: "Fehler" erst nach so vielen Abfragen in Folge ohne Antwort, Default 3

 Revision History:
 ~~~~~~~~~~~~~~~~~
 06.12.26:  Versions 0.0.1  Erste Version: Dimmen eines Kanals (Hardi & Claude)
            - ShellyFade: Schaltet nur bei steigender Flanke => mehrere Szenen pro Kanal
            - MLL Makros sec, ms, ... kollidieren nicht mehr mit den ESP32 Headern
 07.12.26:  Versions 0.0.2  - ShellyDimmer entfernt
                            - ShellyLED: Shelly wie LEDs aus dem leds[] Array ansteuern
                            - Shelly Name statt IP (mDNS, ".local")
                            - Helligkeit 0..255 wie bei der MLL (vorher %)
 08.12.26:  Versions 0.0.3  - ShellyFade: Bright_From => Dimmzeit gilt fuer die ganze Strecke
 10.12.26:  Versions 0.0.4  - ShellyLED: Pro Kanal Helligkeit + Dimmzeit, Anzahl Kanaele, Zeitfaktor
            Versions 0.0.5  - ShellyLED: reserviert 3 LEDs (vorher keine => falsche LED Nummer)
            Versions 0.0.6  - Versionsnummer in der Debug Ausgabe, Name erst nach 3 Fehlern neu suchen
            Versions 0.0.7  - Standard Name DECKENLICHT (#define, im Dialog ohne Anfuehrungszeichen)
            Versions 0.0.8  - Shelly Name ohne Anfuehrungszeichen moeglich (Praeprozessor), Vorgabe Deckenlicht
            Versions 0.0.9  - #define Deckenlicht, Deckenlicht1..4 vordefiniert
            Versions 0.1.0  - Optionale Statusanzeige auf OLED (#define SHELLY_OLED)
            Versions 0.1.1  - OLED: Balken zeigt den aktuellen Wert waehrend der Rampe, Seitennummer
            Versions 0.1.2  - Abgelehnte Befehle (HTTP 4xx) werden nicht endlos wiederholt
            Versions 0.1.3  - OLED: Balken ueber den Bereich des letzten Befehls (0 .. von/bis)
            Versions 0.1.4  - OLED: Status jede Sekunde vom Shelly abfragen (zeigt auch Fernbedienung, Browser)
            Versions 0.1.6  - WLAN nicht anfassen, wenn es schon aktiv ist (neue MLL Oberflaeche, OTA),
                              mDNS mit dem Hostnamen des Sketches, nach Neustart Balken ueber 0..255
            Versions 0.1.5  - OLED: Richtungspfeil im Balken, Bereich bleibt nach dem Ende erhalten,
                              Fehler erst nach SHELLY_POLL_FAILS Abfragen in Folge, Abfragefehler im Debug
                              Braucht Shelly_MLL_Dimmer.js ab 0.0.9
*/

#ifndef __SHELLY_MLX__
#define __SHELLY_MLX__

#if !defined(ESP32)
  #error "ShellyMLX braucht WLAN und laeuft daher nur auf dem ESP32"
#endif

#include <MLLExtension.h>
#include <math.h>

// Die MLL Zeitkonstanten (sec, ms, Min, ...) sind Makros. Sie kollidieren mit Parameternamen
// in den ESP32 Headern (z.B. sntp_set_system_time(uint32_t sec, ...)).
// Darum werden sie fuer die Includes voruebergehend entfernt und danach wieder hergestellt.
#pragma push_macro("Min")
#pragma push_macro("Sec")
#pragma push_macro("Sek")
#pragma push_macro("sek")
#pragma push_macro("sec")
#pragma push_macro("Ms")
#pragma push_macro("ms")
#undef Min
#undef Sec
#undef Sek
#undef sek
#undef sec
#undef Ms
#undef ms

#include <WiFi.h>
#include <HTTPClient.h>
#include <ESPmDNS.h>
#ifdef SHELLY_OLED
  #include <U8g2lib.h>
  #include <Wire.h>
#endif

#pragma pop_macro("ms")
#pragma pop_macro("Ms")
#pragma pop_macro("sec")
#pragma pop_macro("sek")
#pragma pop_macro("Sek")
#pragma pop_macro("Sec")
#pragma pop_macro("Min")

#define SHELLY_MLX_VERSION "0.1.6  11.12.26"

// Vordefinierte Shelly Namen (im Excel Dialog ohne Anfuehrungszeichen, Vorgabe Deckenlicht).
// Andere Namen: in der Excel Tabelle z.B. #define Kantenlicht "Kantenlicht"
#ifndef Deckenlicht
  #define Deckenlicht  "Deckenlicht"
#endif
#ifndef Deckenlicht1
  #define Deckenlicht1 "Deckenlicht1"
#endif
#ifndef Deckenlicht2
  #define Deckenlicht2 "Deckenlicht2"
#endif
#ifndef Deckenlicht3
  #define Deckenlicht3 "Deckenlicht3"
#endif
#ifndef Deckenlicht4
  #define Deckenlicht4 "Deckenlicht4"
#endif

// Shelly Name ohne Anfuehrungszeichen
// ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
// Der JSON Parser des Prog_Generators kann kein " in einen Standardwert uebernehmen. Darum macht
// der Praeprozessor aus dem Namen selbst einen Text (#name). Alle Schreibweisen gehen:
//   Deckenlicht            => "Deckenlicht"
//   "Deckenlicht"          => die zusaetzlichen Anfuehrungszeichen werden beim Start entfernt
//   DECKENLICHT            => per #define in der Excel Tabelle, z.B. #define DECKENLICHT "Deckenlicht2"
#define SHELLY_STR_(x)  #x
#define SHELLY_XSTR(x)  SHELLY_STR_(x)     // erst Makros aufloesen, dann zu Text

#ifndef SHELLY_SCRIPT_ID
  #define SHELLY_SCRIPT_ID        1
#endif
#ifndef SHELLY_MDNS_NAME
  #define SHELLY_MDNS_DEFAULT                    // Eigener Name nur, wenn niemand sonst einen Hostnamen gesetzt hat
  #define SHELLY_MDNS_NAME        "MobaLedLib"
#endif
#ifndef SHELLY_HTTP_TIMEOUT_MS
  #define SHELLY_HTTP_TIMEOUT_MS  1500
#endif
#ifndef SHELLY_OLED_POLL_MS
  #define SHELLY_OLED_POLL_MS     1000   // OLED: So oft wird der Status vom Shelly abgefragt
#endif
#ifndef SHELLY_POLL_FAILS
  #define SHELLY_POLL_FAILS       3      // OLED: "Fehler" erst nach so vielen Abfragen in Folge ohne Antwort
#endif
#ifndef SHELLY_GAMMA
  #define SHELLY_GAMMA            3.0    // Wie "gamma" im Shelly Script (nur fuer die Anzeige)
#endif
#ifndef SHELLY_RETRY_MS
  #define SHELLY_RETRY_MS         3000
#endif
#ifndef SHELLY_WIFI_WAIT_MS
  #define SHELLY_WIFI_WAIT_MS     15000  // So lange wird gewartet ob eine andere Extension das WLAN startet
#endif
#ifndef SHELLY_WIFI_PWD
  #define SHELLY_WIFI_PWD         ""
#endif

#ifdef SHELLY_DEBUG
  #define SHELLY_DPRINTF(...) Serial.printf(__VA_ARGS__)
#else
  #define SHELLY_DPRINTF(...)
#endif


//=================================================
// Status fuer die Anzeige (gemeinsam fuer alle Instanzen, nur in loop2() benutzt)
//=================================================
#define SHELLY_MAX_DEV 4
struct ShellyStatus_T
{
  char     name[24];
  int8_t   ok;                        // -1 = noch nichts gesendet, 0 = Fehler, 1 = ok
  bool     used[4];
  uint8_t  val[4];                    // zuletzt gesendetes Ziel
  uint8_t  startVal[4];               // Wert beim Start der Rampe
  uint8_t  scale[4];                  // Endwert des Balkens: Bereich des letzten Befehls
  uint32_t startMs[4];
  uint32_t endMs[4];                  // geschaetztes Ende der Rampe
};

inline float ShellyPercep(float v)    // Helligkeit 0..255 -> wahrnehmungslinear 0..1 (wie im Script)
{
  return v <= 0 ? 0.0f : powf(v / 255.0f, 1.0f / SHELLY_GAMMA);
}

// Geschaetzter aktueller Wert eines Kanals (gleiche Kurve wie das Shelly Script, ohne Knickpunkte)
inline uint8_t ShellyStatusValue(ShellyStatus_T *s, uint8_t ch, uint32_t t)
{
  int32_t dur  = (int32_t)(s->endMs[ch] - s->startMs[ch]);
  int32_t done = (int32_t)(t - s->startMs[ch]);
  if (dur <= 0 || done >= dur) return s->val[ch];
  if (done <= 0) return s->startVal[ch];
  float p0 = ShellyPercep(s->startVal[ch]), p1 = ShellyPercep(s->val[ch]);
  float p  = p0 + (p1 - p0) * (float)done / (float)dur;
  return (uint8_t)(255.0f * powf(p, SHELLY_GAMMA) + 0.5f);
}

inline ShellyStatus_T *ShellyStatus(uint8_t i)
{
  static ShellyStatus_T st[SHELLY_MAX_DEV];
  return &st[i];
}

inline uint8_t &ShellyStatusCnt()
{
  static uint8_t cnt = 0;
  return cnt;
}

inline int8_t ShellyStatusFind(const char *name)  // Eintrag zum Shelly Namen suchen oder anlegen
{
  for (uint8_t i = 0; i < ShellyStatusCnt(); i++)
    if (strcmp(ShellyStatus(i)->name, name) == 0) return i;
  if (ShellyStatusCnt() >= SHELLY_MAX_DEV) return -1;
  ShellyStatus_T *s = ShellyStatus(ShellyStatusCnt());
  memset(s, 0, sizeof(*s));
  snprintf(s->name, sizeof(s->name), "%s", name);
  s->ok = -1;
  return ShellyStatusCnt()++;
}

inline void ShellyStatusSet(int8_t i, uint8_t ch, uint8_t val, uint32_t durMs, uint8_t from = 0)
{
  if (i < 0 || ch > 3) return;
  ShellyStatus_T *s = ShellyStatus(i);
  uint32_t t = millis();
  s->startVal[ch] = s->used[ch] ? ShellyStatusValue(s, ch, t) : 0;   // Start am aktuellen Wert
  s->startMs[ch]  = t;
  s->used[ch]     = true;
  s->val[ch]      = val;
  s->endMs[ch]    = t + durMs;
  uint8_t m = val;                    // Balken: 0 .. groesster Wert aus von, bis und Start
  if (from > m) m = from;
  if (s->startVal[ch] > m) m = s->startVal[ch];
  s->scale[ch]    = m ? m : 255;
}

// Status aus der Abfrage beim Shelly uebernehmen: "aktuell,Ziel,Restzeit ms,Start;..." pro Kanal
inline void ShellyStatusFromPoll(int8_t i, const char *txt)
{
  if (i < 0) return;
  ShellyStatus_T *s = ShellyStatus(i);
  uint32_t t = millis();
  const char *p = txt;
  for (uint8_t ch = 0; ch < 4 && p && *p; ch++)
    {
    unsigned cur, target, start; unsigned long rest;
    if (sscanf(p, "%u,%u,%lu,%u", &cur, &target, &rest, &start) == 4 && cur <= 255 && target <= 255 && start <= 255)
      {
      if (cur || target || s->used[ch])
        {
        s->used[ch]     = true;
        s->startVal[ch] = (uint8_t)cur;
        s->startMs[ch]  = t;
        s->val[ch]      = (uint8_t)target;
        s->endMs[ch]    = t + rest;
        uint8_t m = target > start ? target : start;
        if (cur > m) m = cur;
        bool running = rest > 0 && cur != target;
        if (running || (s->scale[ch] && cur > s->scale[ch]))      // Nach dem Ende den Bereich behalten,
          s->scale[ch] = m ? m : 255;                            // sonst springt der Balken auf 100%
        else if (s->scale[ch] == 0)                              // Nach dem Neustart kein Bereich bekannt:
          s->scale[ch] = 255;                                    // volle Skala (1 = leerer Balken)
        }
      }
    p = strchr(p, ';');
    if (p) p++;
    }
}

// Klartext fuer die HTTPClient Fehlercodes
inline const char *ShellyErrTxt(int code)
{
  switch (code)
    {
    case -1:  return "(keine Verbindung)";
    case -2:  return "(Senden fehlgeschlagen)";
    case -4:  return "(nicht verbunden)";
    case -5:  return "(Verbindung abgebrochen)";
    case -11: return "(Timeout beim Lesen)";
    case 404: return "(Script/Endpoint fehlt)";
    case 500: return "(Script Fehler)";
    default:  return "";
    }
}

// Wie im Shelly Script: Die Dimmzeit gilt fuer die Strecke from -> to, Start bei cur => anteilig
inline uint32_t ShellyScaledMs(uint8_t cur, uint8_t from, uint8_t to, uint32_t ms_)
{
  float d = ShellyPercep(to) - ShellyPercep(from);
  if (d == 0) return ms_;
  float f = fabsf((ShellyPercep(to) - ShellyPercep(cur)) / d);
  if (f > 1) f = 1;
  return (uint32_t)(ms_ * f);
}

#ifdef SHELLY_OLED
//=================================================
class ShellyDisplay
//=================================================
// Statusanzeige auf dem OLED: Startbild, WLAN, dann pro Shelly die Kanaele (mehrere Shellys im Wechsel)
{
  private:
    U8G2    *dsp = NULL;
    uint32_t nextDraw = 0;
    uint32_t wifiOkSince = 0;
    uint8_t  page = 0;
    uint32_t pageTime = 0;

    void Header(const char *txt)
    {
      dsp->setFont(u8g2_font_6x10_tf);
      dsp->drawStr(0, 0, txt);
      dsp->drawHLine(0, 11, 128);
    }

  public:
    void Loop()
    {
      uint32_t t = millis();
      if (dsp == NULL)
        {
        #if SHELLY_OLED+0 == 1
          dsp = new U8G2_SSD1306_128X64_NONAME_F_SW_I2C(U8G2_R0, SCL, SDA);
        #else
          dsp = new U8G2_SH1106_128X64_NONAME_F_HW_I2C(U8G2_R0, SCL, SDA);
        #endif
        dsp->begin();
        dsp->setFontPosTop();
        }
      if ((int32_t)(t - nextDraw) < 0) return;
      nextDraw = t + 250;               // 4 x pro Sekunde
      dsp->clearBuffer();
      dsp->setFontPosTop();
      char buf[32];
      bool wifi = (WiFi.status() == WL_CONNECTED);
      if (wifi && wifiOkSince == 0) wifiOkSince = t;
      if (!wifi) wifiOkSince = 0;

      if (t < 2000)                     // Startbild
        {
        dsp->setFont(u8g2_font_logisoso18_tf);
        dsp->drawStr(4, 8, "ShellyMLX");
        dsp->setFont(u8g2_font_6x10_tf);
        snprintf(buf, sizeof(buf), "Version %s", SHELLY_MLX_VERSION);
        dsp->drawStr(4, 40, buf);
        }
      else if (!wifi)                   // WLAN wird aufgebaut / Fehler
        {
        Header("ShellyMLX");
        dsp->setFont(u8g2_font_ncenB10_tr);
        if (t < 20000) dsp->drawStr(0, 20, "WLAN verbinden...");
        else           dsp->drawStr(0, 20, "kein WLAN !");
        #ifdef SHELLY_WIFI_SSID
          dsp->setFont(u8g2_font_6x10_tf);
          dsp->drawStr(0, 44, SHELLY_WIFI_SSID);
        #endif
        }
      else if (t - wifiOkSince < 2500 || ShellyStatusCnt() == 0)   // WLAN ok, IP anzeigen
        {
        Header("ShellyMLX");
        dsp->setFont(u8g2_font_ncenB10_tr);
        dsp->drawStr(0, 20, "WLAN ok");
        dsp->setFont(u8g2_font_6x10_tf);
        dsp->drawStr(0, 44, WiFi.localIP().toString().c_str());
        }
      else                              // Status der Kanaele
        {
        if (ShellyStatusCnt() > 1 && t - pageTime > 3000) { page = (page + 1) % ShellyStatusCnt(); pageTime = t; }
        if (page >= ShellyStatusCnt()) page = 0;
        ShellyStatus_T *s = ShellyStatus(page);
        const char *state = s->ok < 0 ? "--" : (s->ok ? "ok" : "Fehler");
        if (ShellyStatusCnt() > 1) snprintf(buf, sizeof(buf), "%-11.11s %s %u/%u", s->name, state, page + 1, ShellyStatusCnt());
        else                       snprintf(buf, sizeof(buf), "%-14.14s %s", s->name, state);
        Header(buf);
        for (uint8_t ch = 0; ch < 4; ch++)
          {
          uint8_t y = 14 + ch * 12;
          snprintf(buf, sizeof(buf), "K%u", ch);
          dsp->drawStr(0, y + 1, buf);
          if (!s->used[ch]) { dsp->drawStr(16, y + 1, "-"); continue; }
          uint8_t cur = ShellyStatusValue(s, ch, t);   // aktueller Wert (geschaetzt)
          dsp->drawFrame(16, y + 1, 66, 9);
          uint16_t w = (uint16_t)cur * 64 / s->scale[ch];
          dsp->drawBox(17, y + 2, w > 64 ? 64 : w, 7);
          int32_t rest = (int32_t)(s->endMs[ch] - t);
          if (rest > 0 && s->val[ch] != cur)        // Richtung als Pfeil > oder < (XOR, sichtbar auf hell und dunkel)
            {
            bool up = s->val[ch] > cur;
            dsp->setDrawColor(2);
            for (uint8_t i = 0; i < 4; i++)
              dsp->drawVLine(up ? 47 + i : 50 - i, y + 2 + i, 7 - 2 * i);
            dsp->setDrawColor(1);
            }
          if (rest > 0) snprintf(buf, sizeof(buf), "%3u %lus", cur, (unsigned long)(rest + 999) / 1000);
          else          snprintf(buf, sizeof(buf), "%3u", cur);
          dsp->drawStr(86, y + 1, buf);
          }
        }
      dsp->sendBuffer();
    }
};

inline ShellyDisplay &ShellyDisp()
{
  static ShellyDisplay d;
  return d;
}

class ShellyBase;
inline ShellyBase *&ShellyPollOwner(uint8_t i)   // Pro Shelly fragt nur eine Instanz den Status ab
{
  static ShellyBase *owner[SHELLY_MAX_DEV] = { NULL };
  return owner[i];
}
#endif // SHELLY_OLED

//=================================================
class ShellyBase : public MLLExtension
//=================================================
// Gemeinsame Funktionen: WLAN, Namensaufloesung, HTTP Telegramm, Uebergabe loop() -> loop2()
{
  private:
    char        host[40];             // Parameter aus der Excel Tabelle (IP oder Name), ohne Anfuehrungszeichen
    char        addr[40];             // Aufgeloeste Adresse fuer die URL
    bool        addrOk = false;
    bool        isMdns = false;       // Name wird per mDNS gesucht
    uint8_t     failCnt = 0;          // Fehler in Folge
    int         lastCode = 0;         // Letzte HTTP Antwort

    // Auftrag von loop() (MLL Kern) an loop2() (WLAN Kern). 32 Bit Zugriffe sind atomar.
    volatile uint32_t reqData = 0;
    volatile uint8_t  reqSeq  = 0;
    uint8_t     sentSeq = 0;
    uint32_t    nextTry = 0;

    //--------------------------------
    static bool &WifiStartedByShelly()   // Gemeinsam fuer alle Instanzen
    //--------------------------------
    {
      static bool started = false;
      return started;
    }

    //----------------
    void HandleWifi()
    //----------------
    {
      static bool lastConnected = false;
      static bool versionShown  = false;
      if (!versionShown)
        {
        versionShown = true;
        SHELLY_DPRINTF("ShellyMLX Version %s\n", SHELLY_MLX_VERSION);
        }
      bool connected = (WiFi.status() == WL_CONNECTED);
      if (connected != lastConnected)
        {
        lastConnected = connected;
        if (connected) SHELLY_DPRINTF("ShellyMLX: WLAN verbunden, IP %s\n", WiFi.localIP().toString().c_str());
        else           SHELLY_DPRINTF("ShellyMLX: WLAN getrennt\n");
        }
      if (connected || WifiStartedByShelly()) return;
      if (WiFi.getMode() != WIFI_OFF)     // WLAN wurde schon von jemand anderem gestartet (Sketch, RTC Extension)
        {
        static bool shown = false;
        if (!shown) { shown = true; SHELLY_DPRINTF("ShellyMLX: WLAN wird vom Sketch / einer anderen Extension verwaltet\n"); }
        return;
        }

      #ifdef SHELLY_WIFI_SSID
        SHELLY_DPRINTF("ShellyMLX: WiFi.begin(\"%s\")\n", SHELLY_WIFI_SSID);
        WiFi.mode(WIFI_STA);
        WiFi.begin(SHELLY_WIFI_SSID, SHELLY_WIFI_PWD);
        WifiStartedByShelly() = true;
      #else
        // Nur starten wenn niemand sonst (z.B. RealTimeClockMLX) das WLAN benutzt
        if (millis() > SHELLY_WIFI_WAIT_MS && WiFi.getMode() == WIFI_OFF)
          {
          SHELLY_DPRINTF("ShellyMLX: WiFi.begin() mit gespeicherten Zugangsdaten\n");
          WiFi.mode(WIFI_STA);
          WiFi.begin();
          WifiStartedByShelly() = true;
          }
      #endif
    }

    //-------------------
    bool ResolveHost()                 // IP direkt, Namen per mDNS
    //-------------------
    {
      if (addrOk) return true;
      const char *dot = strchr(host, '.');
      size_t len = strlen(host);
      bool isLocal = (dot == NULL) || (len > 6 && strcasecmp(host + len - 6, ".local") == 0);
      if (!isLocal)                    // IP Adresse oder normaler DNS Name
        {
        snprintf(addr, sizeof(addr), "%s", host);
        return addrOk = true;
        }
      isMdns = true;

      static bool mdnsTried = false;
      if (!mdnsTried)                  // Nur einmal. Hat der Sketch (OTA) mDNS schon gestartet, schlaegt begin() fehl => egal
        {
        mdnsTried = true;
        const char *mdnsName = SHELLY_MDNS_NAME;
        #ifdef SHELLY_MDNS_DEFAULT       // WLAN vom Sketch gestartet: dessen Hostnamen benutzen, damit OTA den richtigen Namen behaelt
          const char *hn = WiFi.getHostname();
          if (!WifiStartedByShelly() && hn && *hn) mdnsName = hn;
        #endif
        bool ok = MDNS.begin(mdnsName);
        SHELLY_DPRINTF("ShellyMLX: mDNS '%s' %s\n", mdnsName, ok ? "gestartet" : "lief schon");
        }

      char name[32];                   // Name ohne ".local"
      size_t n = dot ? (size_t)(dot - host) : len;
      if (n >= sizeof(name)) n = sizeof(name) - 1;
      memcpy(name, host, n);
      name[n] = '\0';
      IPAddress ip = MDNS.queryHost(name, 2000);
      if (ip == IPAddress(0, 0, 0, 0))
        {
        SHELLY_DPRINTF("ShellyMLX: '%s.local' nicht gefunden\n", name);
        return false;
        }
      snprintf(addr, sizeof(addr), "%s", ip.toString().c_str());
      SHELLY_DPRINTF("ShellyMLX: '%s.local' => %s\n", name, addr);
      return addrOk = true;
    }

    //------------------------------
    bool SendToShelly(uint32_t data)
    //------------------------------
    {
      if (!ResolveHost()) return false;
      char query[128];
      BuildQuery(query, sizeof(query), data);
      char url[200];
      snprintf(url, sizeof(url), "http://%s/script/%u/mll?%s", addr, (unsigned)SHELLY_SCRIPT_ID, query);

      HTTPClient http;
      http.setConnectTimeout(SHELLY_HTTP_TIMEOUT_MS);
      http.setTimeout(SHELLY_HTTP_TIMEOUT_MS);
      if (!http.begin(url)) return false;
      int code = http.GET();
      http.end();
      SHELLY_DPRINTF("ShellyMLX: %s => %i\n", url, code);
      if (code == 200) failCnt = 0;
      else if (code < 0 && isMdns && ++failCnt >= 3)      // Mehrfach nicht erreichbar: Name neu suchen
        {
        addrOk  = false;
        failCnt = 0;
        }
      lastCode = code;
      return code == 200;
    }

    #ifdef SHELLY_OLED
    uint32_t nextPoll = 0;
    uint8_t  pollFail = 0;            // Fehlgeschlagene Abfragen in Folge
    uint32_t pollErrCnt = 0;          // Fehlgeschlagene Abfragen gesamt
    //------------------------------
    void PollStatus()                  // OLED: Status beim Shelly abfragen (auch Fernbedienung, Browser)
    //------------------------------
    {
      if (!ResolveHost()) { ShellyStatus(stat)->ok = 0; return; }
      char url[96];
      snprintf(url, sizeof(url), "http://%s/script/%u/mll?s=1", addr, (unsigned)SHELLY_SCRIPT_ID);
      HTTPClient http;
      http.setConnectTimeout(SHELLY_HTTP_TIMEOUT_MS);
      http.setTimeout(SHELLY_HTTP_TIMEOUT_MS);
      if (!http.begin(url)) return;
      int code = http.GET();
      if (code == 200)
        {
        ShellyStatusFromPoll(stat, http.getString().c_str());
        ShellyStatus(stat)->ok = 1;
        failCnt = 0;
        }
      else
        {
        pollErrCnt++;
        SHELLY_DPRINTF("ShellyMLX: Statusabfrage %s => %i %s (%u in Folge, gesamt %lu)\n", host, code, ShellyErrTxt(code),
                       pollFail + 1, (unsigned long)pollErrCnt);
        if (++pollFail >= SHELLY_POLL_FAILS) ShellyStatus(stat)->ok = 0;  // Einzelne Aussetzer nicht anzeigen
        if (code < 0 && isMdns && ++failCnt >= 3) { addrOk = false; failCnt = 0; }
        }
      if (code == 200) pollFail = 0;
      http.end();
    }
    #endif

  protected:
    //-------------------------------------
    ShellyBase(const char *name)
    //-------------------------------------
    {
      // Anfuehrungszeichen entfernen (bei "Name" macht #name daraus "\"Name\"")
      size_t n = 0;
      for (const char *p = name; *p && n < sizeof(host) - 1; p++)
        if (*p != '"' && *p != ' ') host[n++] = *p;
      host[n] = '\0';
      stat = ShellyStatusFind(host);
    }

    // Abgeleitete Klassen: Nach erfolgreichem Senden den Status fuer die Anzeige eintragen
    virtual void Report(uint32_t data) { (void)data; }
    int8_t stat = -1;                 // Index in ShellyStatus

    // Abgeleitete Klassen: Parameter des Telegramms erzeugen (ohne '?')
    virtual void BuildQuery(char *buf, size_t size, uint32_t data) = 0;

    //---------------------------------
    void Request(uint32_t data)           // Neuen Auftrag fuer loop2() eintragen (MLL Kern)
    //---------------------------------
    {
      reqData = data;
      __sync_synchronize();
      reqSeq = reqSeq + 1;
    }

  public:
    //-------------------------------------
    void setup(MobaLedLib_C& mobaLedLib)
    //-------------------------------------
    {
    }

    //-------------------------------------
    void loop2(MobaLedLib_C& mobaLedLib)   // Zweiter Kern: WLAN und HTTP (blockierend ist hier erlaubt)
    //-------------------------------------
    {
      HandleWifi();
      #ifdef SHELLY_OLED
        static ShellyBase *dispOwner = NULL;           // Nur eine Instanz zeichnet
        if (dispOwner == NULL) dispOwner = this;
        if (dispOwner == this) ShellyDisp().Loop();
      #endif
      uint8_t seq = reqSeq;
      if (seq == sentSeq)                                 // Nichts Neues
        {
        #ifdef SHELLY_OLED
          PollIfDue();
        #endif
        return;
        }
      if (WiFi.status() != WL_CONNECTED) return;
      if ((int32_t)(millis() - nextTry) < 0) return;      // Warten bis zur naechsten Wiederholung

      __sync_synchronize();
      uint32_t data = reqData;
      bool ok = SendToShelly(data);
      if (stat >= 0) ShellyStatus(stat)->ok = ok ? 1 : 0;
      if (ok)
           {
           sentSeq = seq;                                 // Neuere Auftraege werden beim naechsten Durchlauf geschickt
           Report(data);
           }
      else if (lastCode >= 400 && lastCode < 500)         // Befehl ungueltig (z.B. altes Script): nicht wiederholen
           {
           SHELLY_DPRINTF("ShellyMLX: Befehl abgelehnt (%i), Script auf dem Shelly aktuell?\n", lastCode);
           sentSeq = seq;
           }
      else nextTry = millis() + SHELLY_RETRY_MS;          // Verbindungsfehler: wiederholen
    }

    #ifdef SHELLY_OLED
    //-------------------------------------
    void PollIfDue()                   // Aus loop2(): nur wenn kein Befehl wartet
    //-------------------------------------
    {
      if (stat < 0 || WiFi.status() != WL_CONNECTED) return;
      if (ShellyPollOwner(stat) == NULL) ShellyPollOwner(stat) = this;
      if (ShellyPollOwner(stat) != this) return;
      if ((int32_t)(millis() - nextPoll) < 0) return;
      nextPoll = millis() + SHELLY_OLED_POLL_MS;
      PollStatus();
    }
    #endif
};


//=================================================
class ShellyFade_C : public ShellyBase
//=================================================
// Nur beim Einschalten des Eingangs: in FadeTime Sekunden auf Bright (0..255, 0 = aus)
// Mehrere Zeilen fuer den selben Shelly Kanal sind moeglich (Tag, Nacht, Aus, ...).
// Der zuletzt eingeschaltete Eingang bestimmt die Helligkeit.
{
  private:
    uint8_t  inCh;
    uint8_t  shellyCh;
    uint8_t  brightFrom;
    uint8_t  bright;
    uint16_t fadeTime;
    int8_t   lastOn = -1;

  protected:
    void BuildQuery(char *buf, size_t size, uint32_t data)
    {
      snprintf(buf, size, "ch=%u&f=%u&b=%u&t=%u", shellyCh, brightFrom, (unsigned)data, fadeTime);
    }

    void Report(uint32_t data)
    {
      uint8_t cur = 0;
      if (stat >= 0 && ShellyStatus(stat)->used[shellyCh]) cur = ShellyStatusValue(ShellyStatus(stat), shellyCh, millis());
      ShellyStatusSet(stat, shellyCh, (uint8_t)data, ShellyScaledMs(cur, brightFrom, (uint8_t)data, (uint32_t)fadeTime * 1000), brightFrom);
    }

  public:
    //------------------------------------------------------------------------------------------
    ShellyFade_C(uint8_t inCh, const char *ip, uint8_t shellyCh, uint8_t brightFrom, uint8_t bright, uint16_t fadeTime)
    //------------------------------------------------------------------------------------------
      : ShellyBase(ip)
    {
      this->inCh       = inCh;
      this->shellyCh   = shellyCh;
      this->brightFrom = brightFrom;
      this->bright   = bright;
      this->fadeTime = fadeTime;
    }

    //-------------------------------------
    void loop(MobaLedLib_C& mobaLedLib)
    //-------------------------------------
    {
      if (mobaLedLib.Trigger20fps == 0) return;
      int8_t on = Inp_Is_On(mobaLedLib.Get_Input(inCh)) ? 1 : 0;
      if (on == lastOn) return;
      lastOn = on;
      if (on) Request(bright);                            // Auch wenn der Eingang beim Start schon an ist
    }
};


//=================================================
class ShellyLED_C : public ShellyBase
//=================================================
// Der Shelly wird ueber das leds[] Array angesteuert (Farbtest, Pattern_Configurator, ...).
// Pro Shelly Kanal zwei aufeinanderfolgende Werte (Kanaele der MLL, R,G,B der LEDs nacheinander):
//   Helligkeit (0..255), Dimmzeit (0..255) x TimeFactor [ms]   (0 = sofort)
//   W0 Z0 W1 Z1 W2 Z2 W3 Z3  => bei 4 Kanaelen 8 Werte = 3 LEDs (danach Next_LED() in Excel)
// Gesendet wird nur wenn sich eine Helligkeit aendert, und nur die geaenderten Kanaele; die Zeit gilt
// fuer diese Aenderung. Andere Kanaele desselben Shelly koennen z.B. per ShellyFade gesteuert werden.
// Den Uebergang macht der Shelly (fein und gammakorrigiert). Die Werte also nur als Ziel setzen,
// nicht in vielen kleinen Schritten dimmen.
{
  private:
    ledNr_t  ledNr;
    uint8_t  channels;
    uint32_t timeFactor;
    uint8_t  lastW[4];
    bool     first = true;            // Beim Start wird der Zustand einmal gesendet

    // Uebergabe loop() -> loop2(): Werte und Zeiten, gesichert durch Zaehler (seqlock)
    volatile uint8_t  bufW[4];
    volatile uint8_t  bufZ[4];
    volatile uint8_t  bufMask = 0;    // geaenderte Kanaele (Bit 0..3), werden bis zum Senden gesammelt
    volatile uint16_t bufSeq = 0;
    uint8_t  sentW[4], sentZ[4];      // zuletzt gesendet (fuer die Anzeige)
    uint8_t  sentMask = 0;

  protected:
    void BuildQuery(char *buf, size_t size, uint32_t d)
    {
      uint8_t w[4], z[4], mask;
      uint16_t s1, s2;
      do {                            // Konsistente Kopie, auch wenn loop() gerade schreibt
        s1 = bufSeq;
        __sync_synchronize();
        for (uint8_t i = 0; i < channels; i++) { w[i] = bufW[i]; z[i] = bufZ[i]; }
        mask = bufMask;
        __sync_synchronize();
        s2 = bufSeq;
      } while (s1 != s2 || (s1 & 1));
      sentMask = mask;
      for (uint8_t i = 0; i < channels; i++) { sentW[i] = w[i]; sentZ[i] = z[i]; }
      // Nur geaenderte Kanaele senden, die anderen bleiben leer (z.B. v=,200,,). Dadurch kann ein
      // anderer Kanal desselben Shelly z.B. per ShellyFade gesteuert werden.
      int n = snprintf(buf, size, "v=");
      for (uint8_t i = 0; i < channels; i++)
        {
        if (i) n += snprintf(buf + n, size - n, ",");
        if (mask & (1 << i)) n += snprintf(buf + n, size - n, "%u", w[i]);
        }
      n += snprintf(buf + n, size - n, "&tm=");
      for (uint8_t i = 0; i < channels; i++)
        {
        if (i) n += snprintf(buf + n, size - n, ",");
        if (mask & (1 << i)) n += snprintf(buf + n, size - n, "%lu", (unsigned long)(z[i] * timeFactor));
        }
    }

    void Report(uint32_t data)
    {
      (void)data;
      for (uint8_t i = 0; i < channels; i++)
        if (sentMask & (1 << i)) ShellyStatusSet(stat, i, sentW[i], (uint32_t)sentZ[i] * timeFactor, 255);  // LED Werte: Balken immer 0..255
      bufMask &= ~sentMask;           // gesendet (neue Aenderungen bleiben markiert)
    }

  public:
    //-------------------------------------------------------------------------------------------
    ShellyLED_C(ledNr_t ledNr, const char *ip, uint8_t channels, uint32_t timeFactor)
    //-------------------------------------------------------------------------------------------
      : ShellyBase(ip)
    {
      this->ledNr      = ledNr;
      this->channels   = channels < 1 ? 1 : (channels > 4 ? 4 : channels);
      this->timeFactor = timeFactor;
    }

    //-------------------------------------
    void loop(MobaLedLib_C& mobaLedLib)
    //-------------------------------------
    {
      if (mobaLedLib.Trigger20fps == 0) return;
      uint8_t *p = (uint8_t*)Get_LEDPtr(mobaLedLib, ledNr);   // Kanaele R,G,B,R,G,B,...
      uint8_t mask = first ? 0x0F : 0;  // Beim Start alle Kanaele senden
      for (uint8_t i = 0; i < channels; i++) if (p[2*i] != lastW[i]) mask |= 1 << i;
      mask &= (1 << channels) - 1;
      if (!mask) return;
      first = false;
      bufSeq = bufSeq + 1;            // ungerade: wird geschrieben
      __sync_synchronize();
      for (uint8_t i = 0; i < channels; i++) { lastW[i] = p[2*i]; bufW[i] = p[2*i]; bufZ[i] = p[2*i + 1]; }
      bufMask = bufMask | mask;
      __sync_synchronize();
      bufSeq = bufSeq + 1;            // gerade: fertig
      Request(0);                     // Bei schnellen Aenderungen wird nur der letzte Stand gesendet
    }
};

// Aufruf aus der Excel Tabelle: Der Name wird zu Text (siehe oben)
#define ShellyFade(InCh, Name, Ch, From, Bright, Time)  ShellyFade_C(InCh, SHELLY_XSTR(Name), Ch, From, Bright, Time)
#define ShellyLED(LED, Name, Channels, TimeFactor)      ShellyLED_C(LED, SHELLY_XSTR(Name), Channels, TimeFactor)

#endif // __SHELLY_MLX__
