# Veröffentlichung im Google Play Store – Schritt für Schritt

Alles Technische ist vorbereitet: App-Bundle-Build, Upload-Schlüssel, Grafiken, Texte und Datenschutzerklärung.
Diese Anleitung führt durch die Schritte, die nur du selbst machen kannst.

| Was | Wo |
|---|---|
| Store-Texte (DE/EN) | [`eintrag.md`](eintrag.md) |
| App-Symbol 512 × 512 | [`icon-512.png`](icon-512.png) |
| Feature-Grafik 1024 × 500 | [`feature-graphic.png`](feature-graphic.png) |
| Bildschirmfotos 1080 × 1920 | [`screenshots/`](screenshots/) |
| Datenschutzerklärung | https://laybunly.github.io/VoiceTest/datenschutz.html (Quelle: [`/docs`](../../docs/datenschutz.html)) |
| Build-Workflow | [`.github/workflows/android-release.yml`](../../.github/workflows/android-release.yml) |

---

## 1. Upload-Schlüssel sichern und bei GitHub hinterlegen (einmalig, ca. 5 Min.)

Du hast drei Dateien bekommen: `upload-keystore.jks`, `passwort.txt` und `UPLOAD_KEYSTORE_BASE64.txt`.

1. **`upload-keystore.jks` und `passwort.txt` sicher aufbewahren**, zum Beispiel im Passwort-Manager und als Kopie auf einem USB-Stick.
   Mit diesem Schlüssel signierst du jedes Update. Geht er verloren, kannst du ihn bei Google zurücksetzen lassen,
   das dauert aber einige Tage. **Nie ins Git-Repository legen.**
2. Auf GitHub: Repository → **Settings → Secrets and variables → Actions → New repository secret**. Lege vier Secrets an:

   | Name | Wert |
   |---|---|
   | `UPLOAD_KEYSTORE_BASE64` | kompletter Inhalt von `UPLOAD_KEYSTORE_BASE64.txt` |
   | `UPLOAD_KEYSTORE_PASSWORD` | `KEYSTORE_PASSWORD` aus `passwort.txt` |
   | `UPLOAD_KEY_ALIAS` | `upload` |
   | `UPLOAD_KEY_PASSWORD` | `KEY_PASSWORD` aus `passwort.txt` (gleich wie oben) |

## 2. App-Bundle bauen lassen

1. GitHub → **Actions → „Android-App bauen (Play Store)“ → Run workflow**.
2. Nach ca. 3–5 Minuten unten beim Lauf unter **Artifacts** `fernbedienung-lg-tv` herunterladen.
   Darin liegt `app-release.aab` (für den Play Store) und eine installierbare `app-release.apk`.
3. Im Log muss „Signiere mit dem Upload-Schlüssel“ stehen. Steht dort eine Warnung zum Debug-Schlüssel,
   sind die Secrets aus Schritt 1 noch nicht richtig gesetzt.

> Für jedes Update: in `lg-remote/android/app/build.gradle` `versionCode` um 1 erhöhen und `versionName` anpassen,
> dann den Workflow erneut starten.

## 3. Entwicklerkonto anlegen

1. https://play.google.com/console öffnen und mit deinem Google-Konto anmelden.
2. Kontotyp **„Für mich selbst“** (Privatperson) wählen, 25 US-$ einmalig bezahlen, Identität bestätigen (Ausweis).
   Die Prüfung dauert meist 1–3 Tage.
3. Die **Kontakt-E-Mail** für Nutzer wird im Store öffentlich angezeigt. Am besten eine eigene Adresse dafür verwenden.

## 4. App anlegen

**Alle Apps → App erstellen**:
- App-Name: `Fernbedienung für LG TV`
- Standardsprache: Deutsch (Deutschland) – de-DE
- App oder Spiel: **App** · Kostenlos oder kostenpflichtig: **Kostenlos**
- Die Erklärungen zu Richtlinien und US-Exportgesetzen bestätigen

## 5. „App einrichten“ – die Formulare im Dashboard

| Abschnitt | Antwort |
|---|---|
| **Datenschutzerklärung** | `https://laybunly.github.io/VoiceTest/datenschutz.html` |
| **App-Zugriff** | „Alle Funktionen sind ohne besonderen Zugriff verfügbar“. Optional als Hinweis: *Die App benötigt einen LG-webOS-Fernseher im selben WLAN. Ohne Fernseher sind Oberfläche und Suche nutzbar, aber keine Steuerung möglich.* |
| **Anzeigen** | Nein, die App enthält keine Werbung |
| **Einstufung des Inhalts** | Kategorie „Alle anderen App-Typen“ (bzw. Dienstprogramm). Alle Fragen mit **Nein** beantworten → Einstufung USK 0 / PEGI 3 |
| **Zielgruppe** | **18 Jahre und älter**. Die App spricht keine Kinder an; so entfallen die Zusatzpflichten für Familien-Apps. |
| **News-App** | Nein |
| **Datensicherheit** | „Erhebt oder teilt deine App erforderliche Nutzerdaten?“ → **Nein**. Die App sendet keine Daten an dich oder Dritte; IP, Kopplungsschlüssel usw. bleiben auf dem Gerät, gesendet wird nur an den eigenen Fernseher im Heimnetz. |
| **Werbe-ID** | Nein, die App verwendet keine Werbe-ID |
| **Behörden-App / Finanzfunktionen / Gesundheit** | Nein / Keine / Nein |
| **Kategorie** | App · **Tools** |
| **Kontaktdaten** | E-Mail (Pflicht), Website optional: `https://laybunly.github.io/VoiceTest/` |

## 6. Store-Eintrag

**Wachstum → Store-Präsenz → Haupteintrag im Store**:
- Name, Kurz- und Langbeschreibung aus [`eintrag.md`](eintrag.md) kopieren
- App-Symbol: `icon-512.png`
- Feature-Grafik: `feature-graphic.png`
- Smartphone-Screenshots: alle 5 aus `screenshots/` (Reihenfolge = Dateiname)
- Optional unter „Übersetzungen verwalten“ Englisch (en-US) mit den englischen Texten hinzufügen

## 7. Geschlossener Test (Pflicht für neue private Konten)

Bevor die App öffentlich erscheinen darf, müssen **mindestens 12 Tester** sie **14 Tage ohne Unterbrechung** installiert haben.

1. **Testen → Geschlossene Tests → Track erstellen** (oder „Alpha“ verwenden).
2. **Tester**: E-Mail-Liste anlegen und mindestens 12 Google-Konten eintragen (Familie, Freunde, Kollegen).
   Tipp: ein paar mehr eintragen, falls jemand abspringt.
3. **Länder**: Deutschland (und ggf. Österreich, Schweiz).
4. **Neuer Release → App-Bundle hochladen** (`app-release.aab`). Beim ersten Upload **„Play App-Signatur“ akzeptieren** (Standard).
5. Versionshinweise aus `eintrag.md` eintragen → **Überprüfen → Rollout starten**.
6. Den **Opt-in-Link** an die Tester schicken. Sie müssen den Link öffnen, „Tester werden“ tippen und die App aus dem Play Store installieren.
7. 14 Tage warten. Die Tester sollten die App installiert lassen und ab und zu öffnen.

> Der „Pre-Launch-Bericht“ von Google testet die App auf Geräten ohne LG-Fernseher. Meldungen wie
> „TV nicht erreichbar“ sind dort normal.

## 8. Produktionszugriff beantragen und veröffentlichen

1. Im Dashboard erscheint nach 14 Tagen **„Zugriff auf Produktion beantragen“**. Die Fragen zum Test ehrlich beantworten
   (wie viele Tester, welches Feedback, was geändert wurde).
2. Nach der Freigabe (meist wenige Tage): **Produktion → Neuer Release** → dasselbe oder ein neueres `.aab` hochladen → Rollout.
3. Die erste Prüfung durch Google dauert in der Regel 1–7 Tage.

---

## Häufige Ablehnungsgründe – und was schon erledigt ist

| Risiko | Status |
|---|---|
| Ziel-API zu alt | erledigt – targetSdk 36 (Android 16) |
| Unsicherer TrustManager (akzeptiert jedes Zertifikat) | erledigt – Zertifikat wird beim ersten Kontakt gemerkt und danach geprüft |
| Name/Logo erweckt Eindruck einer offiziellen LG-App | erledigt – „für LG TV“, eigenes Logo, Hinweis „keine Verbindung zu LG Electronics“ |
| Fehlende Datenschutzerklärung | erledigt – öffentlich auf GitHub Pages |
| Darstellung unter Android 15+ (Edge-to-Edge) | erledigt – Ränder für Status-/Navigationsleiste und Tastatur |
| Marken anderer Anbieter in Screenshots | erledigt – neutrale App-Namen in den Bildern |
