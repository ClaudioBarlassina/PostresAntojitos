export default async function handler(req, res) {
  try {
    const { default: app, ensureInitialized } = await import("../server.js");
    await ensureInitialized();
    return app(req, res);
  } catch (error) {
    console.error("No se pudo inicializar la API:", error);
    return res.status(500).json({
      error: "No se pudo inicializar el servidor. Revisá las variables de entorno.",
      detail: error instanceof Error ? error.message : String(error),
    });
  }
}
