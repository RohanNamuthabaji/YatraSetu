
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool, tx } from './pool.js';

type TempleImport = {
  slug: string;
  name: string;
  artStyle?: 'north' | 'south' | 'east' | 'hill' | 'heritage' | 'modern';
  stateSlug: string;
  city: string;
  citySlug: string;
  district: string;
  cityLatitude: number;
  cityLongitude: number;
  latitude: number;
  longitude: number;
  coordinateSourceNote: string;
  deity: string;
  deityTags?: string[];
  tradition?: string;
  address?: string;
  shortDescription: string;
  description?: string;
  history?: string;
  significance?: string;
  architecture?: string;
  officialWebsite?: string;
  sourceName: string;
  sourceUrl: string;
};

type TempleImageImport = {
  templeSlug: string;
  url: string;
  caption?: string;
  credit: string;
  license: string;
  sourceUrl: string;
};

type ImportFile = {
  temples: TempleImport[];
  images?: TempleImageImport[];
};

const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../',
);

const dataFile = path.join(
  projectRoot,
  'database',
  'import',
  'india-temples.json',
);

function validateUrl(value: string, field: string, index: number) {
  try {
    const url = new URL(value);

    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      throw new Error();
    }
  } catch {
    throw new Error(`Record ${index + 1}: invalid ${field}.`);
  }
}

function validateTemple(t: TempleImport, index: number) {
  const required = [
    t.slug,
    t.name,
    t.stateSlug,
    t.city,
    t.citySlug,
    t.district,
    t.deity,
    t.shortDescription,
    t.sourceName,
    t.sourceUrl,
    t.coordinateSourceNote,
  ];

  if (required.some(
    (value) => typeof value !== 'string' || !value.trim(),
  )) {
    throw new Error(`Record ${index + 1}: missing required text field.`);
  }

  for (const [field, value] of Object.entries({
    cityLatitude: t.cityLatitude,
    cityLongitude: t.cityLongitude,
    latitude: t.latitude,
    longitude: t.longitude,
  })) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new Error(`Record ${index + 1}: invalid ${field}.`);
    }
  }

  if (
    Math.abs(t.cityLatitude) > 90 ||
    Math.abs(t.latitude) > 90 ||
    Math.abs(t.cityLongitude) > 180 ||
    Math.abs(t.longitude) > 180
  ) {
    throw new Error(`Record ${index + 1}: coordinates out of range.`);
  }

  validateUrl(t.sourceUrl, 'sourceUrl', index);

  if (t.officialWebsite) {
    validateUrl(t.officialWebsite, 'officialWebsite', index);
  }

  if (t.deityTags && !Array.isArray(t.deityTags)) {
    throw new Error(`Record ${index + 1}: deityTags must be an array.`);
  }
}

async function main() {
  if (!fs.existsSync(dataFile)) {
    throw new Error(
      `Import file not found: ${dataFile}\nCreate database/import/india-temples.json first.`,
    );
  }

  const input = JSON.parse(
    fs.readFileSync(dataFile, 'utf8'),
  ) as ImportFile;

  if (!Array.isArray(input.temples)) {
    throw new Error('Import JSON must contain a temples array.');
  }

  if (input.temples.length === 0) {
    throw new Error('No temple records found. Nothing imported.');
  }

  const seenSlugs = new Set<string>();

  input.temples.forEach((temple, index) => {
    validateTemple(temple, index);

    if (seenSlugs.has(temple.slug)) {
      throw new Error(`Duplicate temple slug in import: ${temple.slug}`);
    }

    seenSlugs.add(temple.slug);
  });

  (input.images ?? []).forEach((image, index) => {
    if (![image.templeSlug, image.url, image.credit, image.license, image.sourceUrl].every((v) => typeof v === 'string' && v.trim())) {
      throw new Error(`Image ${index + 1}: missing required image provenance.`);
    }
    validateUrl(image.url, 'image url', index);
    validateUrl(image.sourceUrl, 'image sourceUrl', index);
  });

  let citiesAdded = 0;
  let templesAdded = 0;
  let templesSkipped = 0;
  let imagesAdded = 0;

  await tx(async (client) => {
    for (const temple of input.temples) {
      const state = await client.query(
        `SELECT id FROM states WHERE slug = $1`,
        [temple.stateSlug],
      );

      if (state.rowCount !== 1) {
        throw new Error(
          `State not found: ${temple.stateSlug}. Import stopped.`,
        );
      }

      const stateId = state.rows[0].id;

      const cityInsert = await client.query(
        `INSERT INTO cities (
          state_id, name, slug, latitude, longitude, description
        )
        VALUES ($1, $2, $3, $4, $5, $6)
        ON CONFLICT (state_id, slug) DO NOTHING`,
        [
          stateId,
          temple.city,
          temple.citySlug,
          temple.cityLatitude,
          temple.cityLongitude,
          `District: ${temple.district}. ${temple.city} reference location.`,
        ],
      );

      citiesAdded += cityInsert.rowCount ?? 0;

      const city = await client.query(
        `SELECT id FROM cities
         WHERE state_id = $1 AND slug = $2`,
        [stateId, temple.citySlug],
      );

      if (city.rowCount !== 1) {
        throw new Error(
          `Could not resolve city ${temple.citySlug}. Import stopped.`,
        );
      }

      const address =
        temple.address?.trim() ||
        `${temple.city}, ${temple.district}, India`;

     
const result = await client.query(
  `INSERT INTO temples (
    slug, name, main_deity, deity_tags, tradition,
    city_id, address, latitude, longitude, coordinates_note,
    short_description, description, history, significance,
    architecture, art_style, official_website, info_source, source_url,
    verification_status, is_demo, is_published
  )
  VALUES (
    $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
    $11, $12, $13, $14, $15, $16, $17, $18, $19,
    'PENDING_VERIFICATION', FALSE, TRUE
  )
  ON CONFLICT (slug) DO NOTHING`,
  [
    temple.slug,
    temple.name,
    temple.deity,
    temple.deityTags ?? [],
    temple.tradition ?? null,
    city.rows[0].id,
    address,
    temple.latitude,
    temple.longitude,
    temple.coordinateSourceNote,
    temple.shortDescription,
    temple.description ?? null,
    temple.history ?? null,
    temple.significance ?? null,
    temple.architecture ?? null,
    temple.artStyle ?? null,
    temple.officialWebsite ?? null,
    temple.sourceName,
    temple.sourceUrl,
  ],
);


      if ((result.rowCount ?? 0) > 0) {
        templesAdded++;
      } else {
        templesSkipped++;
      }
    }

    for (const image of input.images ?? []) {
      const temple = await client.query(
        `SELECT id FROM temples WHERE slug = $1`,
        [image.templeSlug],
      );
      if (temple.rowCount !== 1) {
        throw new Error(`Image references unknown temple slug: ${image.templeSlug}`);
      }
      const imageResult = await client.query(
        `INSERT INTO temple_images (temple_id, url, caption, credit, license, is_primary, status)
         SELECT $1, $2, $3, $4, $5, NOT EXISTS (
           SELECT 1 FROM temple_images WHERE temple_id = $1 AND status = 'APPROVED'
         ), 'APPROVED'
         WHERE NOT EXISTS (
           SELECT 1 FROM temple_images WHERE temple_id = $1 AND url = $2
         )`,
        [temple.rows[0].id, image.url, image.caption ?? null, `${image.credit} · Source: ${image.sourceUrl}`, image.license],
      );
      imagesAdded += imageResult.rowCount ?? 0;
    }
  });

  console.log('\n========== YATRASETU BULK IMPORT ==========');
  console.log(`Input temple records : ${input.temples.length}`);
  console.log(`New cities added     : ${citiesAdded}`);
  console.log(`New temples added    : ${templesAdded}`);
  console.log(`Existing temples     : ${templesSkipped}`);
  console.log(`Approved photos added: ${imagesAdded}`);
  console.log('Database transaction : COMMITTED');
  console.log('===========================================\n');
}

main()
  .catch((error) => {
    console.error('\n[BULK IMPORT FAILED]', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
