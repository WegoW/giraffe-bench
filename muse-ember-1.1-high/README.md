# Laufende Masai-Giraffe in Three.js

Eine realistisch proportionierte, laufende Giraffe als interaktive 3D-Szene — komplett in einer einzigen HTML-Datei, ohne Server, Build-Schritt oder Installation.

## Start

Die Szene läuft direkt durch Öffnen der Datei im Browser:

1. `index.html` doppelklicken (oder per Rechtsklick → „Öffnen mit“ → Browser).
2. Fertig — kein `npm install`, kein lokaler Server, kein Build nötig.

**Voraussetzungen**

- Moderner Browser mit WebGL-Unterstützung (aktuelles Chrome, Edge, Firefox oder Safari).
- Internetverbindung: Die Three.js-Bibliothek (Version 0.160.0) wird per Import Map von unpkg geladen. Alle Grafiken, Texturen und Modelle werden dagegen lokal/prozedural erzeugt — es werden keine weiteren Dateien oder Assets benötigt.

> Falls nur der Ladebildschirm („Loading the savanna…“) zu sehen ist, fehlt in der Regel die Internetverbindung für das CDN oder WebGL ist deaktiviert. In der Browser-Konsole erscheint dann eine Fehlermeldung.

## Steuerung

| Eingabe | Aktion |
|---|---|
| Ziehen mit der Maus / Finger | Kamera um die Giraffe drehen (Orbit) |
| Mausrad / Pinch-Geste | Zoomen |
| `❚❚ Pause` / `▶ Walk` | Animation anhalten / fortsetzen |
| Schieberegler `Speed` | Laufgeschwindigkeit, 0,45× bis 1,8× |
| `Hero` | Standardansicht: Drei-Viertel-Ansicht von vorn-seitlich |
| `Side gait` | Seitenansicht zur Beobachtung des Gangbilds |
| `Front` | Frontalansicht |
| `Head` | Nahansicht von Kopf und Hals |
| `Labels` | Anatomie-Beschriftungen ein-/ausblenden |
| `Auto-orbit` | Automatische Kamerafahrt aktivieren |

Per Klick auf die Szene wird eine laufende Kamera-Animation abgebrochen; die Kamera lässt sich danach frei steuern.

## Die Giraffe

Die Giraffe ist vollständig prozedural modelliert (keine externen 3D-Modelle):

- **Körper:** Geformte Torso-Geometrie mit tiefer Brust, hoher Widerristpartie und zum Hinterteil abfallender Rückenlinie.
- **Hals & Kopf:** Lange, elliptisch geformte Halsgeometrie, Kopf mit Schädel, Gesichtsbrücke, Schnauze, Kiefer, Augen mit Lidern, Nüstern, Mundlinie, Ohren mit hellem Innenohr sowie hautbedeckte Ossikonen (Hörner) mit dunklen Büscheln an den Spitzen.
- **Fellmuster:** Die Masai-Fleckenzeichnung entsteht auf einer Canvas-Textur: unregelmäßige braune Polygone, getrennt durch ein cremefarbenes Netz, dazu feine Körnung und dezente Falten. Auch Kopf-, Bein- und Fellfarben werden prozedural generiert.
- **Beine:** Gespaltene Hufe mit zwei Zehen; die Unterschenkel sind wie bei echten Giraffen deutlich heller („Socken“).
- **Mähne & Schwanz:** Kurze dunkle Mähnenbüschel entlang von Hals und Rücken sowie ein dünner Schwanz mit dunklem Schopf.

## Gangbild (Pacing)

Giraffen „passen“ — ein besonderes Gangbild unter den Huftieren:

- Beide Beine **derselben Körperseite** schwingen gemeinsam vor, dann folgt die andere Seite (die Hinterbeine schlagen jeweils minimal vor den Vorderbeinen derselben Seite auf).
- Der Körper rollt dabei sichtbar zur Stützseite, wippt zweimal pro Zyklus und verlagert sein Gewicht seitlich.
- Hals und Kopf nicken gegenläufig zum Rumpf; der Kopf hält seine Orientierung zusätzlich gegen Roll- und Nickbewegungen des Körpers stabil (Blickstabilisierung).

**Technische Umsetzung des Laufs**

- Jedes Bein folgt einer vorgegebenen Fußtrajektorie: 62 % Stützphase (Fuß steht fest auf dem Boden und bewegt sich relativ zum Körper nach hinten) und 38 % Schwungphase (Bogen nach vorn mit angehobenem Huf und Zehenabrollen).
- Die Gelenkstellungen werden per **FABRIK-IK** (Forward-And-Backward-Reaching Inverse Kinematics) aus dieser Trajektorie berechnet, mit anatomisch plausiblen Startpositionen: Der Ellenbogen liegt zurück an der Brust, das Vorderfußwurzelgelenk (Karpus) schiebt beim Anheben nach vorn, der Oberschenkel bleibt weitgehend in der Rumpfsilhouette, und der Sprunggelenkknochen (Hock) zeigt nach hinten.
- Schrittlänge ca. 1,61 m bei einer Grundgeschwindigkeit von 1,35 m/s; die Geschwindigkeit wird über den Regler angepasst, wobei die Fußtrajektorien automatisch mit der Bodenbewegung synchron bleiben (kein „Fußrutschen“ in der Stützphase).
- Beim Aufsetzen der Hufe entstehen kleine Staubwolken.

**Weitere Animationen**

- Atmung (Brustkorb hebt sich), leichtes Flare der Nüstern.
- Unregelmäßige Ohrbewegungen und -flicks, gelegentliches Blinzeln.
- Pendelnder Schwanz mit gelegentlichem Wedeln; langsame Kopfdrehung („Umschauen“).

## Umgebung

- Savanne bei warmem Nachmittagslicht: Dreieck-Textur-Boden mit Flecken, Rissen und Kieseln, linearer Nebel und ein Farbverlaufshimmel (Shader-Dome) mit Wolkenfeldern.
- Akazien mit schirmförmiger Krone, Sträucher, Felsen und Termitenhügel ziehen an der laufenden Giraffe vorbei und werden am Hintergrund wieder neu platziert (Endlos-Lauf durch „Treadmill“-Bewegung der Welt).
- 380 instanzierte Grasbüschel (jeweils mehrere gebogene Halme), ferne Hügel am Horizont.
- Weiche Schatten (PCF Soft Shadow Mapping), ACES-Filmic-Tonemapping und sRGB-Ausgabe.

## Technik im Überblick

| Punkt | Detail |
|---|---|
| Datei | Eine einzige `index.html` (HTML, CSS, JavaScript) |
| Rendering | Three.js 0.160.0 (ES-Modul per Import Map von unpkg) |
| Add-ons | `OrbitControls`, `mergeGeometries` (BufferGeometryUtils) |
| Modelle | Komplett prozedural aus Grundkörpern (Kugeln, Zylindern, Kegeln) modelliert und verformt |
| Texturen | Sämtlich per Canvas 2D zur Laufzeit erzeugt; keine Bilddateien nötig |
| Animation | Eigene Gang-Engine mit FABRIK-IK, keine Animationsdateien |
| Licht | Directional Light (Sonne, mit Schatten) + Hemisphere-/Fill-Light |
| Auflösung | Pixel-Ratio bis 2, responsives Resize-Verhalten |

## Projektstruktur

```
.
├── index.html   # Gesamte Anwendung: Szene, Giraffe, Gang-Engine, UI
└── README.md    # Diese Dokumentation
```

Innerhalb von `index.html` ist der Code in Abschnitte gegliedert: Renderer/Szene/Kamera, Himmel & Licht, prozedurale Texturen, Hilfsfunktionen (Knochen-/Kugel-Geometrien), Giraffenbau (Torso, Hals, Kopf, Schwanz, Beine), Umgebung (Bäume, Gras, Staub), Gangbild & IK, Beschriftungen, Kamera-Presets, UI und die Animationsschleife.

## Anpassungsmöglichkeiten

Die wichtigsten Stellschrauben befinden sich direkt im Quelltext von `index.html`:

- **Laufgeschwindigkeit:** `BASE_SPEED` (Standard: 1,35 m/s) und der Wertebereich des Sliders (`min`/`max` am `input#speed`).
- **Gangbild:** `STANCE` (Anteil der Stützphase, Standard 0,62), Schrittlänge über die Amplituden `A` in den Bein-Konfigurationen (`makeLeg`) sowie Segmentlängen `L.lens` der IK-Ketten.
- **Kamera-Presets:** Das Objekt `views` mit Positionen für Hero-, Seiten-, Front- und Kopfansicht.
- **Fellzeichnung:** Funktion `hideCanvas` (Farbpalette, Anzahl und Größe der Flecken) sowie die Materialien `hideMat`, `bodyMat`, `headMat`, `creamMat`.
- **Licht & Stimmung:** Sonnenposition/-intensität, `scene.fog` und der Himmels-Shader lassen sich an Sonnenuntergang oder Mittagslicht anpassen.

## Hinweise

- Die Giraffe läuft technisch „auf der Stelle“; die Welt bewegt sich mit exakt abgestimmter Geschwindigkeit nach hinten, sodass kein Unterschied zu einer Vorwärtsbewegung sichtbar ist und die Kamera stets optimal ausgerichtet bleibt.
- Die Szene wurde per direkter `file://`-Öffnung im Browser getestet (ohne Server) und läuft in aktuellen Chromium-Browsern fehlerfrei.
- Für das verwendete Three.js gilt dessen eigene MIT-Lizenz; für diese Datei ist keine eigene Lizenz angegeben.

## Speed

8 min (378 token/s)