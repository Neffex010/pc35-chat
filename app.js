const WEBHOOK_URL = "https://neffecg.app.n8n.cloud/webhook/pc35-chat";

const TEMAS = {
  1: "IA",
  2: "Redes",
  3: "Programación",
  4: "Bases de datos",
  5: "IoT"
};

let conversations = [];
let activeConversationId = null;
let pendingRetryPayload = null;
let isSending = false;

const el = {
  convList: document.getElementById("convList"),
  formNewConv: document.getElementById("formNewConv"),
  selectTema: document.getElementById("selectTema"),
  inputTitulo: document.getElementById("inputTitulo"),
  btnCreateConv: document.getElementById("btnCreateConv"),
  btnRefresh: document.getElementById("btnRefresh"),
  chatTitle: document.getElementById("chatTitle"),
  chatMeta: document.getElementById("chatMeta"),
  statusBadge: document.getElementById("statusBadge"),
  alertBox: document.getElementById("alertBox"),
  alertText: document.getElementById("alertText"),
  btnRetry: document.getElementById("btnRetry"),
  messagesContainer: document.getElementById("messagesContainer"),
  formMessage: document.getElementById("formMessage"),
  inputPregunta: document.getElementById("inputPregunta"),
  btnSend: document.getElementById("btnSend")
};

function generateUUID() {
  if (crypto && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function setStatus(text, variant = "secondary") {
  el.statusBadge.textContent = text;
  el.statusBadge.className = `badge text-bg-${variant}`;
}

function showError(message, retryPayload = null) {
  el.alertText.textContent = message;
  el.alertBox.classList.remove("d-none");
  pendingRetryPayload = retryPayload;
  el.btnRetry.classList.toggle("d-none", !retryPayload);
}

function clearError() {
  el.alertBox.classList.add("d-none");
  el.btnRetry.classList.add("d-none");
  pendingRetryPayload = null;
}

async function callWebhook(payload) {
  const response = await fetch(WEBHOOK_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });

  const rawText = await response.text();
  let data = {};
  try {
    data = rawText ? JSON.parse(rawText) : {};
  } catch {
    throw new Error(`Respuesta no válida del servidor (HTTP ${response.status})`);
  }

  if (!response.ok || data.ok === false) {
    throw new Error(data.error || data.message || `Error HTTP ${response.status}`);
  }
  return data;
}

function extractArray(data, candidateKeys) {
  if (Array.isArray(data)) return data;
  for (const key of candidateKeys) {
    if (Array.isArray(data[key])) return data[key];
  }
  return [];
}

async function loadConversations(selectId = null) {
  setStatus("Cargando...", "info");
  try {
    const data = await callWebhook({ accion: "listar_conversaciones" });
    conversations = extractArray(data, ["conversaciones", "conversations", "items", "data"]);
    renderConversations();

    if (selectId) {
      await selectConversation(selectId);
    } else if (!activeConversationId && conversations.length > 0) {
      await selectConversation(conversations[0].id);
    } else {
      setStatus("Listo", "success");
    }
  } catch (err) {
    setStatus("Error", "danger");
    showError(`No se pudieron cargar las conversaciones: ${err.message}`);
  }
}

function renderConversations() {
  if (!conversations.length) {
    el.convList.innerHTML = `<div class="text-center text-secondary small py-4">No hay conversaciones registradas.</div>`;
    return;
  }

  el.convList.innerHTML = "";
  conversations.forEach((conv) => {
    const isActive = conv.id === activeConversationId;
    const temaNombre = conv.tema || TEMAS[conv.tema_id] || `Tema ${conv.tema_id || "-"}`;
    const div = document.createElement("div");
    div.className = `conv-item p-2 mb-1 ${isActive ? "active" : ""}`;
    div.innerHTML = `
      <div class="d-flex justify-content-between align-items-center mb-1">
        <span class="badge text-bg-dark border border-secondary-subtle">${temaNombre}</span>
        <small class="text-secondary" style="font-size: 0.7rem;">${conv.estado || "activa"}</small>
      </div>
      <div class="fw-medium small text-truncate">${escapeHtml(conv.titulo || "Sin título")}</div>
    `;
    div.addEventListener("click", () => selectConversation(conv.id));
    el.convList.appendChild(div);
  });
}

async function selectConversation(conversationId) {
  activeConversationId = conversationId;
  clearError();
  renderConversations();

  const conv = conversations.find((c) => c.id === conversationId);
  const temaNombre = conv ? (conv.tema || TEMAS[conv.tema_id] || `Tema ${conv.tema_id}`) : "";
  el.chatTitle.textContent = conv ? conv.titulo : "Conversación";
  el.chatMeta.textContent = `${temaNombre ? temaNombre + " · " : ""}ID: ${conversationId}`;

  el.inputPregunta.disabled = false;
  el.btnSend.disabled = false;

  setStatus("Cargando historial...", "info");
  el.messagesContainer.innerHTML = `<div class="m-auto text-secondary small">Cargando mensajes...</div>`;

  try {
    const data = await callWebhook({
      accion: "obtener_mensajes",
      conversation_id: conversationId
    });
    const mensajes = extractArray(data, ["mensajes", "messages", "items", "data"]);
    renderMessages(mensajes);
    setStatus("Conectado", "success");
  } catch (err) {
    setStatus("Error", "danger");
    el.messagesContainer.innerHTML = "";
    showError(`Error al obtener mensajes: ${err.message}`);
  }
}

function renderMessages(mensajes) {
  el.messagesContainer.innerHTML = "";
  if (!mensajes.length) {
    el.messagesContainer.innerHTML = `<div class="m-auto text-secondary small">Aún no hay mensajes en esta conversación. Escribe el primero abajo.</div>`;
    return;
  }

  mensajes.forEach((m) => {
    const role = (m.rol || m.role || "user").toLowerCase();
    const content = m.contenido ?? m.content ?? m.pregunta ?? m.respuesta ?? "";
    const timestamp = m.creado_en || m.created_at || "";
    appendMessageBubble(role === "assistant" ? "assistant" : "user", content, timestamp);
  });
  scrollToBottom();
}

function appendMessageBubble(role, text, timestamp = "") {
  const placeholder = el.messagesContainer.querySelector(".m-auto");
  if (placeholder) placeholder.remove();

  const bubble = document.createElement("div");
  bubble.className = `msg-bubble ${role === "user" ? "msg-user" : "msg-assistant"}`;
  bubble.textContent = text;

  if (timestamp) {
    const timeEl = document.createElement("span");
    timeEl.className = "msg-time";
    timeEl.textContent = timestamp;
    bubble.appendChild(timeEl);
  }

  el.messagesContainer.appendChild(bubble);
  scrollToBottom();
}

function scrollToBottom() {
  el.messagesContainer.scrollTop = el.messagesContainer.scrollHeight;
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

async function handleSendMessage(payloadOverride = null) {
  if (isSending || !activeConversationId) return;

  const isRetry = Boolean(payloadOverride);
  const pregunta = isRetry ? payloadOverride.pregunta : el.inputPregunta.value.trim();
  if (!pregunta) return;

  const payload = payloadOverride || {
    accion: "enviar_mensaje",
    conversation_id: activeConversationId,
    request_id: generateUUID(),
    pregunta,
    integracion: "http"
  };

  clearError();
  isSending = true;
  el.inputPregunta.disabled = true;
  el.btnSend.disabled = true;
  setStatus("Consultando IA...", "warning");

  if (!isRetry) {
    el.inputPregunta.value = "";
    appendMessageBubble("user", pregunta, "Enviando...");
  }

  try {
    const data = await callWebhook(payload);
    const respuesta = data.respuesta || "(Sin contenido de respuesta)";
    appendMessageBubble("assistant", respuesta, "Completado");
    setStatus("Conectado", "success");
  } catch (err) {
    setStatus("Error de envío", "danger");
    showError(`Error al procesar mensaje: ${err.message}`, payload);
  } finally {
    isSending = false;
    el.inputPregunta.disabled = false;
    el.btnSend.disabled = false;
    el.inputPregunta.focus();
  }
}

el.formNewConv.addEventListener("submit", async (e) => {
  e.preventDefault();
  const tema_id = Number(el.selectTema.value);
  const titulo = el.inputTitulo.value.trim();
  if (!titulo) return;

  clearError();
  el.btnCreateConv.disabled = true;
  setStatus("Creando hilo...", "info");

  try {
    const data = await callWebhook({
      accion: "crear_conversacion",
      tema_id,
      titulo
    });
    el.inputTitulo.value = "";
    await loadConversations(data.id);
  } catch (err) {
    setStatus("Error", "danger");
    showError(`No se pudo crear la conversación: ${err.message}`);
  } finally {
    el.btnCreateConv.disabled = false;
  }
});

el.formMessage.addEventListener("submit", (e) => {
  e.preventDefault();
  handleSendMessage();
});

el.inputPregunta.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    handleSendMessage();
  }
});

el.btnRetry.addEventListener("click", () => {
  if (pendingRetryPayload) handleSendMessage(pendingRetryPayload);
});

el.btnRefresh.addEventListener("click", () => {
  loadConversations(activeConversationId);
});

loadConversations();
