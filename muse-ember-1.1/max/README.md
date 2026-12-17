# Reticulated Giraffe — Walking Giraffe in Three.js

Eine realistisch proportionierte Giraffe (Netzgiraffe, *Giraffa reticulata*), die
mit echtem **Pacing-Gang** (beide Beine einer Körperseite schwingen gemeinsam)
durch eine Savanne läuft — komplett prozedural modelliert und animiert, in einer
einzigen HTML-Datei.

## Schnellstart

1. `index.html` im Browser öffnen (Doppelklick genügt — `file://` funktioniert).
2. **Kein Server, kein Build-Schritt, keine Installation nötig.**
3. Voraussetzung: ein moderner Browser mit WebGL- und ES-Module-Support
   (aktuelle Versionen von Chrome, Edge, Firefox oder Safari) sowie eine
   **Internetverbindung** — Three.js wird per CDN geladen (siehe Abhängigkeiten).

## Projektstruktur

| Datei | Inhalt |
| --- | --- |
| `index.html` | Gesamtes Projekt: Styles, UI-Overlays, Import-Map und das komplette Three.js-Programm (ca. 1.600 Zeilen) |
| `README.md` | Diese Dokumentation |

Es gibt **kein** `node_modules`, keine Build-Tools und keine ausgelagerten
Asset-Dateien (Modelle, Texturen, Animationen). Alle Texturen werden zur
Laufzeit auf Canvas erzeugt; die Giraffe und die Savanne entstehen vollständig
aus Code.

## Abhängigkeiten

Three.js ist **nicht lokal installiert**, sondern wird über eine Import-Map
(Zeilen 105–110 in `index.html`) von jsDelivr geladen:

| Bibliothek | Version | Quelle | Zweck |
| --- | --- | --- | --- |
| three | 0.160.0 | `https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js` | Rendering-Engine |
| OrbitControls | 0.160.0 | `three/addons/controls/OrbitControls.js` | Kamera-Steuerung (Orbit/Zoom/Pan) |
| BufferGeometryUtils | 0.160.0 | `three/addons/utils/BufferGeometryUtils.js` | `mergeGeometries` (Grashalme zu einem Mesh verbinden) |

Three.js steht unter der MIT-Lizenz. Darüber hinaus werden ausschließlich
Systemschriften des Browsers verwendet.

## Die Giraffe

### Modellierung (alles prozedural)

- **Koordinatensystem:** `+X` nach vorne (Kopfrichtung), `+Y` nach oben,
  `+Z` zur linken Seite der Giraffe. Die Giraffe läuft an Ort und Stelle
  („Treadmill“), die Umgebung scrollt an ihr vorbei.
- **Rumpf:** Loft aus elliptischen Querschnitten entlang der Körperachse
  (Stationen in `torsoStations`) — mit höherer Schulter als Hüfte, also
  abfallender Rückenlinie. Zusätzliche Ellipsoide bilden Schulterbuckel,
  Brust, Schultern und Hinterhand als Muskelmassen.
- **Hals:** Loft entlang einer Catmull-Rom-Kurve (`loftPath`) mit zur
  Kopfseite hin abnehmendem Querschnitt (Tiefe × Breite).
- **Kopf:** Weiteres X-Loft mit langem Gesicht, dazu separate Teile für
  Schnauze, Kiefer, Ossikone (mit dunklen Knöpfen), Ohren (Ohrmuschel + Innenohr),
  Augen mit Lidringen, Nüstern und Mundlinie (Tube entlang einer Kurve).
- **Beine:** Segmente als Lathe-Geometrien mit muskulösem Profil
  (`legProfiles`: Vorderlauf, Röhrbein, Fessel; Hinterlauf mit Oberschenkel,
  Unterschenkel, Sprunggelenk/Hock und Röhrbein) plus Gelenkkugeln und Hufen.
- **Mähne und Schwanz:** Die Mähne ist ein gezacktes Flachband entlang der
  Halsrückenkante; der Schwanz besteht aus drei verschachtelten Segmentgruppen
  mit dunkler Quasten-Spitze.

### Materialien und Texturen

Alle Texturen werden beim Start auf Canvas erzeugt (deterministisch über einen
Seeded-RNG, `mulberry32`), daher bei jedem Laden identisch:

- **Fellmuster:** Netzgiraffen-Zeichnung — unregelmäßige polygone Flecken in
  Kastanienbraun-Tönen, getrennt durch ein cremefarbenes Netzwerk, mit
  Fellkorn und Haarstrichen; dazu eine passende Bump-Map aus denselben Flecken.
- **Gesicht:** Dieselben Flecken, stark abgeblasst (echte Netzgiraffen haben
  ein fast ungemustertes, helles Gesicht); die Schnauze ist hellcreme.
- **Beine:** Unterhalb von Vorderknie bzw. Hock cremeweiß („Socken“), wie bei
  der Netzgiraffe typisch.
- **Umgebung:** Trockener Savannenboden mit Flecken, Grasstrichen und
  Kieselsteinen; Borke für die Akazien; Blattwerk für Baumkronen und Büsche;
  Radialverläufe für Wolken-Sprites und Staubpartikel.

### Animation und Gangart

- **Kinematik:** Jedes Bein ist eine 3D-FABRIK-IK-Kette (vorne 3 Segmente:
  Schulter → Vorderfußwurzelgelenk → Fessel → Huf; hinten 4 Segmente:
  Hüfte → Knie → Hock → Fessel → Huf). Pole-Hilfspunkte sorgen dafür, dass
  vordere Knie nach vorne und hintere Hocks nach hinten zeigen. Die IK
  arbeitet in Weltkoordinaten, damit die Hüftanker der Körperbewegung
  (Schaukeln/Rollen) folgen, während die Hufe am Boden bleiben.
- **Pacing:** Linke Vorder- und Hinterbeine teilen sich dieselbe Phase,
  rechte Beine die Gegenphase (Hinterbeine jeweils 0,10 rad voraus).
  Fußbahn: Standphase (`STANCE_RATIO = 0,58`) mit linearer Rückführung,
  Schwungphase mit geglätteter (Smootherstep) Vorführung und sinusförmigem
  Anheben. Die Stand-Auslenkung wird aus Schrittlänge und Standanteil
  abgeleitet, sodass die Rücklaufgeschwindigkeit des Standbeins exakt der
  Laufgeschwindigkeit entspricht — **kein Rutschen der Hufe**.
- **Geschwindigkeit:** Schrittlänge `clamp(1,08 + v · 0,36, 1,15, 1,92)` m,
  Schrittfrequenz `v / Schrittlänge`. Starten und Anhalten werden weich
  beschleunigt/abgebremst; beim Anhalten blendet die Animation die Füße in
  eine neutrale Standpose (`standBlend`), statt mitten in der Bewegung zu
  erstarren.
- **Körperdynamik:** Rollen um die Längsachse und seitliches Verlagern im
  Schritt-Takt (typisch für den Pacing-Gang), Heben/Senken mit doppelter
  Schrittfrequenz, Atmung (Rumpf skaliert minimal), Hals- und Kopf-
  Gegenbewegungen zur Blickstabilisierung plus langsames Umschauen.
- **Lebendige Details:** Blinzeln, zufällige Ohrenzuckungen, periodische
  Schwanzschläge, Nüsternblähen im Atemtakt, gelegentliches Wiederkäuen
  (Kieferbewegung) und kleine Staubwölkchen beim Aufsetzen der Hufe.

## Die Savanne

- **Himmel:** Große Kugel mit eigenem Shader (Höhenverlauf + Sonnenglow inkl.
  Tone-Mapping-/Farbraum-Chunks), linearem Nebel warm getönt.
- **Licht:** Warme Sonnen-DirectionalLight mit weichen Schatten (PCFSoft,
  2048er Shadow-Map), Hemisphere-Licht und kühles Fülllicht. Drei Presets —
  **Morning** (Standard), **Midday**, **Golden hour** — blenden Sonne,
  Farben, Nebel und Belichtung weich ineinander über.
- **Landschaft:** Sich wiederholende Umgebung links/rechts der Laufspur:
  Akazien (verzweigter Stamm + flache Schirmkronen aus verformten Kugeln),
  Büsche, Felsen, 850 instanziierte Grasbüschel (je 13 zusammengeführte
  Halme, mit Windschwanken), ferne Hügelkette, Wolken-Sprites und
  fliegende Vögel mit Flügelschlag. Objekte werden hinter der Kamera
  recycelt, sodass der Lauf endlos weitergeht.

## Steuerung

| Eingabe | Aktion |
| --- | --- |
| Ziehen | Kamera um die Giraffe drehen (Orbit) |
| Scrollen | Zoomen |
| Rechte Maustaste ziehen | Kamera schwenken (Pan) |
| Leertaste | Gehen / Anhalten |
| Tasten 1–6 | Kamera-Presets (s. u.) |
| Button „Walk“/„Pause“ | Gehen / Anhalten |
| Slider „Walk speed“ | Laufgeschwindigkeit 0,4–3,0 m/s |
| Checkbox „Auto-orbit“ | Langsame automatische Kamerafahrt |
| Buttons unter „Light“ | Tageszeit wechseln |
| Kamera-Buttons (oben rechts) | Ansichten wechseln (mit weicher Kamerafahrt) |

Kamera-Presets: **¾ view**, **Profile** (ideal, um den Pacing-Gang zu
beobachten), **Front**, **Head close-up**, **Rear ¾**, **Top**.

Unten links zeigt eine **live Fuẞfall-Anzeige** (LH/LF/RH/RF): Punkte
wandern mit der Vor-/Rückbewegung der Füße; orange = Standphase (Boden),
hell und angehoben = Schwungphase. Auf schmalen Bildschirmen (< 760 px)
werden diese Zusatz-Panels ausgeblendet.

## Anpassen

Alles befindet sich in `index.html` und ist ohne Build-Prozess nach dem
Neuladen wirksam:

- **Tempo/Standardgeschwindigkeit:** `value="1.5"` und `min`/`max` am
  Slider `#speedRange`.
- **Gangbild:** `STANCE_RATIO`, Schrittlängen-Formel in `animate()`,
  Fußbahn in `updateLeg()`, Pol-Richtungen in `makeLeg()`.
- **Proportionen:** `torsoStations`, Hals-Kontrollpunkte und Radien
  (`neckControls` in `loftPath(...)`), `headStations`, `legProfiles` und
  die Array-Werte in `legProfiles`/`makeLeg()` für Segment-Profile.
- **Fellmuster:** Fleck-Größen/Farbpalette in `buildCoatCanvases()`;
  Gesichts-Verblassung über `globalAlpha = 0.38` beim Zeichnen der
  Gesichtstextur.
- **Lichtstimmungen:** `envPresets` (Sonnenrichtung, Farben, Nebel,
  Belichtung); **Kamera-Presets:** `viewPresets`.

## Fehlerbehebung

- **Der Ladebildschirm („Growing the savanna…“) verschwindet nicht:**
  Meist fehlt die Internetverbindung oder der Zugriff auf `cdn.jsdelivr.net`
  ist blockiert — Three.js wird von dort geladen. Nach ca. 7 Sekunden
  erscheint ein entsprechender Hinweis.
- **Leere Seite / WebGL-Fehler in der Konsole:** Der Browser muss WebGL
  unterstützen (Hardwarebeschleunigung aktivieren) und Import-Maps
  unterstützen (alle aktuellen Browser tun dies).
- **Die Seite muss nicht über einen Server geöffnet werden:** Das direkte
  Öffnen per `file://` funktioniert, weil die Bibliothek über HTTPS
  (mit CORS-Freigabe) nachgeladen wird.

## Verifikation

Während der Entwicklung wurde die Seite per Headless-Chrome über `file://`
geprüft und per Screenshot kontrolliert: ¾-Ansicht, Profil (Gehphasen),
Front, Kopf-Nahaufnahme, Rear-¾, Golden-Hour-Preset, Maximaltempo
(10,8 km/h) sowie Pause → Stopp in natürlicher Standpose. Ergebnis:
keine JavaScript-Fehler (lediglich die üblichen
Software-Rendering-Leistungshinweise des Headless-Browsers).

## Grenzen

- Die Giraffe ist **prozedural stilisiert-realistisch** modelliert, kein
  fotografisches Abbild; Bäume und Büsche sind bewusst stilisierte
  Low-Poly-Formen.
- Die Giraffe läuft auf einer geraden Spur ohne Kurven, Hindernisse oder
  Interaktion mit der Umgebung.
- Einzige externe Abhängigkeit ist das Three.js-CDN (Internet erforderlich).

## Speed

8 min (344 token/s)