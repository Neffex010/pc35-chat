const WEBHOOK_URL = "https://neffecg.app.n8n.cloud/webhook/pc35-chat";
const MAX_PREGUNTA_LENGTH = 4000;
const REQUEST_TIMEOUT_MS = 35000;
const THEME_STORAGE_KEY = "pc35-theme";

const TEMAS = {
  1: "IA",
  2: "Redes",
  3: "Programación",
  4: "Bases de datos",
  5: "IoT"
};

const TEMA_TAGS = {
  1: "IA",
  2: "REDES",
  3: "PROG",
  4: "DB",
  5: "IOT"
};

let conversations = [];
let activeConversationId = null;
let pendingRetryPayload = null;
let isSending = false;
let selectionSeq = 0;

const el = {
  convList: document.getElementById("convList"),
  searchConv: document.getElementById("searchConv"),
  formNewConv: document.getElementById("formNewConv"),
  selectTema: document.getElementById("selectTema"),
  inputTitulo: document.getElementById("inputTitulo"),
  btnCreateConv: document.getElementById("btnCreateConv"),
  btnTheme: document.getElementById("btnTheme"),
  btnRefresh: document.getElementById("btnRefresh"),
  chatTitle: document.getElementById("chatTitle"),
  chatMeta: document.getElementById("chatMeta"),
  btnCopyConvId: document.getElementById("btnCopyConvId"),
  selectIntegracion: document.getElementById("selectIntegracion"),
  statusBadge: document.getElementById("statusBadge"),
  alertBox: document.getElementById("alertBox"),
  alertText: document.getElementById("alertText"),
  btnRetry: document.getElementById("btnRetry"),
  messagesContainer: document.getElementById("messagesContainer"),
  formMessage: document.getElementById("formMessage"),
  inputPregunta: document.getElementById("inputPregunta"),
  charCount: document.getElementById("charCount"),
  btnSend: document.getElementById("btnSend"),
  btnSendText: document.getElementById("btnSendText")
};

const systemDarkQuery = window.matchMedia("(prefers-color-scheme: dark)");

function resetActiveConversationView() {
  activeConversationId = null;
  el.chatTitle.textContent = "Selecciona o crea una conversación";
  el.chatMeta.textContent = "Sin hilo activo";
  if (el.btnCopyConvId) el.btnCopyConvId.classList.add("d-none");
  el.inputPregunta.value = "";
  el.inputPregunta.disabled = true;
  el.btnSend.disabled = true;
  updateComposerUI();
  el.messagesContainer.innerHTML = `
    <div class="messages-empty">
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"
        stroke-linecap="square">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </svg>
      <p>Elige una conversación de la izquierda o crea una nueva para comenzar.</p>
      <span class="mono-hint">SYS // AWAITING_INPUT</span>
    </div>`;
}

async function deleteConversation(conversationId, btnEl = null) {
  if (isSending || !conversationId) return;

  const confirmed = window.confirm(
    "¿Eliminar permanentemente esta conversación y todos sus mensajes de la base de datos? Esta acción no se puede deshacer."
  );
  if (!confirmed) return;

  if (btnEl) {
    btnEl.disabled = true;
    btnEl.textContent = "...";
  }

  clearError();
  setStatus("Eliminando...", "warning");

  try {
    const raw = await callWebhook({
      accion: "eliminar_conversacion",
      conversation_id: conversationId
    });
    const data = Array.isArray(raw) ? (raw[0] || {}) : raw;
    if (data.ok === false) {
      throw new Error(data.error?.message || data.error || "No se pudo eliminar");
    }

    conversations = conversations.filter(
      (c) => String(c.id) !== String(conversationId)
    );

    if (String(activeConversationId) === String(conversationId)) {
      selectionSeq++;
      resetActiveConversationView();
    }

    renderConversations();
    setStatus("Listo", "success");
  } catch (err) {
    setStatus("Error", "danger");
    showError(`No se pudo eliminar la conversación: ${err.message}`);
    if (btnEl) {
      btnEl.disabled = false;
      btnEl.textContent = "ELIMINAR";
    }
  }
}

function getStoredTheme() {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return saved === "light" || saved === "dark" ? saved : "auto";
  } catch (_) {
    return "auto";
  }
}

function updateThemeButton(mode) {
  if (!el.btnTheme) return;
  if (mode === "light") {
    el.btnTheme.textContent = "CLARO";
    el.btnTheme.title = "Tema: Claro fijo (clic para cambiar)";
    el.btnTheme.setAttribute("aria-label", "Tema: Claro fijo");
  } else if (mode === "dark") {
    el.btnTheme.textContent = "OSCURO";
    el.btnTheme.title = "Tema: Oscuro fijo (clic para volver a Auto)";
    el.btnTheme.setAttribute("aria-label", "Tema: Oscuro fijo");
  } else {
    const sysLabel = systemDarkQuery.matches ? "Oscuro" : "Claro";
    el.btnTheme.textContent = "AUTO";
    el.btnTheme.title = `Tema: Automático (${sysLabel} según sistema)`;
    el.btnTheme.setAttribute("aria-label", `Tema: Automático (${sysLabel})`);
  }
}

function applyTheme(mode) {
  if (mode === "light" || mode === "dark") {
    document.documentElement.dataset.theme = mode;
    try { localStorage.setItem(THEME_STORAGE_KEY, mode); } catch (_) {}
  } else {
    delete document.documentElement.dataset.theme;
    try { localStorage.removeItem(THEME_STORAGE_KEY); } catch (_) {}
    mode = "auto";
  }
  updateThemeButton(mode);
}

function cycleTheme() {
  const current = getStoredTheme();
  const sysIsDark = systemDarkQuery.matches;
  let next = "auto";

  if (current === "auto") {
    next = sysIsDark ? "light" : "dark";
  } else if (current === (sysIsDark ? "light" : "dark")) {
    next = sysIsDark ? "dark" : "light";
  } else {
    next = "auto";
  }

  applyTheme(next);
}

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

function formatLocalTime(rawTime) {
  if (!rawTime) return "";
  const str = String(rawTime).trim();
  if (!/^\d{4}-\d{2}-\d{2}/.test(str)) return str;
  const normalized = str.includes("T") ? str : str.replace(" ", "T");
  const withZone = /([zZ]|[+-]\d{2}:?\d{2})$/.test(normalized)
    ? normalized
    : `${normalized.slice(0, 23)}Z`;
  const date = new Date(withZone);
  if (Number.isNaN(date.getTime())) return str;
  return date.toLocaleString("es-MX", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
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

function updateComposerUI() {
  const len = el.inputPregunta.value.length;
  if (el.charCount) {
    el.charCount.textContent = `${len} / ${MAX_PREGUNTA_LENGTH}`;
    el.charCount.classList.toggle("is-near-limit", len >= MAX_PREGUNTA_LENGTH - 300);
  }
  el.inputPregunta.style.height = "auto";
  if (el.inputPregunta.value) {
    el.inputPregunta.style.height = `${Math.min(el.inputPregunta.scrollHeight, 140)}px`;
  }
}

async function callWebhook(payload, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(WEBHOOK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    const rawText = await response.text();
    let data = {};
    try {
      data = rawText ? JSON.parse(rawText) : {};
    } catch {
      throw new Error(`Respuesta no válida del servidor (HTTP ${response.status})`);
    }
    if (!response.ok || data.ok === false) {
      const errMsg =
        typeof data.error === "object" && data.error !== null
          ? data.error.message || data.error.code
          : data.error || data.message;
      throw new Error(errMsg || `Error HTTP ${response.status}`);
    }
    return data;
  } catch (err) {
    if (err.name === "AbortError") {
      throw new Error("Tiempo de espera agotado al consultar el servidor.");
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function checkRequestStatus(conversationId, requestId) {
  try {
    const statusData = await callWebhook(
      {
        accion: "consultar_estado",
        conversation_id: conversationId,
        request_id: requestId
      },
      10000
    );
    const estado = String(statusData.estado || "").toLowerCase();
    if (estado === "completado" && statusData.respuesta) {
      return statusData;
    }
  } catch {
  }
  return null;
}

function extractArray(data, candidateKeys) {
  if (Array.isArray(data)) return data;
  for (const key of candidateKeys) {
    if (Array.isArray(data[key])) return data[key];
  }
  return [];
}

function extractCreatedConversationId(data) {
  const obj = Array.isArray(data) ? (data[0] || {}) : (data || {});
  return (
    obj.id ||
    obj.conversation_id ||
    obj.conversacion_id ||
    obj.conversation?.id ||
    obj.conversacion?.id ||
    obj.data?.id ||
    obj.data?.conversation_id ||
    null
  );
}

async function loadConversations(selectId = null, options = {}) {
  if (isSending) return;
  const seq = ++selectionSeq;
  if (el.btnRefresh) el.btnRefresh.disabled = true;
  setStatus("Cargando...", "info");
  try {
    const data = await callWebhook({ accion: "listar_conversaciones" });
    if (seq !== selectionSeq) return;
    conversations = extractArray(data, ["conversaciones", "conversations", "items", "data"]);

    let targetId = selectId;
    if (!targetId && options.titulo) {
      const matched = conversations.find(
        (c) =>
          String(c.titulo || "").trim() === options.titulo &&
          Number(c.tema_id) === Number(options.tema_id)
      );
      targetId = matched ? matched.id : (conversations[0]?.id || null);
    }

    if (targetId && !conversations.some((c) => String(c.id) === String(targetId)) && options.titulo) {
      conversations.unshift({
        id: targetId,
        tema_id: options.tema_id,
        tema: TEMAS[options.tema_id] || `Tema ${options.tema_id}`,
        titulo: options.titulo,
        estado: "activa"
      });
    }

    renderConversations();

    const firstVisible = conversations[0];

    if (targetId) {
      await selectConversation(targetId, Boolean(options.autoFocus));
    } else if (!activeConversationId && firstVisible) {
      await selectConversation(firstVisible.id, false);
    } else {
      setStatus("Listo", "success");
    }
  } catch (err) {
    if (seq !== selectionSeq) return;
    setStatus("Error", "danger");
    showError(`No se pudieron cargar las conversaciones: ${err.message}`);
  } finally {
    if (el.btnRefresh) el.btnRefresh.disabled = false;
  }
}

function getTemaTag(conv) {
  const byId = TEMA_TAGS[Number(conv.tema_id)];
  if (byId) return byId;
  const name = String(conv.tema || "").toLowerCase();
  if (name.includes("red")) return "REDES";
  if (name.includes("program")) return "PROG";
  if (name.includes("base") || name.includes("dato")) return "DB";
  if (name.includes("iot")) return "IOT";
  if (name.includes("inteligencia")) return "IA";
  return "GEN";
}

function renderConversations() {
  const query = el.searchConv ? el.searchConv.value.trim().toLowerCase() : "";

  const visible = conversations.filter((conv) => {
    if (!query) return true;
    const titulo = String(conv.titulo || "").toLowerCase();
    const tema = String(conv.tema || TEMAS[conv.tema_id] || "").toLowerCase();
    const id = String(conv.id || "").toLowerCase();
    return titulo.includes(query) || tema.includes(query) || id.includes(query);
  });

  if (!visible.length) {
    el.convList.innerHTML = query
      ? `<div class="list-empty">SIN_COINCIDENCIAS<br>Prueba otro término de búsqueda.</div>`
      : `<div class="list-empty">SIN_CONVERSACIONES<br>El archivo está vacío.</div>`;
    return;
  }

  el.convList.innerHTML = "";
  visible.forEach((conv) => {
    const isActive = String(conv.id) === String(activeConversationId);
    const temaNombre = conv.tema || TEMAS[conv.tema_id] || `Tema ${conv.tema_id || "-"}`;
    const div = document.createElement("div");
    div.className = `conv-item${isActive ? " active" : ""}`;
    div.setAttribute("role", "button");
    div.setAttribute("tabindex", "0");
    div.setAttribute("aria-pressed", String(isActive));
    div.innerHTML = `
      <div class="conv-top">
        <span class="conv-tag">${escapeHtml(getTemaTag(conv))}</span>
        <div class="conv-top-right">
          <span class="conv-state">${escapeHtml(conv.estado || "activa")}</span>
          <button type="button" class="btn-delete-conv" title="Eliminar conversación permanentemente" aria-label="Eliminar conversación">ELIMINAR</button>
        </div>
      </div>
      <div class="conv-title">${escapeHtml(conv.titulo || "Sin título")}</div>
    `;
    div.querySelector(".conv-tag").title = temaNombre;

    const deleteBtn = div.querySelector(".btn-delete-conv");
    deleteBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      deleteConversation(conv.id, deleteBtn);
    });
    deleteBtn.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.stopPropagation();
      }
    });

    div.addEventListener("click", () => selectConversation(conv.id, true));
    div.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        selectConversation(conv.id, true);
      }
    });
    el.convList.appendChild(div);
  });
}

async function selectConversation(conversationId, autoFocus = false) {
  if (isSending) return;
  const seq = ++selectionSeq;
  activeConversationId = conversationId;
  clearError();
  renderConversations();

  const conv = conversations.find((c) => String(c.id) === String(conversationId));
  const temaNombre = conv ? (conv.tema || TEMAS[conv.tema_id] || `Tema ${conv.tema_id}`) : "";
  el.chatTitle.textContent = conv ? conv.titulo : "Conversación";
  el.chatMeta.textContent = `${temaNombre ? temaNombre + " · " : ""}ID: ${conversationId}`;
  if (el.btnCopyConvId) el.btnCopyConvId.classList.remove("d-none");

  el.inputPregunta.disabled = true;
  el.btnSend.disabled = true;
  setStatus("Cargando historial...", "info");
  el.messagesContainer.innerHTML = `<div class="messages-empty"><span class="mono-hint">SYS // LOADING_HISTORY</span></div>`;
  try {
    const data = await callWebhook({
      accion: "obtener_mensajes",
      conversation_id: conversationId
    });
    if (seq !== selectionSeq) return;
    const mensajes = extractArray(data, ["mensajes", "messages", "items", "data"]);
    renderMessages(mensajes);
    el.inputPregunta.disabled = false;
    el.btnSend.disabled = false;
    setStatus("Conectado", "success");
    if (autoFocus) {
      if (window.innerWidth <= 768) {
        document.querySelector(".chat-header")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      el.inputPregunta.focus();
    }
  } catch (err) {
    if (seq !== selectionSeq) return;
    setStatus("Error", "danger");
    el.messagesContainer.innerHTML = "";
    showError(`Error al obtener mensajes: ${err.message}`);
  }
}

function renderMessages(mensajes) {
  el.messagesContainer.innerHTML = "";
  if (!mensajes.length) {
    el.messagesContainer.innerHTML = `
      <div class="messages-empty">
        <p>Aún no hay mensajes en esta conversación.<br>Escribe el primero abajo.</p>
        <span class="mono-hint">SYS // EMPTY_THREAD</span>
      </div>`;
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
  const placeholder = el.messagesContainer.querySelector(".messages-empty, .m-auto");
  if (placeholder) placeholder.remove();
  const isUser = role === "user";
  const rawStr = String(text ?? "");

  const bubble = document.createElement("article");
  bubble.className = `msg-bubble ${isUser ? "msg-user" : "msg-assistant"}`;
  if (!isUser) bubble.dataset.rawText = rawStr;

  const head = document.createElement("div");
  head.className = "msg-head";
  const roleEl = document.createElement("span");
  roleEl.className = "msg-role";
  roleEl.textContent = isUser ? "[USER]" : "[ASSISTANT_AI]";
  head.appendChild(roleEl);

  const rightGroup = document.createElement("div");
  rightGroup.className = "msg-head-right";

  if (timestamp) {
    const timeEl = document.createElement("span");
    timeEl.className = "msg-time";
    timeEl.textContent = formatLocalTime(timestamp);
    rightGroup.appendChild(timeEl);
  }

  if (!isUser) {
    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "btn-copy-msg";
    copyBtn.textContent = "COPIAR";
    copyBtn.title = "Copiar respuesta completa";
    rightGroup.appendChild(copyBtn);
  }

  head.appendChild(rightGroup);

  const body = document.createElement("div");
  body.className = "msg-body";
  if (isUser) {
    body.textContent = rawStr;
  } else {
    body.innerHTML = formatAssistantHtml(rawStr);
  }

  bubble.appendChild(head);
  bubble.appendChild(body);
  el.messagesContainer.appendChild(bubble);
  scrollToBottom();
  return bubble;
}

function appendTypingBubble() {
  const bubble = document.createElement("article");
  bubble.className = "msg-bubble msg-assistant";
  bubble.innerHTML = `
    <div class="msg-head">
      <span class="msg-role">[ASSISTANT_AI]</span>
      <span class="msg-time">GENERANDO...</span>
    </div>
    <div class="msg-typing" aria-live="polite">
      <span></span><span></span><span></span> PROCESANDO RESPUESTA EN N8N + OPENAI
    </div>
  `;
  el.messagesContainer.appendChild(bubble);
  scrollToBottom();
  return bubble;
}

function formatAssistantHtml(raw) {
  const escaped = escapeHtml(String(raw ?? ""));
  return escaped
    .split("```")
    .map((segment, index) => {
      if (index % 2 === 1) return renderCodeBlock(segment);
      return formatInlineMarkup(segment);
    })
    .join("");
}

function formatInlineMarkup(segment) {
  return segment
    .split(/`([^`\n]+)`/)
    .map((part, index) => {
      if (index % 2 === 1) return `<code class="msg-inline-code">${part}</code>`;
      return part.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
    })
    .join("");
}

function renderCodeBlock(segment) {
  const clean = segment.replace(/^\n+/, "").replace(/\n+$/, "");
  const firstBreak = clean.indexOf("\n");
  let lang = "code";
  let code = clean;
  if (firstBreak !== -1) {
    const candidate = clean.slice(0, firstBreak).trim();
    if (/^[a-z0-9+#._-]{1,20}$/i.test(candidate)) {
      lang = candidate;
      code = clean.slice(firstBreak + 1);
    }
  } else if (/^[a-z0-9+#._-]{1,20}$/i.test(clean.trim())) {
    lang = clean.trim();
    code = "";
  }
  return `<pre class="msg-code"><span class="msg-code-lang">${lang}</span><button type="button" class="btn-copy-code">COPIAR</button><code>${code}</code></pre>`;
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
  if (pregunta.length > MAX_PREGUNTA_LENGTH) {
    showError(`La pregunta excede el límite máximo de ${MAX_PREGUNTA_LENGTH} caracteres.`);
    return;
  }

  const payload = payloadOverride || {
    accion: "enviar_mensaje",
    conversation_id: activeConversationId,
    request_id: generateUUID(),
    pregunta,
    integracion: el.selectIntegracion ? el.selectIntegracion.value : "http"
  };

  clearError();
  isSending = true;
  el.inputPregunta.disabled = true;
  el.btnSend.disabled = true;
  if (el.btnSendText) el.btnSendText.textContent = "ENVIANDO...";
  setStatus("Consultando IA...", "warning");

  let userBubble = null;
  if (!isRetry) {
    el.inputPregunta.value = "";
    updateComposerUI();
    userBubble = appendMessageBubble("user", pregunta, "Enviando...");
  }
  const typingBubble = appendTypingBubble();

  try {
    let data = null;
    if (isRetry) {
      data = await checkRequestStatus(payload.conversation_id, payload.request_id);
    }
    if (!data) {
      data = await callWebhook(payload);
    }
    typingBubble.remove();
    const respuesta = data.respuesta || "(Sin contenido de respuesta)";
    const timeStampFinal = data.creada_en || new Date().toISOString();
    if (userBubble) {
      const userTimeEl = userBubble.querySelector(".msg-time");
      if (userTimeEl) userTimeEl.textContent = formatLocalTime(timeStampFinal);
    }
    appendMessageBubble("assistant", respuesta, timeStampFinal);
    setStatus("Conectado", "success");
  } catch (err) {
    const recovered = await checkRequestStatus(payload.conversation_id, payload.request_id);
    typingBubble.remove();
    if (recovered) {
      const timeStampFinal = recovered.creada_en || new Date().toISOString();
      if (userBubble) {
        const userTimeEl = userBubble.querySelector(".msg-time");
        if (userTimeEl) userTimeEl.textContent = formatLocalTime(timeStampFinal);
      }
      appendMessageBubble("assistant", recovered.respuesta, timeStampFinal);
      setStatus("Conectado", "success");
      return;
    }
    setStatus("Error de envío", "danger");
    showError(`Error al procesar mensaje: ${err.message}`, payload);
  } finally {
    isSending = false;
    el.inputPregunta.disabled = false;
    el.btnSend.disabled = false;
    if (el.btnSendText) el.btnSendText.textContent = "ENVIAR";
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
    if (el.searchConv) el.searchConv.value = "";
    const createdId = extractCreatedConversationId(data);
    await loadConversations(createdId, { titulo, tema_id, autoFocus: true });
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

el.inputPregunta.addEventListener("input", updateComposerUI);

el.inputPregunta.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    handleSendMessage();
  }
});

if (el.searchConv) {
  el.searchConv.addEventListener("input", renderConversations);
}

if (el.btnCopyConvId) {
  el.btnCopyConvId.addEventListener("click", async () => {
    if (!activeConversationId) return;
    try {
      await navigator.clipboard.writeText(activeConversationId);
      const original = el.btnCopyConvId.textContent;
      el.btnCopyConvId.textContent = "✓ COPIADO";
      setTimeout(() => { el.btnCopyConvId.textContent = original; }, 1400);
    } catch (_) {}
  });
}

el.messagesContainer.addEventListener("click", async (e) => {
  const codeBtn = e.target.closest(".btn-copy-code");
  if (codeBtn) {
    const codeEl = codeBtn.parentElement.querySelector("code");
    if (!codeEl) return;
    try {
      await navigator.clipboard.writeText(codeEl.textContent);
      codeBtn.textContent = "✓ COPIADO";
      setTimeout(() => { codeBtn.textContent = "COPIAR"; }, 1400);
    } catch (_) {}
    return;
  }

  const msgBtn = e.target.closest(".btn-copy-msg");
  if (msgBtn) {
    const bubble = msgBtn.closest(".msg-bubble");
    if (!bubble || !bubble.dataset.rawText) return;
    try {
      await navigator.clipboard.writeText(bubble.dataset.rawText);
      msgBtn.textContent = "✓ COPIADO";
      setTimeout(() => { msgBtn.textContent = "COPIAR"; }, 1400);
    } catch (_) {}
  }
});

el.btnRetry.addEventListener("click", () => {
  if (pendingRetryPayload) handleSendMessage(pendingRetryPayload);
});

el.btnRefresh.addEventListener("click", () => {
  loadConversations(activeConversationId);
});

document.querySelector('a[href="#formNewConv"]')?.addEventListener("click", () => {
  setTimeout(() => el.inputTitulo?.focus(), 50);
});

document.querySelector('a[href="#convList"]')?.addEventListener("click", () => {
  setTimeout(() => el.searchConv?.focus(), 50);
});

if (el.btnTheme) {
  el.btnTheme.addEventListener("click", cycleTheme);
}

systemDarkQuery.addEventListener("change", () => {
  if (getStoredTheme() === "auto") {
    updateThemeButton("auto");
  }
});

applyTheme(getStoredTheme());
updateComposerUI();
loadConversations();
/* PC35-CHAT JS POLISH */
(function () {
  let activeConfirmBtn = null;
  let confirmTimer = null;

  function resetDeleteConfirm() {
    clearTimeout(confirmTimer);
    if (activeConfirmBtn && activeConfirmBtn.isConnected) {
      delete activeConfirmBtn.dataset.confirming;
      activeConfirmBtn.classList.remove("is-confirming");
      activeConfirmBtn.textContent = "ELIMINAR";
    }
    activeConfirmBtn = null;
  }

  document.addEventListener("click", (e) => {
    const btn = e.target.closest(".btn-delete-conv");
    if (!btn) {
      if (activeConfirmBtn) resetDeleteConfirm();
      return;
    }

    if (btn.dataset.confirming === "1") {
      clearTimeout(confirmTimer);
      delete btn.dataset.confirming;
      btn.classList.remove("is-confirming");
      activeConfirmBtn = null;

      // Truco seguro: permite que el evento original continúe, pero fuerza el confirm a true
      const origConfirm = window.confirm;
      window.confirm = () => true;
      setTimeout(() => { window.confirm = origConfirm; }, 0);
      return;
    }

    e.preventDefault();
    e.stopImmediatePropagation();

    if (activeConfirmBtn && activeConfirmBtn !== btn) resetDeleteConfirm();
    activeConfirmBtn = btn;
    btn.dataset.confirming = "1";
    btn.classList.add("is-confirming");
    btn.textContent = "¿SEGURO?";
    confirmTimer = setTimeout(resetDeleteConfirm, 3200);
  }, true);

  const promptEl = document.getElementById("inputPregunta");
  if (promptEl) {
    const resizePrompt = () => {
      promptEl.style.height = "auto";
      promptEl.style.height = promptEl.value ? `${Math.min(promptEl.scrollHeight, 140)}px` : "";
    };
    promptEl.addEventListener("input", resizePrompt);
    promptEl.form?.addEventListener("submit", () => setTimeout(resizePrompt, 0));
  }

  const copyIdBtn = document.getElementById("btnCopyConvId");
  if (copyIdBtn && copyIdBtn.parentElement) {
    // 4. Protección contra duplicación si el script se inyectara en caliente (HMR)
    if (!document.getElementById("btnExportMd")) {
      const expBtn = document.createElement("button");
      expBtn.id = "btnExportMd";
      expBtn.type = "button";
      expBtn.className = "btn-brutal btn-copy-id d-none";
      expBtn.title = "Descargar conversación en Markdown";
      expBtn.textContent = "EXPORTAR .MD";
      copyIdBtn.parentElement.insertBefore(expBtn, copyIdBtn.nextSibling);

      const syncVisibility = () => expBtn.classList.toggle("d-none", copyIdBtn.classList.contains("d-none"));
      new MutationObserver(syncVisibility).observe(copyIdBtn, { attributes: true, attributeFilter: ["class"] });
      syncVisibility();

      expBtn.addEventListener("click", () => {
        const title = (document.getElementById("chatTitle")?.textContent || "conversacion").trim();
        const meta = (document.getElementById("chatMeta")?.textContent || "").trim();
        const bubbles = [...document.querySelectorAll("#messagesContainer .msg-bubble")];
        if (!bubbles.length) return;

        const md = [`# ${title}`, meta ? `> ${meta}` : "", ""].concat(
          bubbles.map((b) => {
            const role = b.querySelector(".msg-role")?.textContent?.trim() || "MSG";
            const time = b.querySelector(".msg-time")?.textContent?.trim() || "";
            const body = b.querySelector(".msg-body")?.innerText?.trim() || "";
            return `### ${role}${time ? ` (${time})` : ""}\n\n${body}\n`;
          })
        ).join("\n");

        const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "hilo-pc35";
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([md], { type: "text/markdown;charset=utf-8" }));
        a.download = `${slug}.md`;
        a.click();
        URL.revokeObjectURL(a.href);
      });
    }
    
    copyIdBtn.addEventListener("click", () => {
      copyIdBtn.textContent = "✓ COPIADO";
      setTimeout(() => {
        if (copyIdBtn.textContent === "✓ COPIADO") copyIdBtn.textContent = "COPIAR ID";
      }, 1400);
    });
  }

  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      const search = document.getElementById("searchConv");
      if (search) { e.preventDefault(); search.focus(); search.select(); }
    } else if (e.key === "Escape") {
      if (activeConfirmBtn) { resetDeleteConfirm(); return; }
      const search = document.getElementById("searchConv");
      if (document.activeElement === search && search.value) {
        search.value = "";
        search.dispatchEvent(new Event("input", { bubbles: true }));
      }
    }
  });
})();
/* END PC35-CHAT JS POLISH */
/* PC35-CHAT SOUND ENGINE */
(function () {
  const SOUND_KEY = "pc35-chat-sound";
  let ctx = null;
  let awaitingReply = false;

  const isEnabled = () => {
    try { return localStorage.getItem(SOUND_KEY) !== "off"; } catch (_) { return true; }
  };

  const unlock = () => {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctx) ctx = new AudioCtx();
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
  };

  function tone(notes) {
    if (!isEnabled()) return;
    const ac = unlock();
    if (!ac || ac.state !== "running") return;

    const t0 = ac.currentTime;
    for (const n of notes) {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = n.type || "triangle";
      osc.frequency.setValueAtTime(n.f1, t0 + (n.at || 0));
      if (n.f2) osc.frequency.exponentialRampToValueAtTime(n.f2, t0 + (n.at || 0) + n.dur);

      const vol = n.vol || 0.06;
      gain.gain.setValueAtTime(0.0001, t0 + (n.at || 0));
      gain.gain.exponentialRampToValueAtTime(vol, t0 + (n.at || 0) + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + (n.at || 0) + n.dur);

      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(t0 + (n.at || 0));
      osc.stop(t0 + (n.at || 0) + n.dur + 0.015);
    }
  }

  const fx = {
    tick: () => tone([{ f1: 1150, dur: 0.025, type: "sine", vol: 0.035 }]),
    send: () => tone([{ f1: 440, f2: 660, dur: 0.075, type: "triangle", vol: 0.055 }]),
    receive: () => tone([
      { f1: 587.33, dur: 0.09, at: 0, type: "triangle", vol: 0.065 },
      { f1: 880.0, dur: 0.14, at: 0.08, type: "triangle", vol: 0.065 }
    ]),
    create: () => tone([
      { f1: 523.25, dur: 0.07, at: 0, type: "triangle", vol: 0.06 },
      { f1: 659.25, dur: 0.07, at: 0.06, type: "triangle", vol: 0.06 },
      { f1: 783.99, dur: 0.11, at: 0.12, type: "triangle", vol: 0.06 }
    ]),
    warn: () => tone([{ f1: 330, dur: 0.045, type: "square", vol: 0.03 }]),
    del: () => tone([{ f1: 360, f2: 200, dur: 0.14, type: "sawtooth", vol: 0.045 }]),
    error: () => tone([
      { f1: 185, dur: 0.08, at: 0, type: "sawtooth", vol: 0.045 },
      { f1: 155, dur: 0.11, at: 0.09, type: "sawtooth", vol: 0.045 }
    ])
  };

  // Botón compacto en .brand-btns junto a AUTO y Recargar
  const brandBtns = document.querySelector(".brand-btns");
  if (brandBtns && !document.getElementById("btnSound")) {
    const btn = document.createElement("button");
    btn.id = "btnSound";
    btn.type = "button";
    btn.className = "btn-brutal btn-icon";
    const sync = () => {
      const on = isEnabled();
      btn.textContent = on ? "🔊" : "🔇";
      btn.title = on ? "Sonido: Activado (clic para silenciar)" : "Sonido: Silenciado (clic para activar)";
      btn.setAttribute("aria-label", btn.title);
    };
    btn.addEventListener("click", () => {
      const next = !isEnabled();
      try { localStorage.setItem(SOUND_KEY, next ? "on" : "off"); } catch (_) {}
      sync();
      if (next) { unlock(); fx.tick(); }
    });
    sync();
    brandBtns.insertBefore(btn, brandBtns.firstChild);
  }

  // Desbloqueo inicial de AudioContext
  const bootAudio = () => {
    if (isEnabled()) unlock();
    document.removeEventListener("pointerdown", bootAudio);
    document.removeEventListener("keydown", bootAudio);
  };
  document.addEventListener("pointerdown", bootAudio, { passive: true });
  document.addEventListener("keydown", bootAudio, { passive: true });

  // Eventos de formularios y navegación de hilos
  document.getElementById("formMessage")?.addEventListener("submit", () => {
    awaitingReply = true;
    fx.send();
  });

  document.getElementById("formNewConv")?.addEventListener("submit", () => {
    awaitingReply = false;
    fx.create();
  });

  document.getElementById("convList")?.addEventListener("click", (e) => {
    if (e.target.closest(".btn-delete-conv")) return;
    if (e.target.closest(".conv-item")) {
      awaitingReply = false;
      fx.tick();
    }
  });

  document.getElementById("btnRefresh")?.addEventListener("click", () => {
    awaitingReply = false;
    fx.tick();
  });

  // Clics en copiar, tema y confirmación de borrado
  document.addEventListener("click", (e) => {
    const delBtn = e.target.closest(".btn-delete-conv");
    if (delBtn) {
      if (delBtn.classList.contains("is-confirming")) fx.warn();
      else fx.del();
      return;
    }
    if (e.target.closest("#btnTheme, #btnCopyConvId, #btnExportMd, .btn-copy-msg, .btn-copy-code")) {
      fx.tick();
    }
  });

  // Detectar llegada de respuesta del asistente (sin sonar al cargar historial)
  const streamEl = document.getElementById("messagesContainer");
  if (streamEl) {
    new MutationObserver(() => {
      if (!awaitingReply) return;
      const assistants = streamEl.querySelectorAll(".msg-assistant");
      const last = assistants[assistants.length - 1];
      if (last && !last.querySelector(".msg-typing") && last.querySelector(".msg-body")?.textContent.trim()) {
        awaitingReply = false;
        fx.receive();
      }
    }).observe(streamEl, { childList: true, subtree: true, characterData: true });
  }

  // Detectar aparición de alerta roja
  const alertEl = document.getElementById("alertBox");
  if (alertEl) {
    new MutationObserver(() => {
      if (!alertEl.classList.contains("d-none")) {
        awaitingReply = false;
        fx.error();
      }
    }).observe(alertEl, { attributes: true, attributeFilter: ["class"] });
  }
})();
/* END PC35-CHAT SOUND ENGINE */