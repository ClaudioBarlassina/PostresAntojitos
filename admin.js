const defaultProducts = window.POSTRES_ANTOJITOS_DEFAULT_PRODUCTS;
const config = window.POSTRES_ANTOJITOS_FIREBASE_CONFIG;
const requiredConfigKeys = ["apiKey", "authDomain", "projectId", "appId"];
const adminStatus = document.querySelector("#admin-status");
const configNeeded = document.querySelector("#config-needed");
const loginSection = document.querySelector("#login-section");
const loginForm = document.querySelector("#login-form");
const loginMessage = document.querySelector("#login-message");
const loginButton = document.querySelector("#login-button");
const adminPanel = document.querySelector("#admin-panel");
const signedInEmail = document.querySelector("#signed-in-email");
const catalogStatus = document.querySelector("#catalog-status");
const productGrid = document.querySelector("#admin-product-grid");
const seedButton = document.querySelector("#seed-button");
const refreshButton = document.querySelector("#refresh-button");
const signoutButton = document.querySelector("#signout-button");
const newProductButton = document.querySelector("#new-product-button");
const newProductDialog = document.querySelector("#new-product-dialog");
const newProductForm = document.querySelector("#new-product-form");
const newProductMessage = document.querySelector("#new-product-message");
const newProductPreview = document.querySelector("#new-product-preview");
const createProductButton = document.querySelector("#create-product-button");
let firebase;
let loginNotice = "";

function isConfigured() {
  return Boolean(
    config &&
      requiredConfigKeys.every((key) => typeof config[key] === "string" && config[key].trim()),
  );
}

async function apiRequest(url, { method = "GET", body, authenticated = true } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (authenticated && firebase.auth.currentUser) {
    headers.Authorization = `Bearer ${await firebase.auth.currentUser.getIdToken()}`;
  }

  let response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
  } catch (error) {
    throw new Error("No se pudo conectar con el servidor. Revisá tu conexión e intentá de nuevo.");
  }

  let payload = {};
  try {
    payload = await response.json();
  } catch (error) {
    if (response.ok) throw new Error("El servidor devolvió una respuesta inválida.");
  }

  if (!response.ok) {
    const requestError = new Error(payload.error || "No se pudo completar la operación.");
    requestError.status = response.status;
    throw requestError;
  }
  return payload;
}

function showLogin(message = "") {
  loginSection.hidden = false;
  adminPanel.hidden = true;
  loginMessage.textContent = message;
  adminStatus.textContent = "";
}

function showAdmin(user) {
  loginSection.hidden = true;
  adminPanel.hidden = false;
  signedInEmail.textContent = user.email || "Sesión iniciada";
  adminStatus.textContent = "";
}

function setProductMessage(card, message, isError = false) {
  const element = card.querySelector(".product-save-message");
  element.textContent = message;
  element.classList.toggle("is-error", isError);
}

function createField(labelText, name, value, type = "text") {
  const label = document.createElement("label");
  label.className = "admin-field";
  label.textContent = labelText;

  const input = document.createElement(type === "textarea" ? "textarea" : "input");
  input.name = name;
  if (type !== "textarea") input.type = type;
  input.value = value;
  if (type === "number") {
    input.min = "0";
    input.step = "1";
    input.inputMode = "numeric";
  }
  label.append(input);
  return label;
}

function createProductCard(product, isSaved) {
  const card = document.createElement("article");
  card.className = "admin-product-card";
  card.dataset.productId = product.id;
  card.dataset.sortOrder = String(Number.isSafeInteger(product.sortOrder) ? product.sortOrder : 999);

  const top = document.createElement("div");
  top.className = "admin-product-top";
  const preview = document.createElement("img");
  preview.className = "admin-product-preview";
  preview.src = product.image;
  preview.dataset.savedImage = product.image;
  preview.dataset.savedImagePublicId = product.imagePublicId || "";
  preview.alt = `Foto de ${product.name}`;
  const title = document.createElement("h3");
  title.className = "admin-product-title";
  title.textContent = product.name;

  const stockChip = document.createElement("span");
  stockChip.className = "admin-stock-chip";
  stockChip.setAttribute("role", "status");

  const heading = document.createElement("div");
  heading.className = "admin-product-heading";
  heading.append(title, stockChip);
  top.append(preview, heading);

  const name = createField("Nombre", "name", product.name);
  const description = createField("Descripción", "description", product.description, "textarea");
  const price = createField("Precio", "price", String(product.price), "number");
  const stockField = createField(
    "Stock (vacío = sin límite)",
    "stock",
    Number.isSafeInteger(product.stock) ? String(product.stock) : "",
    "number",
  );
  const stockInput = stockField.querySelector("input");
  stockInput.placeholder = "Sin límite";

  const fileLabel = document.createElement("label");
  fileLabel.className = "admin-field";
  fileLabel.append(document.createTextNode("Foto del producto"));
  const fileInput = document.createElement("input");
  fileInput.className = "admin-file-input";
  fileInput.type = "file";
  fileInput.name = "image";
  fileInput.accept = "image/jpeg,image/png,image/webp";
  fileInput.disabled = !isSaved;
  fileLabel.append(fileInput);

  name.querySelector("input").addEventListener("input", (event) => {
    title.textContent = event.currentTarget.value.trim() || "Nombre del producto";
    preview.alt = `Foto de ${title.textContent}`;
  });

  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    if (preview.dataset.previewUrl) {
      URL.revokeObjectURL(preview.dataset.previewUrl);
      delete preview.dataset.previewUrl;
    }
    if (!file) {
      preview.src = preview.dataset.savedImage;
      return;
    }
    const previewUrl = URL.createObjectURL(file);
    preview.dataset.previewUrl = previewUrl;
    preview.src = previewUrl;
  });

  const newLabel = document.createElement("label");
  newLabel.className = "admin-new-toggle";
  const newToggle = document.createElement("input");
  newToggle.type = "checkbox";
  newToggle.name = "isNew";
  newToggle.checked = product.isNew === true;
  newToggle.disabled = !isSaved;
  newLabel.append(newToggle, document.createTextNode("Mostrar como novedad"));

  const soldOutLabel = document.createElement("label");
  soldOutLabel.className = "admin-new-toggle";
  const soldOutToggle = document.createElement("input");
  soldOutToggle.type = "checkbox";
  soldOutToggle.name = "soldOut";
  soldOutToggle.checked = product.soldOut === true;
  soldOutToggle.disabled = !isSaved;
  soldOutLabel.append(
    soldOutToggle,
    document.createTextNode("Marcar como agotado (aunque haya stock)"),
  );

  function updateStockChip() {
    const rawStock = stockInput.value.trim();
    const stockValue = rawStock === "" ? null : Number(rawStock);
    const stockIsValid =
      stockValue === null || (Number.isSafeInteger(stockValue) && stockValue >= 0);
    const isOut = stockIsValid && (soldOutToggle.checked || stockValue === 0);

    card.classList.toggle("is-sold-out", isOut);
    stockChip.classList.toggle("is-out", isOut);
    if (!stockIsValid) {
      stockChip.textContent = "Stock inválido";
    } else if (isOut) {
      stockChip.textContent = "Agotado";
    } else {
      stockChip.textContent =
        stockValue === null ? "Sin límite de stock" : `${stockValue} en stock`;
    }
  }

  stockInput.addEventListener("input", updateStockChip);
  soldOutToggle.addEventListener("change", updateStockChip);
  updateStockChip();

  const message = document.createElement("p");
  message.className = "product-save-message";
  message.setAttribute("role", "status");

  const saveButton = document.createElement("button");
  saveButton.className = "admin-primary-button";
  saveButton.type = "button";
  saveButton.dataset.saveProduct = product.id;
  saveButton.textContent = isSaved ? "Guardar cambios" : "Guardá el catálogo primero";
  saveButton.disabled = !isSaved;

  card.append(
    top,
    name,
    description,
    price,
    stockField,
    fileLabel,
    newLabel,
    soldOutLabel,
    message,
    saveButton,
  );
  return card;
}

async function loadProducts() {
  catalogStatus.textContent = "Cargando productos...";
  const savedProducts = await apiRequest("/api/products", { authenticated: false });
  if (!Array.isArray(savedProducts)) {
    throw new Error("El servidor devolvió un catálogo inválido.");
  }

  const savedById = new Map(savedProducts.map((product) => [product.id, product]));
  const products = [
    ...defaultProducts.map((defaultProduct) => ({
      ...defaultProduct,
      ...(savedById.get(defaultProduct.id) || {}),
    })),
    ...savedProducts.filter(
      (product) => !defaultProducts.some((defaultProduct) => defaultProduct.id === product.id),
    ),
  ];
  const missingProducts = defaultProducts.filter((product) => !savedById.has(product.id));

  productGrid.querySelectorAll("img[data-preview-url]").forEach((preview) => {
    URL.revokeObjectURL(preview.dataset.previewUrl);
  });
  productGrid.replaceChildren(
    ...products.map((product) => createProductCard(product, savedById.has(product.id))),
  );
  seedButton.hidden = missingProducts.length === 0;
  seedButton.textContent =
    savedProducts.length === 0 ? "Cargar productos iniciales" : "Completar productos faltantes";
  catalogStatus.textContent = savedProducts.length === 0
    ? "Todavía no hay productos publicados. Cargá el catálogo inicial para empezar a editar."
    : missingProducts.length
      ? "Hay productos iniciales pendientes de publicar."
      : "Los cambios guardados se sincronizan con la tienda.";
}

async function uploadProductImage(file) {
  const credentials = await apiRequest("/api/admin/cloudinary/signature", {
    method: "POST",
    body: {},
  });
  const uploadData = new FormData();
  uploadData.append("file", file);
  uploadData.append("api_key", credentials.apiKey);
  uploadData.append("timestamp", String(credentials.timestamp));
  uploadData.append("folder", credentials.folder);
  uploadData.append("signature", credentials.signature);

  let response;
  try {
    response = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(credentials.cloudName)}/image/upload`,
      { method: "POST", body: uploadData },
    );
  } catch (error) {
    throw new Error("No se pudo subir la foto a Cloudinary. Revisá tu conexión.");
  }

  let result;
  try {
    result = await response.json();
  } catch (error) {
    throw new Error("Cloudinary devolvió una respuesta inválida.");
  }
  if (!response.ok || !result.secure_url || !result.public_id) {
    throw new Error(result.error?.message || "No se pudo subir la foto a Cloudinary.");
  }

  return { image: result.secure_url, imagePublicId: result.public_id };
}

async function saveProduct(card) {
  const productId = card.dataset.productId;
  const name = card.querySelector('[name="name"]').value.trim();
  const description = card.querySelector('[name="description"]').value.trim();
  const priceInput = card.querySelector('[name="price"]');
  const price = Number(priceInput.value);
  const stockInput = card.querySelector('[name="stock"]');
  const stockText = stockInput.value.trim();
  const stock = stockText === "" ? null : Number(stockText);
  const fileInput = card.querySelector('[name="image"]');
  const file = fileInput.files?.[0];
  const saveButton = card.querySelector("[data-save-product]");

  if (!name || !description || !priceInput.value.trim() || !Number.isSafeInteger(price) || price < 0) {
    setProductMessage(card, "Ingresá un nombre, descripción y precio válido.", true);
    return;
  }
  if (stock !== null && (!Number.isSafeInteger(stock) || stock < 0)) {
    setProductMessage(
      card,
      "El stock debe ser un número entero igual o mayor a cero, o quedar vacío para no limitarlo.",
      true,
    );
    return;
  }
  if (name.length > 80 || description.length > 200) {
    setProductMessage(card, "El nombre admite hasta 80 caracteres y la descripción hasta 200.", true);
    return;
  }
  if (file && !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    setProductMessage(card, "La foto debe ser JPG, PNG o WebP.", true);
    return;
  }
  if (file && file.size > 5 * 1024 * 1024) {
    setProductMessage(card, "La foto debe pesar como máximo 5 MB.", true);
    return;
  }

  saveButton.disabled = true;
  try {
    let image = card.querySelector(".admin-product-preview").dataset.savedImage;
    let imagePublicId =
      card.querySelector(".admin-product-preview").dataset.savedImagePublicId || null;
    if (file) {
      setProductMessage(card, "Subiendo foto a Cloudinary...");
      ({ image, imagePublicId } = await uploadProductImage(file));
    }

    setProductMessage(card, "Guardando cambios...");
    const result = await apiRequest(
      `/api/admin/products/${encodeURIComponent(productId)}`,
      {
        method: "PUT",
        body: {
          name,
          description,
          price,
          image,
          imagePublicId,
          isNew: card.querySelector('[name="isNew"]').checked,
          sortOrder: Number(card.dataset.sortOrder),
          stock,
          soldOut: card.querySelector('[name="soldOut"]').checked,
        },
      },
    );
    try {
      await loadProducts();
      catalogStatus.textContent = result.warning || `Se guardaron los cambios de ${name}.`;
    } catch (refreshError) {
      console.error("Se guardó el producto, pero no se pudo actualizar el panel:", refreshError);
      setProductMessage(card, "Los cambios se guardaron, pero no se pudo actualizar la lista.", true);
      saveButton.disabled = false;
    }
  } catch (error) {
    console.error(`No se pudo guardar el producto ${productId}:`, error);
    setProductMessage(card, error.message || "No se pudo guardar el producto.", true);
    saveButton.disabled = false;
  }
}

async function seedMissingProducts() {
  seedButton.disabled = true;
  catalogStatus.textContent = "Publicando productos iniciales...";

  try {
    const result = await apiRequest("/api/admin/products/seed", {
      method: "POST",
      body: { products: defaultProducts },
    });
    await loadProducts();
    catalogStatus.textContent = result.inserted
      ? "Catálogo inicial publicado. Ya podés editar cada producto."
      : "El catálogo ya estaba publicado. Ya podés editar cada producto.";
  } catch (error) {
    console.error("No se pudo publicar el catálogo inicial:", error);
    catalogStatus.textContent = error.message || "No se pudo publicar el catálogo inicial.";
  } finally {
    seedButton.disabled = false;
  }
}

function setNewProductMessage(message, isError = false) {
  newProductMessage.textContent = message;
  newProductMessage.classList.toggle("is-error", isError);
}

function clearNewProductPreview() {
  if (newProductPreview.dataset.previewUrl) {
    URL.revokeObjectURL(newProductPreview.dataset.previewUrl);
    delete newProductPreview.dataset.previewUrl;
  }
  newProductPreview.hidden = true;
  newProductPreview.removeAttribute("src");
}

function resetNewProductForm() {
  newProductForm.reset();
  setNewProductMessage("");
  clearNewProductPreview();
  createProductButton.disabled = false;
}

function openNewProductDialog() {
  resetNewProductForm();
  newProductDialog.showModal();
}

function updateNewProductPreview() {
  clearNewProductPreview();
  const file = newProductForm.querySelector('[name="image"]').files?.[0];
  if (!file) return;

  const previewUrl = URL.createObjectURL(file);
  newProductPreview.dataset.previewUrl = previewUrl;
  newProductPreview.src = previewUrl;
  newProductPreview.hidden = false;
}

async function createProduct(event) {
  event.preventDefault();
  const name = newProductForm.querySelector('[name="name"]').value.trim();
  const description = newProductForm.querySelector('[name="description"]').value.trim();
  const priceText = newProductForm.querySelector('[name="price"]').value.trim();
  const price = Number(priceText);
  const stockText = newProductForm.querySelector('[name="stock"]').value.trim();
  const stock = stockText === "" ? null : Number(stockText);
  const file = newProductForm.querySelector('[name="image"]').files?.[0];

  if (!name || !description || !priceText || !Number.isSafeInteger(price) || price < 0) {
    setNewProductMessage("Ingresá un nombre, descripción y precio válido.", true);
    return;
  }
  if (name.length > 80 || description.length > 200) {
    setNewProductMessage(
      "El nombre admite hasta 80 caracteres y la descripción hasta 200.",
      true,
    );
    return;
  }
  if (stock !== null && (!Number.isSafeInteger(stock) || stock < 0)) {
    setNewProductMessage(
      "El stock debe ser un número entero igual o mayor a cero, o quedar vacío para no limitarlo.",
      true,
    );
    return;
  }
  if (!file) {
    setNewProductMessage("Elegí una foto para el producto.", true);
    return;
  }
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    setNewProductMessage("La foto debe ser JPG, PNG o WebP.", true);
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    setNewProductMessage("La foto debe pesar como máximo 5 MB.", true);
    return;
  }

  createProductButton.disabled = true;
  try {
    setNewProductMessage("Subiendo foto a Cloudinary...");
    const { image, imagePublicId } = await uploadProductImage(file);

    setNewProductMessage("Creando producto...");
    const result = await apiRequest("/api/admin/products", {
      method: "POST",
      body: {
        name,
        description,
        price,
        image,
        imagePublicId,
        stock,
        isNew: newProductForm.querySelector('[name="isNew"]').checked,
        soldOut: newProductForm.querySelector('[name="soldOut"]').checked,
      },
    });

    newProductDialog.close();
    try {
      await loadProducts();
      catalogStatus.textContent = `Se creó ${result.product?.name || name}.`;
    } catch (refreshError) {
      console.error("Se creó el producto, pero no se pudo actualizar el panel:", refreshError);
      catalogStatus.textContent =
        `Se creó ${result.product?.name || name}, pero no se pudo actualizar la lista.`;
    }
  } catch (error) {
    console.error("No se pudo crear el producto:", error);
    setNewProductMessage(error.message || "No se pudo crear el producto.", true);
    createProductButton.disabled = false;
  }
}

async function startAdmin() {
  if (!isConfigured()) {
    configNeeded.hidden = false;
    adminStatus.textContent = "La configuración pública de Firebase Authentication está incompleta.";
    return;
  }

  try {
    firebase = await import("./firebase-client.js");
  } catch (error) {
    console.error("No se pudo cargar Firebase Authentication:", error);
    adminStatus.textContent = "No se pudo iniciar Firebase Authentication.";
    return;
  }

  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    loginNotice = "";
    loginMessage.textContent = "";
    loginButton.disabled = true;

    try {
      const email = document.querySelector("#admin-email").value.trim();
      const password = document.querySelector("#admin-password").value;
      await firebase.signInWithEmailAndPassword(firebase.auth, email, password);
    } catch (error) {
      console.error("No se pudo iniciar sesión como administrador:", error);
      loginMessage.textContent = "No se pudo iniciar sesión. Revisá el correo y la contraseña.";
    } finally {
      loginButton.disabled = false;
    }
  });

  signoutButton.addEventListener("click", () => firebase.signOut(firebase.auth));
  refreshButton.addEventListener("click", () => {
    loadProducts().catch((error) => {
      console.error("No se pudo actualizar el catálogo:", error);
      catalogStatus.textContent = error.message || "No se pudo actualizar el catálogo.";
    });
  });
  seedButton.addEventListener("click", seedMissingProducts);
  newProductButton.addEventListener("click", openNewProductDialog);
  newProductForm
    .querySelector('[name="image"]')
    .addEventListener("change", updateNewProductPreview);
  newProductForm.addEventListener("submit", createProduct);
  newProductForm.querySelectorAll(".close-new-product").forEach((button) => {
    button.addEventListener("click", () => newProductDialog.close());
  });
  newProductDialog.addEventListener("click", (event) => {
    if (event.target === newProductDialog) newProductDialog.close();
  });
  productGrid.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest("[data-save-product]");
    if (button) saveProduct(button.closest(".admin-product-card"));
  });

  firebase.onAuthStateChanged(firebase.auth, async (user) => {
    if (!user) {
      showLogin(loginNotice);
      loginNotice = "";
      return;
    }

    let admin;
    try {
      admin = await apiRequest("/api/admin/session");
    } catch (error) {
      console.error("No se pudieron comprobar los permisos de administrador:", error);
      loginNotice = error.message || "No se pudieron comprobar tus permisos.";
      await firebase.signOut(firebase.auth);
      return;
    }

    showAdmin({ email: admin.email || user.email });
    try {
      await loadProducts();
    } catch (error) {
      console.error("No se pudo cargar el catálogo para el panel:", error);
      catalogStatus.textContent = error.message || "No se pudo cargar el catálogo.";
    }
  });
}

void startAdmin();
