# Design system

Come applichiamo in questa app i principi di [`DESIGN.md`](./DESIGN.md) (obiettivo: UI premium e pulita, stile Framer). `DESIGN.md` è il brief di riferimento; questo file descrive le regole concrete e dove vivono nel codice.

## Fonti di verità
- **Token** (colori, raggi, ombre, easing): `src/app/globals.css`. Non scrivere colori esadecimali o raggi nei componenti: usa `bg-brand`, `rounded-control`, `rounded-card`, `rounded-modal`, `shadow-card`, `shadow-pop`.
- **Primitive** (Button, Input, Card, Badge, Tabs, PageHeader, EmptyState): `src/components/ui/index.tsx`; modale in `src/components/ui/dialog.tsx`. Prima di creare un nuovo elemento, riusa o estendi questi.
- **Shell** dell'app: `src/components/sidebar.tsx`, `src/components/topbar.tsx`, `src/app/(app)/layout.tsx`.

## Regole
1. **Tema**: chiaro "vetro". Sfondo grigio argento con riflessi fermi (`body::before`), pannelli con la classe `glass` (già in `Card`). Menu e finestre usano `bg-popover` (opaco); riquadri interni `bg-subtle`; stati al passaggio `bg-hover`. Il logo è bianco: va sempre su `bg-ink`. Il vetro non va sulle schede ripetute (bacheca): rallenta.
2. **Tipografia**: Inter senza varianti, titoli pagina 28px con tracking negativo, numeri in evidenza grandi e di peso normale con `tabular-nums`.
3. **Colore**: rosso `brand` per azione principale, stato attivo ed errori; `success`, `warning`, `info`, `violet` solo per dati (numeri, grafici, esiti).
4. **Numeri e grafici**: `Stat` (`components/stat.tsx`) con variazione e mini andamento; `TrendChart` (`components/charts.tsx`) per l'andamento. Curve morbide con sfumatura. `Donut` per le quote (massimo 5 voci più «Altre», colori `--chart-1…5`), `Panel` e `BarList` (`components/panel.tsx`) per riquadri e classifiche, classe `data-table` per le tabelle.
5. **Dettagli**: bordi `border-border`, raggi controlli 12px, card 20px, modali 24px.
6. **Movimento**: breve. Ingresso pagina `rise-in`, numeri che scorrono (`AnimatedNumber`) e si mettono a fuoco (`blur-in`), grafici che si disegnano (`reveal`). Solo CSS, salvo il conteggio dei numeri. `prefers-reduced-motion` disattiva tutto.
7. **Icone**: solo Lucide (`lucide-react`).
8. **Mobile** curato quanto desktop; layout stabili.
9. **Testi**: brevi e specifici, in italiano.

## Librerie
In uso: Tailwind 4, Radix Dialog, Lucide. Valutate dal brief ma non adottate (aggiungere solo se serve un caso concreto): Motion (transizioni di layout), GSAP, Lenis (smooth scroll, evitare di default), shadcn/ui, React Bits.

## Quando aggiungi UI
Parti dalle primitive, usa i token, verifica focus visibile e stato vuoto, controlla mobile, poi aggiungi movimento solo se chiarisce una relazione.
