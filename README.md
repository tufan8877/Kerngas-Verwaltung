# KERNGAS Service Manager – Verwaltungs-Panel

Eigenständiges Kerngas-Panel in TypeScript, React, Express, Drizzle und PostgreSQL (Supabase).
Technische Grundlage und einige UI-Komponenten stammen aus der bestehenden Notprofi24-Verwaltung.
**Es werden keinerlei Kundendaten, Zugangsdaten oder Datenbanktabellen von Notprofi24 importiert.**

## Module dieser ersten Version
- Geschützter Admin-Login und Sitzungen in PostgreSQL
- Dashboard, Kunden, Gasgeräte und technische Dokumentation
- Serviceaufträge, Arbeitsberichte als PDF, zwei Unterschriften am Touchscreen
- Wartungsverträge und fällige Wartungen
- Rechnungsentwürfe, fortlaufende Rechnungsnummern bei Ausstellung, 20 % USt. oder Kleinunternehmerregelung
- Teilzahlungen (Bar/Karte/Bank), offene Forderungen, nachvollziehbare Stornierung unbezahlter Rechnungen
- Ausgaben, Zahlungsjournal, Jahresauswertung und CSV-Export
- Privat gespeicherte Kunden-/Gerätefotos und Belege via Supabase Storage (optional)

**WICHTIG: Vorproduktive Testversion.** Keine RKSV-Kasse, keine FinanzOnline-Schnittstelle,
keine rechtsverbindliche UVA, kein vollständiges GoBD-/BAO-konformes Archivsystem, keine
automatische Bankintegration, keine Steuerberatung. Der rechnerische Geldfluss ist kein
steuerlicher Gewinn und ersetzt keine professionelle Buchhaltung.

## Einrichtung
1. Neues, **separates Supabase-Projekt** in einer EU-Region anlegen. Nicht die Notprofi24-Datenbank verwenden.
2. In Render einen Web Service auf Basis dieses Repositorys anlegen.
3. Render-Variablen setzen: `DATABASE_URL` (PostgreSQL URI aus *Kerngas*-Supabase),
   `ADMIN_EMAIL`, `ADMIN_PASSWORD` (lang und einzigartig), `SESSION_SECRET` (>=32 Zeichen),
   `NODE_ENV=production`, `DB_SSL=true`.
4. Einmal **vor dem ersten App-Start** Schema einrichten:
   ```bash
   npm install
   DATABASE_URL="postgresql://..." DB_SSL=true npm run db:push
   ```
   Das Schema verwendet ausschließlich Tabellen mit `kg_`-Präfix und eine eigene
   `kg_user_sessions`-Tabelle. Das ist **kein** Ersatz für eine eigene Datenbank.
5. In Render: Build `npm install && npm run build`, Start `npm start`.
6. Im Panel Einstellungen ausfüllen: vollständiger Geschäftsname und Anschrift,
   Steuermodus, Rechnungspräfix, Kontodaten. Vor der ersten Rechnung mit der
   tatsächlichen Steuerpflicht und den österreichischen Pflichtangaben abgleichen.
7. Optional Dateiarchiv: Supabase Storage Bucket **kerngas-private** erstellen,
   **Private** einstellen, Render-Variablen `SUPABASE_URL` und
   `SUPABASE_SERVICE_ROLE_KEY` ausschließlich in Render hinterlegen.
   Niemals in React/Vite oder in GitHub eintragen.

## Lokale Entwicklung
```bash
npm install
npm run db:push
npm run build
npm run dev
```
Die gebaute Oberfläche läuft unter http://localhost:10000.
Bei Änderungen am Frontend `npm run build` wiederholen.
Mit `npm run check` TypeScript prüfen. Das CI führt Check und Build automatisch aus.

## Wichtige Architekturentscheidungen
- Rechnungsbeträge intern in **Cent**, keine Gleitkomma-Buchung.
- Beim Ausstellen werden Kunden- und Firmenangaben sowie die Steuerart eingefroren;
  Rechnungsnummern werden pro Kalenderjahr transaktional vergeben.
- Ausgestellte Rechnungen werden nicht gelöscht; eine unbezahlte Rechnung darf
  storniert werden, bleibt aber mit Nummer erhalten. Für bezahlte Rechnungen muss
  eine fachlich korrekte Gutschrift-/Korrekturfunktion ergänzt werden.
- Ein Zahlungseingang wird **pro Zahlungsdatensatz genau einmal** im Journal erfasst.
  Offene Rechnungen sind **keine** eingenommenen Zahlungen.
- Kosten erscheinen im Zahlungsjournal erst, wenn ein Zahlungsdatum hinterlegt ist.
- Private Dateien sind nur über geschützte API-Endpunkte und kurzlebige signierte URLs
  zugänglich. Speicherung in EU-Region, Aufbewahrung und Datenschutz selbst konfigurieren.
- Admin-Login ist zunächst für **einen** Administrator ausgelegt; für Mitarbeiterrechte
  und produktiven Mehrbenutzerbetrieb ist eine Erweiterung nötig.
- Für ordnungsgemäße Rechnungsarchivierung, Papier-/Kassenpflichten, Backup und
  Wiederherstellung sind zusätzliche Maßnahmen nötig.

## Hinweise zum Datenbankschema
`npm run db:push` synchronisiert das Schema direkt. In Produktion vor Änderungen
Backup erstellen und SQL-Migrationsdateien mit Review einsetzen. Nicht unkontrolliert
`db:push` gegen eine Datenbank mit Geschäftsdaten verwenden.

## Abgrenzung
Notprofi24 bleibt unverändert. Dieses Repository verwendet ausschließlich die
Kerngas-Tabellen sowie eigene Zugangsdaten. Das Panel ist noch **nicht** für die
rechtsverbindliche Abwicklung von Geschäftsvorfällen freigegeben.


## Dokumentenschutz (Phase 1)
- Nur nicht ausgestellte Entwürfe ohne Nummer, Ausstellungsdatum, Zahlungen und verknüpfte Dokumente dürfen gelöscht werden. Ausgestellte und bezahlte Rechnungen bleiben bestehen.
- Bei neuen Rechnungen wird das tatsächliche Leistungsdatum ausdrücklich erfasst und mit der Auftragsnummer im bestehenden Rechnungs-Snapshot gespeichert. Ältere Rechnungen behalten ihre bisherige PDF-Darstellung, sofern kein Snapshot dieser Angaben vorhanden ist.
- Sobald ein Arbeitsbericht eine Unterschrift besitzt, sind Inhalt und vorhandene Unterschriften gesperrt. Eine fehlende Unterschrift kann ergänzt und ein offener Auftrag abgeschlossen werden; für Korrekturen einen separaten Bericht anlegen. Signierte Berichte dürfen nicht gelöscht werden. Kunden- und Gerätedaten können derzeit noch unabhängig davon geändert werden; ein unveränderliches Original-PDF-Archiv und Backup-/Restore-Prozess sind weiterhin erforderlich.
- Hierfür ist keine Schemaänderung erforderlich. Es werden keine bestehenden Rechnungen, Unterschriften oder Nummern umgeschrieben.
- Mit `npm test` werden die Dokumentenregeln und bestehenden Tests ausgeführt; CI prüft sie vor dem Build.

## Separater Testmodus
- In der Navigation und in der Rechnungs-/Auftragsübersicht erreichbar.
- Testaufträge mit Musterkunde, optionalen fiktiven Unterschriften und Arbeitsbericht
  sowie Testrechnungen, Teilzahlungen, Storno und Löschen stehen bereit.
- Die TEST-Nummern und die Daten liegen ausschließlich in der separaten Tabelle
  `kg_test_cases`. Diese wird beim ersten Zugriff mit RLS angelegt (DB-Rolle benötigt
  CREATE-/ALTER-Rechte). Kein Schema-Push und keine Änderung bestehender Datensätze
  erforderlich.
- Test-PDFs sind gekennzeichnet und verwenden ungültige Musterbankdaten. Testvorgänge
  werden weder in die echte Rechnungsnummernfolge noch in Buchhaltung oder Kalender
  übernommen. Es handelt sich um eine Simulation, nicht um einen Test sämtlicher
  Produktionsabläufe. Bestehende echte Aufträge und Rechnungen sind nicht umklassifiziert.

## Verschlüsselte Datensicherungen (Phase 2)
- Unter **Datenbankverwaltung → Datensicherung und Wiederherstellung** kann ein
  passwortgeschütztes `.kgbackup` heruntergeladen werden. Die Datei enthält die
  produktiven Tabellen aus `shared/schema.ts`, einschließlich Änderungsprotokoll,
  Rechnungsnummernkreisen, ID-Sequenzen, Unterschriften und der referenzierten
  Originaldateien aus dem privaten Supabase-Bucket. Testfälle, Sitzungen,
  Server-Umgebungsvariablen und Zugangsdaten sind bewusst nicht enthalten.
- Format 1: AES-256-GCM mit zufälligem Salt und IV, scrypt-Schlüsselableitung,
  mindestens 12 Zeichen Passwort. Passwort nicht zusammen mit Backup verwahren.
  Andere Versionen oder manipulierte Dateien werden abgewiesen.
- Datenbankdaten werden in einem Repeatable-Read-Snapshot gelesen. Falls eine
  referenzierte Datei fehlt oder ein Größenlimit erreicht wird, bricht der Export
  ohne Teilsicherung ab. Grenze: 12 MiB Datenbankzeilen und 12 MiB Dokumentdateien,
  verschlüsselte Datei maximal 32 MiB (für den kleinen Render-Tarif begrenzt).
  Für große Bestände separate vollständige Datenbank- und Storage-Backups nutzen.
- Die Prüfung entschlüsselt die Datei und zeigt die Anzahl der Datensätze, ohne zu
  schreiben. Sie ersetzt keinen Wiederherstellungstest.
- Wiederherstellung nur auf einer **neuen, leeren KERNGAS-Datenbank**: Schema
  anhand des aktuellen Repositorys einrichten (nur neue Datenbank), eigene
  Environment-Variablen und privaten Bucket konfigurieren, App anmelden, Datei
  prüfen und ausdrückliche Bestätigung eingeben. Alle produktiven Tabellen
  müssen leer sein, einschließlich Firmeneinstellungen und Audit-Protokoll.
  Keine Live-Daten löschen oder überschreiben, um die Prüfung zu umgehen.
- Die Datenbankübernahme erfolgt in einer Transaktion mit Tabellensperren.
  Storage-Dateien werden mit neuen Pfaden gespeichert, nie überschrieben.
  PostgreSQL-Sequenzen werden nur vorwärts gesetzt, auch bei Rollback können
  dadurch Lücken entstehen. Bei Storage-/Netzwerkfehlern können nicht referenzierte
  private Dateien zurückbleiben; das ist keine Datenbankübernahme.
- Mindestens nach jedem Arbeitstag Sicherung herunterladen und getrennt vom
  Server auf einem verschlüsselten Medium aufbewahren. Automatische externe
  Sicherungen, unveränderliches PDF-Archiv und Wiederherstellungstest auf einer
  separaten Datenbank bleiben weitere Schritte.
