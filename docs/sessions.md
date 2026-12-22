# Ülesanne 2 - sessioonid ja küpsiste turve

Kood: `security/session.js`, kontroll: `node materials/check-session.js` (32 kontrolli OK).

## Küpsis, mis päriselt kaitseb

    __Host-session=...; Path=/; Max-Age=43200;
    SameSite=Lax; HttpOnly; Secure
    Domain PUUDUB MEELEGA

Väljalogimise rida kannab SAMU atribuute, muutub ainult väärtus ja `Max-Age`:

    __Host-session=; Path=/; Max-Age=0; SameSite=Lax; HttpOnly; Secure

| atribuut            | mida ta VÄLISTAB |
|---------------------|------------------|
| `HttpOnly`          | `document.cookie` ei näe küpsist: XSS-skript ei saa id-d ära saata |
| `Secure`            | küpsist ei saadeta üle `http://`, avalikus võrgus ei loe keegi teda pealt |
| `SameSite=Lax`      | teiselt saidilt tulev POST, `fetch` ja `<img>` ei kanna küpsist (CSRF); lingiklõps kannab |
| `Path=/`            | teine rada ei saa sama nimega küpsist kõrvale panna ega meie oma varjutada |
| `__Host-` eesliide  | alamdomeen ja `http://` leht ei saa seda küpsist seada ega üle kirjutada |
| `Max-Age=43200`     | küpsis ei ela brauseris kauem kui sessioon serveris (12 h) |

`Domain` puudub, sest `Domain=piletikassa.ee` saadaks küpsise ka igale alamdomeenile.
`__Host-` eesliide keelab `Domain`-i üldse.

## MÕÕDETUD: SameSite vaatab SAITI

    localhost:3000 ja localhost:5173                 ->  SAMA sait
    http://x.ee ja https://x.ee                      ->  eri sait
    https://piletikassa.ee ja https://kuri.ee        ->  eri sait
    https://www.piletikassa.ee ja api.piletikassa.ee ->  SAMA sait

Sait on skeem + registreeritav domeen. Port ei loe, alamdomeen ei loe. Seega ei kaitse
`SameSite` meid oma alamdomeeni eest — selleks on `__Host-`.

## Kaks aegumist

    absoluutne   12 h     sureb, ükskõik mida sa teed
    tegevusetus  30 min   sureb, kui sa oled vaikinud

Mõõdetud võltskellaga (`makeClock`), aegumist kontrollitakse LUGEMISEL:

    60 s sessioon, loetud 61 s pärast              ->  null
    vaikis 31 min                                  ->  null (tegevusetus)
    loetud iga 25 min järel, kokku 12,5 h          ->  null (absoluutne)

Kolmas rida näitab, miks üks aegumine ei piisa: aktiivne sessioon ei vaiki kunagi
30 minutit, aga 12 h piir tapab ta ikkagi. Ainult absoluutse aegumisega kehtiks varastatud
küpsis lõpuni; ainult tegevusetusega elaks ta igavesti, kui varas teda vahel kasutab.

## MÕÕDETUD: hoidla

    2000 id-d (32 baiti, base64url, 43 märki)      ->  2000 erinevat
    k1: kaks sessiooni, k2: üks; deleteUser('k1')  ->  kustutatud 2, k2 elab
    bindSignIn: vana id pärast sisselogimist      ->  null; uus id kuulub k9-le

Id tuleb `crypto.randomBytes(32)`-st, mitte `Math.random`-ist: viimane ei ole
krüptograafiline ja tema seisu saab väljundist tagasi arvutada.

Kui sisselogimine ei vaheta id-d, saab ründaja ohvrile oma id ette anda (sessiooni
fikseerimine): ohver logib sisse, ründaja id muutub sisseloginuks.

## Kolm selgitust

**Miks `HttpOnly` on XSS-i vastu ainus, mis loeb.** XSS-i puhul jookseb ründaja skript
meie lehel, meie saidil. `SameSite`, `Secure` ja `__Host-` ei aita, sest päring tuleb
õigelt saidilt üle `https`. Ainult `HttpOnly` peidab küpsise skripti eest. XSS saab ikka
kasutaja nimel päringuid teha, aga id-d kaasa võtta ei saa: kui sakk suletakse, on
rünnak läbi.

**Miks väljalogimise küpsis peab kandma SAMU atribuute.** Brauser tunneb küpsise ära nime,
domeeni ja raja järgi. Teise `Path`-iga `Max-Age=0` rida kustutaks hoopis teise küpsise ja
meie oma jääks alles. `__Host-` küpsise ilma `Secure`-i ja `Path=/`-ta lükkab brauser
üldse tagasi. Väljalogitud kasutaja jääks siis brauseris sisse, kuigi server arvab
vastupidist.

**Miks `__Host-` eesliide jõustub brauseris, mitte sinu koodis.** Meie kood ainult saadab
`Set-Cookie` päise, salvestamise otsustab brauser. Brauser võtab `__Host-` nimega küpsise
vastu ainult `https`-lehelt, `Secure`, `Path=/` ja ilma `Domain`-ita. Rünnak, mille vastu
eesliide kaitseb, tuleb mujalt: alamdomeen või `http`-leht paneb meie nimega küpsise.
Seda koodi me ei kirjuta ega jooksuta — seda saab peatada ainult brauser.
