# Darts-Zähler

Eine responsive Web-App (PWA) zum Zählen beim Darts: **X01**, **Around the Clock**, **Cricket**, **Count-Up**, **Killer** und **Shanghai**, für 1 bis 6 Spieler. Für Handy, Tablet und Desktop, hoch- und querformat. Nach dem ersten Laden funktioniert sie offline und lässt sich auf den Startbildschirm legen.

## Funktionen

- **X01** mit 301, 501 oder 701 Punkten
  - Einstieg: Single-in oder Double-in
  - Ausstieg: Single-out, Double-out oder Master-out (Double oder Triple)
  - Legs zum Sieg: 1 bis 5. Der Anwurf wandert pro Leg eins weiter
  - Regeln zum Überworfen: Überwerfen, Rest 1 bei Double-out, Ausstieg auf dem falschen Feld
  - Anzeige: Rest, Durchschnitt pro 3 Pfeile, „noch nicht offen“ bei Double-in, Checkout-Vorschlag
- **Around the Clock**: der Reihe nach 1 bis 20 und optional Bull treffen
  - Zählende Ringe: beliebig, nur Single, nur Double oder nur Triple
- **Cricket**: Felder 15 bis 20 und Bull schließen (drei Treffer). Treffer auf offene Felder bringen Punkte. Optional Cut-Throat: die Punkte gehen an die Gegner
- **Count-Up**: alle Pfeile zählen, nach 8, 10 oder 12 Runden gewinnt die höchste Summe
- **Killer**: jeder bekommt eine zufällige Zahl (1 bis 20). Das Double der eigenen Zahl macht zum Killer, Killer kosten die Gegner mit ihrem Double ein Leben. Mit 3 oder 5 Leben
- **Shanghai**: Runde r zählt das Feld r, 7 oder 20 Runden. Single, Double und Triple desselben Feldes in einer Aufnahme ist ein Shanghai und gewinnt sofort
- **Eingabe in zwei Ansichten**
  - *Tasten*: Felder 1 bis 20, Bull und Fehlwurf, mit Multiplikator Einfach, Doppel oder Triple. Jede Taste zeigt den Punktewert
  - *Scheibe*: auf das Feld tippen. Doppel-, Triple- und Bull-Ringe sind für die Touch-Bedienung deutlich vergrößert. Die Scheibe zeigt die gesetzten Pfeile
- Bis zu 3 Pfeile pro Aufnahme. Ist die Aufnahme vollständig (3 Pfeile, Überwurf oder Ziel erreicht), startet ein **6-Sekunden-Countdown** mit Sanduhr. Mit „Abbrechen“ bleiben die Pfeile zum Korrigieren stehen, mit „Jetzt“ wird sofort gespeichert
- **Rückgängig** nimmt die letzte Aufnahme zurück. **Pfeil zurück** entfernt den letzten Pfeil der laufenden Aufnahme
- Spielende mit Statistik (Ø, höchste Aufnahme, 180er, Überworfen, Trefferquote) und Rückspiel
- **Bildschirm anlassen** (Schalter „Wach“): verhindert die Sperre von Handy und Tablet während des Spiels. Nutzt die Screen Wake Lock API, auf Browsern ohne HTTPS oder localhost ein stummes Hintergrundvideo
- Optimiert für Handy hochkant ohne Scrollen (z. B. Samsung A35), Tablet hoch- und querformat
- Alles bleibt lokal im Browser (`localStorage`), es gibt kein Konto und keinen Server

Die Regeln stehen ausführlich in [docs/regeln.md](docs/regeln.md).

## Starten

Die App besteht aus statischen Dateien ohne Build-Schritt.

```bash
npm start            # startet einen lokalen Server auf http://localhost:8080
npm test             # Regel- und Scheiben-Tests (node --test)
```

## Aufbau

| Datei | Aufgabe |
| --- | --- |
| `js/game.js` | Spiellogik: X01, Around the Clock, Cricket, Count-Up, Killer, Shanghai, Checkouts, Statistik. Ohne DOM |
| `js/dartboard.js` | Scheibe als SVG, Umrechnung eines Klicks in Feld und Ring |
| `js/app.js` | Oberfläche: Einstellungen, Eingabe, Spielende, Speichern |
| `css/style.css` | Layout für Handy hoch, Tablet hoch und quer, Hell und Dunkel |
| `sw.js`, `manifest.webmanifest` | Offline-Betrieb und Installation |
| `test/` | Tests zu Regeln und Scheibengeometrie |

Ein Spiel ist eine Liste von Aufnahmen. Der Stand wird bei jeder Anzeige aus dieser Liste berechnet. Dadurch genügt „Rückgängig“, indem der letzte Eintrag entfernt wird.

## Bekannte Grenzen

- Sets sind noch nicht umgesetzt, nur Legs
- Cricket ist noch nicht umgesetzt
- Die Scheibe ist **nicht maßstabsgetreu**: Doppel-, Triple- und Bull-Ringe sind bewusst breiter, damit sie mit dem Finger leichter zu treffen sind
