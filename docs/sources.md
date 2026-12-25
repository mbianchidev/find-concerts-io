# Gig sources

The source list lives in `src/server/scraper.ts` (calendars and the two oldest
London adapters) and `src/server/venue-feeds.ts` (venue programmes). `/sources`
shows when each one was last collected and what went wrong.

| City      | Sources                                                                                      |
| --------- | -------------------------------------------------------------------------------------------- |
| Berlin    | metal.de concert calendar, Lido, Astra Kulturhaus                                            |
| Amsterdam | Metal Agenda, Melkweg                                                                        |
| London    | The Underworld, The Black Heart, Electric Ballroom, Electric Brixton, The Dome, Scala, Troxy |
| Milan     | Alcatraz, Magazzini Generali, Santeria, Circolo Magnolia                                     |

Haarlem and Utrecht are still collected through Metal Agenda. They appear in the
full listing but have no city poster of their own.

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
3. If no artist is known, genre words in the listing itself decide.

Everything else is left out. This misses small bands without tags, and a wrong
community tag can let a gig through. Each gig records which rule was used in
`source.genre_basis`.

MusicBrainz allows one request per second. Results are cached for 60 days, or
seven days for unknown names, and one run looks up at most 250 artists.

## Duplicates

The same gig is often listed by a calendar and by its venue. Two listings are one
gig when the date, city, venue, and a headliner match and start times are at most
three hours apart. The venue's details win, and the first id is kept so saved gigs
keep working.

## Adding a venue

Add a `feed({...})` entry and a parser to `src/server/venue-feeds.ts`, plus a test
with made-up markup. Check first that robots.txt allows the page, that dates carry
a year or a weekday, and that the page works without a browser. Add its picture
host to `src/lib/image-sources.json`.

Checked and left out: Paradiso (robots.txt excludes some automated clients), The
Garage (refuses requests), Fabrique (a 52 MB page), O2 Academy venues and Unipol
Forum (need a browser), and Legend Club (no usable listing).
