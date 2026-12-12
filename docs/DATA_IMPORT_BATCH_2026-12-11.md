# YatraSetu data import batch — 11 Dec 2026

This batch extends the existing catalogue without resetting or reseeding the database.

## Import contents
- `database/import/india-temples.json`: 17 records total (the already-imported Annavaram record plus 16 additional temple records).
- Six image records reference correctly matched Wikimedia Commons photographs. The image entries include author credit, source page and licence.
- New records are inserted as `PENDING_VERIFICATION`; the importer does not claim temple-authority verification.
- Coordinates carry an explicit source note and should be checked against the temple/official map before turn-by-turn navigation.

## Sources used for this batch
- Uttarakhand Tourism — Char Dham: https://uttarakhandtourism.gov.in/experiences/char-dham
- Uttarakhand Tourism — Spiritual destinations: https://uttarakhandtourism.gov.in/experiences/sprituality
- Academic temple-coordinate reference (Uttarakhand and Himachal Pradesh): https://www.rgmcet.edu.in/NAAC/2023/1.3.3/Project%20Reports/2019-20-Projects/2019-20-CE%20SEISMIC%20SAFETY%20OF%20TEMPLES%20IN%20HIMALAYAN-4.pdf#page=29
- ASI Guwahati Circle — Hayagriva Madhava Temple: https://asiguwahaticircle.gov.in/hayagriva%20madhava%20temple.html
- National Monuments Authority — Hayagriva Madhava protected-area report: https://www.nma.gov.in/showfile.php?lang=2&level=1&lid=2105&ls_id=1694#page=8
- Odisha Tourism — Temple tour: https://apps.odishatourism.gov.in/tour/temple-tour
- Odiapedia monument record (citing ASI list) — Lingaraj Temple: https://odiapedia.com/monuments/n-or-45
- Kerala Tourism — Temples directory: https://www.keralatourism.org/destination/temples/
- Wikidata WikiProject Kerala — temple coordinate inventory: https://www.wikidata.org/wiki/Wikidata:WikiProject_Kerala/Lists/Temples
- Tripura Tourism: https://tripuratourism.gov.in/
- Mapcarta/OpenStreetMap — Tripura Sundari Temple: https://mapcarta.com/W656848966
- Mapcarta/OpenStreetMap — Manakula Vinayagar Temple: https://mapcarta.com/N7016742495
- Gujarat Tourism — Religious sites: https://gujarattourism.com/religious-site.html?cid=3

## Photograph attribution and licences
- Mahabodhi Temple — Wikirapra, CC BY-SA 3.0: https://commons.wikimedia.org/wiki/File:Mahabodhi_Temple,_Bodh_Gaya.jpg
- Kedarnath Temple — Nehasnaps0306, CC BY-SA 4.0: https://commons.wikimedia.org/wiki/File:Kedarnath_temple_in_uttarakhand.jpg
- Badrinath Temple — Harshit SR, CC BY-SA 4.0: https://commons.wikimedia.org/wiki/File:Badrinath_Temple.jpg
- Somnath Temple — Ms Sarah Welch, CC0 1.0: https://commons.wikimedia.org/wiki/File:%22Aerial_view_of_Somnath_temple_01,_Prabhas_Patan_Gujarat.jpg
- Kamakhya Temple — Deeporaj, CC BY-SA 4.0: https://commons.wikimedia.org/wiki/File:A_Kamakhya_Temple,_Guwahati.JPG
- Lingaraj Temple — Satyakam Parthasarathy, CC BY-SA 4.0: https://commons.wikimedia.org/wiki/File:Lingaraj_Temple_,_Bhubaneswar.jpg

## Safe import command
From the project root:
```bash
npm exec --workspace backend -- tsx src/db/import-temples.ts
```

Do NOT run `db:seed`, `db:reset`, or `db:setup`. The existing seed/reset flow can truncate user and application data. The importer is transactional and skips duplicate temple slugs and duplicate image URLs.
