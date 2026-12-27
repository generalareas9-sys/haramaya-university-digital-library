const crypto = require("node:crypto");
const { applySchema, closePool, loadLocalEnv, withTransaction } = require("../db");

loadLocalEnv();

const ROOT_COLLECTION_NAME = "Haramaya University Digital Library";

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${hash}`;
}

async function seedIfEmpty({ seedSampleData = false } = {}) {
  await withTransaction(async (client) => {
    await applySchema(client);

    if (seedSampleData) {
      const collectionCount = (await client.query("SELECT COUNT(*)::int AS count FROM collections")).rows[0].count;
      if (!collectionCount) {
        const rootRes = await client.query(
          "INSERT INTO collections (name, description, parent_id) VALUES ($1, $2, NULL) RETURNING id",
          [ROOT_COLLECTION_NAME, "Top-level category for the university's academic digital-library collections."]
        );
        const rootId = rootRes.rows[0].id;

        const repoRes = await client.query(
          "INSERT INTO collections (name, description, parent_id) VALUES ($1, $2, $3) RETURNING id",
          [
            "Haramaya University Institutional Repository",
            "The central repository for university research outputs, theses, dissertations, and scholarly materials.",
            rootId
          ]
        );
        const repoId = repoRes.rows[0].id;

        const childCollections = [
          ["Research Publications & Articles", "Scholarly articles and research reports from Haramaya University."],
          ["Theses and Dissertations", "Undergraduate research, master's theses, and doctoral dissertations."],
          ["Books and Book Chapters", "Books and chapters contributed by Haramaya University authors."],
          ["Conferences and Seminars", "Proceedings and materials from academic conferences and seminars."],
          ["Other Academic Resources", "Reports, datasets, and additional learning resources."]
        ];
        const childIds = [];
        for (const [name, description] of childCollections) {
          const r = await client.query(
            "INSERT INTO collections (name, description, parent_id) VALUES ($1, $2, $3) RETURNING id",
            [name, description, repoId]
          );
          childIds.push(r.rows[0].id);
        }

        const sampleResources = [
          ["Sustainable Soil Management Practices for Smallholder Farmers", "Abebe Kebede", "An evidence-based study of soil conservation practices and their contribution to agricultural productivity.", 2024, "Agriculture", "College of Agriculture", "Article", "English", childIds[0], "soil, agriculture, sustainability", "HUIR-2024-001", "Open"],
          ["Digital Learning Adoption in Ethiopian Higher Education", "Selam Tesfaye", "A study of learner, lecturer, and institutional factors influencing digital learning adoption.", 2023, "Education", "College of Education", "Thesis", "English", childIds[1], "e-learning, education, technology", "HUIR-2023-014", "Open"],
          ["Community-Based Irrigation and Rural Livelihoods", "Mekonnen Alemu", "An examination of irrigation systems and their effects on rural household livelihoods.", 2022, "Agriculture", "College of Agriculture", "Conference Paper", "English", childIds[3], "irrigation, livelihoods, communities", "HUIR-2022-032", "Open"],
          ["Financial Inclusion and Small Enterprises in Eastern Ethiopia", "Hana Mohammed", "A comparative analysis of financial access among small enterprises in the region.", 2021, "Business & Economics", "College of Business", "Article", "English", childIds[0], "finance, enterprise, economics", "HUIR-2021-021", "Restricted"],
          ["Machine Learning for Crop Disease Detection", "Dawit Bekele", "A practical investigation of supervised learning methods for identifying crop diseases from image data.", 2024, "Computer Science", "College of Computing", "Research Paper", "English", childIds[0], "machine learning, crops, AI", "HUIR-2024-018", "Open"],
          ["Strengthening Secondary School Science Laboratories", "Liya Desta", "Recommendations for improving laboratory teaching, safety, and resource management.", 2020, "Education", "College of Education", "Book Chapter", "English", childIds[2], "science, laboratories, secondary education", "HUIR-2020-009", "Open"],
          ["Open Data Practices in University Research", "Samuel Girma", "A framework for organizing, documenting, and responsibly sharing university research datasets.", 2023, "Computer Science", "College of Computing", "Research Report", "English", childIds[4], "open data, metadata, repositories", "HUIR-2023-041", "Open"]
        ];
        for (const item of sampleResources) {
          await client.query(
            `INSERT INTO resources
              (title, author, abstract, year, subject, department, type, language, collection_id, keywords, identifier, access_level)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
            item
          );
        }
        console.log("Seeded initial sample collections and resources.");
      } else {
        console.log("Collections already exist; skipping sample data seed.");
      }
    }

    const userCount = (await client.query("SELECT COUNT(*)::int AS count FROM users")).rows[0].count;
    if (!userCount) {
      const adminEmail = process.env.HUL_ADMIN_EMAIL?.trim();
      const adminPassword = process.env.HUL_ADMIN_PASSWORD;
      if (adminEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail) && adminPassword?.length >= 12) {
        await client.query(
          "INSERT INTO users (name, email, password_hash, role, language) VALUES ($1, $2, $3, 'admin', 'en')",
          ["Library Administrator", adminEmail.toLowerCase(), hashPassword(adminPassword)]
        );
        console.log("Seeded initial administrator account.");
      } else {
        console.warn("No administrator seeded. Set HUL_ADMIN_EMAIL and HUL_ADMIN_PASSWORD (min 12 chars) if initializing an empty database.");
      }
    }
  });
  console.log("PostgreSQL schema initialized successfully.");
}

if (require.main === module) {
  const seedSampleData = process.argv.includes("--seed");
  seedIfEmpty({ seedSampleData })
    .catch((error) => {
      console.error("Database initialization failed:", error.message);
      process.exitCode = 1;
    })
    .finally(() => closePool());
}

module.exports = { seedIfEmpty };
