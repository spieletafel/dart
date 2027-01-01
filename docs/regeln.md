# Regeln der Umsetzung

Diese Datei beschreibt, wie die App die Regeln auslegt. Wo es mehrere Hausregeln gibt, steht hier die gewählte Variante.

## X01

- Start: 301, 501 oder 701 Punkte. Jedes Leg beginnt mit dem Startwert
- **Einstieg**
  - *Single-in*: jeder Pfeil zählt
  - *Double-in*: Pfeile zählen erst, nachdem ein Doppel (inkl. Doppel-Bull 50) getroffen wurde. Vorher zählt der Pfeil nichts, wird aber mitgezählt
- **Ausstieg**
  - *Single-out*: genau 0 beendet das Leg, jedes Feld ist erlaubt
  - *Double-out*: 0 nur mit einem Doppel oder Doppel-Bull
  - *Master-out*: 0 mit Doppel oder Triple
- **Überworfen** (Überwerfen): Die Aufnahme zählt 0 Punkte und der Stand bleibt wie am Anfang der Aufnahme. Das gilt auch für das Öffnen mit Double-in. Eine Aufnahme ist überworfen, wenn
  - der Rest unter 0 fällt,
  - bei Double- oder Master-out der Rest genau 1 wird (mit 1 Punkt ist nicht zu beenden),
  - bei 0 ohne passenden Ausstieg getroffen wird
- Nach einer überworfenen Aufnahme geht der Anwurf weiter. Die übrigen Pfeile der Aufnahme entfallen
- Leg gewonnen: Wer 0 mit gültigem Ausstieg erreicht. Das Spiel endet mit der eingestellten Zahl an Legs
- Anwurf: Im ersten Leg beginnt Spieler 1. Jedes Leg wandert der Anwurf um einen Spieler weiter

## Around the Clock

- Ziele: 1 bis 20, optional danach Bull
- Ein Pfeil zählt, wenn Feld und gewählter Ring passen. Ring-Regel: beliebig, nur Single, nur Double oder nur Triple
- Mehrere Ziele pro Aufnahme sind möglich. Nach dem letzten Ziel entfallen die restlichen Pfeile
- Wer zuerst alle Ziele erreicht, gewinnt

## Cricket

- Felder: 15, 16, 17, 18, 19, 20 und Bull
- Ein Treffer setzt eine Marke, Single = 1, Double = 2, Triple = 3. Drei Marken schließen das Feld (Anzeige: `/`, `X`, `⊗`)
- Trifft man ein Feld, das man schon zu hat, aber ein Gegner noch nicht, gibt das Punkte des Feldes (Bull = 25). Double Bull zählt zwei Marken
- Ohne Cut-Throat: die Punkte gehen an den Werfer. Gewonnen hat, wer alle Felder zu hat und mindestens so viele Punkte wie jeder Gegner
- Mit Cut-Throat: die Punkte gehen an die Gegner. Gewonnen hat, wer alle Felder zu hat und die wenigsten Punkte hat
- Felder unter 15 und Fehlwürfe zählen nicht

## Count-Up

- Es werden alle Pfeile gezählt. Gespielt werden 8, 10 oder 12 Runden, jeder Spieler wirft je Runde einmal
- Gewonnen hat die höchste Summe. Bei Gleichstand gibt es kein Stechen, beide werden genannt

## Killer

- Jeder Spieler bekommt zu Beginn eine eindeutige, zufällige Zahl von 1 bis 20. Beim Rückspiel werden die Zahlen neu verteilt
- Wer das Double der eigenen Zahl trifft, wird Killer. Vorher zählen andere Treffer nicht
- Als Killer kostet jedes Double der Zahl eines lebenden Gegners ein Leben. Eigene Zahlen werden nicht gezählt
- Wer keine Leben mehr hat, scheidet aus. Der letzte Überlebende gewinnt. Ausgeschiedene Spieler werden übersprungen

## Shanghai

- Runde r zählt das Feld r (1 bis 7 oder 1 bis 20). Pro Treffer des Rundenfeldes gibt es die Punkte des Rings
- Single, Double und Triple des Rundenfeldes in einer Aufnahme ist ein **Shanghai** und gewinnt das Spiel sofort
- Ohne Shanghai gewinnt nach der letzten Runde die höchste Summe

## Checkout-Vorschläge

Der Vorschlag ist der Weg mit den wenigsten Pfeilen. Bei gleicher Anzahl steht das höchste Feld vorn. Zahlen wie 169 haben keinen Weg mit drei Pfeilen und zeigen keinen Vorschlag.

## Statistik

- **Ø / 3 Pfeile**: Punkte geteilt durch Pfeile, mal 3. Überworfene Pfeile zählen als Pfeile mit 0 Punkten
- **Höchste Aufnahme**: höchste Punkte einer gültigen Aufnahme
- **180er**: Aufnahmen mit drei Pfeilen und 180 Punkten
