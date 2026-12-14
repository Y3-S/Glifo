# Glifo

App personale (PWA) per trovare, filtrare e confrontare font: tutto il catalogo Google Fonts più i tuoi file.

## Pubblicarla su GitHub Pages (una volta sola)

1. Su github.com crea un nuovo repository, per esempio `glifo`. Può essere pubblico; su un piano gratuito Pages funziona solo con repository pubblici.
2. Nel repository scegli **Add file → Upload files** e trascina *il contenuto* di questa cartella: `index.html`, `manifest.webmanifest`, `sw.js`, `.nojekyll` e le cartelle `css`, `js`, `data`, `icons`, `vendor`, `tools`. Da computer le cartelle si caricano trascinandole. Poi premi **Commit changes**.
3. Vai in **Settings → Pages**. In *Build and deployment* scegli *Deploy from a branch*, branch `main`, cartella `/ (root)`, e salva.
4. Dopo uno o due minuti l'app è online su `https://TUO-UTENTE.github.io/glifo/`.

## Installarla sul telefono Android

Apri l'indirizzo in Chrome, poi menu ⋮ → **Aggiungi a schermata Home** (oppure **Installa app**). Da lì si apre a schermo intero come un'app.

Funziona offline: l'app e il catalogo restano sul telefono, e anche i font che hai già visto. I font mai aperti si scaricano da Google la prima volta che compaiono.

## Cosa contiene

- **Esplora**: tutti i font con anteprima del tuo testo, ricerca per nome o designer, ordinamento.
- **Filtri** combinabili, ognuno con il numero di font che restano:
  - Cifre: zero (vuoto, barrato, con punto, con barra), zero barrato come alternativa OpenType, 1 con bandierina o base, 4 aperto o chiuso, 7 con trattino, cifre old-style o tabulari, simbolo del dollaro.
  - Lettere: l (dritta, con coda, con grazie, con occhiello…), I, a e g a uno o due piani, coda della y, piede della t, coda della Q, puntino della i.
  - Forma: altezza x, ascendenti, spessore, contrasto, larghezza, rotondità, apertura.
  - Tecnico: font variabile e assi, corsivo, numero di stili, alfabeti, funzioni OpenType, licenza, anno.
- **Font simili**: dalla scheda di un font, con un cursore che pesa la forma dei glifi contro le caratteristiche. Puoi anche ordinare tutto il catalogo per somiglianza e combinare la somiglianza con i filtri.
- **Confronta** fino a 8 font: affiancati, sovrapposti sulla linea di base, oppure in griglia carattere per carattere.
- **Raccolte**: preferiti, raccolte, ricerche salvate, note, i tuoi font (TTF, OTF, WOFF, WOFF2), backup e ripristino.

## Precisione dei filtri sui caratteri

Le caratteristiche sono calcolate automaticamente analizzando la forma dei glifi. Sui font di testo sono molto affidabili; sui font decorativi (texture, contorno, stencil, righe guida) lo sono meno. Per questo i font decorativi restano fuori dai filtri sui caratteri, a meno che non li includi.

Se trovi un valore sbagliato, correggilo dalla scheda del font: la correzione vale subito anche nei filtri e finisce nel backup.

## Aggiornare il catalogo

Google aggiunge font di continuo. Per rigenerare l'indice serve un computer con Python e Playwright:

```
git clone --depth 1 --filter=blob:none --sparse https://github.com/google/fonts ../gf
pip install playwright && playwright install chromium
python tools/aggiorna_indice.py ../gf
```

Poi in `sw.js` cambia `glifo-v1` in `glifo-v2` e ricarica i file su GitHub.

I dati restano solo nel browser del telefono. Prima di cambiare telefono o di cancellare i dati di Chrome, fai un backup.
