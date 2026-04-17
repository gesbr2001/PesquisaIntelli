const buscaInput = document.getElementById("busca");
const resultadoDiv = document.getElementById("resultado");
const loading = document.getElementById("loading");
const resumo = document.getElementById("resumo");
const formBusca = document.getElementById("form-busca");
const btnBuscar = document.getElementById("btn-buscar");
const btnLimpar = document.getElementById("btn-limpar");
const chips = document.querySelectorAll(".chip");

formBusca.addEventListener("submit", (event) => {
  event.preventDefault();
  buscar();
});

chips.forEach((chip) => {
  chip.addEventListener("click", () => {
    buscaInput.value = chip.dataset.termo || "";
    buscar();
  });
});

if (btnLimpar) {
  btnLimpar.addEventListener("click", limparBusca);
}

function limparResultados() {
  resultadoDiv.innerHTML = "";
}

function limparBusca() {
  buscaInput.value = "";
  limparResultados();
  resumo.textContent = "";
  loading.style.display = "none";
  btnBuscar.disabled = false;
  buscaInput.focus();
}

function renderCard(item, tipo, index) {
  const partes = Array.isArray(item) ? item : [String(item || "")];
  const nome = partes[0] || "Item sem nome";
  const meta = partes.slice(1).filter(Boolean).join(" | ");
  const tagClass = tipo === "melhor" ? "tag-melhor" : "tag-opcao";
  const tagTexto = tipo === "melhor" ? "Melhor Match" : "Opção";

  const card = document.createElement("article");
  card.className = "card";
  card.style.animationDelay = `${Math.min(index * 40, 360)}ms`;
  card.innerHTML = `
    <div class="card-titulo">
      <div class="card-nome">${escaparHtml(nome)}</div>
      <span class="tag ${tagClass}">${tagTexto}</span>
    </div>
    ${meta ? `<div class="card-meta">${escaparHtml(meta)}</div>` : ""}
  `;

  return card;
}

function renderMensagem(texto) {
  const card = document.createElement("div");
  card.className = "card vazio";
  card.textContent = texto;
  resultadoDiv.appendChild(card);
}

function escaparHtml(texto) {
  return texto
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\"", "&quot;")
    .replaceAll("'", "&#39;");
}

async function buscar() {
  const termo = buscaInput.value.trim();

  if (!termo) {
    limparResultados();
    resumo.textContent = "";
    renderMensagem("Digite um termo para iniciar a busca.");
    buscaInput.focus();
    return;
  }

  limparResultados();
  loading.style.display = "block";
  resumo.textContent = "";
  btnBuscar.disabled = true;

  try {
    const resposta = await fetch(`/buscar?q=${encodeURIComponent(termo)}`);
    const dados = await resposta.json();

    if (!resposta.ok) {
      renderMensagem(dados?.erro || "Não foi possível concluir a busca.");
      return;
    }

    if (dados.melhor_resultado) {
      resultadoDiv.appendChild(renderCard(dados.melhor_resultado, "melhor", 0));
      const outras = Array.isArray(dados.outras_opcoes) ? dados.outras_opcoes : [];
      outras.forEach((item, idx) => {
        resultadoDiv.appendChild(renderCard(item, "opcao", idx + 1));
      });
      resumo.textContent = `${outras.length} opção(ões) retornadas para "${termo}".`;
      return;
    }

    if (Array.isArray(dados.opcoes) && dados.opcoes.length > 0) {
      dados.opcoes.forEach((item, idx) => {
        resultadoDiv.appendChild(renderCard(item, "opcao", idx));
      });
      resumo.textContent = `${dados.opcoes.length} opção(ões) encontradas para "${termo}".`;
      return;
    }

    renderMensagem(dados?.mensagem || "Nenhum item encontrado.");
    resumo.textContent = `Sem resultados para "${termo}".`;
  } catch (error) {
    console.error(error);
    renderMensagem("Erro de conexão com o servidor.");
  } finally {
    loading.style.display = "none";
    btnBuscar.disabled = false;
  }
}
