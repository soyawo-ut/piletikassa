# Ülesanne 1 - paroolid ja sisselogimine

Kood: `security/password.js`, kontroll: `node materials/check-password.js` (27 kontrolli OK).

Räsi kuju: `scrypt$65536$8$1$<sool base64>$<võti base64>` — seaded on räsi sees.

## MÕÕDETUD: scrypt selle masina peal

Masin: Intel Core i5-12450H, Node 22. `calibrate(250)` väljund: enne mõõtmist üks
soojendusräsi (esimene kutse käivitab lõimekogumi ja oleks aeglasem), iga aste kolm korda,
kirjas mediaan.

    N=2^12     8 ms        N=2^13    15 ms
    N=2^14    30 ms        N=2^15    62 ms
    N=2^16   131 ms        N=2^17   265 ms

Iga aste kahekordistab aja, nii nagu peab: N on scrypti töö ja mälu kordaja (2^16 juures
64 MiB). Siht on 250 ms.

    valik: N=2^16 (131 ms) — suurim aste, mis jääb 250 ms sihi sisse;
    2^17 (265 ms) ületab sihi juba tühjal masinal

`DEFAULTS.N = 2 ** 16`.

## MÕÕDETUD: kuus räsimist kõrvuti

Eraldi jooks, iga arv viie räsimise mediaan.

| algoritm ja tegur  | aeg    |
|--------------------|--------|
| scrypt N=2^14      |  30 ms |
| scrypt N=2^15      |  63 ms |
| scrypt N=2^16      | 126 ms |
| scrypt N=2^17      | 262 ms |
| bcrypt cost 10     |  58 ms |
| bcrypt cost 12     | 228 ms |

bcrypt on siin `bcryptjs`, puhas JavaScript, ja ainult võrdluseks mõõdetud.

## Sool ja seaded

    sama parool kaks korda  ->  kaks ERI räsi (16-baidine juhuslik sool)
    räsi ilma seadeteta     ->  check annab false: N-i, r-i ja p-d ei ole kuskilt võtta

Ilma seadeteta räsi saab kontrollida ainult siis, kui kontrollija teab seadeid peast. Siis
ei saa N-i kunagi tõsta: iga vana räsi läheks katki. Seadetega räsi puhul saab uue N-i
kasutusele võtta nii, et `needsRehash` märkab vana räsi ja `signIn` räsib parooli
eduka sisselogimise ajal uuesti (mõõdetud: N=2^14 räsi asendati sisselogimisel
`scrypt$65536$...` räsiga). Parooli on räsimiseks vaja ja teda on käes ainult
sisselogimise hetkel.

## MÕÕDETUD: ajaleke, kaks teostust kõrvuti

Seitsme sisselogimise mediaan, mõlemal juhul vale parool:

    ette antud signIn,    olemasolev  ->  136 ms
    ette antud signIn,    PUUDUV      ->  135 ms   suhe 1,01
    signInNaive,          olemasolev  ->  134 ms
    signInNaive,          PUUDUV      ->    0 ms   (0,002 ms)   LEKE

Mõlemad annavad sama teate „Vale e-post või parool“. `signInNaive` väljub kohe, kui
kasutajat ei ole, ja 134 ms vahe ütleb ründajale, kas e-post on registreeritud.
Ette antud `signIn` räsib puuduva kasutaja puhul `FAKE_HASH`-i samade seadetega, seega
aeg on sama.

## Paroolinõuded

    "short"                      ->  keeldub (alla 15 märgi)
    "viisteist märki" (15)       ->  läbib, ILMA suurtähe- ja erimärginõudeta
    "neliteist märk" (14)        ->  keeldub
    200 märki                    ->  keeldub (ülempiir 128)
    lekkinud paroolide nimekirjas ->  keeldub, põhjendus nimetab lekke

Pikkus loeb rohkem kui märgiklassid: erimärginõue annab „Parool1!“-tüüpi paroolid.
Ülempiir on kaitse: 1 MB parooli scrypt-räsimine on teenusetõkestus.

## Üks omadus, mida test EI SUUDA jõustada

    timingSafeEqual -> sõnevõrdlus  ->  proovijooks jääb ROHELISEKS (27 kontrolli OK)
    vastus on identne, erineb ainult AEG
    teda jõustab LUGEMINE, mitte jooksutamine

Proovisin: asendasin `password-base.js` koopias võrdluse sõnede `===`-ga ja jooksutasin
kontrolli — kõik 27 jäid roheliseks. Võrdluse ajavahe on nanosekundites, scrypt ise
võtab üle 100 ms, ja see vahe upub mürasse.

## Kolm selgitust

**Miks SHA-256 ei sobi.** SHA-256 on tehtud kiireks: tavaline graafikakaart arvutab
miljardeid räsisid sekundis. Lekkinud andmebaasi paroolid saab siis läbi proovida
sõnastiku ja reeglitega. scrypt on meelega aeglane ja mälunõudlik (N=2^16: 126 ms ja 64 MiB
ühe katse kohta), seega iga katse maksab ründajale sama palju kui meie serverile.

**Miks ühtne teade üksi ei piisa.** „Vale e-post või parool“ peidab sõnastuse, aga mitte
aja. Kui puuduva kasutaja vastus tuleb 0 ms ja olemasoleva oma 134 ms pärast, loeb
ründaja vastuse ajast välja, kas konto on olemas. Vaja on mõlemat: sama teadet ja sama tööd
(`FAKE_HASH`).

**Mida see tabel EI tohi öelda teekide võrdlusena.** Tabel ei ütle, et bcrypt või scrypt on
„kiirem“ või „turvalisem“. Arvud on eri algoritmidelt eri teguritega ja mõõdetud üks kord
ühel masinal; `bcryptjs` on puhas JavaScript, Node'i scrypt on OpenSSL-i C-kood. bcrypt
ei ole mälunõudlik ja lõikab parooli 72 baidi juures. Tabel ütleb ainult seda, kui kaua
iga seade selles masinas ühe räsi peale kulutab — selle järgi valitakse tegur, mitte
algoritm.
