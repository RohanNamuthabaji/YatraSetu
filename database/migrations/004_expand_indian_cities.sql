-- YatraSetu: add an initial city reference point for previously
-- uncovered states and union territories.
-- Existing city records are preserved.
-- Coordinates are city/locality reference points, not temple locations.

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
    ('arunachal-pradesh', 'Itanagar', 'itanagar', 27.1440, 93.7220, 'Capital city of Arunachal Pradesh.'),
    ('chhattisgarh', 'Raipur', 'raipur', 21.2116, 81.6590, 'Capital city of Chhattisgarh.'),
    ('goa', 'Panaji', 'panaji', 15.4989, 73.8278, 'Capital city of Goa.'),
    ('haryana', 'Kurukshetra', 'kurukshetra', 29.9620, 76.8210, 'City in Haryana associated with the Mahabharata tradition.'),
    ('himachal-pradesh', 'Shimla', 'shimla', 31.1280, 77.1670, 'Capital city of Himachal Pradesh.'),
    ('jharkhand', 'Ranchi', 'ranchi', 23.34316, 85.30940, 'Capital city of Jharkhand.'),
    ('manipur', 'Imphal', 'imphal', 24.8310, 93.9460, 'Capital city of Manipur.'),
    ('meghalaya', 'Shillong', 'shillong', 25.5670, 91.8560, 'Capital city of Meghalaya.'),
    ('mizoram', 'Aizawl', 'aizawl', 23.7380, 92.6900, 'Capital city of Mizoram.'),
    ('nagaland', 'Kohima', 'kohima', 25.7200, 94.1080, 'Capital city of Nagaland.'),
    ('punjab', 'Amritsar', 'amritsar', 31.6459, 74.8570, 'Major pilgrimage city in Punjab.'),
    ('sikkim', 'Gangtok', 'gangtok', 27.3190, 88.6010, 'Capital city of Sikkim.'),
    ('telangana', 'Hyderabad', 'hyderabad', 17.4186, 78.5518, 'Capital city of Telangana.'),
    ('tripura', 'Agartala', 'agartala', 23.8890, 91.2460, 'Capital city of Tripura.'),
    ('andaman-and-nicobar-islands', 'Port Blair', 'port-blair', 11.6560, 92.7440, 'Major administrative and settlement centre of Andaman and Nicobar Islands.'),
    ('chandigarh', 'Chandigarh', 'chandigarh', 30.7330, 76.7790, 'Capital city of Chandigarh and shared capital of Punjab and Haryana.'),
    ('dadra-and-nagar-haveli-and-daman-and-diu', 'Silvassa', 'silvassa', 20.2737, 73.0046, 'Administrative centre of Dadra and Nagar Haveli.'),
    ('ladakh', 'Leh', 'leh', 34.1600, 77.5800, 'Major town and administrative centre of Ladakh.'),
    ('lakshadweep', 'Kavaratti', 'kavaratti', 10.5700, 72.6400, 'Capital and administrative headquarters of Lakshadweep.'),
    ('puducherry', 'Puducherry', 'puducherry', 11.93381, 79.82979, 'Capital city of the Union Territory of Puducherry.')
) AS v(state_slug, name, slug, latitude, longitude, description)
JOIN states s ON s.slug = v.state_slug
ON CONFLICT (state_id, slug) DO NOTHING;