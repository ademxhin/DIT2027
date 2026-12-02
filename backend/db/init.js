import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDatabaseConnection } from './connection.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_PATH = path.join(__dirname, 'schema.sql');

const KEYBOARD_DETAIL_IMAGE =
  'https://lh3.googleusercontent.com/aida/ALJJyrB0tMgnlz_F2GGX5dIItSe30B8Ou9DQFKiFhpCNkE-LZ7PcraroNmkKdJttOv7EAa-PNC1_OM79evjK-zCvnwraQjntNnuOAmuGgngOeNX3P41IjvYzse6kLf7aVaMCUHGbqvCf4ZjZSlFKWdwbCMl6rBNyk3cU1MXvG9s7KzHUsWAs6KUs7tOn3rKGKlE4c9quMKk0AtpyijeABb-0cvQFg9T9J0pSyXkAw181WDWU7qU9MHb2TbkK0m3cqAmuC_o';

const SIDE_PORTS_DETAIL_IMAGE =
  'https://lh3.googleusercontent.com/aida/ALJJyrAkw3tjcO42LcSEfD0rf0SzUX1fZmgBx5b0b7g1A6m-_94QRNSUSTojUHxqvbzHEH5ss0uSr9glbyeAU8T5BmAxd8ODocYGoK-S0Kc2zEC3-1HZFMA6eLG6PonweHwhBqeUWqeHZTb56tmfI51L_GIYKNIU5IiSmm95whl-z0vShiQJ4NRrJNMXUNST53I_0UQPCU0sgP2Hk93fsHcZ2x6ShOW56eKH6pIeamzlsk4S-0FmpfI68sLXQ_gFFA';

const SEED_CATEGORIES = [
  {
    slug: 'business',
    name: 'Επαγγελματικά',
    description: 'Αξιοπιστία & ασφάλεια',
  },
  {
    slug: 'ultrabook',
    name: 'Ultrabook',
    description: 'Ελαφριά & φορητά',
  },
  {
    slug: 'student',
    name: 'Φοιτητικά',
    description: 'Καθημερινή χρήση',
  },
];

const SEED_PRODUCTS = [
  {
    sku: 'PER.924118',
    categorySlug: 'business',
    brand: 'Lenovo',
    shortTitle: 'Lenovo ThinkPad E16 Gen 2',
    title: 'Lenovo ThinkPad E16 Gen 2 16" FHD+',
    fullTitle: 'Lenovo ThinkPad E16 Gen 2 16" FHD+ (Core Ultra 5 / 16GB / 512GB SSD)',
    cpuShort: 'Intel Core Ultra 5',
    cpuFull: 'Intel Core Ultra 5 125U (12 πυρήνες, έως 4.3 GHz)',
    ramGb: 16,
    ramFull: '16 GB DDR5-5600',
    storageGb: 512,
    storageFull: '512 GB M.2 2242 PCIe 4.0x4 NVMe SSD',
    displayShort: '16" WUXGA IPS Anti-Glare',
    displayFull: '16" WUXGA (1920×1200) IPS, 300 nits, Anti-Glare',
    gpu: 'Ενσωματωμένη Intel Graphics',
    connectivity: 'Wi-Fi 6E, Bluetooth 5.3, Thunderbolt 4, USB-C 3.2, 2× USB-A, HDMI 2.1, Ethernet RJ-45',
    weightWarranty: '1,81 kg · 2 έτη επίσημη εγγύηση',
    priceCents: 89900,
    stockQty: 12,
    featured: 1,
    imageUrl:
      'https://lh3.googleusercontent.com/aida/ALJJyrBbiKgiyw5c0xjpWSBb6fGqR-TICn_lG1tVoZUxyil6c2t9ehiZsj29DJ6YmTRgqHHTkT-79RLhX7-rryD9PPfd5NZonJBA2uYMS97282LLtOhAJEQjgSQIJoPMf2a-QtdtRaiHAKn6XyXuj76ai0mhlOPX8fHZYyjGKreVZNvqOqevUZpw4NcWSQ5jf8uTVJR2FHQK1uood7nO28De227HYZMc4R3wiL6azv9X_oMQHoFv9ujZ3YH3uAeoDNlUT70',
  },
  {
    sku: 'PER.925041',
    categorySlug: 'ultrabook',
    brand: 'Dell',
    shortTitle: 'Dell XPS 13 9340',
    title: 'Dell XPS 13 9340 13.4" FHD+',
    fullTitle: 'Dell XPS 13 9340 13.4" FHD+ (Core Ultra 7 / 16GB / 1TB SSD)',
    cpuShort: 'Intel Core Ultra 7',
    cpuFull: 'Intel Core Ultra 7 155H (16 πυρήνες, έως 4.8 GHz)',
    ramGb: 16,
    ramFull: '16 GB LPDDR5x-7467',
    storageGb: 1024,
    storageFull: '1 TB M.2 PCIe 4.0 NVMe SSD',
    displayShort: '13.4" FHD+ InfinityEdge',
    displayFull: '13.4" FHD+ (1920×1200) InfinityEdge, 500 nits, Anti-Glare',
    gpu: 'Intel Arc Graphics',
    connectivity: 'Wi-Fi 7, Bluetooth 5.4, 2× Thunderbolt 4 (USB-C)',
    weightWarranty: '1,19 kg · 2 έτη επίσημη εγγύηση',
    priceCents: 129900,
    stockQty: 7,
    featured: 1,
    imageUrl:
      'https://lh3.googleusercontent.com/aida/ALJJyrCmEQkiQAr3z0uBbdNrvMf_-ddgLgxBsOmYTxkgt3ZX9Q9WL1gigTXLkMi8d5Y6qCERVzNBoxjeQDV-NiuCBVg6hQWmNhfscwcpg3qQ8MLrMstf6zZtddz8j3rqyZ5SllI6AjF7GpFX6Kr_RXUiCHsTUNiy_gC_CSKE3MD6dIQnP6cts7JHDIPDYljXz_Ehrg8esc5hmtgt4BQ_y4rOkcnRmc9Vl4BT6mMSkfKrw43GC_2UEgFbkAAVxg',
  },
  {
    sku: 'PER.921804',
    categorySlug: 'student',
    brand: 'HP',
    shortTitle: 'HP Pavilion 15-eg3005nv',
    title: 'HP Pavilion 15-eg3005nv 15.6" FHD',
    fullTitle: 'HP Pavilion 15-eg3005nv 15.6" FHD (Core i5-1335U / 8GB / 512GB SSD)',
    cpuShort: 'Intel Core i5-1335U',
    cpuFull: 'Intel Core i5-1335U (10 πυρήνες, έως 4.6 GHz)',
    ramGb: 8,
    ramFull: '8 GB DDR4-3200',
    storageGb: 512,
    storageFull: '512 GB PCIe NVMe M.2 SSD',
    displayShort: '15.6" FHD IPS Anti-Glare',
    displayFull: '15.6" FHD (1920×1080) IPS, Micro-Edge, Anti-Glare',
    gpu: 'Intel Iris Xe Graphics',
    connectivity: 'Wi-Fi 6, Bluetooth 5.3, 1× USB-C, 2× USB-A, HDMI 2.1',
    weightWarranty: '1,74 kg · 2 έτη επίσημη εγγύηση',
    priceCents: 64900,
    stockQty: 2,
    featured: 1,
    imageUrl:
      'https://lh3.googleusercontent.com/aida/ALJJyrC5lfV8dYQUVe7RDU3h_v1EQvgzkMnE3GX6iGz4RtfhegcXn6-G4i0AeBOBeEgd5HHGbFpCiI_qu6I_vR4zgIn1gVYqt1Pxu6Uc7LIPxSuQUHVD54yH0RP-Wu9rmZXfmBqNEHFMY4orSG7ogBkfJN5u_-KINWfF1xxxL1yw2leNpAB2p5wk-diOQ5i8RH8TN8dT2nOnc9ffltdrRqdzZ96hZUt9cuqr7EN2KJWDxH7tkEAE7ctmdeDc9FUCFA',
  },
  {
    sku: 'PER.926310',
    categorySlug: 'ultrabook',
    brand: 'ASUS',
    shortTitle: 'ASUS Zenbook 14 OLED',
    title: 'ASUS Zenbook 14 OLED 14" 3K',
    fullTitle: 'ASUS Zenbook 14 OLED 14" 3K (Ryzen 7 8840HS / 32GB / 1TB SSD)',
    cpuShort: 'AMD Ryzen 7 8840HS',
    cpuFull: 'AMD Ryzen 7 8840HS (8 πυρήνες, έως 5.1 GHz)',
    ramGb: 32,
    ramFull: '32 GB LPDDR5x',
    storageGb: 1024,
    storageFull: '1 TB M.2 NVMe PCIe 4.0 SSD',
    displayShort: '14" 3K OLED 120Hz',
    displayFull: '14" 3K (2880×1800) OLED, 120 Hz, 600 nits',
    gpu: 'AMD Radeon 780M Graphics',
    connectivity: 'Wi-Fi 6E, Bluetooth 5.3, 2× USB4 Type-C, 1× USB-A, HDMI 2.1',
    weightWarranty: '1,20 kg · 2 έτη επίσημη εγγύηση',
    priceCents: 139900,
    stockQty: 5,
    featured: 0,
    imageUrl:
      'https://lh3.googleusercontent.com/aida/ALJJyrBK-LDg29r5lgdYD6nuh8PegftKkB3DPlvzhUg63LU-MTYBatxZf33YDVQLzsHOD2JjN01NpARGGX_WqeQUxBTJWxkvGniQByl6dyUrpBnPmk4ATGEzpBlXjgrEg2SCBNv0xAIMEpZIav4-dAe9CrjW0f9HK5y4FTmPEdl-L_O6hCnBfax3dZ1aVuSaDx6tQNTBP7UlXoOYc4S7HMjqhO9pcg1-jmgQ2vcQarWw1RDLEAFJiRWjW6pqUBdhjbg',
  },
  {
    sku: 'PER.927112',
    categorySlug: 'ultrabook',
    brand: 'Apple',
    shortTitle: 'Apple MacBook Air 13.6" M3',
    title: 'Apple MacBook Air 13.6" M3',
    fullTitle: 'Apple MacBook Air 13.6" M3 (8-Core CPU / 16GB / 512GB SSD)',
    cpuShort: 'Apple M3 8-Core',
    cpuFull: 'Apple M3 (8-Core CPU, 10-Core GPU, 16-Core Neural Engine)',
    ramGb: 16,
    ramFull: '16 GB Unified Memory',
    storageGb: 512,
    storageFull: '512 GB SSD',
    displayShort: '13.6" Liquid Retina',
    displayFull: '13.6" Liquid Retina (2560×1664) IPS, 500 nits, True Tone',
    gpu: 'Apple 10-Core Integrated GPU',
    connectivity: 'Wi-Fi 6E, Bluetooth 5.3, MagSafe 3, 2× Thunderbolt / USB 4, Jack 3.5mm',
    weightWarranty: '1,24 kg · 1 έτος επίσημη εγγύηση',
    priceCents: 124900,
    stockQty: 9,
    featured: 0,
    imageUrl:
      'https://lh3.googleusercontent.com/aida/ALJJyrC222GbzEg7b-UgI8jkgyN6Jfy73qz1mJ4XE6yegjKjzPJmplmSeo3HE0vmtc3OKAVg2mUyLsG_lq_OQAI8XmyaqzVh4qwDCfLgm0I20506pRrly01YdnNFEX5Z00ITNwigoFR5FGTswj-LXjdKqN4d9HK3esjH4rOvHZeeVwSYWLwgCRXSbiry4kaVviasEFYl7pPzpHwVBKwIXqRN3apITBBP_xh6tbvdVa-CjaxWUbnuSLD_XEcvzy9TtcsF',
  },
  {
    sku: 'PER.920455',
    categorySlug: 'student',
    brand: 'Acer',
    shortTitle: 'Acer Aspire 5 A515-58P',
    title: 'Acer Aspire 5 A515-58P 15.6" FHD',
    fullTitle: 'Acer Aspire 5 A515-58P 15.6" FHD (Core i3-1315U / 8GB / 256GB SSD)',
    cpuShort: 'Intel Core i3-1315U',
    cpuFull: 'Intel Core i3-1315U (6 πυρήνες, έως 4.5 GHz)',
    ramGb: 8,
    ramFull: '8 GB LPDDR5',
    storageGb: 256,
    storageFull: '256 GB PCIe NVMe SSD',
    displayShort: '15.6" FHD IPS',
    displayFull: '15.6" FHD (1920×1080) IPS ComfyView',
    gpu: 'Intel UHD Graphics',
    connectivity: 'Wi-Fi 6, Bluetooth 5.1, 2× USB-A 3.2, HDMI 2.1, Jack 3.5mm',
    weightWarranty: '1,75 kg · 2 έτη επίσημη εγγύηση',
    priceCents: 46900,
    stockQty: 15,
    featured: 0,
    imageUrl:
      'https://lh3.googleusercontent.com/aida/ALJJyrBrfMB2covJh-t1ldzHRrHeFUuRvEPhPGSGKA9BfP4wFP0QoOqHjWCiOLz11dZR_YiKHkkbr-xQ1WavMjmeTQ8v8UkPCrizx1JRwnz_vJe3wPwvb2Vcl45VPUup6SWY5Crwh4xQxVAQt6nkL51nN7uWlMj_1JqjhgaGWbudNvuqHB4x_p2WaZGJuxbVX81dB-tPIqFCjAZLdlDcWGbCTcUfgNt1JiveZrExtnBwNvN3Dh7rP6vsLz-opUPfgQ',
  },
  {
    sku: 'PER.923410',
    categorySlug: 'business',
    brand: 'HP',
    shortTitle: 'HP ProBook 450 G10',
    title: 'HP ProBook 450 G10 15.6" FHD',
    fullTitle: 'HP ProBook 450 G10 15.6" FHD (Core i5-1335U / 16GB / 512GB SSD)',
    cpuShort: 'Intel Core i5-1335U',
    cpuFull: 'Intel Core i5-1335U (10 πυρήνες, έως 4.6 GHz)',
    ramGb: 16,
    ramFull: '16 GB DDR4-3200',
    storageGb: 512,
    storageFull: '512 GB PCIe NVMe SSD',
    displayShort: '15.6" FHD IPS',
    displayFull: '15.6" FHD (1920×1080) IPS, 250 nits, Anti-Glare',
    gpu: 'Intel Iris Xe Graphics',
    connectivity: 'Wi-Fi 6E, Bluetooth 5.3, 2× USB-C, 2× USB-A, HDMI 2.1, RJ-45',
    weightWarranty: '1,79 kg · 2 έτη επίσημη εγγύηση',
    priceCents: 78900,
    stockQty: 4,
    featured: 0,
    imageUrl:
      'https://lh3.googleusercontent.com/aida/ALJJyrC5lfV8dYQUVe7RDU3h_v1EQvgzkMnE3GX6iGz4RtfhegcXn6-G4i0AeBOBeEgd5HHGbFpCiI_qu6I_vR4zgIn1gVYqt1Pxu6Uc7LIPxSuQUHVD54yH0RP-Wu9rmZXfmBqNEHFMY4orSG7ogBkfJN5u_-KINWfF1xxxL1yw2leNpAB2p5wk-diOQ5i8RH8TN8dT2nOnc9ffltdrRqdzZ96hZUt9cuqr7EN2KJWDxH7tkEAE7ctmdeDc9FUCFA',
  },
  {
    sku: 'PER.922901',
    categorySlug: 'student',
    brand: 'Lenovo',
    shortTitle: 'Lenovo IdeaPad Slim 5',
    title: 'Lenovo IdeaPad Slim 5 14" OLED',
    fullTitle: 'Lenovo IdeaPad Slim 5 14" OLED (Ryzen 5 7530U / 16GB / 512GB SSD)',
    cpuShort: 'AMD Ryzen 5 7530U',
    cpuFull: 'AMD Ryzen 5 7530U (6 πυρήνες, έως 4.5 GHz)',
    ramGb: 16,
    ramFull: '16 GB DDR4-3200',
    storageGb: 512,
    storageFull: '512 GB M.2 PCIe 4.0 NVMe SSD',
    displayShort: '14" WUXGA OLED',
    displayFull: '14" WUXGA (1920×1200) OLED, 400 nits, 100% DCI-P3',
    gpu: 'AMD Radeon Graphics',
    connectivity: 'Wi-Fi 6, Bluetooth 5.2, 2× USB-C 3.2, 2× USB-A, HDMI 1.4b, microSD',
    weightWarranty: '1,46 kg · 2 έτη επίσημη εγγύηση',
    priceCents: 59900,
    stockQty: 0,
    featured: 0,
    imageUrl:
      'https://lh3.googleusercontent.com/aida/ALJJyrBbiKgiyw5c0xjpWSBb6fGqR-TICn_lG1tVoZUxyil6c2t9ehiZsj29DJ6YmTRgqHHTkT-79RLhX7-rryD9PPfd5NZonJBA2uYMS97282LLtOhAJEQjgSQIJoPMf2a-QtdtRaiHAKn6XyXuj76ai0mhlOPX8fHZYyjGKreVZNvqOqevUZpw4NcWSQ5jf8uTVJR2FHQK1uood7nO28De227HYZMc4R3wiL6azv9X_oMQHoFv9ujZ3YH3uAeoDNlUT70',
  },
];

export function initializeDatabase(db) {
  const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf8');
  db.exec(schemaSql);

  const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM products').get();
  if (countRow.cnt > 0) {
    return;
  }

  const insertCategory = db.prepare(`
    INSERT INTO categories (slug, name, description)
    VALUES (@slug, @name, @description)
    ON CONFLICT(slug) DO NOTHING
  `);

  const getCategoryBySlug = db.prepare('SELECT id FROM categories WHERE slug = ?');

  const insertProduct = db.prepare(`
    INSERT INTO products (
      sku, category_id, brand, short_title, title, full_title,
      cpu_short, cpu_full, ram_gb, ram_full, storage_gb, storage_full,
      display_short, display_full, gpu, connectivity, weight_warranty,
      price_cents, stock_qty, featured, image_url, gallery_json
    ) VALUES (
      @sku, @categoryId, @brand, @shortTitle, @title, @fullTitle,
      @cpuShort, @cpuFull, @ramGb, @ramFull, @storageGb, @storageFull,
      @displayShort, @displayFull, @gpu, @connectivity, @weightWarranty,
      @priceCents, @stockQty, @featured, @imageUrl, @galleryJson
    )
  `);

  const seedTransaction = db.transaction(() => {
    for (const cat of SEED_CATEGORIES) {
      insertCategory.run(cat);
    }

    for (const prod of SEED_PRODUCTS) {
      const catRow = getCategoryBySlug.get(prod.categorySlug);
      const gallery = [
        {
          src: prod.imageUrl,
          alt: `${prod.shortTitle} — κύρια όψη`,
          thumbAlt: 'Όψη 1',
        },
        {
          src: KEYBOARD_DETAIL_IMAGE,
          alt: `${prod.shortTitle} — φωτιζόμενο πληκτρολόγιο`,
          thumbAlt: 'Όψη πληκτρολογίου',
        },
        {
          src: SIDE_PORTS_DETAIL_IMAGE,
          alt: `${prod.shortTitle} — πλευρικές θύρες σύνδεσης`,
          thumbAlt: 'Όψη θυρών',
        },
      ];

      insertProduct.run({
        sku: prod.sku,
        categoryId: catRow.id,
        brand: prod.brand,
        shortTitle: prod.shortTitle,
        title: prod.title,
        fullTitle: prod.fullTitle,
        cpuShort: prod.cpuShort,
        cpuFull: prod.cpuFull,
        ramGb: prod.ramGb,
        ramFull: prod.ramFull,
        storageGb: prod.storageGb,
        storageFull: prod.storageFull,
        displayShort: prod.displayShort,
        displayFull: prod.displayFull,
        gpu: prod.gpu,
        connectivity: prod.connectivity,
        weightWarranty: prod.weightWarranty,
        priceCents: prod.priceCents,
        stockQty: prod.stockQty,
        featured: prod.featured,
        imageUrl: prod.imageUrl,
        galleryJson: JSON.stringify(gallery),
      });
    }
  });

  seedTransaction();
}

// Run standalone via `npm run db:init`
const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  const db = createDatabaseConnection();
  try {
    initializeDatabase(db);
    console.log('SQLite database initialized and seeded successfully.');
  } finally {
    db.close();
  }
}
