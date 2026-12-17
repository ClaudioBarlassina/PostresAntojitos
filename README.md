# Postres Antojitos

<p align="center">
  <img src="./icon.svg" alt="Postres Antojitos" width="96" />
</p>

**Postres Antojitos** es una tienda web de postres caseros pensada para que los clientes puedan ver el catálogo y armar su pedido de forma simple y rápida.

## ¿Qué es?

Es una vitrina digital donde se muestran los postres disponibles, con su foto, descripción y precio. Desde la misma página, el cliente puede elegir sus favoritos y enviar el pedido por WhatsApp con el detalle ya armado.

## Así se ven nuestros postres

<p align="center">
  <img src="./assets/oreo.jpg" alt="Oreo" width="220" />
  <img src="./assets/tiramisu.jpg" alt="Tiramisú" width="220" />
  <img src="./assets/chocotorta.jpg" alt="Chocotorta" width="220" />
</p>
<p align="center">
  <img src="./assets/frutilla.jpg" alt="Frutilla" width="220" />
  <img src="./assets/durazno.jpg" alt="Durazno" width="220" />
  <img src="./assets/choco-oreo.jpg" alt="Choco Oreo" width="220" />
</p>

## ¿Cómo se ve y qué ofrece?

### Catálogo de postres
- Presentación visual de cada postre con imagen, nombre, descripción y precio.
- Identificación de productos nuevos.
- Los productos con stock controlado en cero siguen visibles, con la imagen atenuada y la compra deshabilitada.
- Información clara de porción (aprox. 250/300 g) y modalidad de pedidos por encargo.

### Búsqueda y filtros
- Buscador para encontrar un postre por nombre o descripción.
- Filtros para ver: **Todos**, **Potes**, **Novedades** y **Favoritos**.

### Favoritos y pedido
- Posibilidad de marcar postres como favoritos.
- Carrito/pedido con resumen de productos seleccionados, cantidades y total.
- El carrito limita las cantidades al stock disponible; los productos por encargo no tienen límite.
- Al continuar por WhatsApp se registra un pedido pendiente, sin descontar stock.

### Experiencia de uso
- Diseño cálido y visual, enfocado en destacar los productos.
- Adaptado para usar desde celular o computadora.
- Puede instalarse como app en el dispositivo para acceder más rápido.

### Gestión del catálogo (uso interno)
- Incluye un panel privado en `/admin` para gestionar pedidos, inventario y catálogo.
- La confirmación de un pedido descuenta stock; cancelarlo no modifica el inventario.
- Control de stock por producto o modalidad por encargo sin límite.
- Los cambios realizados en el catálogo se reflejan en la tienda.

## Estado

Proyecto preparado para mostrar y gestionar el catálogo de Postres Antojitos de forma digital.

Los pedidos se guardan en la colección MongoDB `orders`, en la misma base que `products`. La confirmación usa transacciones MongoDB para descontar el inventario de forma atómica; el despliegue debe soportar transacciones (por ejemplo, MongoDB Atlas).
