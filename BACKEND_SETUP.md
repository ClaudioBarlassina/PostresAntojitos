# Configurar el panel de Postres Antojitos

La tienda mantiene su diseño actual y usa estos servicios:

- **Firebase Authentication** para iniciar sesión como administrador.
- **MongoDB** para guardar productos, inventario y pedidos.
- **Cloudinary** para guardar las fotos.
- Un servidor Node.js que verifica el permiso de administrador y firma cada subida a Cloudinary.

No se usan Firestore ni Firebase Storage para el catálogo o las fotos. No hace falta activar la facturación de Firebase Storage.

## 1. Preparar Firebase Authentication

1. En Firebase Console, confirmá que esté habilitado **Authentication → Email/Password** y que exista tu usuario administrador.
2. En **Authentication → Users**, copiá el UID de tu usuario. Lo vas a pegar en `ADMIN_UIDS` en el paso 4.
3. La configuración pública de Firebase ya está en `firebase-config.js`. No pongas ahí contraseñas ni claves privadas.
4. En **Configuración del proyecto → Cuentas de servicio**, generá una clave privada para el Admin SDK. Guardá el JSON descargado localmente como `secrets\firebase-admin.json`.

La clave de servicio permite al servidor verificar Firebase. No la envíes por chat, no la pongas en la web y no la subas a un repositorio. Para un servidor alojado, guardá el contenido del JSON como la variable privada `FIREBASE_SERVICE_ACCOUNT_JSON` en el panel del proveedor.

## 2. Preparar MongoDB

1. Creá o elegí una base de datos de MongoDB y un usuario de base de datos.
2. Copiá la URI de conexión del servidor. Reemplazá el usuario, contraseña y clúster por los tuyos.
3. En MongoDB Atlas, permití la conexión desde el servidor donde alojes esta aplicación. Evitá abrir el acceso a cualquier IP si el proveedor permite una opción más restringida.

## 3. Preparar Cloudinary

En el panel de Cloudinary, copiá el **Cloud name**, **API Key** y **API Secret**. Esta tienda guarda las fotos en la carpeta `postres-antojitos/products`; no se mezclan con el catálogo de la tienda aunque compartan el mismo Cloudinary.

Si usás el mismo entorno de Cloudinary para otros proyectos, las imágenes sí estarán dentro de la misma biblioteca de medios, pero en carpetas distintas. Para separar también las bibliotecas, usá un entorno de Cloudinary distinto para esta tienda y sus credenciales correspondientes.

La clave secreta se guarda solo en el servidor; nunca la copies en `firebase-config.js`, en archivos públicos ni en el chat.

## 4. Crear las variables del servidor

1. Copiá `.env.example` como `.env`.
2. Completá `MONGODB_URI`, `MONGODB_DATABASE`, `ADMIN_UIDS` y los tres valores de Cloudinary.
3. Dejá `FIREBASE_PROJECT_ID=postres-antojitos` y configurá la ruta del JSON de servicio en `FIREBASE_SERVICE_ACCOUNT_PATH`.
4. No compartas el archivo `.env` ni el JSON de Firebase. Ya están excluidos del repositorio por `.gitignore`.

Si tu contraseña de MongoDB contiene caracteres especiales, codificalos para usarlos en la URI de conexión.

## 5. Instalar y arrancar

Con Node.js 20 o posterior, ejecutá desde la carpeta del proyecto:

```powershell
npm install
npm start
```

Abrí `http://localhost:3000/admin`, iniciá sesión y elegí **Cargar productos iniciales**. Después podés modificar los textos y precios, seleccionar una foto nueva, gestionar los pedidos pendientes y actualizar el inventario. Las fotos se suben a Cloudinary con una firma temporal que el servidor entrega solo a tu UID autorizado.

La tienda consulta el catálogo del servidor al abrirse y lo actualiza cada 30 segundos. Al iniciar un pedido por WhatsApp se guarda como pendiente; el stock solo se descuenta al confirmar la compra desde el panel. El descuento y la confirmación requieren una base MongoDB compatible con transacciones (Atlas cumple este requisito). Para producción, alojá el servidor con HTTPS y configurá allí las variables privadas, incluyendo `FIREBASE_SERVICE_ACCOUNT_JSON`; no publiques la tienda como archivos estáticos separados del servidor.

## Qué ya no hace falta

- No crear reglas de Firestore para productos.
- No habilitar Firebase Storage.
- No poner credenciales de MongoDB o Cloudinary en el navegador.
- El documento `admins/{UID}` de Firestore ya no se usa: el servidor autoriza los UID indicados en `ADMIN_UIDS`.
- Los productos antiguos con `stock` numérico conservan el seguimiento de inventario; los que tenían stock vacío quedan por encargo. Un `soldOut` manual anterior se interpreta como stock cero mientras se migra el producto desde el panel.
