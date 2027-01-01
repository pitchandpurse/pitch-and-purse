# Changelog: match calendar 1–14 January 2027

## 1 January 2027: refresh
- **how-to-watch.md:** La Liga in the UK now confirmed on both Premier Sports and ESPN on Disney+ for every remaining match from 2 January; updated the Espanyol v Barcelona listing. Added France (ESPN on Disney+) for La Liga and confirmed Premier Sports for the Copa del Rey in the UK ([LALIGA](https://www.laliga.com/en-GB/news/laliga-disney-and-premier-sports-join-forces-to-bring-every-laliga-ea-sports-match-to-fans-in-the-uk-and-ireland)).
- **matches-to-watch.md:** Barcelona injury news updated for Espanyol v Barcelona: Hansi Flick confirmed Lamine Yamal is available; Gerard Martín is out ([OneFootball](https://onefootball.com/en/news/flick-talks-lamine-balde-eric-joan-garcia-de-jong-christensen-espart-pesquer-ahead-of-espanyol-vs-barcelona-44055711)).
- **fixtures.csv:** no fixture changes found when checked against ESPN and BBC Sport. FA Cup fourth-round draw (11 January) and Copa del Rey quarter-final draw (8 January) have not yet taken place.
- **Page:** updated in place to match (https://cursor.com/canvas/store-30fcf467-1ea5-4b14-ab5a-36c8b5a7ccca/5026bc80-5f23-4f32-97d5-38558ce588ca).
- No API-Football requests were used. Nothing was written to the site or any database.

## 31 December 2026: scope expansion
Requested by the Pitch & Purse Chief of Staff. The live site's match calendar will be fed from these files, so the window now covers every club in the 2026/27 top flights of the Premier League, La Liga, Bundesliga, Serie A, Ligue 1 and Primeira Liga.

- **fixtures.csv:** grew from 97 to 150 rows. Added 53 fixtures: all remaining top-flight league matches in the window, plus domestic cup ties involving a top-flight club.
  - Premier League: Leeds v Everton (1 Jan), Nottingham Forest v Fulham, Chelsea v Newcastle, Nottingham Forest v Hull, Fulham v Tottenham, Ipswich v Coventry.
  - FA Cup: Wolves v Everton, Coventry v Barrow, Mansfield v Tottenham, Brentford v Hull, Blackburn v Newcastle.
  - La Liga: Levante v Valencia, Málaga v Elche, Racing v Athletic, Deportivo v Rayo, Valencia v Málaga.
  - Copa del Rey: Athletic v Deportivo, Tenerife v Sevilla, Valencia v Alavés.
  - Serie A: 12 matches, including Parma v Venezia and Fiorentina v Lazio.
  - Bundesliga: Frankfurt v Schalke, Bremen v Union, Augsburg v Mönchengladbach, Elversberg v Frankfurt, Union v Paderborn, Schalke v Bremen.
  - Ligue 1: Lorient v Auxerre, Toulouse v Angers, Paris FC v Le Havre.
  - Coupe de France: Strasbourg v Le Havre, Clermont v Le Mans, Lorient v Les Ulis, Bayonne v Nice.
  - Primeira Liga: 9 matches, including Estoril v Marítimo.
  - `covered_clubs` now lists every top-flight club in the match. Every club in each league's BBC Sport table appears at least once.
  - Left out: Farense v Académica (Taça de Portugal, 3 Jan), because both clubs are in the second tier. Wolves, a Championship club, appear only as hosts of Everton in the FA Cup.
- **matches-to-watch.md:** re-ranked with relegation battles in scope. Ipswich Town v Coventry City (relegation battle) enters at 7. Roma v AC Milan moves from 7 to 8. Liverpool v Crystal Palace (Carabao Cup semi-final) drops out of the top eight to "Also worth a look", alongside other relegation fixtures.
- **how-to-watch.md:** standout table updated for the new ranking. Added a note that rights are sold by competition, so each league row covers all of that league's clubs.
- **Page:** updated in place to match.
- No API-Football requests were used. Nothing was written to the site or any database.

## 31 December 2026: first version
Calendar for clubs in 2026-27 European competitions only: 97 matches, eight ranked matches to watch.
