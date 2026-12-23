# Maschinentypen

Automatisch aus `source/src/scene/types.js` erzeugt. `port` ist der Anschluss am 3D-Modell, `port2` der am Symbol, falls er anders heißt.

| `type` | Maschine | Symbolgröße | Ports in 3D (Richtung) | Ports am Symbol (Versatz zur Mitte) | Typische Lebensdauer | Optionen |
|---|---|---|---|---|---|---|
| `tower` | Cooling tower | 124 × 150 | hot (z), cold (z) | hot (30, 66), cold (-30, 66) | 9 Jahre |  |
| `pump` | Centrifugal pump | 62 × 62 | in (-x), out (y) | in (-29, 0), out (0, -29) | 4 Jahre | `flip` spiegelt das Symbol |
| `chiller` | Chiller | 154 × 108 | cwi (-x), cwo (x), cho (-x), chi (x) | cwi (5, -52), cwo (-45, -52), cho (5, 52), chi (75, 30) | 6 Jahre |  |
| `tank` (Behälter) | Tank | 84 × 186 | front (z), left (-x), right (x), top (y), gas (x) | top (0, -90), bot (0, 90), botL (-20, 88), botR (20, 88), left (-40, 60), left2 (-40, 20), gas (40, -40), right (40, 40) | 60 Jahre | `R` Radius, `h` Höhe, `fy`/`ly`/`ry`/`gy` Höhe der Anschlüsse vorne/links/rechts/Gas, `w2`,`h2` Symbolgröße, `rail` |
| `hx` | Plate heat exchanger | 124 × 114 | hi (-x), ho (-x), co (x), ci (x) | hi (-60, -35), ho (-60, 35), co (60, -35), ci (60, 35) | 14 Jahre |  |
| `racks` | Server hall | 184 × 194 | in (x), out (-x) | in (-90, -60), out (30, -95) | zählt nicht als Ausfallteil | `n` Anzahl Schränke |
| `reactor` (Behälter) | Bioreactor | 156 × 330 | feed (-x), dose (-x), air (z), ji (x), jo (x), drain (-z), vent (y) | feed (-75, -90), dose (-75, -130), air (-30, 146), drain (30, 146), ji (75, 60), jo (75, -60), vent (40, -136) | 10 Jahre | `R` |
| `compressor` | Compressor | 74 × 74 | in (-x), out (x) | in (-35, 0), out (35, 0) | 1,8 Jahre |  |
| `filter` | Sterile filter | 64 × 84 | in (-x), out (x) | in (-30, 0), out (30, 0) | 5 Jahre |  |
| `centrifuge` | Centrifuge | 94 × 94 | in (y), out (x) | in (0, -45), out (45, 0) | 2,5 Jahre |  |
| `column` (Behälter) | Distillation column | 84 × 604 | feed (-x), vap (y), reflux (x), boil (-x), bot (z) | feed (-40, -20), vap (0, -300), reflux (40, -220), boil (-40, 180), bot (0, 300) | 45 Jahre | `R` |
| `stx` | Shell and tube exchanger | 76 × 76 | st (y), sb (z), ti (-x), to (-x) | st (-36, 0), sb (36, 0), ti (0, 36), to (0, -36) | 12 Jahre | `y` Höhe, `flip` |
| `hdrum` (Behälter) | Reflux drum | 166 × 68 | top (y), bot (-y) | top (0, -32), bot (0, 32) | 50 Jahre | `y` Höhe |
| `stack` | Electrolyser stack | 164 × 74 | power (-x), h2 (x), o2 (x), lye (x) | power (-80, 0), h2 (80, -24), o2 (80, 0), lye (80, 24) | 7 Jahre |  |
| `transformer` | Transformer and rectifier | 104 × 104 | out (x) | out (50, 0) | 35 Jahre |  |
| `demin` | Water treatment | 114 × 104 | out (x) | out (55, 0) | 6 Jahre |  |
| `dryer` | Gas dryer | 104 × 114 | in (-x), out (x) | in (-50, 0), out (50, 0) | 8 Jahre |  |
| `bullets` (Behälter) | Hydrogen storage | 166 × 156 | in (z) | in (-80, 0) | 60 Jahre |  |
| `generic` | Unknown machine | 104 × 84 | left (-x), right (x), top (y) | left (-50, 0), right (50, 0), top (0, -40) | 8 Jahre (angenommen) |  |

`frame` (Stahlbühne) und `rack` (Rohrbrücke) sind reine Kulisse der vier Beispielanlagen. Bei importierten Zeichnungen fehlen sie, das ist in Ordnung.

Absperrventile und Regelventile sind keine Maschinen, sondern stehen in `valves`. Regelventile mit `tag` zählen mit 8 Jahren als Ausfallteil.
