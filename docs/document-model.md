# Ülesanne 1 - dokumendimudel ja andmete kuju

Kood: `nosql/document.js`, kontroll: `node materials/check-document.js` (26 kontrolli OK).

## Sama sündmus kahes kujus

Sündmus „Sügiskontsert“ (Vanemuine, Tartu) ja tema 12 kohta, kolm neist müüdud.

| kuju              | kollektsioone | sündmuselehe jaoks                         |
|-------------------|---------------|--------------------------------------------|
| normaliseeritud   | 2 (`events`, `seats`) | kaks lugemist: sündmus ja tema kohad |
| denormaliseeritud | 1 (`events`)  | üks lugemine: kohad ja saal on dokumendis  |

Normaliseeritud sündmus kannab saali kohta ainult viidet `venueId: 't1'`, denormaliseeritud
kannab koopiat `venue: { name: 'Vanemuine', city: 'Tartu' }`.

## MÕÕDETUD: dubleerimise arve

Arve on kirjutused (koopiate arv x muutuste arv päevas) võrreldes lugemistega, mis koopia
säästab (iga lugemine säästab ühe lisapäringu).

    saali nimi     2000 koopiat x 1 muutus     =  2000 kirjutust
                   50 000 lugemist               ->  KOOPIA TASUB
    vabu kohti     1 koopia x 5000 muutust     =  5000 kirjutust
                   3000 lugemist                 ->  HOIA VIITENA

Saali nimi muutub harva ja teda loetakse iga sündmuselehega, seega 2000 koopia uuendamine
kord päevas on odavam kui 50 000 lisapäringut. Vabade kohtade arv muutub iga ostuga: koopia
tuleks uuendada 5000 korda päevas, et säästa 3000 lugemist, ja iga hilinenud koopia näitaks
valet arvu.

## MÕÕDETUD: dokumendil on lagi

`checkSize` loeb BSON-i suuruse (`BSON.calculateObjectSize`), mitte JSON-i teksti pikkust:
lagi kehtib BSON-ile.

    üks kommentaar eraldi        121 B   (JSON-tekstina 114 B)
    16 MB / 121 B                ~138 654 tükki — jagamisega arvutatud
    massiivis tegelikult          128,2 B tükk, sest massiivi indeks on BSON-is võti ("0", "1", ...)
    16 MB sisse MAHUB            130 917 kommentaari; 130 918. ei mahu enam

Üle piiri kirjutamist proovisin päriselt:

    17 762 393 B dokument  ->  server: code 10334, "BSONObj size ... is invalid.
                               Size must be between 0 and 16809984(16MB)"
    17 839 792 B dokument  ->  draiver keeldub juba enne saatmist (RangeError)

Kommentaaride massiiv ei aeglustu tasapisi, vaid lakkab ühel hetkel töötamast: 130 918.
kommentaar ei salvestu ja koos temaga ei salvestu ka midagi muud sellest dokumendist.

## Kuus rida: neli perekonda ja kaks andmekuju

| mis                        | näide                         | sobib                                           | ei sobi                                         |
|----------------------------|-------------------------------|-------------------------------------------------|-------------------------------------------------|
| dokument                   | MongoDB, Firestore            | sündmus koos kohtadega, üks lugemine            | palju-mitmele seosed                            |
| võti-väärtus               | Redis                         | sessioon, vahemälu, loendur                     | päring väärtuse sisu järgi                      |
| veerg (lai veerg)          | Cassandra                     | suur kirjutamisvoog ajajärjestuses              | ad hoc päringud ja JOIN                         |
| graaf                      | Neo4j                         | seosed ise on andmed                            | suured aruanded üle kogu hulga                  |
| pesastatud (`nested`)      | kohad sündmuse sees           | loetakse koos, arv on fikseeritud ja väike      | kasvav või eraldi päritav hulk                  |
| viide (`reference`)        | kommentaarid oma kollektsioonis | kasvab, päritakse eraldi, palju tükke         | alati koos loetav väike hulk (kaks lugemist)    |

## Kuju valik ilma „oleneb“-ta

`pickShape` vastab nelja sisendi põhjal:

    loetakse koos, 12 tükki, ei kasva                 ->  nested
    loetakse koos, 12 tükki, KASVAB                   ->  reference
    loetakse koos, 5 tükki, aga päritakse ka ERALDI   ->  reference
    loetakse koos, 500 tükki (üle 100)                ->  reference

## Kolm selgitust

**Miks „skeemita“ ei ole „struktuurita“.** Struktuur on alati olemas, sest kood loeb välju
`startsAt` ja `seats`. Skeemita andmebaas tähendab ainult seda, et struktuuri ei valva
andmebaas vaikimisi. Kui üks rakenduse versioon kirjutab `startsAt` kuupäevana ja teine
sõnena, salvestab baas mõlemad ja dokumendid lähevad vaikselt lahku. Seepärast on Ülesandes 2
`$jsonSchema`.

**Miks denormaliseerimine on ka atomaarsus.** MongoDB kirjutab ühe dokumendi alati
atomaarselt. Kui koht ja sündmuse loendur `soldTotal` on samas dokumendis, muudab üks
`updateOne` neid koos ja tehingut ei ole vaja. Normaliseeritud kujus on koht ja loendur eri
dokumentides ja nende koos muutmiseks on vaja mitme dokumendi tehingut (Ülesanne 5).

**Miks kohti tohib pesastada, aga kommentaare mitte.** Kohtade arv on saali suurus: ta on
teada, väike (12) ja ei kasva. Kommentaaride arvul ülempiiri ei ole: neid tuleb iga päev
juurde ja miski ei peata kasvu. Kasvav massiiv jõuab 16 MB piirini (130 917 kommentaari) ja
iga uus kommentaar kirjutab enne seda kogu üha suurema dokumendi uuesti.
