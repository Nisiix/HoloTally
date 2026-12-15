<!-- Copia del brand book del design system "Registro chiaro". Originale e anteprime dei componenti: https://claude.ai/artifact/TxxDrxqgTgvFqjhgsU5Wgu -->

# Registro chiaro

Il design system di HoloTally, la piattaforma di trasparenza sui pack digitali: un registro personale di spese, carte e prezzi su Collector Crypt, Courtyard, Phygitals e Beezie. Nasce dalla landing "Registro chiaro" del 14 dicembre 2026.

## Principi

- **Fiducia prima di tutto.** Il prodotto tutela chi spende: deve sembrare uno strumento di finanza personale, mai un sito di gioco. Niente animazioni da slot, niente oro, niente "vinci".
- **I numeri sono il contenuto.** Importi grandi e leggibili (`figure`, `price`), etichette piccole e tranquille (`caption`).
- **Calmo e arioso.** Molto spazio bianco, bordi sottili al posto delle ombre, un solo colore d'accento.
- **Chiaro e scuro alla pari.** Ogni colore ha il suo valore nei due temi; l'app parte dalla preferenza del sistema e si cambia con un pulsante.

## Voce e testi

- Italiano semplice, frasi brevi, seconda persona singolare: "Colleghi i tuoi wallet", "Ti restano 80 €".
- Neutrale sui pack: si descrive, non si invita ad aprire. Mai "conviene aprire", "occasione", "vinci". Il costo atteso di una carta sta sempre accanto al prezzo per comprarla.
- Pulsanti con verbo d'azione: "Accedi con email o Google", "Prova senza accesso", "Inizia gratis".
- Importi: `420,00 €` (virgola decimale, spazio, simbolo dopo). Negativi con il segno meno tipografico: `−43,50 €`.
- Nomi delle piattaforme solo come testo, senza loghi.

## Colore

Un fondo quasi bianco (`bg`), superfici bianche (`surface`, `surface-2`) e un blu ardesia come unico accento (`accent`). Nel tema scuro l'accento schiarisce (`#A9C1DC`) e il testo sopra di esso diventa scuro (`on-accent`).

- `accent` solo per l'azione principale, la barra del limite e il bordo del piano in evidenza.
- `accent-text` per link, occhielli e spunte su fondo chiaro o scuro.
- `accent-container` per chip, riquadri delle icone e numeri dei passaggi.
- `negative-container` / `positive-container` solo per il risultato netto, sempre con il segno nel testo.
- `border` è decorativo; i controlli usano `outline`, che raggiunge 3:1.
- Tutti i testi superano 4.5:1 nei due temi, `text-3` compreso su `surface-2`.

## Tipografia

Due famiglie da Google Fonts: **Space Grotesk** per titoli, cifre e prezzi; **Inter** per tutto il resto.

```html
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Space+Grotesk:wght@500;600;700&display=swap" rel="stylesheet">
```

Un solo `display` per pagina (56px, 40px su telefono). Titoli di sezione `heading-lg`, titoli di card `heading-md` o `title-sm`, testo `body`.

## Spazi, forme e superfici

- Scala di spazi a passi di 4px (`space-1` … `space-18`). Margine laterale `space-6`, sezioni con `space-18` sopra e sotto, contenuto largo al massimo `content-max` (1120px).
- Forme morbide: `radius-xl` per le card principali, `radius-lg` per le card in griglia, `radius-full` per pulsanti, chip e barre.
- Ombre: solo `shadow-raised` sulla card del riepilogo in apertura.
- Ogni elemento cliccabile misura almeno `touch-min` (44px). Focus da tastiera: anello `focus` di 2px.

## Iconografia

Icone a tratto, spessore 2px, angoli e terminali arrotondati, 20–22px, nel colore del testo che le contiene (`currentColor`). Mai emoji, mai icone piene. Le icone solo decorative hanno `aria-hidden="true"`; i pulsanti con sola icona hanno `aria-label`.

## Icona

Uno slab graduato visto di fronte: l'etichetta del grading in blu ardesia e, nella finestra della carta, le righe di un registro (voci, totale, barra del limite). Unisce le carte graduate al registro delle spese, senza pack, monete o simboli di vincita.

| File | Uso |
| --- | --- |
| `design/icona/holotally-app.svg` | Icona completa a 512 px, angoli arrotondati: app, store, pagine di presentazione |
| `design/icona/holotally-maskable.svg` | Fondo pieno e disegno nell'area sicura dell'80%: icona maskable di Android e PWA, Apple touch icon |
| `design/icona/holotally-piccola.svg` / `design/icona/favicon.svg` | Versione semplificata sotto i 64 px: favicon, schede del browser, intestazione |
| `design/icona/holotally-marchio.svg` | Marchio a tratto 2 px in `currentColor`, griglia 24 px: accanto al nome nell'interfaccia, in `accent-text` |

Regole: l'icona è la stessa nei due temi; il marchio prende il colore del testo che lo contiene. Niente ombre o riflessi sotto i 64 px. Spazio libero attorno pari ad almeno un quarto del lato.

Le esportazioni PNG (16, 32, 180, 192, 512, 1024 px) sono in `design/icona/png/`. Nel manifest della PWA:

```json
"icons": [
  { "src": "/icons/icon-192.png", "sizes": "192x192", "type": "image/png" },
  { "src": "/icons/icon-512.png", "sizes": "512x512", "type": "image/png" },
  { "src": "/icons/icon-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
],
"theme_color": "#3E5A78"
```

Nell'HTML: `favicon.svg` come icona principale, `favicon-32.png` come riserva, `apple-touch-icon.png` per iOS.

## Componenti

I componenti sono classi CSS in `design/registro-chiaro.css`, con prefisso `rc-`, perché l'app è in Vue 3 + Ionic e la landing è HTML: funzionano in entrambe senza dipendenze. Ognuno ha un'anteprima e una guida nella sua cartella.

| Componente | Classe | Uso |
| --- | --- | --- |
| Button | `rc-btn` + `--primary`, `--secondary`, `--icon`, `--lg` | Azioni e pulsante del tema |
| Chip | `rc-chip`, `rc-chip--solid` | Etichette brevi e badge Pro |
| StatTile | `rc-stat` + `--negative`, `--positive` | Importi del riepilogo |
| LimitBar | `rc-limit` | Limite di spesa e quanto resta |
| Card | `rc-card` + `--raised`, `--muted` | Contenitori |
| FeatureCard | `rc-feature` | Card delle funzionalità |
| PriceCard | `rc-price`, `rc-price--featured` | Piani Free e Pro |

Nell'app (Vue) un'azione inclusa nel Pro non compare mai rotta: al suo posto `AvvisoPro.vue` mostra un riquadro
`ht-avviso--neutro` con il chip `rc-chip--solid` "Pro", una frase su cosa include e il link "Scopri il Pro" a `/piani`
(se il Pro non è ancora attivo lo dice). Un solo avviso per pagina, vicino alla funzione.

Per usarli: carica i font, `design/tokens.css` (le variabili dei token, con `data-theme="light"` o `"dark"` su `<html>`) e `design/registro-chiaro.css`, poi metti `class="rc-root"` sul contenitore della pagina.


## File in questo repository

| File | Contenuto |
| --- | --- |
| `design/tokens.json` | Fonte dei token: colori nei due temi, tipografia, spazi, raggi, ombre, misure |
| `design/tokens.css` | Variabili CSS generate da `tokens.json` (tema chiaro, scuro da sistema, scuro da pulsante). Si rigenera con `python3 design/genera-tokens-css.py design/tokens.json design/tokens.css` |
| `design/registro-chiaro.css` | Classi `rc-` dei componenti |

Con Ionic, mappare le variabili sui colori Ionic (`--ion-color-primary` = `--accent`, `--ion-background-color` = `--bg`, `--ion-text-color` = `--text`) invece di duplicare i valori. Il pulsante del tema imposta `data-theme` su `<html>` e salva la scelta; senza scelta vale la preferenza del sistema.
