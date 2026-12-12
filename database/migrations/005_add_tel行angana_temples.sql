
-- YatraSetu: Telangana temple expansion
-- Adds two cities if missing and two temple records.
-- Does not overwrite or delete existing records.
-- No illustrative timings or unconfirmed facilities are inserted.

-- 1. Add the two city records if they do not already exist.

INSERT INTO cities (
    state_id,
    name,
    slug,
    latitude,
    longitude,
    description
)
SELECT
    s.id,
    v.name,
    v.slug,
    v.latitude,
    v.longitude,
    v.description
FROM (
    VALUES
    (
        'Yadagirigutta',
        'yadagirigutta',
        17.5841,
        78.9467,
        'Temple town in Yadadri Bhuvanagiri district, Telangana.'
    ),
    (
        'Bhadrachalam',
        'bhadrachalam',
        17.6669,
        80.8828,
        'Pilgrimage town on the Godavari in Bhadradri Kothagudem district, Telangana.'
    )
) AS v(name, slug, latitude, longitude, description)
JOIN states s ON s.slug = 'telangana'
ON CONFLICT (state_id, slug) DO NOTHING;


-- 2. Add Yadadri Lakshmi Narasimha Swamy Temple.

INSERT INTO temples (
    slug,
    name,
    main_deity,
    tradition,
    city_id,
    address,
    latitude,
    longitude,
    coordinates_note,
    short_description,
    official_website,
    info_source,
    source_url,
    verification_status
)
SELECT
    'yadadri-lakshmi-narasimha-temple',
    'Sri Lakshmi Narasimha Swamy Temple',
    'Lord Lakshmi Narasimha (Vishnu)',
    'Vaishnava',
    c.id,
    'Yadagirigutta, Yadadri Bhuvanagiri district, Telangana, India',
    17.5892,
    78.9446,
    'Coordinates from published geographic reference; confirm exact entrance pin before navigation.',
    'Hilltop temple dedicated to Sri Lakshmi Narasimha Swamy at Yadagirigutta, also known as Yadadri.',
    'https://yadagiriguttasrilakshminarasimhaswamy.org/',
    'Telangana Government district tourism information and temple website.',
    'https://yadadri.telangana.gov.in/places-of-interest/',
    'PENDING_VERIFICATION'
FROM cities c
JOIN states s ON s.id = c.state_id
WHERE c.slug = 'yadagirigutta'
  AND s.slug = 'telangana'
ON CONFLICT (slug) DO NOTHING;


-- 3. Add Sita Ramachandraswamy Temple, Bhadrachalam.

INSERT INTO temples (
    slug,
    name,
    main_deity,
    tradition,
    city_id,
    address,
    latitude,
    longitude,
    coordinates_note,
    short_description,
    official_website,
    info_source,
    source_url,
    verification_status
)
SELECT
    'sita-ramachandraswamy-temple-bhadrachalam',
    'Sri Sita Ramachandraswamy Temple',
    'Lord Rama and Goddess Sita',
    'Vaishnava',
    c.id,
    'Bhadrachalam, Bhadradri Kothagudem district, Telangana 507111, India',
    17.666922,
    80.882761,
    'Coordinates from published geographic reference; confirm exact entrance pin before navigation.',
    'Important Rama pilgrimage shrine on the banks of the Godavari River at Bhadrachalam.',
    'https://www.sitaramaswamy.org/',
    'Telangana Government district tourism information and temple Devasthanam website.',
    'https://kothagudem.telangana.gov.in/tourist-place/sri-seetha-ramachandra-swamy-devasthanam/',
    'PENDING_VERIFICATION'
FROM cities c
JOIN states s ON s.id = c.state_id
WHERE c.slug = 'bhadrachalam'
  AND s.slug = 'telangana'
ON CONFLICT (slug) DO NOTHING;
