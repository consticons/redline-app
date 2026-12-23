# Konten einschalten: vom leeren Supabase-Projekt bis zur Anmeldung

Ohne diese Schritte läuft Redline weiter, nur ohne Anmeldung. Anlagen werden dann im Browser gespeichert.

Geprüft ist alles mit einem lokalen Supabase, samt E-Mails und Links. **Mit einem echten Projekt bei supabase.com ist noch nichts gelaufen.** Die Menüs dort können inzwischen etwas anders heißen.

Du brauchst Node.js ab Version 22 von <https://nodejs.org> und den Ordner von Redline auf deinem Rechner. Wie du ihn unter Windows holst, steht in `docs/SETUP_KI.md`, Schritt 3. Alle Befehle hier gehören in dieselbe **Eingabeaufforderung**, in diesen Ordner.

## 1. Projekt anlegen

1. Auf <https://supabase.com/dashboard> anmelden und **New project** wählen.
2. Einen Namen eingeben, zum Beispiel `redline`. Nimm ein eigenes Projekt, nicht das von Postflight.
3. Ein Datenbank-Passwort erzeugen und im Passwortmanager speichern. Die App braucht es nie.
4. Als Region eine in der EU wählen, zum Beispiel Frankfurt.
5. **Create new project** klicken und warten, bis das Projekt fertig ist.

## 2. Tabelle und Ablage für Zeichnungen anlegen

Am einfachsten im Browser:

1. Links **SQL Editor** öffnen und eine neue Abfrage beginnen.
2. Den ganzen Inhalt von `supabase/migrations/20261223040000_saved_plants.sql` hineinkopieren und **Run** klicken. Es darf kein Fehler erscheinen.
3. Eine zweite Abfrage beginnen und dasselbe mit `supabase/migrations/20261223040100_drawings.sql` machen. Die Reihenfolge ist wichtig.
4. Links **Table Editor** öffnen. Dort steht jetzt `saved_plants`. Es darf kein Hinweis erscheinen, dass Row Level Security ausgeschaltet ist.
5. Links **Storage** öffnen. Dort steht jetzt `drawings`. Der Bucket darf **nicht** als „Public“ markiert sein.

Die dritte Datei, `20261223030000_ai_readings.sql`, gehört zum automatischen Lesen von Bildern, siehe `docs/SETUP_KI.md`.

Oder mit zwei Befehlen. Das spielt alle drei Dateien ein, auch die für das Lesen von Bildern. `DEIN-PROJEKT` ist der Teil vor `.supabase.co` in der Projekt-URL:

```
npx supabase login
npx supabase db push --remote=DEIN-PROJEKT
```

Ohne `--remote` sucht der Befehl eine Datenbank auf deinem Rechner, nicht dein Projekt. Fragen mit `y` und Enter bestätigen. Fragt er nach einem Passwort, ist das Datenbank-Passwort aus Schritt 1 gemeint.

Nimm nur einen der beiden Wege. Nach dem Weg über den Browser weiß `db push` nichts von den Tabellen und meldet, dass es sie schon gibt.

## 3. Anmeldung einstellen

Links **Authentication** öffnen.

1. Unter **Sign In / Providers**: **Email** ist eingeschaltet und **Confirm email** auch.
2. Beim Anbieter **Email**: Mindestlänge des Passworts auf **8** stellen. Die App verlangt 8 Zeichen.
3. Unter **URL Configuration**:
   - **Site URL**: `http://localhost:5173/`, solange Redline nur auf deinem Rechner läuft.
   - **Redirect URLs**: dieselbe Adresse noch einmal.

Liegt die App später im Netz, trägst du an beiden Stellen ihre Adresse ein, mit `/` am Ende, zum Beispiel `https://example.com/redline/`. Stimmt die Adresse nicht genau, führen die Links in den E-Mails an die falsche Stelle.

## 4. E-Mails verschicken

Supabase verschickt E-Mails ohne eigenen Mailserver nur zum Ausprobieren: sehr wenige pro Stunde und nur an Adressen aus deinem Supabase-Team.

Bevor andere sich anmelden, brauchst du einen eigenen Versanddienst. Dessen Zugangsdaten trägst du unter **Authentication**, **Emails**, **SMTP Settings** ein. Wie viele E-Mails pro Stunde erlaubt sind, steht unter **Rate Limits**. Welcher Dienst es wird, ist deine Entscheidung.

## 5. Die zwei Werte in die App eintragen

1. Im Projekt oben **Connect** öffnen, oder **Project Settings** und dort **API Keys**.
2. Zwei Werte kopieren: die Projekt-URL (`https://….supabase.co`) und den **Publishable key** (`sb_publishable_…`).
3. Im Ordner von Redline `copy .env.example .env` und dann `notepad .env` eingeben, die zwei Werte eintragen und speichern:

```
VITE_SUPABASE_URL=https://DEIN-PROJEKT.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_…
```

Diese zwei Werte sind im Browser sichtbar, das ist so vorgesehen. Was jemand sehen darf, entscheidet die Datenbank. Der **Secret key** (`sb_secret_…`) darf nie hier stehen. Trägst du ihn aus Versehen ein, bricht der Build mit einer Meldung ab.

`.env` wird nicht ins Repository übernommen. Der Workflow „Publish test version“ kennt die zwei Werte noch nicht, eine damit gebaute Testversion zeigt also keine Anmeldung.

## 6. Ausprobieren

1. `npm ci`, dann `npm run dev`, dann die angezeigte Adresse öffnen. Es muss `http://localhost:5173/` sein, sonst passen die Links in den E-Mails nicht. Steht dort eine andere Zahl, läuft schon eine andere App, zum Beispiel Postflight. Beende sie mit Strg+C und starte neu.
   Den Link aus der E-Mail auf demselben Rechner öffnen, solange `npm run dev` läuft.
2. Auf der Startseite stehen jetzt **Create account**, **Sign in** und **Try it without an account**.
3. **Create account** klicken und deine Adresse eingeben. Es muss die Adresse sein, mit der du bei Supabase angemeldet bist.
4. Den Link in der E-Mail öffnen. Du landest angemeldet bei „Pick a drawing“.
5. Ein Beispiel öffnen, dann **Save**. Es erscheint „Saved in your account.“
6. In Supabase im **Table Editor** steht jetzt eine Zeile in `saved_plants`.
7. Oben rechts auf deine Adresse klicken, abmelden, dann **Forgot your password?** ausprobieren.

## Wenn etwas nicht geht

| Was du siehst | Woran es liegt |
|---|---|
| Kein „Sign in“ auf der Startseite | Einer der zwei Werte fehlt, oder die App wurde danach nicht neu gestartet oder gebaut. |
| „We cannot send an email to this address yet.“ | Ohne eigenen Versanddienst gehen E-Mails nur an dein Team, siehe Schritt 4. |
| „Too many emails for now.“ | Das Limit für E-Mails ist erreicht. Später noch einmal versuchen. |
| Der Link führt auf eine falsche Seite | **Site URL** oder **Redirect URLs** stimmen nicht, siehe Schritt 3. |
| „This link does not work any more.“ | Der Link ist zu alt oder wurde schon benutzt. Manche Mailprogramme öffnen Links vorab. |
| „Not saved.“ | Die Tabelle fehlt, siehe Schritt 2, oder es gibt keine Verbindung. |
| „The plant is saved, but not your choice about the drawing.“ | Der Bucket `drawings` fehlt, siehe Schritt 2, oder es gibt keine Verbindung. |

## Gut zu wissen

- Jeder sieht nur seine eigenen Anlagen und Zeichnungen. Das prüft die Datenbank selbst, nicht nur die App.
- Ins Konto kommt immer nur die Anlage. Die Zeichnung selbst kommt nur dazu, wenn jemand bei dieser Anlage das Häkchen setzt. Es ist am Anfang aus.
- Ein Konto fasst 100 Anlagen mit je höchstens 1 MB und einer Zeichnung mit höchstens 10 MB. Die Grenzen stehen in den SQL-Dateien.
- Ein Konto löschen kannst nur du, in Supabase unter **Authentication**, **Users**. Die Anlagen werden dabei mitgelöscht, **die Zeichnungen nicht**. Lösche vorher unter **Storage**, `drawings`, den Ordner mit der ID dieser Person.
- Sobald fremde Menschen Konten anlegen, brauchst du eine Datenschutzerklärung.
