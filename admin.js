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
const ordersList = document.querySelector("#pending-orders-list");
const ordersStatus = document.querySelector("#orders-status");
const ordersTabCount = document.querySelector("#orders-tab-count");
const seedButton = document.querySelector("#seed-button");
const refreshButtons = document.querySelectorAll("[data-refresh]");
const adminTabs = document.querySelectorAll(".admin-tab");
const adminTabPanels = document.querySelectorAll(".admin-tab-panel");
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

function setActiveTab(tabName) {
  adminTabs.forEach((tab) => {
    const isActive = tab.dataset.tab === tabName;
    tab.classList.toggle("is-active", isActive);
    tab.setAttribute("aria-selected", String(isActive));
    tab.setAttribute("tabindex", isActive ? "0" : "-1");
  });
  adminTabPanels.forEach((panel) => {
    panel.hidden = panel.dataset.tabPanel !== tabName;
  });
}

function setProductMessage(card, message, isError = false) {
  const element = card.querySelector(".product-save-message");
  element.textContent = message;
  element.classList.toggle("is-error", isError);
}

function formatPrice(value) {
  return `$${new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 }).format(value)}`;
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

  const heading = document.createElement("div");
  heading.className = "admin-product-heading";
  heading.append(title);
  top.append(preview, heading);

  const name = createField("Nombre", "name", product.name);
  const description = createField("Descripción", "description", product.description, "textarea");
  const price = createField("Precio", "price", String(product.price), "number");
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

  const inventory = document.createElement("div");
  inventory.className = "admin-inventory-controls";
  inventory.dataset.productId = product.id;

  const inventoryTitle = document.createElement("h4");
  inventoryTitle.className = "inventory-title";
  inventoryTitle.textContent = "Inventario";

  const trackingLabel = document.createElement("label");
  trackingLabel.className = "admin-new-toggle";
  const trackingInput = document.createElement("input");
  trackingInput.type = "checkbox";
  trackingInput.checked = product.trackStock === true;
  trackingInput.dataset.trackStock = product.id;
  trackingInput.disabled = !isSaved;
  trackingLabel.append(trackingInput, document.createTextNode("Controlar stock"));

  const inventoryRow = document.createElement("div");
  inventoryRow.className = "inventory-control-row";
  const quantity = document.createElement("input");
  quantity.className = "stock-quantity-input";
  quantity.type = "number";
  quantity.min = "0";
  quantity.step = "1";
  quantity.inputMode = "numeric";
  quantity.value = String(Number.isSafeInteger(product.stock) ? product.stock : 0);
  quantity.setAttribute("aria-label", `Stock de ${product.name}`);
  quantity.disabled = !isSaved;
  inventoryRow.append(quantity);

  const stepButtons = document.createElement("div");
  stepButtons.className = "stock-step-buttons";
  for (const [delta, label] of [[1, "+1"], [-1, "-1"]]) {
    const button = document.createElement("button");
    button.className = "admin-secondary-button";
    button.type = "button";
    button.dataset.stockStep = String(delta);
    button.textContent = label;
    button.disabled = !isSaved;
    stepButtons.append(button);
  }
  inventoryRow.append(stepButtons);

  const inventorySaveButton = document.createElement("button");
  inventorySaveButton.className = "admin-secondary-button inventory-save-button";
  inventorySaveButton.type = "button";
  inventorySaveButton.dataset.saveStock = product.id;
  inventorySaveButton.textContent = "Guardar stock";
  inventorySaveButton.disabled = !isSaved;

  const inventoryMessage = document.createElement("p");
  inventoryMessage.className = "inventory-save-message";
  inventoryMessage.setAttribute("role", "status");

  inventory.append(
    inventoryTitle,
    trackingLabel,
    inventoryRow,
    inventorySaveButton,
    inventoryMessage,
  );
  if (!isSaved) {
    const note = document.createElement("p");
    note.className = "inventory-note";
    note.textContent = "Publicá el catálogo inicial para editar el inventario.";
    inventory.append(note);
  }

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
    inventory,
    fileLabel,
    newLabel,
    message,
    saveButton,
  );
  return card;
}

function renderOrders(orders) {
  if (orders.length === 0) {
    const empty = document.createElement("p");
    empty.className = "orders-empty";
    empty.textContent = "No hay pedidos pendientes.";
    ordersList.replaceChildren(empty);
    return;
  }

  ordersList.replaceChildren(
    ...orders.map((order) => {
      const card = document.createElement("article");
      card.className = "pending-order-card";
      card.dataset.orderId = order.id;

      const heading = document.createElement("div");
      heading.className = "pending-order-heading";
      const title = document.createElement("h3");
      title.textContent = `Pedido ${order.id.slice(-6)}`;
      const date = document.createElement("time");
      date.dateTime = order.createdAt;
      date.textContent = new Intl.DateTimeFormat("es-AR", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(order.createdAt));
      heading.append(title, date);

      const items = document.createElement("ul");
      items.className = "pending-order-items";
      for (const item of order.items) {
        const line = document.createElement("li");
        line.textContent =
          `${item.name} × ${item.quantity} — ${formatPrice(item.price * item.quantity)}`;
        items.append(line);
      }

      const total = document.createElement("p");
      total.className = "pending-order-total";
      total.textContent = `Total: ${formatPrice(order.total)}`;

      const actions = document.createElement("div");
      actions.className = "pending-order-actions";
      const confirm = document.createElement("button");
      confirm.className = "admin-primary-button";
      confirm.type = "button";
      confirm.dataset.orderAction = "confirm";
      confirm.textContent = "Confirmar compra";
      const cancel = document.createElement("button");
      cancel.className = "admin-secondary-button";
      cancel.type = "button";
      cancel.dataset.orderAction = "cancel";
      cancel.textContent = "Cancelar";
      actions.append(confirm, cancel);

      card.append(heading, items, total, actions);
      return card;
    }),
  );
}

async function loadOrders() {
  ordersStatus.textContent = "Cargando pedidos pendientes...";
  const orders = await apiRequest("/api/admin/orders");
  if (!Array.isArray(orders)) {
    throw new Error("El servidor devolvió una lista de pedidos inválida.");
  }
  renderOrders(orders);
  ordersStatus.textContent = `${orders.length} pedidos pendientes.`;
  if (ordersTabCount) {
    ordersTabCount.textContent = `(${orders.length})`;
  }
}

function setInventoryMessage(productId, message, isError = false) {
  const inventory = [...productGrid.querySelectorAll(".admin-inventory-controls")].find(
    (item) => item.dataset.productId === productId,
  );
  const status = inventory?.querySelector(".inventory-save-message");
  if (!status) return;
  status.textContent = message;
  status.classList.toggle("is-error", isError);
}

async function saveInventory(productId, changes, row) {
  const controls = row.querySelectorAll("button, input");
  const status = row.querySelector(".inventory-save-message");
  controls.forEach((control) => {
    control.disabled = true;
  });
  status.textContent = "Actualizando inventario...";

  try {
    await apiRequest(`/api/admin/products/${encodeURIComponent(productId)}/stock`, {
      method: "PATCH",
      body: changes,
    });
  } catch (error) {
    console.error(`No se pudo actualizar el stock de ${productId}:`, error);
    try {
      await loadProducts();
    } catch (refreshError) {
      console.error("No se pudo restaurar el inventario mostrado:", refreshError);
      controls.forEach((control) => {
        control.disabled = false;
      });
    }
    setInventoryMessage(
      productId,
      error.message || "No se pudo actualizar el inventario.",
      true,
    );
    return;
  }

  try {
    await loadProducts();
    setInventoryMessage(productId, "Inventario actualizado.");
  } catch (error) {
    console.error("Se guardó el inventario, pero no se pudo actualizar la lista:", error);
    controls.forEach((control) => {
      control.disabled = false;
    });
    status.textContent = "Se guardó el inventario, pero no se pudo actualizar la lista.";
  }
}

async function updateOrder(orderId, action, card) {
  const buttons = card.querySelectorAll("button");
  buttons.forEach((button) => {
    button.disabled = true;
  });
  ordersStatus.textContent =
    action === "confirm" ? "Confirmando compra..." : "Cancelando pedido...";

  try {
    await apiRequest(`/api/admin/orders/${encodeURIComponent(orderId)}/${action}`, {
      method: "POST",
      body: {},
    });
  } catch (error) {
    console.error(`No se pudo ${action === "confirm" ? "confirmar" : "cancelar"} el pedido:`, error);
    ordersStatus.textContent = error.message || "No se pudo actualizar el pedido.";
    buttons.forEach((button) => {
      button.disabled = false;
    });
    return;
  }

  card.remove();
  try {
    await Promise.all([loadOrders(), loadProducts()]);
  } catch (error) {
    console.error("Se actualizó el pedido, pero no se pudo refrescar el panel:", error);
    ordersStatus.textContent = "Se actualizó el pedido, pero no se pudo refrescar el panel.";
  }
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
  const fileInput = card.querySelector('[name="image"]');
  const file = fileInput.files?.[0];
  const saveButton = card.querySelector("[data-save-product]");

  if (!name || !description || !priceInput.value.trim() || !Number.isSafeInteger(price) || price < 0) {
    setProductMessage(card, "Ingresá un nombre, descripción y precio válido.", true);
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
  const stock = stockText === "" ? 0 : Number(stockText);
  const trackStock = newProductForm.querySelector('[name="trackStock"]').checked;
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
  if (!Number.isSafeInteger(stock) || stock < 0) {
    setNewProductMessage(
      "El stock debe ser un número entero igual o mayor a cero.",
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
        trackStock,
        isNew: newProductForm.querySelector('[name="isNew"]').checked,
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
  adminTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      setActiveTab(tab.dataset.tab);
    });
  });
  refreshButtons.forEach((button) => {
    button.addEventListener("click", () => {
      loadProducts().catch((error) => {
        console.error("No se pudo actualizar el catálogo:", error);
        catalogStatus.textContent = error.message || "No se pudo actualizar el catálogo.";
      });
      loadOrders().catch((error) => {
        console.error("No se pudieron actualizar los pedidos:", error);
        ordersStatus.textContent = error.message || "No se pudieron actualizar los pedidos.";
      });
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
    const saveProductButton = target.closest("[data-save-product]");
    if (saveProductButton) {
      saveProduct(saveProductButton.closest(".admin-product-card"));
      return;
    }

    const inventory = target.closest(".admin-inventory-controls");
    if (!inventory) return;

    const stepButton = target.closest("[data-stock-step]");
    if (stepButton) {
      const input = inventory.querySelector(".stock-quantity-input");
      const nextStock = Number(input.value) + Number(stepButton.dataset.stockStep);
      if (!Number.isSafeInteger(nextStock) || nextStock < 0) return;
      saveInventory(inventory.dataset.productId, { stock: nextStock }, inventory);
      return;
    }

    const saveButton = target.closest("[data-save-stock]");
    if (!saveButton) return;
    const input = inventory.querySelector(".stock-quantity-input");
    const status = inventory.querySelector(".inventory-save-message");
    if (!input.value.trim()) {
      status.textContent = "Ingresá un stock entero igual o mayor a cero.";
      status.classList.add("is-error");
      return;
    }
    const stock = Number(input.value);
    if (!Number.isSafeInteger(stock) || stock < 0) {
      status.textContent = "El stock debe ser un número entero igual o mayor a cero.";
      status.classList.add("is-error");
      return;
    }
    saveInventory(inventory.dataset.productId, { stock }, inventory);
  });
  productGrid.addEventListener("change", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement) || !target.matches("[data-track-stock]")) return;
    const inventory = target.closest(".admin-inventory-controls");
    saveInventory(inventory.dataset.productId, { trackStock: target.checked }, inventory);
  });
  ordersList.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest("[data-order-action]");
    if (!button) return;
    updateOrder(
      button.closest(".pending-order-card").dataset.orderId,
      button.dataset.orderAction,
      button.closest(".pending-order-card"),
    );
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
    loadProducts().catch((error) => {
      console.error("No se pudo cargar el catálogo para el panel:", error);
      catalogStatus.textContent = error.message || "No se pudo cargar el catálogo.";
    });
    loadOrders().catch((error) => {
      console.error("No se pudieron cargar los pedidos:", error);
      ordersStatus.textContent = error.message || "No se pudieron cargar los pedidos.";
    });
  });
}

void startAdmin();
