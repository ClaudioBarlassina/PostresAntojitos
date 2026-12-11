import assert from "node:assert/strict";
import test from "node:test";
import { normalizeProduct } from "../product-schema.js";

const cloudName = "antojitos";

test("accepts a valid local catalog product", () => {
  const product = normalizeProduct(
    {
      id: "oreo",
      name: "Oreo",
      description: "Galletitas Oreo y crema",
      price: 5000,
      image: "./assets/oreo.jpg",
      isNew: false,
      sortOrder: 0,
    },
    { cloudName },
  );

  assert.equal(product.id, "oreo");
  assert.equal(product.imagePublicId, null);
});

test("accepts a signed Cloudinary product image", () => {
  const product = normalizeProduct(
    {
      name: "Oreo",
      description: "Galletitas Oreo y crema",
      price: 5000,
      image: "https://res.cloudinary.com/antojitos/image/upload/v1/postres-antojitos/products/oreo.jpg",
      imagePublicId: "postres-antojitos/products/oreo",
      isNew: false,
      sortOrder: 0,
    },
    { id: "oreo", cloudName },
  );

  assert.equal(product.imagePublicId, "postres-antojitos/products/oreo");
});

test("rejects images hosted outside the configured Cloudinary account", () => {
  assert.throws(
    () =>
      normalizeProduct(
        {
          name: "Oreo",
          description: "Galletitas Oreo y crema",
          price: 5000,
          image: "https://example.com/oreo.jpg",
          imagePublicId: "oreo",
          isNew: false,
          sortOrder: 0,
        },
        { id: "oreo", cloudName },
      ),
    /Cloudinary/,
  );
});

test("rejects invalid prices and product identifiers", () => {
  assert.throws(
    () =>
      normalizeProduct(
        {
          id: "oreo",
          name: "Oreo",
          description: "",
          price: -1,
          image: "./assets/oreo.jpg",
          isNew: false,
          sortOrder: 0,
        },
        { cloudName },
      ),
    /precio/,
  );

  assert.throws(
    () =>
      normalizeProduct(
        {
          id: "../oreo",
          name: "Oreo",
          description: "",
          price: 5000,
          image: "./assets/oreo.jpg",
          isNew: false,
          sortOrder: 0,
        },
        { cloudName },
      ),
    /identificador/,
  );
});

test("defaults stock to unlimited and soldOut to false", () => {
  const product = normalizeProduct(
    {
      id: "oreo",
      name: "Oreo",
      description: "",
      price: 5000,
      image: "./assets/oreo.jpg",
      isNew: false,
      sortOrder: 0,
    },
    { cloudName },
  );

  assert.equal(product.stock, null);
  assert.equal(product.soldOut, false);
});

test("accepts a finite stock and a manual sold-out flag", () => {
  const product = normalizeProduct(
    {
      id: "oreo",
      name: "Oreo",
      description: "",
      price: 5000,
      image: "./assets/oreo.jpg",
      isNew: false,
      sortOrder: 0,
      stock: 12,
      soldOut: true,
    },
    { cloudName },
  );

  assert.equal(product.stock, 12);
  assert.equal(product.soldOut, true);
});

test("allows zero stock", () => {
  const product = normalizeProduct(
    {
      id: "oreo",
      name: "Oreo",
      description: "",
      price: 5000,
      image: "./assets/oreo.jpg",
      isNew: false,
      sortOrder: 0,
      stock: 0,
    },
    { cloudName },
  );

  assert.equal(product.stock, 0);
});

test("rejects negative, fractional, and non-numeric stock", () => {
  for (const stock of [-1, 2.5, Number.NaN, "5"]) {
    assert.throws(
      () =>
        normalizeProduct(
          {
            id: "oreo",
            name: "Oreo",
            description: "",
            price: 5000,
            image: "./assets/oreo.jpg",
            isNew: false,
            sortOrder: 0,
            stock,
          },
          { cloudName },
        ),
      /stock/,
    );
  }
});

test("rejects a non-boolean sold-out flag", () => {
  assert.throws(
    () =>
      normalizeProduct(
        {
          id: "oreo",
          name: "Oreo",
          description: "",
          price: 5000,
          image: "./assets/oreo.jpg",
          isNew: false,
          sortOrder: 0,
          soldOut: "true",
        },
        { cloudName },
      ),
    /agotado/,
  );
});
