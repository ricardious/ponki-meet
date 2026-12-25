# Ponki Meet

Extensión de Brave y Chrome que conecta tus clases de Google Meet con [PonkiOS](https://github.com/ricardious/ponki-os). Por sí sola no hace nada: necesita PonkiOS en la misma PC.

- Entra a las clases que PonkiOS le indica y sale al terminar.
- Lee los subtítulos y el chat que Meet muestra en pantalla y los envía a PonkiOS.
- Mantiene **bloqueados el micrófono y la cámara** mientras está en una clase a la que entró sola.

No graba audio ni video, no escribe en el chat, no abre enlaces y no responde por ti.

## Instalar

Usa el navegador predeterminado de la PC, Brave o Chrome, con la cuenta de tus clases abierta.

1. Desde la carpeta de PonkiOS ejecuta `./install.sh --meet`. Clona este repositorio en `~/ponki-meet` y abre una página que te guía.
2. Sigue los pasos: cargar la carpeta `~/ponki-meet/extension` y pulsar **Conectar**. No hay que copiar el token.

Para abrir la guía otra vez: `uv run ponki classes setup`. Si prefieres hacerlo a mano, pega el token de `uv run ponki classes token` en **Detalles → Opciones de la extensión**.

Para probarla con una reunión tuya: `uv run ponki classes attend --test ENLACE`.

## Actualizar

Repite `./install.sh --meet` y pulsa **Recargar** en la página de extensiones. `./install.sh --update` también la actualiza.

## Permisos

| Permiso | Para qué |
|---|---|
| `meet.google.com` | Leer subtítulos y chat, entrar y salir |
| `http://127.0.0.1` | Hablar con PonkiOS en tu PC. No envía nada a otro servidor |
| `contentSettings` | Bloquear el micrófono y la cámara de Meet durante la clase |
| `storage` | Guardar el token y el puerto |

Mientras dura la clase, el bloqueo afecta a todas las reuniones de Meet en ese navegador. Se quita al salir, al cerrar la pestaña o al reiniciar el navegador.

## Si Meet cambia su página

Los nombres de botones y paneles están en `extension/join.js`, `extension/chat.js` y `extension/content.js`, en español e inglés.

## Desarrollo

```bash
npm ci
npm run check
npm test
```
