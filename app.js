let products = window.POSTRES_ANTOJITOS_DEFAULT_PRODUCTS.map((product) => ({ ...product }));

const STORAGE_KEYS = {
  cart: "postres-antojitos-cart",
  favorites: "postres-antojitos-favorites",
};

// Formato internacional para wa.me (Argentina móvil): 54 + 9 + código de área + número (sin 0 ni 15)
const WHATSAPP_PHONE = "5493537571489";

const state = {
  filter: "all",
  search: "",
  cart: readCart(),
  favorites: readFavorites(),
};

const productGrid = document.querySelector("#product-grid");
const emptyState = document.querySelector("#empty-state");
const searchInput = document.querySelector("#search-input");
const orderCount = document.querySelector("#order-count");
const favoriteCount = document.querySelector("#favorite-count");
const cartDialog = document.querySelector("#cart-dialog");
const cartItems = document.querySelector("#cart-items");
const cartEmpty = document.querySelector("#cart-empty");
const cartTotal = document.querySelector("#cart-total");
const cartTotalValue = document.querySelector("#cart-total-value");
const toast = document.querySelector("#toast");
let toastTimeout;

function readStorage(key, fallback) {
  try {
    const stored = JSON.parse(localStorage.getItem(key));
    return stored ?? fallback;
  } catch (error) {
    console.warn(`No se pudo leer ${key} del almacenamiento local:`, error);
    return fallback;
  }
}

function readCart() {
  const storedCart = readStorage(STORAGE_KEYS.cart, {});
  if (!storedCart || typeof storedCart !== "object" || Array.isArray(storedCart)) return {};

  return Object.fromEntries(
    Object.entries(storedCart).filter(
      ([productId, quantity]) =>
        products.some((product) => product.id === productId) &&
        Number.isInteger(quantity) &&
        quantity > 0,
    ),
  );
}

function readFavorites() {
  const storedFavorites = readStorage(STORAGE_KEYS.favorites, []);
  if (!Array.isArray(storedFavorites)) return [];

  return [...new Set(storedFavorites)].filter((productId) =>
    products.some((product) => product.id === productId),
  );
}

function saveStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    showToast("No pudimos guardar tus cambios en este dispositivo.");
  }
}

function formatPrice(value) {
  return `$${new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 }).format(value)}`;
}

function getStockLimit(product) {
  if (product.trackStock !== true) return null;
  return Number.isSafeInteger(product.stock) && product.stock >= 0 ? product.stock : 0;
}

function isOutOfStock(product) {
  return product.trackStock === true && getStockLimit(product) === 0;
}

function normalizeText(value) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("es");
}

function getVisibleProducts() {
  return products.filter((product) => {
    const matchesSearch = normalizeText(`${product.name} ${product.description}`)
      .includes(normalizeText(state.search));
    const matchesFilter =
      state.filter === "all" ||
      state.filter === "potes" ||
      (state.filter === "new" && product.isNew) ||
      (state.filter === "favorites" && state.favorites.includes(product.id));

    return matchesSearch && matchesFilter;
  });
}

function renderProducts() {
  const visibleProducts = getVisibleProducts();
  productGrid.replaceChildren(
    ...visibleProducts.map((product, index) => {
      const outOfStock = isOutOfStock(product);
      const card = document.createElement("article");
      card.className = `product-card${outOfStock ? " is-out-of-stock" : ""}`;
      card.style.animationDelay = `${Math.min(index * 55, 330)}ms`;

      const imageFrame = document.createElement("div");
      imageFrame.className = "product-image-frame";

      const photo = document.createElement("img");
      photo.className = "product-photo";
      photo.src = product.image;
      photo.alt = `Postre ${product.name}`;
      photo.loading = "lazy";

      const favoriteButton = document.createElement("button");
      const isFavorite = state.favorites.includes(product.id);
      favoriteButton.className = `favorite-button${isFavorite ? " is-favorite" : ""}`;
      favoriteButton.type = "button";
      favoriteButton.dataset.favorite = product.id;
      favoriteButton.setAttribute(
        "aria-label",
        isFavorite ? `Quitar ${product.name} de favoritos` : `Agregar ${product.name} a favoritos`,
      );
      favoriteButton.setAttribute("aria-pressed", String(isFavorite));
      favoriteButton.textContent = isFavorite ? "♥" : "♡";

      const name = document.createElement("h2");
      name.className = "product-name";
      name.textContent = product.name;

      const description = document.createElement("p");
      description.className = "product-description";
      description.textContent = product.description;

      const meta = document.createElement("div");
      meta.className = "product-meta";

      const weight = document.createElement("span");
      weight.className = "product-weight";
      weight.textContent = "⚖ 250/300 g";
      meta.append(weight);

      const addButton = document.createElement("button");
      addButton.className = "add-button";
      addButton.type = "button";
      addButton.dataset.add = product.id;
      addButton.textContent = "+ Añadir";
      if (outOfStock) {
        addButton.textContent = "Sin stock";
        addButton.disabled = true;
      }

      imageFrame.append(photo, favoriteButton);
      if (product.isNew) {
        const badge = document.createElement("span");
        badge.className = "new-badge";
        badge.textContent = "Nuevo";
        imageFrame.append(badge);
      }

      const footer = document.createElement("div");
      footer.className = "product-footer";

      const price = document.createElement("span");
      price.className = "product-price";
      price.textContent = formatPrice(product.price);
      footer.append(price, addButton);

      const info = document.createElement("div");
      info.className = "product-info";
      info.append(name, description, meta, footer);
      card.append(imageFrame, info);
      return card;
    }),
  );
  emptyState.hidden = visibleProducts.length > 0;
  favoriteCount.textContent = state.favorites.length ? `(${state.favorites.length})` : "";
}

function getCartCount() {
  return Object.values(state.cart).reduce((total, quantity) => total + quantity, 0);
}

function renderOrderBar() {
  const count = getCartCount();
  orderCount.textContent = `${count} ${count === 1 ? "antojito" : "antojitos"}`;
}

async function connectSharedCatalog() {
  let requestInProgress = false;
  let hasLoadedRemoteCatalog = false;

  async function refreshCatalog() {
    if (requestInProgress) return;
    requestInProgress = true;
    try {
      const response = await fetch("/api/products", { cache: "no-store" });
      if (!response.ok) throw new Error(`La API respondió ${response.status}.`);
      const remoteProducts = await response.json();
      if (!Array.isArray(remoteProducts)) throw new Error("La API devolvió un catálogo inválido.");
      hasLoadedRemoteCatalog = true;
      if (remoteProducts.length === 0) return;

      products = remoteProducts;
      state.cart = readCart();
      state.favorites = readFavorites();
      const cartAdjusted = reconcileCart();
      saveStorage(STORAGE_KEYS.cart, state.cart);
      saveStorage(STORAGE_KEYS.favorites, state.favorites);
      renderProducts();
      renderOrderBar();
      if (cartDialog.open) renderCart();
      if (cartAdjusted) showToast("Ajustamos tu pedido según el stock disponible.");
    } catch (error) {
      console.error("No se pudo sincronizar el catálogo del servidor:", error);
      if (!hasLoadedRemoteCatalog) showToast("No pudimos actualizar el catálogo en línea.");
    } finally {
      requestInProgress = false;
    }
  }

  await refreshCatalog();
  window.setInterval(() => {
    if (!document.hidden) void refreshCatalog();
  }, 30000);
}

function reconcileCart() {
  let changed = false;
  for (const [productId, quantity] of Object.entries(state.cart)) {
    const product = products.find((item) => item.id === productId);
    if (!product || isOutOfStock(product)) {
      delete state.cart[productId];
      changed = true;
      continue;
    }

    const limit = getStockLimit(product);
    if (limit !== null && quantity > limit) {
      state.cart[productId] = limit;
      changed = true;
    }
  }

  if (changed) saveStorage(STORAGE_KEYS.cart, state.cart);
  return changed;
}

function changeQuantity(productId, delta) {
  const product = products.find((item) => item.id === productId);
  if (!product) return false;

  const limit = getStockLimit(product);
  if (delta > 0 && limit === 0) return false;
  const previousQuantity = state.cart[productId] || 0;
  let nextQuantity = previousQuantity + delta;
  let blockedByLimit = false;
  if (delta > 0 && limit !== null && nextQuantity > limit) {
    nextQuantity = limit;
    blockedByLimit = true;
  }

  if (nextQuantity <= 0) {
    delete state.cart[productId];
  } else {
    state.cart[productId] = nextQuantity;
  }
  saveStorage(STORAGE_KEYS.cart, state.cart);
  renderOrderBar();
  if (cartDialog.open) renderCart();
  return !blockedByLimit && nextQuantity !== previousQuantity;
}

function renderCart() {
  const entries = products.filter((product) => state.cart[product.id] > 0);
  cartItems.replaceChildren(
    ...entries.map((product) => {
      const row = document.createElement("div");
      row.className = "cart-row";

      const details = document.createElement("div");
      const name = document.createElement("p");
      name.className = "cart-row-name";
      name.textContent = product.name;
      const price = document.createElement("span");
      price.className = "cart-row-price";
      price.textContent = `${formatPrice(product.price)} c/u`;
      details.append(name, price);

      const controls = document.createElement("div");
      controls.className = "quantity-controls";
      const decrease = document.createElement("button");
      decrease.type = "button";
      decrease.dataset.quantity = `${product.id}:-1`;
      decrease.setAttribute("aria-label", `Quitar uno de ${product.name}`);
      decrease.textContent = "−";
      const quantity = document.createElement("span");
      quantity.textContent = String(state.cart[product.id]);
      const increase = document.createElement("button");
      increase.type = "button";
      increase.dataset.quantity = `${product.id}:1`;
      increase.setAttribute("aria-label", `Agregar uno de ${product.name}`);
      increase.textContent = "+";
      const limit = getStockLimit(product);
      if (limit !== null && state.cart[product.id] >= limit) {
        increase.disabled = true;
        increase.setAttribute("aria-label", `No hay más stock de ${product.name}`);
      }
      controls.append(decrease, quantity, increase);
      row.append(details, controls);
      return row;
    }),
  );

  const total = entries.reduce(
    (sum, product) => sum + product.price * state.cart[product.id],
    0,
  );
  const isEmpty = entries.length === 0;
  cartEmpty.hidden = !isEmpty;
  cartTotal.hidden = isEmpty;
  cartTotalValue.textContent = formatPrice(total);
}

function openCart() {
  renderCart();
  cartDialog.showModal();
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("is-visible");
  window.clearTimeout(toastTimeout);
  toastTimeout = window.setTimeout(() => {
    toast.classList.remove("is-visible");
  }, 2400);
}

function createOrderMessage(orderId) {
  const lines = products
    .filter((product) => state.cart[product.id] > 0)
    .map((product) => {
      const quantity = state.cart[product.id];
      return `• ${product.name} x${quantity} — ${formatPrice(product.price * quantity)}`;
    });
  const total = products.reduce(
    (sum, product) => sum + product.price * (state.cart[product.id] || 0),
    0,
  );
  return `¡Hola, Postres Antojitos! Quiero hacer este pedido:\n${lines.join("\n")}\n\nTotal: ${formatPrice(total)}\nPedido: ${orderId}\n¿Me confirman disponibilidad y entrega?`;
}

async function sendWhatsAppOrder() {
  if (getCartCount() === 0) {
    showToast("Agregá un postre al carrito para armar tu pedido 🍓");
    return;
  }

  const whatsappWindow = window.open("about:blank", "_blank");
  if (whatsappWindow) whatsappWindow.opener = null;
  const orderButtons = [
    document.querySelector("#whatsapp-button"),
    document.querySelector("#dialog-whatsapp-button"),
  ];
  orderButtons.forEach((button) => {
    button.disabled = true;
  });

  try {
    const items = Object.entries(state.cart).map(([productId, quantity]) => ({
      productId,
      quantity,
    }));
    const response = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items }),
      cache: "no-store",
    });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || "No se pudo registrar el pedido.");
    }

    const message = encodeURIComponent(createOrderMessage(result.id));
    const destination = WHATSAPP_PHONE
      ? `https://wa.me/${WHATSAPP_PHONE}?text=${message}`
      : `https://wa.me/?text=${message}`;
    if (whatsappWindow) {
      whatsappWindow.location.replace(destination);
    } else {
      window.location.assign(destination);
    }

    state.cart = {};
    saveStorage(STORAGE_KEYS.cart, state.cart);
    renderOrderBar();
    renderCart();
    if (typeof cartDialog.close === "function" && cartDialog.open) cartDialog.close();

    showToast("Registramos tu pedido pendiente. Confirmá el envío en WhatsApp.");
  } catch (error) {
    if (whatsappWindow) whatsappWindow.close();
    console.error("No se pudo registrar el pedido:", error);
    showToast(error.message || "No se pudo registrar el pedido. Conservamos tu carrito.");
  } finally {
    orderButtons.forEach((button) => {
      button.disabled = false;
    });
  }
}

document.querySelectorAll(".filter-chip").forEach((button) => {
  button.addEventListener("click", () => {
    state.filter = button.dataset.filter;
    document.querySelector(".filter-chip.is-active")?.classList.remove("is-active");
    button.classList.add("is-active");
    renderProducts();
  });
});

searchInput.addEventListener("input", (event) => {
  state.search = event.target.value.trim();
  renderProducts();
});

productGrid.addEventListener("click", (event) => {
  const target = event.target.closest("button");
  if (!target) return;

  if (target.dataset.add) {
    if (changeQuantity(target.dataset.add, 1)) {
      showToast("¡Antojito agregado al pedido! 💕");
    }
    return;
  }

  if (target.dataset.favorite) {
    const productId = target.dataset.favorite;
    state.favorites = state.favorites.includes(productId)
      ? state.favorites.filter((id) => id !== productId)
      : [...state.favorites, productId];
    saveStorage(STORAGE_KEYS.favorites, state.favorites);
    renderProducts();
  }
});

cartItems.addEventListener("click", (event) => {
  const target = event.target.closest("[data-quantity]");
  if (!target) return;
  const [productId, delta] = target.dataset.quantity.split(":");
  changeQuantity(productId, Number(delta));
});

document.querySelector("#open-cart-button").addEventListener("click", openCart);
document.querySelector("#whatsapp-button").addEventListener("click", sendWhatsAppOrder);
document.querySelector("#dialog-whatsapp-button").addEventListener("click", sendWhatsAppOrder);
document.querySelector(".close-dialog").addEventListener("click", () => cartDialog.close());
cartDialog.addEventListener("click", (event) => {
  if (event.target === cartDialog) cartDialog.close();
});

document.querySelector("#install-button").addEventListener("click", async () => {
  if (!window.deferredInstallPrompt) {
    showToast("Usá el menú de tu navegador y elegí “Instalar app” o “Añadir a inicio”.");
    return;
  }

  window.deferredInstallPrompt.prompt();
  await window.deferredInstallPrompt.userChoice;
  window.deferredInstallPrompt = null;
});

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  window.deferredInstallPrompt = event;
});

window.addEventListener("appinstalled", () => {
  showToast("¡Postres Antojitos quedó instalada! 💕");
});

renderProducts();
renderOrderBar();
void connectSharedCatalog();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js").catch((error) => {
      console.error("No se pudo registrar el service worker:", error);
    });
  });
}
