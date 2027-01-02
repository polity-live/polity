# Prüfbefund zum Designsystem

[Komponenten und Migration](design-system.md) · [Routen- und Ablaufmatrix](design-system-inventory.md) · [Farbwerte mit eigener Funktion](design-system-colors.md)

## Umfang

Die Prüfung erfolgte lokal mit Vite, Zero und Supabase. Es gab keinen Produktiv-Rollout und keinen Datenbank-Reset. Die App-Migration lief mehrmals auf der vorhandenen lokalen Datenbank. Die neun veröffentlichten Definitionen wurden mit den TypeScript-Presets verglichen. Der SQL-Block für neue Installationen ist mit der Migration identisch. Ein vollständiger Neuaufbau einer leeren Datenbank wurde nicht ausgeführt.

| Bereich            | Ergebnis                                                                                                                                                                                                                                                                                                                                     |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Struktur           | 119 UI-Routen im Inventar sind im Katalog mit insgesamt 162 Routen einschließlich API enthalten.                                                                                                                                                                                                                                             |
| Aktionen           | Alle 2.769 Einträge behalten Schlüssel, fachliche ID, Handler, Rollen, Zustände und Testzuordnung. Geändert sind Quellpositionen und technische Zuordnungen, darunter neun abgeleitete Deklarationsschlüssel. Die Zuordnung der Sichtbarkeitsauswahl und der beiden Listenwerkzeuge wurde nach den Klassenänderungen aktualisiert.           |
| Verantwortlichkeit | 2.515 Aktionen, keine offenen Altzuordnungen. Neun kritische Prozesse, 18 kritische Aktionen und keine positionsbasierten E2E-Locators im Katalogcheck.                                                                                                                                                                                      |
| Code               | TypeScript und Oxlint bestanden. Die erste große Testauswahl umfasste 187 Dateien mit 1.128 bestandenen Tests. In zwei ergänzenden Läufen bestanden 223 und 42 Tests. Die Auswahlen überschneiden sich.                                                                                                                                      |
| Theme              | Auswahl im Profil, Systemmodus, Wiederherstellung nach dem Laden, Farben und Kontrast der Presets, Trennung von Studio. Der Playwright-Test für gespeicherte Präferenzen lief in Chromium auf Desktop und mobil.                                                                                                                             |
| Navigation         | Aufruf und Schließen der schwebenden Navigation, Sprache über Zeiger, mobiles Neuladen, Wechsel am Desktop-Breakpoint.                                                                                                                                                                                                                       |
| Suche              | Filter, Scrollen und Wechsel der Ansichten. Der Masonry-Test bestand bei 390, 880, 1280, 1760 und wieder 390 px. Er prüft die Spaltenanzahl, variable Kartenhöhen, Überschneidungen und die ID des ersten Treffers. Tastatur mit PageDown, PageUp und Tab auf Desktop und mobil, einschließlich Auslagern eines zuvor fokussierten Treffers. |
| Erstellen          | Minimaler Termin und minimale Aufgabe, Vorschau einer Aufgabe als Einzelseite und Karussell.                                                                                                                                                                                                                                                 |
| Abstimmen          | Namentliche Abstimmung mit zwei Akteuren bis zum gespeicherten Ergebnis sowie geheime indikative Wahl.                                                                                                                                                                                                                                       |

## Visuelle Prüfung der 119 Einträge

[Verzeichnis mit allen Routen](design-system-route-checks.md) · [Komponenten und Flächen](design-system.md)

Die lokale Galerie in `output/abnahme/index.html` zeigt alle 119 Routeneinträge. Jede Zeile öffnet die Aufnahmen mit 390 × 844 und 1440 × 1000 Pixeln für Weiß, Earth und Glass in Hell und Dunkel. Das ergibt 1.428 Aufnahmen. Weitere 36 Aufnahmen zeigen die Stimmabgabe vor der Auswahl, nach der Auswahl und bei der PIN-Abfrage. Die Galerie liegt außerhalb der App. Die Navigationsziele der App bleiben unverändert.

### Was geprüft wurde

- Die Prüfung ordnet 100 Ansichten, 13 Weiterleitungen und sechs übergeordnete Rahmen zu. Ein Rahmen wird zusammen mit einer eingebetteten Seite geprüft. Die Weiterleitung wird über ihren alten Pfad ausgelöst und am Ziel erfasst. Deshalb können zwei Aufnahmen denselben Inhalt zeigen.
- Die Bildserie verwendet lokales Chromium, lokale Testdaten und reduzierte Bewegung. Aktives Design, Helligkeit und Dokumentbreite wurden je Aufnahme kontrolliert. Fehlerhafte Themewechsel, leere Platzhalter und noch laufende Ladevorgänge wurden erneut aufgenommen. Die Sichtprüfung verwendet Vergleichsbögen für alle Varianten und Einzelbilder für Detailfragen.
- Die Nacharbeit umfasst die Kontur gewählter Antworten, lesbare Nachrichtenköpfe, einheitliche Werkzeuge, die Autorenzeile der Blogsuche, die Ausrichtung des Stimmzettels und schmale Mitgliedertabellen. Horizontale Tabellen und Schrittleisten bleiben innerhalb ihres eigenen Bereichs scrollbar. Die Aktionsspalte bleibt angeheftet.
- Für die erneute Komponentenprüfung bestanden 185 Tests in 25 Dateien. Zwei gezielte Nachprüfungen umfassten 78 und 56 Tests mit Überschneidungen.
- Im großen Browserlauf bestanden zwölf Fälle direkt. Drei optionale Bildtests für die frühere Stichprobe blieben ohne gesetzte Umgebungsvariable deaktiviert. Die beiden zunächst fehlgeschlagenen Fälle zur Antragsweiterleitung und Netzwerkfreigabe bestanden jeweils im separaten Wiederholungslauf. Der Test zur variablen Höhe der Suchtreffer bestand. Eine namentliche Abstimmung mit zwei Konten wurde separat bis zum gespeicherten Ergebnis ausgeführt.
- Der Test der Anmelderückkehr verwendet keinen gültigen Code. Die Einladungsroute zeigt einen ungültigen Link. Der Stream führt ohne Livesendung in die Agenda. Die 3D-Ansicht zeigt den Editor ohne Bauobjekte. Bei den Werkzeugen der Gestaltungsansichten sind die Dokumentfarben und Medien unabhängig vom App-Design.

Die Sichtprüfung gilt je Route für den dokumentierten Zustand. Das jeweilige ergänzende Prüfkriterium im lokalen Markdown-Verzeichnis beschreibt weitere Zustände und Interaktionen. Aus den Aufnahmen ergibt sich keine vollständige Prüfung aller Rollen, Menüs und einzelnen Aktionen.

## Erste Stichprobe mit acht Ansichten

Alle vier Browserprüfungen in `e2e/design-system.e2e.spec.ts` bestanden. Für acht Ansichten liegen je sechs Varianten in zwei Größen vor, insgesamt 96 Aufnahmen. Die Glass-Aufnahmen wurden nach Anpassung der Transparenz erneut geprüft. Das lokale Verzeichnis `output/design-vergleich/` enthält den Index und die Bilder mit lokalen Testdaten und wird nicht eingecheckt. Einzelne Startseiten und Menüs zeigen einen Ladezustand.

## Kritische Prozessabdeckung

| Prozess                                      | Browserfall                                                                 |
| -------------------------------------------- | --------------------------------------------------------------------------- |
| Gruppe erstellen                             | `e2e/create/group.e2e.spec.ts`                                              |
| Netzwerk und Freigabe                        | `e2e/critical/network-linking.e2e.spec.ts`                                  |
| Termin erstellen                             | `e2e/create/event.e2e.spec.ts`                                              |
| Antrag mit Zielgruppe erstellen              | `e2e/create/amendment.e2e.spec.ts`                                          |
| Antrag bearbeiten und neu laden              | `e2e/critical/amendment-editing-forwarding.e2e.spec.ts`                     |
| Antrag zwischen Gruppen weiterleiten         | `e2e/critical/amendment-editing-forwarding.e2e.spec.ts`                     |
| Termin und ersten Tagesordnungspunkt starten | `e2e/critical/agenda-event-start.e2e.spec.ts`                               |
| Stimmen und Wahlen                           | `e2e/named-vote.e2e.spec.ts` und `e2e/critical/voting-election.e2e.spec.ts` |
| Mitglieder und Mitwirkende einladen          | Beide Einladungsfälle in `e2e/critical/invitations-requests.e2e.spec.ts`    |

Alle neun Prozesse wurden in Chromium auf dem Desktop erfolgreich durchlaufen, teils in Einzelwiederholungen. Bei paralleler Last überschritt die Finalisierung eines Antrags zunächst das Zeitlimit der bestehenden Prüfung. Der Einzeltest bestand unverändert. Auch der Präferenztest musste nach einem Timeout bei der Anmeldung wiederholt werden. Die App erhielt dafür keine längeren Timeouts.

## Reproduktion

Die Standardprüfungen im Repository sind `pnpm run typecheck`, `pnpm run lint`, `pnpm run test:routes`, `pnpm run test:ui-actions` und `pnpm run test:action-catalog`. Für diesen Lauf wurden die installierten lokalen CLIs direkt verwendet. Die Browserfälle verwenden ausschließlich lokale Testkonten. Bei HTTP 429 vom Zero-Statistikendpunkt wurde lokal die Verbindung über Keepalive und die Replikationsbereitschaft über die Datenbank geprüft. Die reguläre Startprüfung des Projekts bleibt bestehen.

Für die Bildprüfung mit einem eingerichteten lokalen Teststack unter PowerShell wird `POLITY_UI_SHOTS` nur im Testprozess gesetzt.

```powershell
$env:POLITY_UI_SHOTS = 'after'
pnpm exec playwright test -c playwright.local-stack.config.ts --project=chromium-desktop --workers=1 e2e/design-system.e2e.spec.ts
Remove-Item Env:POLITY_UI_SHOTS
```

Der Bildtest verwendet das bestehende Profilmenü. Er wählt die Gestaltung, kontrolliert die Speicherung und wechselt die emulierte Systemhelligkeit. Er nimmt Profil, Suche, Gruppen-Wiki, Aufgabe, Mitteilungen, Startseite, Menü und Dokumentdialog mit 390 und 1440 px Breite auf. Das Dialogbeispiel prüft auch den unteren Abschluss bei 600 px Höhe, Fokus, Texteingabe nach Größenänderung und Escape. Das Skript erstellt Aufnahmen für die Sichtkontrolle. Es gibt keine automatische Freigabe über einen Pixelvergleich.

## Grenzen

- Die Serien zeigen den aktuellen Stand. Ein historischer Bildsatz für jeden Rollenzustand und jede Fehlersituation liegt nicht vor.
- Mobilprüfungen liefen in Chromium mit emulierten Größen und Touch-Profilen. Echte iOS-Tastaturen, VoiceOver, Safari, eingebettete WebViews und eine installierte PWA mit alter Version bleiben gesonderte Abnahmefälle.
- Cache- und Fehlerprüfungen decken lokale Zustände ab. Ein vollständiger Offline-Start und die Synchronisierung zweier unterschiedlicher PWA-Versionen wurden nicht auf zwei Geräten geprüft.
- Erhaltene Farben von Medien, Projektinhalten, Geodaten und Dokumenten sind im Farbprotokoll aufgeführt. Eine projektweite automatische Barrierefreiheitsfreigabe liegt nicht vor.
