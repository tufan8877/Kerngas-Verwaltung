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

## Ehemaliger Testmodus
Der separate Testbereich und der Test-E-Mail-Versand sind nicht mehr verfügbar. Die isolierte Tabelle `kg_test_cases` bleibt unverändert erhalten; es werden keine Test- oder Geschäftsdaten gelöscht. Die produktive Rechnungsnummernfolge, Buchhaltung und der reguläre Versand bleiben unverändert.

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

## E-Mail-Versand (Phase 3)
- Unter Rechnungen, Serviceaufträgen und in der Kundenakte stehen E-Mail-Buttons
  zur Verfügung. PDF-Rechnung und der zugehörige Arbeitsbericht können einzeln
  oder zusammen versendet werden. Zahlungserinnerungen nur zu überfälligen,
  offenen Rechnungen; Wartungserinnerungen nur zu aktiven Verträgen. Alles wird
  manuell bestätigt, keine automatischen Nachrichten.
- Empfänger ist die aktuell gespeicherte Kunden-E-Mail. Betreff und Nachricht
  sind bearbeitbar. Testdaten, Entwürfe und fremde Dokumente sind serverseitig
  ausgeschlossen. Versandversuche werden im vorhandenen Änderungsprotokoll
  gespeichert (in Kundenakte sichtbar, in verschlüsselter Sicherung enthalten).
- Status „Vom Versanddienst angenommen“ bedeutet nicht zugestellt/gelesen.
  Bei Verbindungsfehlern ist die Zustellung unklar. Keine automatische
  Wiederholung; Anbieter prüfen und erneuten Versand ausdrücklich bestätigen.
  Ein unterbrochener Pending-Versand sperrt identische Wiederholungen fünf
  Minuten; danach ist eine ausdrückliche Bestätigung nötig.
- Einrichtung ausschließlich als Render-Environment-Variablen (keine Secrets
  im Repository). Erst nach Konfiguration funktioniert das Senden:
  **World4You SMTP** (kostenpflichtiger Render-Webservice erforderlich):
  `MAIL_PROVIDER=smtp`, `MAIL_FROM=office@kerngas.at` (tatsächliche Adresse),
  `SMTP_HOST=smtp.world4you.com`, `SMTP_PORT=587`,
  `SMTP_USER` = vollständige Postfachadresse, `SMTP_PASSWORD` = Postfachpasswort.
  TLS wird erzwungen. Render Free blockiert SMTP 465/587.
  **Alternative Brevo HTTPS** (auch für Render Free): `MAIL_PROVIDER=brevo`,
  `MAIL_FROM` = verifizierte Firmenadresse, `BREVO_API_KEY` = API-Schlüssel.
  Dazu ein Brevo-Konto, verifizierter Absender und authentifizierte Domain
  einrichten; vor Produktivbetrieb Datenschutz/AV-Vertrag und Kosten prüfen.
  Eingehende Antworten gehen an das eigene Firmenpostfach.
  Die Zustellbarkeit wird nicht garantiert; SPF/DKIM/DMARC des gewählten
  Anbieters prüfen. Der separate Test-E-Mail-Versand wurde entfernt.
- Links: https://render.com/docs/outbound-connections ,
  https://developers.brevo.com/reference/send-transac-email .
- Kein Schema-Push erforderlich. Die Tests simulieren den HTTPS-Anbieter,
  sie versenden keine echte E-Mail. Live-Konfiguration und Versandtest stehen aus.


## Fälligkeiten im Dashboard
- Offene Forderungen: ausgestellte Rechnungen mit positivem Restbetrag, sortiert nach Fälligkeitsdatum. Bereits bezahlte, stornierte und Entwurfsrechnungen sind ausgeschlossen. Überfällig ab dem Tag nach dem Zahlungsziel.
- Wartungsübersicht: überfällige und in den nächsten 30 Kalendertagen fällige aktive Verträge sowie Gasgeräte mit gespeicherter nächster Wartung. Ein Gerät mit aktivem, ausdrücklich verknüpftem Vertrag erscheint nur über die Vertragseinträge; Verträge ohne Gerät bleiben eigenständige Einträge.
- Eine neu abgeschlossene Wartung mit verknüpftem Gerät aktualisiert einmalig das letzte Wartungsdatum und die nächste Fälligkeit im gleichen Datenbankvorgang. Maßgeblich ist das gespeicherte Termindatum (ohne Termin: heutiges Wiener Datum); Zukunftstermine, andere Auftragsarten und bereits abgeschlossene Altfälle werden nicht automatisch fortgeschrieben. Aktive gerätebezogene Verträge verwenden ihr Intervall, Geräte ohne solchen Vertrag 12 Monate. Neuere gespeicherte Daten werden nicht zurückgesetzt. Verträge ohne zugeordnetes Gerät müssen manuell fortgeschrieben werden.
- Erinnerungen werden nur nach ausdrücklicher Versandbestätigung an die hinterlegte Kundenadresse gesendet. Gerätespezifische Erinnerungen gelten nur für fällige Geräte ohne aktiven gerätebezogenen Vertrag. Keine automatischen E-Mails oder schemaändernden Migrationen.

### Digitaler Gerätepass (QR)

In der Verwaltung unter **QR-Gerätepass** eine Kundennummer eingeben, das konkrete gespeicherte Gasgerät auswählen, die ausschließlich technischen öffentlichen Gerätedaten prüfen und freigeben. Der zufällige 192-Bit-Link gehört zum Gerät, nicht zum Kunden. Der schwarz-weiße PNG-Aufkleber ist für Thermodruck geeignet. Abgeschlossene, dem Gerät zugeordnete Berichte erscheinen automatisch mit standardisierten Prüfpunkten, Material und technischen Bemerkungen direkt aus dem gespeicherten Servicebericht. Der Server übernimmt das Originalfeld Material / Bemerkungen direkt, ohne technisches Wörterbuch. Zeilen mit erkennbaren personenbezogenen Angaben, Kontaktdaten, privaten Identifikatoren sowie privaten Zugangshinweisen (z. B. Schlüsselorte und Zugangscodes) werden ausgefiltert. Ein kurzer Hinweis im bestehenden Servicebericht erläutert die öffentliche technische Anzeige. Material und Bemerkungen sind ausschließlich gerätebezogen zu erfassen; ein Freitextfilter ersetzt keine sorgfältige Datenerfassung. Keine separate Erfassung erforderlich; Originalberichte, Kundendaten, Seriennummern, PDFs, Rechnungen und Unterschriften bleiben intern. Die Wartungsübersicht zeigt die letzte dokumentierte Wartung und den nächsten hinterlegten gerätebezogenen Wartungstermin. Strukturierte, im Bericht erfasste technische Messwerte werden mit ihren Einheiten ohne automatische Bewertung ausgegeben; Gaszählerstände und unstrukturierte Messwerte bleiben intern. Der Link kann deaktiviert werden; bei erneuter Aktivierung wird ein neuer Link erzeugt.

Die private Tabelle `kg_pass_private.kg_device_passes` wird bei erster Admin-Nutzung oder Sicherung in einer atomaren, wiederholbaren Migration angelegt; RLS und entzogene öffentliche/API-Rollenrechte schützen die Tabelle. Drizzle verwaltet weiterhin nur das bestehende öffentliche Schema. Die verschlüsselten Sicherungen enthalten die Pass-Zuordnungen; ältere Sicherungen lassen sich weiterhin ohne Pass-Daten wiederherstellen. Der öffentliche Lese-Endpunkt verarbeitet ausschließlich einen zufälligen Token und gibt ein strikt begrenztes Datenobjekt aus. Der QR-Link verwendet ein URL-Fragment, damit der Token beim ersten Seitenaufruf nicht im Serverpfad steht. Keine personenbezogenen Daten in Hersteller/Modell-Felder eintragen; die Vorschau muss vor Freigabe bestätigt werden.
