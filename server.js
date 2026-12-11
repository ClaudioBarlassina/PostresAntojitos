import "dotenv/config";
import express from "express";
import { MongoClient } from "mongodb";
import { v2 as cloudinary } from "cloudinary";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeProduct, slugifyProductId } from "./product-schema.js";

const rootDirectory = path.dirname(fileURLToPath(import.meta.url));
const cloudinaryFolder = "postres-antojitos/products";

function getCloudName() {
  return process.env.CLOUDINARY_CLOUD_NAME?.trim();
}

function getAdminUids() {
  return new Set(
    (process.env.ADMIN_UIDS || "")
      .split(",")
      .map((uid) => uid.trim())
      .filter(Boolean),
  );
}

const app = express();

app.disable("x-powered-by");
app.use(express.json({ limit: "32kb" }));

function requireEnvironment() {
  const required = [
    "MONGODB_URI",
    "MONGODB_DATABASE",
    "FIREBASE_PROJECT_ID",
    "CLOUDINARY_CLOUD_NAME",
    "CLOUDINARY_API_KEY",
    "CLOUDINARY_API_SECRET",
  ];
  const missing = required.filter((name) => !process.env[name]?.trim());
  if (missing.length) {
    throw new Error(`Faltan variables de entorno: ${missing.join(", ")}`);
  }
  if (getAdminUids().size === 0) {
    throw new Error("Falta configurar al menos un UID en ADMIN_UIDS.");
  }
  if (
    !process.env.FIREBASE_SERVICE_ACCOUNT_PATH?.trim() &&
    !process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim()
  ) {
    throw new Error(
      "Configurá FIREBASE_SERVICE_ACCOUNT_PATH o FIREBASE_SERVICE_ACCOUNT_JSON.",
    );
  }
}

let initPromise;

export async function ensureInitialized() {
  if (!initPromise) {
    initPromise = initialize().catch((error) => {
      initPromise = undefined;
      throw error;
    });
  }
  return initPromise;
}

async function initialize() {
  requireEnvironment();

  let serviceAccount;
  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (serviceAccountJson) {
    if (!serviceAccountJson.startsWith("{")) {
      throw new Error(
        "FIREBASE_SERVICE_ACCOUNT_JSON debe contener el JSON completo de la cuenta de servicio (debe empezar con '{'), no una ruta de archivo.",
      );
    }
    serviceAccount = JSON.parse(serviceAccountJson);
  } else {
    const configuredPath = (process.env.FIREBASE_SERVICE_ACCOUNT_PATH || "").replace(
      /[\\/]+/g,
      path.sep,
    );
    const serviceAccountPath = path.resolve(rootDirectory, configuredPath);
    serviceAccount = JSON.parse(await readFile(serviceAccountPath, "utf8"));
  }
  if (serviceAccount.project_id !== process.env.FIREBASE_PROJECT_ID) {
    throw new Error("La cuenta de servicio no pertenece al proyecto Firebase configurado.");
  }

  if (getApps().length === 0) {
    initializeApp({
      credential: cert(serviceAccount),
      projectId: process.env.FIREBASE_PROJECT_ID,
    });
  }

  cloudinary.config({
    cloud_name: getCloudName(),
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  });

  const globalForMongo = globalThis.__postresAntojitos ?? (globalThis.__postresAntojitos = {});
  if (!globalForMongo.mongoClientPromise) {
    const mongoClient = new MongoClient(process.env.MONGODB_URI);
    globalForMongo.mongoClientPromise = mongoClient.connect().then(() => mongoClient);
  }
  const mongoClient = await globalForMongo.mongoClientPromise;
  app.locals.products = mongoClient
    .db(process.env.MONGODB_DATABASE)
    .collection("products");

  return app;
}

app.use("/api", async (req, res, next) => {
  try {
    await ensureInitialized();
    next();
  } catch (error) {
    next(error);
  }
});

async function authenticateAdmin(req, res, next) {
  const authorization = req.get("authorization") || "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    res.status(401).json({ error: "Iniciá sesión para continuar." });
    return;
  }

  try {
    const identity = await getAuth().verifyIdToken(match[1]);
    if (!getAdminUids().has(identity.uid)) {
      res.status(403).json({ error: "Esta cuenta no tiene permisos de administración." });
      return;
    }

    req.adminIdentity = identity;
    next();
  } catch (error) {
    console.warn("No se pudo verificar el token de Firebase:", error.message);
    res.status(401).json({ error: "La sesión venció. Volvé a ingresar." });
  }
}

function publicProduct(product) {
  return {
    id: product._id,
    name: product.name,
    description: product.description,
    price: product.price,
    image: product.image,
    imagePublicId: product.imagePublicId || null,
    isNew: product.isNew === true,
    sortOrder: product.sortOrder,
    stock: Number.isSafeInteger(product.stock) && product.stock >= 0 ? product.stock : null,
    soldOut: product.soldOut === true,
  };
}

async function generateProductId(products, name) {
  const base = slugifyProductId(name);
  let candidate = base;
  let suffix = 2;

  while (await products.findOne({ _id: candidate }, { projection: { _id: 1 } })) {
    candidate = `${base.slice(0, 55)}-${suffix}`;
    suffix += 1;
    if (suffix > 999) {
      throw new Error("No se pudo generar un identificador único para el producto.");
    }
  }

  return candidate;
}

app.get(
  "/api/products",
  async (req, res, next) => {
    try {
      const products = await req.app.locals.products
        .find({})
        .sort({ sortOrder: 1, _id: 1 })
        .toArray();
      res.set("Cache-Control", "no-store");
      res.json(products.map(publicProduct));
    } catch (error) {
      next(error);
    }
  },
);

app.get("/api/admin/session", authenticateAdmin, (req, res) => {
  res.json({ uid: req.adminIdentity.uid, email: req.adminIdentity.email || "" });
});

app.post("/api/admin/cloudinary/signature", authenticateAdmin, (req, res) => {
  const timestamp = Math.floor(Date.now() / 1000);
  const parameters = { folder: cloudinaryFolder, timestamp };
  const signature = cloudinary.utils.api_sign_request(
    parameters,
    process.env.CLOUDINARY_API_SECRET,
  );

  res.json({
    apiKey: process.env.CLOUDINARY_API_KEY,
    cloudName: getCloudName(),
    folder: cloudinaryFolder,
    timestamp,
    signature,
  });
});

app.post("/api/admin/products/seed", authenticateAdmin, async (req, res, next) => {
  try {
    const inputProducts = req.body?.products;
    if (!Array.isArray(inputProducts) || inputProducts.length === 0 || inputProducts.length > 100) {
      res.status(400).json({ error: "No se recibieron productos iniciales válidos." });
      return;
    }

    const cloudName = getCloudName();
    const products = inputProducts.map((input) =>
      normalizeProduct(input, { cloudName }),
    );
    const result = await req.app.locals.products.bulkWrite(
      products.map((product) => {
        const { id, ...data } = product;
        return {
          updateOne: {
            filter: { _id: id },
            update: { $setOnInsert: { _id: id, ...data, updatedAt: new Date() } },
            upsert: true,
          },
        };
      }),
    );

    res.json({ inserted: result.upsertedCount });
  } catch (error) {
    next(error);
  }
});

app.post("/api/admin/products", authenticateAdmin, async (req, res, next) => {
  try {
    const products = req.app.locals.products;
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    if (!name) {
      res.status(400).json({ error: "El nombre del producto es obligatorio." });
      return;
    }

    const id = await generateProductId(products, name);
    const lastProduct = await products.find({}).sort({ sortOrder: -1 }).limit(1).next();
    const sortOrder =
      Number.isSafeInteger(lastProduct?.sortOrder) && lastProduct.sortOrder >= 0
        ? lastProduct.sortOrder + 1
        : 0;

    let product;
    try {
      product = normalizeProduct(
        { ...req.body, sortOrder },
        { id, cloudName: getCloudName() },
      );
    } catch (error) {
      res.status(400).json({ error: error.message });
      return;
    }

    const { id: productId, ...data } = product;
    const now = new Date();
    await products.insertOne({
      _id: productId,
      ...data,
      createdAt: now,
      updatedAt: now,
    });

    res.status(201).json({ product: publicProduct({ _id: productId, ...data }) });
  } catch (error) {
    next(error);
  }
});

app.put("/api/admin/products/:id", authenticateAdmin, async (req, res, next) => {
  try {
    const product = normalizeProduct(req.body, {
      id: req.params.id,
      cloudName: getCloudName(),
    });
    const { id, ...data } = product;
    const products = req.app.locals.products;
    const existing = await products.findOne({ _id: id });
    if (!existing) {
      res.status(404).json({ error: "No se encontró el producto. Cargá el catálogo inicial primero." });
      return;
    }

    await products.replaceOne(
      { _id: id },
      { _id: id, ...data, updatedAt: new Date() },
    );

    let warning = "";
    if (
      existing.imagePublicId &&
      existing.imagePublicId !== product.imagePublicId
    ) {
      try {
        await cloudinary.uploader.destroy(existing.imagePublicId, {
          resource_type: "image",
        });
      } catch (error) {
        console.error("No se pudo borrar la foto reemplazada de Cloudinary:", error);
        warning = "El producto se guardó, pero no se pudo borrar la foto anterior de Cloudinary.";
      }
    }

    res.json({ product: publicProduct({ _id: id, ...data }), warning });
  } catch (error) {
    next(error);
  }
});

app.use("/api", (req, res) => {
  res.status(404).json({ error: "No se encontró esa ruta de la API." });
});

const publicFiles = [
  "/",
  "/index.html",
  "/admin.html",
  "/styles.css",
  "/admin.css",
  "/admin.js",
  "/app.js",
  "/catalog-defaults.js",
  "/firebase-client.js",
  "/firebase-config.js",
  "/manifest.json",
  "/icon.svg",
  "/service-worker.js",
  "/BACKEND_SETUP.md",
];

app.get(publicFiles, (req, res, next) => {
  const fileName = req.path === "/" ? "index.html" : req.path.slice(1);
  res.sendFile(path.join(rootDirectory, fileName), (error) => {
    if (error) next(error);
  });
});

app.use(
  "/assets",
  express.static(path.join(rootDirectory, "assets"), {
    dotfiles: "deny",
    index: false,
  }),
);

app.use((error, req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  console.error("Error en el servidor:", error);
  res.status(500).json({ error: "Ocurrió un error. Revisá la configuración del servidor." });
});

async function startLocal() {
  await ensureInitialized();

  const port = Number(process.env.PORT) || 3000;
  const server = app.listen(port, () => {
    console.log(`Postres Antojitos está disponible en http://localhost:${port}`);
  });

  const shutdown = async () => {
    server.close();
    const mongoClient = globalThis.__postresAntojitos?.mongoClientPromise
      ? await globalThis.__postresAntojitos.mongoClientPromise.catch(() => null)
      : null;
    if (mongoClient) await mongoClient.close();
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

const isMainModule =
  process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);

if (isMainModule && !process.env.VERCEL) {
  startLocal().catch((error) => {
    console.error("No se pudo iniciar el servidor:", error.message);
    process.exitCode = 1;
  });
}

export default app;
