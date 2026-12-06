# LG Fernbedienung

Web-Fernbedienung für LG-Fernseher mit **webOS** (ca. ab 2014). Läuft als kleiner Node.js-Server
in deinem Heimnetz (PC, Laptop, Raspberry Pi …) und wird im Browser oder als App auf dem Handy bedient.

## Funktionen

- Steuerkreuz, OK, Zurück, Home, Beenden, Menü, Info, Guide, Senderliste
- Lautstärke (mit Anzeige) & Stumm, Kanal ±, Farbtasten, Ziffernblock
- Wiedergabe: Play, Pause, Stopp, Spulen
- App-Liste vom Fernseher (Netflix, YouTube, …) mit einem Tipp starten
- Eingänge (HDMI usw.) umschalten
- Touchpad für den Mauszeiger (Wischen, Tippen = Klick, zwei Finger = Scrollen)
- Text an den TV senden (z.B. für die YouTube-Suche), Nachrichten auf dem TV einblenden
- Ausschalten und **Einschalten per Wake-on-LAN**
- Automatische Suche nach dem TV im Netzwerk, Kopplung wird gespeichert
- Tastatur am Computer: Pfeiltasten, Enter, Backspace/Esc = Zurück, `+`/`-`, `m`, `h`, Ziffern

## Start

Voraussetzung: [Node.js](https://nodejs.org) ab Version 18.

```bash
cd lg-remote
npm install
npm start
```

Dann im Browser `http://localhost:8080` öffnen – oder auf dem Handy die angezeigte
Netzwerk-Adresse (z.B. `http://192.168.178.20:8080`). Handy und Rechner müssen im selben WLAN sein.

1. Auf ⚙︎ tippen → **Im Netzwerk suchen** (oder IP-Adresse des TVs eintragen).
2. Am Fernseher erscheint ein **Kopplungscode** → in der App eingeben und „Koppeln“ tippen.
   (Alternativ im Dialog „Mit Code koppeln“ abwählen, dann die Anfrage am TV mit der Fernbedienung bestätigen.)
3. Fertig. Die Kopplung wird in `config.json` gespeichert; beim nächsten Start verbindet sich der Server automatisch.

**Als App aufs Handy:** Im Browser-Menü „Zum Startbildschirm hinzufügen“ wählen.

## Android-App (APK)

Fertige APK: [`android/dist/LG-Fernbedienung.apk`](android/dist/LG-Fernbedienung.apk) – aufs Handy laden,
öffnen und die Installation aus „unbekannten Quellen“ erlauben. Die App braucht **keinen** PC-Server:
Sie spricht direkt mit dem Fernseher (gleiche Oberfläche, gleiche Funktionen). Zusätzlich steuern die
**Lautstärketasten des Handys** die TV-Lautstärke, solange die App verbunden ist.

Voraussetzungen: Android 7.0 oder neuer, Handy im selben WLAN wie der Fernseher.

Selbst bauen (ohne Android-SDK/Gradle, nur JDK + Python mit `cryptography`):

```bash
cd android
python3 build.py      # -> dist/LG-Fernbedienung.apk
```

Das Skript lädt die nötigen Werkzeuge von Maven Central, kompiliert `src/`, übernimmt die
Weboberfläche aus `public/` und signiert die APK. Der Signaturschlüssel liegt in `android/keystore/`
(nicht im Git). Updates lassen sich nur mit demselben Schlüssel über die alte App installieren.

### Play Store

Für den Play Store wird ein App-Bundle (`.aab`) mit Gradle gebaut – automatisch per GitHub Actions
(`.github/workflows/android-release.yml`) oder lokal mit `cd android && ./gradlew bundleRelease`.
Paketname, Version und SDK-Stufen stehen nur in `android/app/build.gradle`; `build.py` liest sie von dort.
Grafiken, Store-Texte und die komplette Anleitung zur Veröffentlichung liegen in [`store/`](store/ANLEITUNG.md).

## Einschalten per Handy

Damit der Ein-Knopf auch bei ausgeschaltetem TV funktioniert:

- Am TV aktivieren: *Einstellungen → Allgemein → Geräte → TV-Verwaltung → „Über WLAN einschalten“*
  (je nach Modell auch *„Mobile TV On“* bzw. *„Über LAN einschalten“*).
- Einmal verbinden, während der TV läuft – dabei merkt sich die App die MAC-Adresse.

## Optionen

| Variable | Bedeutung                              | Standard |
|----------|----------------------------------------|----------|
| `PORT`   | Port der Weboberfläche                 | `8080`   |
| `TV_IP`  | IP des Fernsehers fest vorgeben        | –        |

Beispiel: `TV_IP=192.168.178.40 PORT=9000 npm start`

## Fehlerbehebung

- **TV wird nicht gefunden:** IP am TV unter *Einstellungen → Netzwerk* nachsehen und manuell eintragen.
  Manche Router blockieren die Suche (Multicast/SSDP).
- **Keine Verbindungsanfrage am TV:** Unter *Einstellungen → Allgemein → Mobile TV On* bzw.
  *„LG Connect Apps“* aktivieren. Danach „Kopplung löschen“ und neu verbinden.
- **Kopplung abgelehnt:** Im Einstellungsdialog „Kopplung löschen“ und erneut verbinden.

## Wie es funktioniert

Der Server verbindet sich per WebSocket (SSAP-Protokoll, Port 3001 verschlüsselt bzw. 3000) mit dem
Fernseher. Tasten wie Steuerkreuz und Ziffern laufen über den „Pointer-Input-Socket“ des TVs, alles andere
(Lautstärke, Apps, Eingänge …) über SSAP-Befehle. Die Weboberfläche spricht nur mit dem lokalen Server,
deshalb gibt es keine Zertifikatsprobleme im Browser.
