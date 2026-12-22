# Ülesanne 4 - Firestore: mudel ja kuulajad

Kood: `nosql/firestore.js`, kontroll: `materials/check-firestore.js` (31 kontrolli OK).

Käivitamine kaustas `materials/` (seal on `firebase.json`, emulaator kuulab pordil 8085):

    npx firebase emulators:exec --only firestore --project piletikassa-demo "node check-firestore.js"

## Mudel

    events/{eventId}               sündmus: nimi, algus, hind, venue
    events/{eventId}/seats/r3n4    koht alamkollektsioonis: row, number, sold

Tee vaheldub: kollektsioon / dokument / kollektsioon. Koha id tuleb reast ja numbrist.

## MÕÕDETUD emulaatoris: kuulaja

| samm                              | tulemus                                          |
|-----------------------------------|--------------------------------------------------|
| käivitatud, mitte ühtki muutust   | teade kohe (144 ms), vabu 12                     |
| esimeses teates                   | 12 x `added`                                     |
| koht r1n1 märgitud müüduks        | uus teade (64 ms), vabu 11, 1 x `removed` (r1n1) |

Esimene teade on täisseis. Kes ootab ainult muutusi, ei renderda alguses midagi. Müüdud koht
ei tule `modified`-ina: ta ei vasta enam päringule `sold == false`, seega on ta `removed`.
Kuulaja tuleb sulgeda (`stop()`), muidu ta maksab edasi.

## MÕÕDETUD: kaks vana reeglit on kadunud

| päring                             | tulemus                                                     |
|------------------------------------|-------------------------------------------------------------|
| `price > 10` + `orderBy(startsAt)` | töötab, järjestus on startsAt: 05.01, 20.01, 10.02, 01.03   |
| `price > 10` JA `startsAt > 15.01` | töötab (kaks võrratust): hinnad tulid järjekorras 24, 40, 55 |

Teisel päringul `orderBy` puudus ja tulemus tuli hinna, mitte kuupäeva järgi: võrratusega
väljad järjestatakse vaikimisi välja nime järgi (`price` enne `startsAt`). Kui järjekord on
tähtis, tuleb see ise kirja panna.

## MÕÕDETUD: kirjutamine ja kustutamine

| katse                        | tulemus                              |
|------------------------------|--------------------------------------|
| `update` olematul kohal r9n9 | viga, kood 5 `NOT_FOUND`             |
| sündmus kustutatud           | sündmust ei ole, kohti on alles 12   |

`set` loob puuduva dokumendi, `update` mitte. Koha müügil on see õige: olematut kohta ei tohi
tekitada.

## Emulaatori lõks

`venue.city == 'Tartu'` + `orderBy(startsAt)` nõuab komposiitindeksit. Emulaatoris läks see
viis korda järjest läbi (14–16 ms), ühtki hoiatust ei tulnud. Tootmises annab sama päring vea
`FAILED_PRECONDITION` koos lingiga, kust indeksi saab luua. Vajalikud indeksid on kirjas
`INDEXES`-is.

## Oma server või Firestore'i kuulaja

| küsimus                     | oma server (SSE / WebSocket)                                                                      | Firestore `onSnapshot`                                                                      |
|-----------------------------|---------------------------------------------------------------------------------------------------|---------------------------------------------------------------------------------------------|
| kes hoiab ühendust          | meie serveriprotsess                                                                              | Google'i teenus ja SDK                                                                      |
| kes teab ühendatuid         | server: meie enda klientide nimekiri                                                              | Firebase; meie kood seda nimekirja ei saa                                                   |
| mis juhtub taasühendumisel  | SSE ühendub ise, WebSocketil kirjutame selle ise; vahele jäänud sõnumid peab server uuesti saatma | SDK ühendub ise ja toob muutused; üle 30-minutise pausi järel makstakse nagu uue päringu eest |
| mida maksad                 | serveri aeg ja mälu                                                                               | lugemised: alguses 12, siis 1 iga muutunud dokumendi kohta                                  |
| kus on piir                 | ühe protsessi ühendused; mitu eksemplari vajavad ühist vahendajat                                 | dokument 1 MiB, ühte dokumenti umbes 1 püsiv kirjutus sekundis, iga tulemuse rida on lugemine |

Hinnareeglid on Firestore'i dokumentatsiooni järgi: emulaator raha ei arvesta.

## Kolm seletust

1. **Miks alamkollektsioon ei tule vanemaga kaasa.** Dokument ja tema alamkollektsioon on eri
   teed ning lugemine toob täpselt selle, mille teed küsiti. Nii ei kasva sündmuse lugemise hind
   ega suurus kohtade arvuga. Sama põhjusel ei ole kustutamine kaskaadne: pärast sündmuse
   kustutamist olid 12 kohta alles ja need tuleb eraldi kustutada.
2. **Miks tuletatud id säästab päringu.** Tee `events/s1/seats/r3n4` saab kokku panna rea ja
   numbri järgi. Kohta saab kohe lugeda või muuta, ilma `where` päringu ja indeksita, ning sama
   koht ei saa kaks korda tekkida, sest tee oleks sama.
3. **Miks emulaator on ohtlik.** Ta lubab päringuid, mida tootmine indeksita ei luba, ilma
   reeglifailita lubab ta kõik lugemised ja kirjutused ning lugemiste hinda ei näita. Roheline
   test emulaatoris ei tõesta, et sama kood töötab tootmises.
