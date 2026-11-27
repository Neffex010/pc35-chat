# PC 3.5 — Asistente TIC (Chat)

Frontend del asistente conversacional de la **Práctica 3.5 — Plataforma Conversacional** (materia: Inteligencia Artificial). Interfaz tipo *bento grid* con estética neo-brutalista, hecha con HTML, CSS y JavaScript vanilla, sin dependencias ni paso de build. Se conecta a un webhook de **n8n Cloud** que orquesta **AWS** y **OpenAI**.

**Demo:** https://neffex010.github.io/pc35-chat/

## Características

- Conversaciones organizadas por tema (IA, Redes, Programación, Bases de datos, IoT) con título.
- Historial por conversación y envío de preguntas (máximo 4000 caracteres).
- Selector de integración de OpenAI: `HTTP` o `Nativo`.
- Manejo de errores con botón de reintento y consulta de estado por `request_id`.
- Fechas convertidas a la hora local del navegador.
- Formato básico de respuestas: negritas, código en línea y bloques de código con lenguaje.
- Tema claro, oscuro o automático, persistido en `localStorage`.
- Diseño responsive con navbar, footer y favicon propios.
- Modo demo público: no requiere inicio de sesión.

## Estructura

```text
index.html   Estructura de la interfaz (marca, formularios, chat, navbar y footer)
styles.css   Layout bento, componentes, responsive y temas claro/oscuro
app.js       Lógica de conversaciones, llamadas al webhook, render y tema
favicon.svg  Icono del sitio
```

## Ejecutar en local

No requiere instalación ni compilación; solo sirve la carpeta como sitio estático:

```bash
python -m http.server 8000
# o también: npx serve .
```

Abre http://localhost:8000 en el navegador.

> Si abres `index.html` directamente con `file://`, algunos navegadores bloquean las peticiones al webhook. Usa un servidor local.

## Configuración

El endpoint de n8n está definido en `app.js`:

```js
const WEBHOOK_URL = "https://neffecg.app.n8n.cloud/webhook/pc35-chat";
```

Acciones que envía el frontend en el campo `accion`:

| Acción | Datos enviados | Uso |
| --- | --- | --- |
| `listar_conversaciones` | — | Carga el archivo de conversaciones. |
| `crear_conversacion` | `tema_id`, `titulo` | Crea un hilo nuevo. |
| `obtener_mensajes` | `conversation_id` | Carga el historial de un hilo. |
| `enviar_mensaje` | `conversation_id`, `request_id`, `pregunta`, `integracion` | Envía la pregunta a la IA. |
| `consultar_estado` | `conversation_id`, `request_id` | Recupera una respuesta pendiente al reintentar. |

## Formato de datos esperado

- **Conversación:** `id`, `tema_id`, `tema`, `titulo`, `estado`.
- **Mensaje:** `rol` (`user` / `assistant`), `contenido`, `creado_en`.
- **Respuesta de envío:** `respuesta`, `creada_en`; al consultar estado, `estado: "completado"`.

## Seguridad y alcance

- Es un entorno **demo público sin autenticación**: no ingreses datos personales ni confidenciales.
- El frontend no contiene credenciales; la orquestación y las claves viven en n8n y AWS.
- El sitio se publica con GitHub Pages desde la rama `main`.

## Autor

**Luis Enrique** — Práctica 3.5 · Inteligencia Artificial

Repositorio: https://github.com/Neffex010/pc35-chat
