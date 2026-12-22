# Ülesanne 5 - vahevara, rollid ja objektitasemel õigused

Kood: `security/permissions.js`, kontroll: `node materials/check-permissions.js` (36 kontrolli OK).

Vahevara `makeAuth` loeb küpsisest sessiooni ja paneb päringule ALATI `req.user`-i:

    küpsist ei ole         ->  req.user === null (väli on olemas, väärtus null)
    korras sessioon        ->  req.user = { id: "mari", role: "organizer" }

## MÕÕDETUD: IDOR

Kaks korraldajat, Mari ja Jaan, kumbki oma sündmusega. Muutmine (`event:update`):

    mari, OMA sündmus       ->  ok, base "owner"
    mari, JAANI sündmus     ->  404
    admin, jaani sündmus    ->  ok, base "all"
    rollikontroll üksi      ->  MÕLEMAL juhul "tohib"

Rollikontroll `may(mari, "event:update_own")` vastab `true` nii Mari kui ka Jaani sündmuse
kohta, sest õiguste tabel ei tea, kelle oma sündmus on. Omandi otsustab andmebaas
(`object.ownerId === user.id`), mitte õiguste tabel.

## Vaikimisi keelatud

    GET /api/events/42         ->  avalik (muster klapib)
    DELETE /api/events/42      ->  KAITSTUD (vale meetod), 401
    GET /api/reports           ->  KAITSTUD (ei ole nimekirjas), 401
    POST /api/events           ->  KAITSTUD (vale meetod), 401
    GET /api/events/42/seats   ->  KAITSTUD (muster ei klapi), 401
    GET /api/health            ->  avalik

Avalikke marsruute on viis: `GET /api/health`, `GET /api/events`, `GET /api/events/:id`,
`POST /api/login`, `POST /api/register`. Kõik muu on kaitstud ilma, et keegi peaks seda
meeles pidama: uus marsruut on vaikimisi suletud, mitte avatud.

## Kuus olukorda

| olukord                                      | kood | mida ta kliendile ütleb |
|----------------------------------------------|------|-------------------------|
| anonüüm, avalik marsruut (`GET /api/events`) | 200  | siin on andmed |
| anonüüm, kaitstud marsruut                   | 401  | logi sisse ja proovi uuesti |
| kasutaja tahab sündmust luua (roll ei luba)  | 403  | sul ei ole õigust, ära proovi uuesti |
| korraldaja, OMA sündmus                      | 200  | ok |
| korraldaja, VÕÕRAS sündmus                   | 404  | ei leitud — ei ütle, et sündmus on olemas |
| korraldaja, olematu sündmus                  | 404  | ei leitud — täpselt sama vastus |

## Kolm selgitust

**Miks võõras objekt annab 404.** 403 ütleks: „sündmus 2 on olemas, aga ta ei ole sinu“.
Id-sid läbi käies saaks ründaja nii teada, mis on olemas ja kui palju. 404 on võõra ja
olematu objekti puhul sama vastus, seega ei saa ründaja midagi teada.

**Miks roll ei ole õigus.** Roll on õiguste kogum, kood küsib õigust:
`may(user, "event:update_own")`, mitte `user.role === "organizer"`. Kui lisandub uus roll,
muutub ainult tabel `ROLES`, mitte iga `if` koodis. Ja õigus ütleb ainult, MIDA tohib
teha, mitte MILLE kallal: „korraldaja tohib muuta oma sündmusi“ ei ütle, kas see sündmus
on tema oma. Mõõtmine näitab seda — rollikontroll ütles mõlemal juhul „tohib“.

**Miks peidetud nupp ei ole turve.** Liides jookseb kliendi käes. Igaüks saab saata sama
päringu `curl`-i või arendaja tööriistadega, nuppu vajutamata. Nupu peitmine on
kasutajakogemus: ära näita seda, mida kasutaja nagunii teha ei saa. Turve on see, et server
kontrollib IGAT päringut ise ja liides näitab ainult serveri vastust.
