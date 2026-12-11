import app, { ensureInitialized } from "../server.js";

export default async function handler(req, res) {
  try {
    await ensureInitialized();
  } catch (error) {
    console.error("No se pudo inicializar la API:", error);
    return res.status(500).json({
      error: "No se pudo inicializar el servidor. Revisá las variables de entorno.",
      detail: error instanceof Error ? error.message : String(error),
    });
  }
  return app(req, res);
}
