# Polity Designsystem

[Inventar für Routen, Menüs und Abläufe](design-system-inventory.md) · [Prüfprotokoll](design-system-checks.md) · [Visuelle Prüfung je Route](design-system-route-checks.md)

## Eine Bibliothek, drei App-Designs

In den vorhandenen Profileinstellungen die Darstellung wählen. Earth behält die Polity-ID und die bisherige Auswahl bei leerer Präferenz. Weiß und Glass ergänzen die Auswahl. Hell, Dunkel und System steuern unabhängig davon die Helligkeit. Ein Wechsel ändert die CSS-Variablen am Dokument und funktioniert auch für Portale. Er erzeugt keine neue Route.

| Design | Lesen und Arbeiten                                                                                 | Bedienen                                                                                                                                                    |
| ------ | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Earth  | Warmer Hintergrund, helle Papierflächen, Newsreader und Manrope                                    | Dunkelgrüne Hauptaktion und gedämpfte Akzente                                                                                                               |
| Weiß   | Weiß oder fast Schwarz, kräftige Überschriften, klare sekundäre Schrift, viel freier Raum          | Kontrastreiche Hauptaktion, zurückhaltende Sekundäraktionen und flache Listen                                                                               |
| Glass  | Sanfte Farbverläufe hinter durchscheinenden Gruppenflächen. Volltext und Tabellen bleiben deckend. | Transparente Navigation, Popover, Menüs und passende Dialoge mit Lichtkante und Hintergrundunschärfe. Das Profilmenü erhält einen zusätzlichen Farbverlauf. |

Die gemeinsame Quelle für Form, Material, Zustände und responsive Darstellung ist [design-system.css](../../src/styles/design-system.css). Tailwind verwendet weiter die Farbrollen aus [styles.css](../../src/styles.css). Die [Theme-Definitionen](../../src/features/shared/appearance-theme/presets.ts) unterscheiden den Katalog für die persönliche App-Oberfläche von den sieben bestehenden Studio-Vorlagen. Ein eigener Theme-Slug namens `glass` aktiviert kein Systemmaterial für ein Gruppendesign.

## Was gehört wohin?

- **Canvas** für Überschriften, kurze Einführungen, einfache Listen, Filter, Suchfelder und die Kennzahlen im Wikikopf. Abstand und Schriftgewicht gliedern die Seite.
- **Karte** für eine eigenständig verständliche Vorschau, Medien, vergleichbare Angebote, eigenständige interaktive Objekte oder einen abgegrenzten Warnbereich. Der Dokumenteditor, der aktive Wiki-Reiter und jede eigenständig bearbeitbare Einstellungsgruppe erhalten eine eigene Karte. Im Decision Terminal bildet jedes verschiebbare Modul eine Karte. Die einzelnen Abstimmungen darin trennt eine Linie. Ein Abschnitt in einer Karte benötigt in der Regel keinen zweiten Rahmen.
- **Bedienebene** für Navigation an ihrem bisherigen Ort, schwebende Aktionsleisten, eine kontextbezogene Auswahl und kurze Dialoge. Kein Blur über Formularfeldern, Diagrammen, langen Texten oder der Stimmabgabe. Bei reduzierter Transparenz und ohne Filterunterstützung bleibt die Fläche deckend.
- **Inhaltsgestaltung** für Präsentationen, gezeichnete Karten, Dokumentfarben, Bilder und Studio-Arbeiten. Änderungen an der Oberfläche dürfen diese Inhalte nicht umfärben.

## Form und Interaktion

Für Felder und Schaltflächen gilt ein Radius von 7 px, für Karten 9 px. Runde Profilbilder und typenspezifische Symbole behalten ihre Form. Beim Überfahren ändern sich Rahmen oder Schatten. Die Karte bleibt an ihrem Platz. Die Timeline nutzt dieselben Typfarben und Symbole wie die Suche. Der Name der handelnden Person ergänzt die Quelle, wenn er vorliegt und noch nicht im Titel steht.

Die Regeln für Formulare, Tabellen, Wikis und die Timeline stehen in [content.css](../../src/styles/content.css). Die lokalen Beispieldaten am Ende von [seed.local.sql](../../supabase/seed.local.sql) ergänzen dazu passende Aufgaben, Termine, Beiträge und Abstimmungen.

## Komponenten verwenden

Alle folgenden Pfade sind relativ zu `src/features/shared/ui/`. Der bestehende Aufrufer behält seine IDs, Berechtigungen, Übersetzungen, Handler, Reihenfolge und die fachlichen Zustände.

| Baustein                                                                                 | Einsatz und Zustände                                                                                                                                                                                                                                           |
| ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ui/button`, `layout/ActionBar`                                                          | `default` für die Hauptaktion, `outline` oder `secondary` für Alternativen, `ghost` für leise Bedienung. `destructive` bleibt einer destruktiven Aktion vorbehalten. Icon, Ladezustand, Shortcut, deaktiviert und Tastaturfokus prüfen.                        |
| `ui/input`, `ui/textarea`, `ui/select`, `form/SearchField`                               | Sanfte Hinterlegung, lesbare Beschriftung, Hilfe und vorhandene Validierungsfehler. `data-ui-control` bleibt erhalten, wenn Formulare ein eigenes `data-slot` übergeben. Mobile Textgröße 16 px.                                                               |
| `ui/card`, `layout/Panel`                                                                | `surface="canvas"` für offene Abschnitte ohne zusätzliche Tiefenebene. Den Standard für einzelne Vorschauen verwenden. Warnflächen behalten ihren Zustand.                                                                                                     |
| `collections/EntityListRow`, `collections/EntityMark`                                    | Links die bestehende Typkennzeichnung, daneben Titel und Kontext. Vorhandene Aktionen rechts. Keine neuen Ziele. Das Symbol wird dekorativ gerendert, der Typ bleibt als Text zugänglich.                                                                      |
| `typeahead/TypeaheadResultCard`, `typeahead/TypeaheadSelectedCard`                       | Das Bild hat Vorrang. Die Auswahl ist neutral hinterlegt. Form und kleines Symbol zeigen den Typ. Fokus, Treffer, keine Treffer, Entfernen und lange Namen prüfen.                                                                                             |
| `form/SettingsLayout`, `form/SettingsPanel`, `wiki/InfoTabs`                             | Die horizontal scrollbar bleibende Leiste verwendet dieselben Segmente wie die Benachrichtigungen. Das aktive Segment hebt sich flächig ab. Bestehende Speicherleisten, Fehler- und Gefahrenbereiche bleiben sichtbar.                                         |
| `ui/dialog`, `dialog/DialogShell`                                                        | `adaptive` für kurze Aufgaben. Unter 640 px am unteren Rand, darüber zentriert. `centered` für feste Ausnahmen, `fullscreen` für Vollbildwerkzeuge. Begrenzte Portale bleiben lokal. Kritische Bestätigungen behalten `AlertDialog`, Kontextmenüs ihren Anker. |
| `form/CreateReviewCard`, `navigation/SectionProgressTopBar`, `voting/VoteCastDialogView` | Auswahl sanft hinterlegen und per Umriss und Symbol bestätigen. Fachliche Schritte, Prüfung, Passwort und Versand bleiben beim jeweiligen Ablauf. Übermittlung und Ergebnis sind getrennte Zustände.                                                           |
| `ui/table`, `feedback/FeedbackStates`, `ui/empty`                                        | Tabellen mit ruhigen Linien und gleich breiten Ziffern. Fixierte Aktionen übernehmen die deckende Zeilenfarbe auch bei Auswahl und beim Überfahren. Lade-, Leer- und Fehlermeldungen bleiben im Kontext.                                                       |

```tsx
<Panel surface="canvas">
  <PanelHeader><PanelTitle>{title}</PanelTitle></PanelHeader>
  <PanelContent>{fields}</PanelContent>
</Panel>

<DialogContent presentation="adaptive">
  <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
  {fields}
  <DialogFooter>{actions}</DialogFooter>
</DialogContent>
```

### Entitäten

Die [Symbolzuordnung](../../src/features/shared/logic/entityIcons.ts) ist gemeinsam für Listen, Vorschläge, Timeline und Erstellungsrückblick. Das Shape wird mit `data-entity-mark` auf das vorhandene Symbol oder den Avatar angewandt. Profilkreis, abgerundete Gruppe, Kalenderblatt, gefalteter Antrag und weitere Typen unterscheiden sich auch ohne Farbe. Liegt der lokale Kalendertag in der Terminansicht bereits vor, nutzt ihn das Kalenderblatt. In einer kompakten Zeile ohne Datum bleibt das Kalendersymbol. Bei einer neuen Entität Symbol, vorhandene Typübersetzung und eine unterscheidbare Silhouette prüfen. Erfolg und Fehler werden unabhängig vom Typ angezeigt.

### Masonry

[VirtualSearchGrid](../../src/features/search/ui/VirtualSearchGrid.tsx) leitet die normale Trefferansicht an `useSearchMasonry` mit `usePolityZeroList` und dem Masonry-Layout von Zero Virtual weiter. Die nutzbare Breite der Ergebnisfläche entscheidet. Bei 700, 1040 und 1440 px beginnt jeweils eine weitere Spalte. Die Abstände betragen 16 px. Das Layout misst die tatsächliche Kartenhöhe und verwaltet den oberen und unteren Platz jeder Spalte. 360 px dienen für Masonry als Schätzung. Die kompakte Zeile mit 84 px und die Kartenansicht auf der Landkarte bleiben bei ihrer bisherigen Geometrie.

Bilder innerhalb der vorhandenen Medienposition zeigen. Die Vorschau behält ihren Platz oben rechts. Beim Eintritt per Tab aus der Ergebnisregion zählt die fachliche Reihenfolge der sichtbaren Treffer. Bei PageUp und PageDown kann die Region den Fokus übernehmen, wenn die bisherige Karte aus dem geladenen Fenster verschwindet. Die Mindestseitengröße ist 8. Zero passt das Fenster an Spalten und Höhe an.

## Schrittweise Einführung und Rücknahme

1. Die aktuelle Route im Inventar einordnen und Screenshots von Inhalt, leerem Zustand, Fokus und Fehler sichern.
2. Die [Migration](../../supabase/migrations/20270101000000_app_appearance_themes.sql) für bestehende Installationen vor der Freigabe der Auswahl einsetzen. Frische Datenbanken erhalten dieselben Einträge aus dem Produktions-Seed. Beide Wege verwenden feste UUIDs und veröffentlichte Revisionen. Erst danach die neue App-Version verteilen. Bei älteren PWA-Versionen zuerst prüfen, ob sie unbekannte Theme-IDs als ungültig behandeln.
3. Bestehende Felder, Buttons und Zeilen auf die gemeinsamen Komponenten abbilden. Für die Suche eine lange Überschrift, Medien und fehlende Bilder einschließen.
4. Menüs am Auslöser belassen. Kurze Dialoge in derselben Radix-Instanz an die Bildschirmgröße anpassen. Fokus, Escape, Zurück, Tastatur und Entwurf prüfen.
5. Die bisherigen Wrapper für Wiki und Einstellungen abschnittsweise auf `surface="canvas"` umstellen. Solo-Vorschauen, Warnungen und Speicheraktionen prüfen.
6. Beide Formularvarianten sowie Auswahl, Bestätigung und Fehler bei Abstimmungen mit denselben Daten durchspielen.
7. Bei jeder weiteren Ansichtsgruppe die Aktions- und Routenkataloge prüfen. Die Darstellung in den sechs Kombinationen kontrollieren. Für die Rücknahme einer Layoutänderung die betroffene Variante am Aufrufer zurücksetzen. Bestehende Theme-Datensätze mit Nutzerreferenzen beibehalten.
