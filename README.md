# Shelly MobaLedLib Extension

Steuert einen Shelly RGBW (Gen2, z.B. Shelly Plus RGBW PM) per WLAN von der MobaLedLib aus,
z.B. die Deckenbeleuchtung der Moba mit langsamen, stufenlosen Uebergaengen.

Nur fuer ESP32.

<img src="extras/Bilder/Shelly_Plus_RGBW_PM.png" width="350" alt="Shelly Plus RGBW PM">

Kanalzuordnung im RGBW Profil: Kanal 0 = R (O1), 1 = G (O2), 2 = B (O3), 3 = W (O4).
Die LED Streifen werden zwischen `+` und dem jeweiligen Ausgang angeschlossen (12 oder 24 V).

## Installation

1. Ordner `ShellyMLX` in `Documents\Arduino\libraries` kopieren.
2. Dem Shelly einen Namen geben (empfohlen: `Deckenlicht`, erreichbar als `Deckenlicht.local`).
   Eine feste IP Adresse ist dann nicht noetig. Bei mehreren Shellys braucht jeder einen eigenen Namen.
3. Profil des Shelly auf **RGBW** stellen. Das ist Pflicht, das Script ist darauf abgestimmt.
   Kanal 0..3 = R, G, B, W. Gedimmt wird ueber die Farbwerte 0..255 (dunkelster Wert 1/255),
   die Uebergaenge blendet der Shelly weich.
4. Script `extras/Shelly_MLL_Dimmer.js` im Shelly Web-Interface unter *Scripts* anlegen,
   starten und *Run on startup* aktivieren.
   Nach einem Update der Extension auch das Script auf dem Shelly erneuern (Version steht in der Script Konsole).
   Im Shelly den **High frequency mode** einschalten, sonst pfeift das Modul.
   Die Default-Uebergangszeit des Shelly auf 0 stellen, damit Spruenge sofort ausgefuehrt werden.
5. Test im Browser: `http://Deckenlicht.local/script/1/mll?ch=0&b=128&t=10`
   => Kanal 0 dimmt in 10 s auf 128 (Helligkeit 0..255 wie bei der MLL).
   Achtung Chrome: Beim Tippen in der Adresszeile werden halbe URLs schon vorab geladen. URL besser einfuegen.

## Befehle im Prog_Generator

Beispiel in der Excel Tabelle:

<img src="extras/Bilder/Excel_Beispiel.png" width="900" alt="Beispiel im Prog_Generator">

* DCC Adresse 1 Gruen: Deckenlicht (Kanal 0) in 9 Sekunden von 1 auf 50 hochdimmen ("Tag")
* DCC Adresse 1 Rot: in 9 Sekunden von 50 auf 1 herunterdimmen ("Nacht")
* DCC Adresse 9 Rot: Licht in 1 Sekunde aus (Helligkeit 0)
* Shelly als LED: Alle 4 Kanaele ueber 3 LEDs im leds[] Array steuern, Zeitfaktor 1000 ms.
  Die folgende Zeile "RGB-LED einstellbar" setzt dort Kanal 0 auf 1 bzw. 127 mit 10 x 1000 ms Dimmzeit
  und Kanal 1 auf 0 (Adresse 20, AnAus). `Next_LED(-3)` wuerde die LED Nummer wieder zuruecksetzen.

* **Shelly Fade (Szene)**: `ShellyFade(InCh, "Deckenlicht", 0, 1, 153, 30)` (Kanal, Helligkeit von, bis, Zeit; 0..255)
  Die Dimmzeit gilt fuer die Strecke "von" -> "bis". Startet die Rampe woanders, passt der Shelly die Zeit an.
  Sendet nur beim Einschalten des Eingangs. Mehrere Zeilen pro Kanal moeglich:

  | Eingang | von | bis | Zeit | Wirkung |
  |---|---|---|---|---|
  | Tag | 1 | 153 | 30 | hochdimmen |
  | Nacht | 153 | 1 | 30 | auf Minimum herunterdimmen |
  | Aus-Taster | 0 | 0 | 0 | aus |

* **Shelly als LED**: `ShellyLED(LED, "Deckenlicht", 4, 1000)` (LED, Name, Kanaele, Zeitfaktor ms)
  Steuerung ueber das leds[] Array (Farbtest, Pattern_Configurator). Pro Shelly Kanal zwei Werte:
  Helligkeit 0..255 und Dimmzeit 0..255 x Zeitfaktor (0 = sofort), Reihenfolge W0 Z0 W1 Z1 ...
  4 Kanaele = 8 Werte, es werden 3 LEDs reserviert. Gesendet wird nur, wenn sich eine Helligkeit aendert.

**Shelly Adresse:** Name oder IP. Ohne Punkt wird `.local` angehaengt (mDNS).
Den Namen vergibt man im Shelly unter *Settings > Device name*. Jeder Shelly braucht einen eigenen Namen.
Vordefiniert sind `Deckenlicht` und `Deckenlicht1` .. `Deckenlicht4`, diese koennen ohne Anfuehrungszeichen
eingetragen werden. Andere Namen entweder mit Anfuehrungszeichen (`"Kantenlicht"`) oder vorher in der
Excel Tabelle definieren: `#define Kantenlicht "Kantenlicht"`.

**Hinweis Farbtest:** Der Farbtest des Pattern_Configurators steuert keine Extensions an, ShellyLED reagiert
dort nicht. Zum Testen die Werte im Web-Interface des Shelly einstellen oder den Browser-Befehl (s.o.) benutzen.

## WLAN

* Mit der RealTimeClockMLX (WPS) wird deren WLAN mitbenutzt.
* Sonst in der Excel Tabelle: `#define SHELLY_WIFI_SSID "..."` und `#define SHELLY_WIFI_PWD "..."`
* Neue MLL Oberflaeche (ab 3.6): Das WLAN dort einrichten. Ist das WLAN beim Start schon aktiv, dann laesst
  ShellyMLX es in Ruhe (auch wenn `SHELLY_WIFI_SSID` definiert ist) und benutzt fuer mDNS den Hostnamen des Sketches.
* Ohne alles: Nach 15 s versucht ShellyMLX eine Verbindung mit den im ESP32 gespeicherten Zugangsdaten.

## Optionale #defines

| Define | Default | Bedeutung |
|---|---|---|
| SHELLY_SCRIPT_ID | 1 | ID des Scripts auf dem Shelly |
| SHELLY_MDNS_NAME | Hostname des Sketches, sonst "MobaLedLib" | mDNS Name des ESP32 |
| SHELLY_HTTP_TIMEOUT_MS | 1500 | Timeout HTTP |
| SHELLY_RETRY_MS | 3000 | Wiederholung bei Fehler |
| SHELLY_DEBUG | - | Ausgaben auf der seriellen Schnittstelle |
| SHELLY_OLED | - | Statusanzeige auf dem OLED der Platine: `2` = 0.96" SH1106 (Standard), `1` = SSD1306 |
| SHELLY_OLED_POLL_MS | 1000 | OLED: Abstand der Statusabfragen beim Shelly |
| SHELLY_POLL_FAILS | 3 | OLED: "Fehler" erst nach so vielen Abfragen in Folge ohne Antwort |
| SHELLY_WIFI_SSID / SHELLY_WIFI_PWD | - | WLAN Zugangsdaten (falls nicht von einer anderen Extension) |

## OLED Statusanzeige

<img src="extras/Bilder/OLED_Anzeige.jpg" width="400" alt="OLED Statusanzeige">

Mit `#define SHELLY_OLED 2` zeigt das OLED der Platine (I2C, SDA 21, SCL 22) nach Startbild und WLAN Status
pro Shelly die Kanaele K0..K3: Balken, Wert, Restzeit und die Richtung (`>` hoch, `<` runter).
Der Balken reicht von 0 bis zum groessten Wert des letzten Befehls. Der ESP fragt den Shelly jede Sekunde ab,
dadurch werden auch Aenderungen ueber Fernbedienung oder Browser angezeigt. Mehrere Shellys werden im Wechsel gezeigt.

## Sonnenauf- und -untergang: Script Shelly_MLL_Sonnenaufgang.js

Alternative zu `Shelly_MLL_Dimmer.js` mit allen Funktionen davon. Zusaetzlich startet ein Taster einen Ablauf
ueber mehrere Kanaele, die nacheinander hoch- bzw. herunterdimmen (z.B. drei Gruppen warmweisser LEDs an der Decke):

| Kanal | Start hoch | Dimmzeit | Start runter | Dimmzeit |
|---|---|---|---|---|
| B (2) | sofort | 60 s | sofort | 60 s |
| R (0) | nach 20 s | 60 s | nach 20 s | 60 s |
| G (1) | nach 40 s | 60 s | nach 40 s | 60 s |

Herunter wird bis 1 gedimmt. Alles ist in `CFG.seq` am Anfang des Scripts einstellbar
(Kanal, Helligkeit unten, Verzoegerung, Dimmzeit, Tasten).
* **Tasten 1..3:** Sonnenaufgang bis 128, 160 bzw. 255 (`CFG.seq.buttons`). Kurz = dorthin, waehrend des Ablaufs
  Umkehr. Steht das Licht schon auf der Helligkeit der Taste: Sonnenuntergang.
* **Eingang des Shelly** (optional, `input`, als Taster und "entkoppelt" einstellen): wie eine Taste, bis `high`.
* **Stufenschalter:** Taste 4 schaltet dieselben Kanaele gemeinsam weiter: aus, 8, 30, 80, 160, 255, dann wieder aus
  (`CFG.steps`). Pro Druck nur ein Befehl, der Shelly blendet mit seiner "Transition duration".
* **Lang gedrueckt (alle Tasten, mind. 1 s):** alles aus. Ausgeloest beim Loslassen, der Shelly blendet selbst aus.
* **MLL / Browser:** `http://Deckenlicht.local/script/1/mll?seq=1` hoch, `seq=0` runter, `seq=t` umschalten, `seq=x` aus.

## Fernbedienung Shelly BLU RC Button 4

Das Script wertet optional eine BLU Fernbedienung aus (Einstellungen in `CFG` am Anfang des Scripts):
kurzer Druck = Kanal hoch/runterdimmen (Richtungswechsel mit kurzem Sprung als Quittung), langer Druck (3 s) = aus.

Bekannt: Waehrend eine Rampe laeuft, kommen Tastendruecke der Fernbedienung teilweise nicht beim Script an.

## Script Konsole des Shelly

Haken bei *Only script logs* setzen und die Seite neu laden, dann erscheinen die Ausgaben des Scripts.

Autoren: Hardi (Hardi-St) und Claude (Anthropic)

Fragen / Anregungen: MobaLedLib@gmx.de

**Revision History:**

**Ver.: 0.1.6** 11.12.26: WLAN wird nicht angefasst, wenn es schon aktiv ist (neue Oberflaeche, OTA), mDNS mit dem
Hostnamen des Sketches, OLED nach Neustart mit voller Skala

**Ver.: 0.1.5** 10.12.26: OLED: Statusabfrage beim Shelly (zeigt auch Fernbedienung/Browser), Richtungspfeil,
Fehler erst nach mehreren Aussetzern, abgelehnte Befehle (4xx) werden nicht wiederholt. Script 0.0.9

**Ver.: 0.1.0** 10.12.26: ShellyLED mit Helligkeit + Zeit pro Kanal, nur geaenderte Kanaele werden gesendet,
Shelly Name ohne Anfuehrungszeichen (Deckenlicht, Deckenlicht1..4), Statusanzeige auf OLED (SHELLY_OLED)

**Ver.: 0.0.2** 07.12.26: ShellyDimmer entfernt, ShellyLED neu, Shelly Name statt IP (mDNS), Helligkeit 0..255,
Script: RGBW Profil mit feiner Aufloesung, weiche Uebergaenge auch von 0 auf 1 %

**Ver.: 0.0.1** 06.12.26: Erste Version
