# Gig sources

The source list lives in `src/server/scraper.ts` (calendars and the two oldest
London adapters), `src/server/venue-feeds.ts`, and one file per area in
`src/server/venues/` (venue programmes). `/sources`
shows when each one was last collected and what went wrong.

### Berlin

SO36, Astra Kulturhaus, Lido, Cassiopeia, Wild at Heart, Supamolly, Schokoladen,
Clash, Badehaus, Bi Nuu, Privatclub, Frannz Club, Kesselhaus, Hole44, Huxleys Neue
Welt, Festsaal Kreuzberg, Metropol, Gretchen, Quasimodo, Columbiahalle, Columbia
Theater, Zitadelle Spandau, Tempodrom, Uber Eats Music Hall.

Calendars that cover further halls: metal.de, Greyzone Concerts, Trinity Music.

### Amsterdam, Utrecht, and Haarlem

- Amsterdam: Paradiso, Melkweg, OCCII, Q-Factory, De Nieuwe Anita, Cinetol,
  Tolhuistuin, AFAS Live, Ziggo Dome
- Utrecht: TivoliVredenburg, De Helling, EKKO, ACU
- Haarlem: Patronaat

Metal Agenda covers further halls in all three. Haarlem and Utrecht appear in the
full listing but have no city poster of their own.

### London

The Underworld, The Black Heart, New Cross Inn, Cart & Horses, The Fighting Cocks,
The Lexington, The Dome, Electric Ballroom, Electric Brixton, Scala, Dingwalls,
Barfly Camden, Dublin Castle, 100 Club, MOTH Club, The Windmill, Signature Brew,
Islington Assembly Hall, Village Underground, EartH, Heaven, Outernet Live, KOKO,
Roundhouse, Troxy, Eventim Apollo, The O2 (with indigo at The O2).

### Milan

Alcatraz, Magazzini Generali, Santeria, Circolo Magnolia, Live Club (Trezzo
sull'Adda), Fabrique, Arci Bellezza, Bloom (Mezzago), Biko.

The TrueMetal.it calendar covers clubs without a readable programme, such as Legend
Club and La Cripta.

## Ticketmaster

Set `TICKETMASTER_API_KEY` to also read the Discovery API for the four cities.
Without a key these sources are not configured and nothing is requested. For the
public site, add the key as a repository secret with the same name.

## Which gigs are kept

Most venues host every kind of music, so each listing needs a genre first:

1. The venue's own genre tags decide when it publishes them.
2. Otherwise the billed artists are looked up on
   [MusicBrainz](https://musicbrainz.org/doc/MusicBrainz_API). Community tags must
   mainly say rock, metal, punk, or hardcore. Unknown names and names shared by
   several known artists do not count. An unknown "A & B" is tried as two acts.
3. Bands tour, so an act that MusicBrainz does not know takes the genres that a venue
   or calendar gave the same name in any other city.
4. If no artist is known, genre words in the listing itself decide.
5. Clubs that book almost only this music (`houseGenres`: New Cross Inn and Cart &
   Horses) keep the acts that are still undecided.

Everything else is left out. This misses small bands without tags, and a wrong
community tag can let a gig through. Each gig records which rule was used in
`source.genre_basis`.

MusicBrainz allows one request per second and is often busy, so names with several
words are looked up ten at a time. Results are cached for 60 days, or seven days for
unknown names. One run spends at most 40 minutes on lookups; the rest wait for the
next one.

## Duplicates

The same gig is often listed by a calendar and by its venue. Two listings are one
gig when the date, city, venue, and a headliner match and start times are at most
three hours apart. City names, "Club", and former names in brackets are ignored when hall
names are compared. The venue's details win, and the first id is kept so saved gigs
keep working.

The stored listings are then compared once more whenever the list is read, so that
every concert is shown once per city and day:

- In one hall, a longer billing ("Mock Anvil and Friends"), a one-letter spelling
  slip, or a band name that is only in the title also counts as the same band.
- In two halls, the headliner or two bands must match exactly. This happens when a
  show moved. Party and festival names alone are not enough.
- The hall's own programme beats a calendar, a listing that is still being refreshed
  beats an old one, and then the fuller line-up wins.
- Two shows that one hall lists separately, such as a matinee, both stay.

Nothing is deleted by this step (`src/server/duplicates.ts`). The ids of the merged
listings are kept in `other_ids`, so saved gigs and old links still lead to the concert.

A listing that says its show moved to another hall is left out; the new hall lists it.

## Adding a venue

Add a `feed({...})` entry to the area's file in `src/server/venues/`. Most programmes
repeat one block per gig, which `cards({...})` reads from a few selectors.
`structuredEvents` reads JSON-LD, `tribeEvents` reads The Events Calendar plugin, and
other pages need a small parser. Set `calendar: true` for a source that lists many
halls. Add a test with made-up markup, and the picture host to
`src/lib/image-sources.json`.

Next.js accepts at most 50 picture hosts, so only hosts with many matching gigs are
listed. Gigs from other venues show the artist photo or the default picture.

Check first that robots.txt allows the page, that dates carry a year or a weekday,
and that the page works without a browser.

## Checked and left out

- Refuse automated requests: O2 Academy Brixton and Islington, O2 Forum Kentish Town,
  O2 Shepherd's Bush Empire, The Garage, The Grace, Oslo, Electrowerkz, Bitterzoet,
  Uber Arena, Unipol Forum
- robots.txt excludes the programme: Stressfaktor, dB's, Druso
- No readable programme of their own: Legend Club, Slaughter Club, Køpi, Tommyhaus,
  Urban Spree, The Dev, Hope & Anchor, 229, OVO Arena Wembley

Some of their gigs still arrive through the calendars above.
