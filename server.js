import "dotenv/config";
import express from "express";
import { MongoClient, ObjectId } from "mongodb";
import { v2 as cloudinary } from "cloudinary";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeProduct, slugifyProductId } from "./product-schema.js";

const rootDirectory = path.dirname(fileURLToPath(import.meta.url));
const cloudinaryFolder = "postres-antojitos/products";
const PRODUCT_ID_PATTERN = /^[a-z0-9-]{1,60}$/;
const ORDER_ID_PATTERN = /^[a-f0-9]{24}$/i;

class OrderConflictError extends Error {}

function getProductInventory(product) {
  const hasValidStock = Number.isSafeInteger(product.stock) && product.stock >= 0;
  const trackStock =
    typeof product.trackStock === "boolean" ? product.trackStock : hasValidStock;
  const legacySoldOut = product.trackStock === undefined && product.soldOut === true;

  return {
    stock: legacySoldOut ? 0 : hasValidStock ? product.stock : 0,
    trackStock: legacySoldOut ? true : trackStock,
  };
}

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
  app.locals.mongoClient = mongoClient;
  const database = mongoClient.db(process.env.MONGODB_DATABASE);
  app.locals.products = database.collection("products");
  app.locals.orders = database.collection("orders");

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
  const inventory = getProductInventory(product);
  return {
    id: product._id,
    name: product.name,
    description: product.description,
    price: product.price,
    image: product.image,
    imagePublicId: product.imagePublicId || null,
    isNew: product.isNew === true,
    sortOrder: product.sortOrder,
    stock: inventory.stock,
    trackStock: inventory.trackStock,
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

app.post("/api/orders", async (req, res, next) => {
  try {
    const inputItems = req.body?.items;
    if (!Array.isArray(inputItems) || inputItems.length === 0 || inputItems.length > 50) {
      res.status(400).json({ error: "El pedido debe incluir entre 1 y 50 productos." });
      return;
    }

    const quantities = new Map();
    for (const item of inputItems) {
      if (
        !item ||
        typeof item.productId !== "string" ||
        !PRODUCT_ID_PATTERN.test(item.productId) ||
        !Number.isSafeInteger(item.quantity) ||
        item.quantity < 1
      ) {
        res.status(400).json({ error: "El pedido contiene productos o cantidades inválidas." });
        return;
      }

      const quantity = (quantities.get(item.productId) || 0) + item.quantity;
      if (!Number.isSafeInteger(quantity)) {
        res.status(400).json({ error: "La cantidad solicitada es demasiado grande." });
        return;
      }
      quantities.set(item.productId, quantity);
    }

    const products = req.app.locals.products;
    const savedProducts = await products
      .find({ _id: { $in: [...quantities.keys()] } })
      .toArray();
    const productsById = new Map(savedProducts.map((product) => [product._id, product]));
    const orderItems = [];

    for (const [productId, quantity] of quantities) {
      const product = productsById.get(productId);
      if (!product) {
        res.status(400).json({ error: "El catálogo cambió. Actualizá la página e intentá de nuevo." });
        return;
      }

      const inventory = getProductInventory(product);
      if (inventory.trackStock && quantity > inventory.stock) {
        res.status(409).json({
          error: `${product.name} ya no tiene la cantidad solicitada. Actualizá el catálogo.`,
        });
        return;
      }

      const subtotal = product.price * quantity;
      if (!Number.isSafeInteger(subtotal)) {
        res.status(400).json({ error: "El total del pedido es demasiado grande." });
        return;
      }
      orderItems.push({ productId, name: product.name, quantity, price: product.price });
    }

    const total = orderItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
    if (!Number.isSafeInteger(total)) {
      res.status(400).json({ error: "El total del pedido es demasiado grande." });
      return;
    }

    const order = {
      status: "pendiente",
      items: orderItems,
      total,
      createdAt: new Date(),
    };
    const result = await req.app.locals.orders.insertOne(order);
    res.status(201).json({ id: result.insertedId.toString(), order });
  } catch (error) {
    next(error);
  }
});

app.get("/api/admin/session", authenticateAdmin, (req, res) => {
  res.json({ uid: req.adminIdentity.uid, email: req.adminIdentity.email || "" });
});

app.get("/api/admin/orders", authenticateAdmin, async (req, res, next) => {
  try {
    const orders = await req.app.locals.orders
      .find({ status: "pendiente" })
      .sort({ createdAt: -1 })
      .toArray();
    res.json(
      orders.map(({ _id, ...order }) => ({ ...order, id: _id.toString() })),
    );
  } catch (error) {
    next(error);
  }
});

app.post("/api/admin/orders/:id/confirm", authenticateAdmin, async (req, res, next) => {
  if (!ORDER_ID_PATTERN.test(req.params.id)) {
    res.status(400).json({ error: "El identificador del pedido no es válido." });
    return;
  }

  const id = new ObjectId(req.params.id);
  const session = req.app.locals.mongoClient.startSession();
  try {
    await session.withTransaction(async () => {
      const order = await req.app.locals.orders.findOne(
        { _id: id, status: "pendiente" },
        { session },
      );
      if (!order) throw new OrderConflictError("El pedido ya no está pendiente.");

      for (const item of order.items) {
        const product = await req.app.locals.products.findOne(
          { _id: item.productId },
          { session },
        );
        if (!product) {
          throw new OrderConflictError(
            `No se encontró el producto ${item.name}. El pedido sigue pendiente.`,
          );
        }

        const inventory = getProductInventory(product);
        if (!inventory.trackStock) continue;
        if (inventory.stock < item.quantity) {
          throw new OrderConflictError(
            `Stock insuficiente para ${item.name}. El pedido sigue pendiente.`,
          );
        }

        const stockUpdate = await req.app.locals.products.updateOne(
          { _id: item.productId, stock: { $gte: item.quantity } },
          { $inc: { stock: -item.quantity }, $set: { updatedAt: new Date() } },
          { session },
        );
        if (stockUpdate.matchedCount !== 1) {
          throw new OrderConflictError(
            `El stock de ${item.name} cambió. Actualizá el pedido e intentá de nuevo.`,
          );
        }
      }

      const orderUpdate = await req.app.locals.orders.updateOne(
        { _id: id, status: "pendiente" },
        { $set: { status: "confirmado", updatedAt: new Date() } },
        { session },
      );
      if (orderUpdate.matchedCount !== 1) {
        throw new OrderConflictError("El pedido ya no está pendiente.");
      }
    });

    res.json({ status: "confirmado" });
  } catch (error) {
    if (error instanceof OrderConflictError) {
      res.status(409).json({ error: error.message });
      return;
    }
    next(error);
  } finally {
    await session.endSession();
  }
});

app.post("/api/admin/orders/:id/cancel", authenticateAdmin, async (req, res, next) => {
  try {
    if (!ORDER_ID_PATTERN.test(req.params.id)) {
      res.status(400).json({ error: "El identificador del pedido no es válido." });
      return;
    }

    const result = await req.app.locals.orders.updateOne(
      { _id: new ObjectId(req.params.id), status: "pendiente" },
      { $set: { status: "cancelado", updatedAt: new Date() } },
    );
    if (result.matchedCount !== 1) {
      res.status(409).json({ error: "El pedido ya no está pendiente." });
      return;
    }

    res.json({ status: "cancelado" });
  } catch (error) {
    next(error);
  }
});

app.patch("/api/admin/products/:id/stock", authenticateAdmin, async (req, res, next) => {
  try {
    const { stock, trackStock } = req.body || {};
    const hasStock = Object.hasOwn(req.body || {}, "stock");
    const hasTrackStock = Object.hasOwn(req.body || {}, "trackStock");
    if (
      (!hasStock && !hasTrackStock) ||
      (hasStock && (!Number.isSafeInteger(stock) || stock < 0)) ||
      (hasTrackStock && typeof trackStock !== "boolean")
    ) {
      res.status(400).json({ error: "Ingresá un stock y una configuración válidos." });
      return;
    }

    const update = { updatedAt: new Date() };
    if (hasStock) update.stock = stock;
    if (hasTrackStock) update.trackStock = trackStock;
    const result = await req.app.locals.products.updateOne(
      { _id: req.params.id },
      { $set: update },
    );
    if (result.matchedCount !== 1) {
      res.status(404).json({ error: "No se encontró el producto." });
      return;
    }

    const product = await req.app.locals.products.findOne({ _id: req.params.id });
    res.json({ product: publicProduct(product) });
  } catch (error) {
    next(error);
  }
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
    const products = req.app.locals.products;
    const id = req.params.id;
    const existing = await products.findOne({ _id: id });
    if (!existing) {
      res.status(404).json({ error: "No se encontró el producto. Cargá el catálogo inicial primero." });
      return;
    }

    const inventory = getProductInventory(existing);
    let product;
    try {
      product = normalizeProduct(
        {
          ...req.body,
          stock: req.body?.stock ?? inventory.stock,
          trackStock: req.body?.trackStock ?? inventory.trackStock,
        },
        { id, cloudName: getCloudName() },
      );
    } catch (error) {
      res.status(400).json({ error: error.message });
      return;
    }
    const { id: productId, ...data } = product;
    await products.replaceOne(
      { _id: productId },
      { _id: productId, ...data, updatedAt: new Date() },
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

    res.json({ product: publicProduct({ _id: productId, ...data }), warning });
  } catch (error) {
    next(error);
  }
});

app.use("/api", (req, res) => {
  res.status(404).json({ error: "No se encontró esa ruta de la API." });
});

const publicFiles = [
  "/",
  "/admin",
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
  const fileName =
    req.path === "/"
      ? "index.html"
      : req.path === "/admin"
        ? "admin.html"
        : req.path.slice(1);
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
