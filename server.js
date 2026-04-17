const express = require("express");
const cors = require("cors");
const path = require("path");
const sqlite3 = require("sqlite3").verbose();
require("dotenv").config();

const app = express();
app.use(cors());
app.use(express.json({ limit: "25mb" }));
app.use(express.text({ type: ["text/*", "application/csv"], limit: "25mb" }));
app.use(express.static("public"));

const DB_PATH = path.join(__dirname, "estoque.db");
const db = new sqlite3.Database(DB_PATH);

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function onRun(error) {
      if (error) {
        reject(error);
        return;
      }
      resolve(this);
    });
  });
}

function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (error, rows) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(rows);
    });
  });
}

function exec(sql) {
  return new Promise((resolve, reject) => {
    db.exec(sql, (error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
}

async function inicializarBanco() {
  await run(`
    CREATE TABLE IF NOT EXISTS estoque (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      coluna1 TEXT NOT NULL,
      coluna2 TEXT,
      coluna3 TEXT
    )
  `);
}

function normalizarItem(row) {
  return [row.coluna1 ?? "", row.coluna2 ?? "", row.coluna3 ?? ""].map((v) => String(v));
}

async function listarItensDoBanco() {
  const rows = await all(`
    SELECT coluna1, coluna2, coluna3
    FROM estoque
  `);

  return rows.map(normalizarItem);
}

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "PaginaInicial.html"));
});

/* ================= ROTA LISTAR ITENS ================= */
app.get("/itens", async (req, res) => {
  try {
    const itens = await listarItensDoBanco();
    res.json(itens);
  } catch (error) {
    console.error(error);
    res.status(500).json({ erro: "Erro ao acessar o banco SQLite" });
  }
});

/* ================= ROTA BUSCA ================= */
app.get("/buscar", async (req, res) => {
  const pergunta = req.query.q;

  if (!pergunta) {
    return res.status(400).json({ erro: "Informe algo para buscar usando ?q=" });
  }

  try {
    const itens = await listarItensDoBanco();

    if (!itens || itens.length === 0) {
      return res.json({ mensagem: "Banco vazio" });
    }

    const termo = pergunta.toLowerCase();
    const palavras = termo.split(" ");
    const tamanhoBuscado = extrairTamanho(termo);
    const medidaBuscada = extrairMedida(termo);
    const tipoBuscado = extrairTipo(termo);
    const quantidadeBuscada = extrairQuantidade(termo);

    // Filtro por palavras parecidas.
    const filtrados = itens
      .map((item) => {
        const textoItem = item.join(" ").toLowerCase();
        let pontos = 0;

        // Codigo.
        palavras.forEach((p) => {
          if (pareceCodigo(p) && textoItem.includes(p)) {
            pontos += 100;
          }
        });

        // Palavras normais.
        palavras.forEach((p) => {
          if (textoItem.includes(p)) {
            pontos += 2;
          } else if (palavraParecida(p, textoItem)) {
            pontos += 1;
          }
        });

        // Tamanho.
        if (tamanhoBuscado && textoItem.includes(tamanhoBuscado)) pontos += 3;

        // Medida.
        if (medidaBuscada && textoItem.includes(medidaBuscada)) pontos += 4;

        // Tipo.
        if (tipoBuscado && textoItem.includes(tipoBuscado)) pontos += 2;

        // Quantidade.
        if (quantidadeBuscada && textoItem.includes(quantidadeBuscada)) pontos += 2;

        return { item, pontos };
      })
      .filter((obj) => obj.pontos > 0)
      .sort((a, b) => b.pontos - a.pontos)
      .map((obj) => obj.item)
      .slice(0, 15);

    // Sem IA: melhor item e o primeiro do ranking por pontuacao.
    const melhorItem = filtrados.length > 0 ? filtrados[0] : null;

    if (melhorItem) {
      return res.json({
        melhor_resultado: melhorItem,
        outras_opcoes: filtrados,
      });
    }

    return res.json({
      mensagem: "Nenhum item encontrado",
      opcoes: filtrados,
    });
  } catch (erro) {
    console.error("Erro geral:", erro);
    res.status(500).json({ erro: "Erro ao buscar itens" });
  }
});

/* ================= ROTA DE CADASTRO ================= */
app.post("/itens", async (req, res) => {
  const { coluna1, coluna2, coluna3 } = req.body || {};

  if (!coluna1 || !String(coluna1).trim()) {
    return res.status(400).json({ erro: "coluna1 e obrigatoria" });
  }

  try {
    await run(
      "INSERT INTO estoque (coluna1, coluna2, coluna3) VALUES (?, ?, ?)",
      [String(coluna1).trim(), coluna2 ?? "", coluna3 ?? ""]
    );

    return res.status(201).json({ mensagem: "Item salvo no SQLite" });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ erro: "Erro ao salvar no banco SQLite" });
  }
});

/* ================= IMPORTACAO EM LOTE ================= */
app.post("/importar-lista", async (req, res) => {
  const limparAntes = Boolean(req.query.limpar_antes === "1" || req.body?.limparAntes === true);
  const corpo = req.body;

  let texto = "";
  if (typeof corpo === "string") {
    texto = corpo;
  } else if (corpo && typeof corpo === "object") {
    if (typeof corpo.texto === "string") {
      texto = corpo.texto;
    } else if (Array.isArray(corpo.produtos)) {
      texto = corpo.produtos.join("\n");
    }
  }

  if (!texto || !texto.trim()) {
    return res.status(400).json({
      erro: "Envie texto puro no body ou JSON com { texto } / { produtos: [] }",
    });
  }

  const linhas = texto
    .split(/\r?\n/)
    .map((linha) => linha.trim())
    .filter((linha) => linha.length > 0);

  // Remove duplicados dentro do lote mantendo a primeira ocorrencia.
  const vistos = new Set();
  const produtos = linhas.filter((nome) => {
    const chave = nome.toUpperCase();
    if (vistos.has(chave)) return false;
    vistos.add(chave);
    return true;
  });

  if (produtos.length === 0) {
    return res.status(400).json({ erro: "Nenhum item valido encontrado para importar" });
  }

  try {
    await exec("BEGIN TRANSACTION");

    if (limparAntes) {
      await run("DELETE FROM estoque");
    }

    let inseridos = 0;
    for (const nome of produtos) {
      await run(
        "INSERT INTO estoque (coluna1, coluna2, coluna3) VALUES (?, ?, ?)",
        [nome, "", ""]
      );
      inseridos += 1;
    }

    await exec("COMMIT");
    return res.status(201).json({
      mensagem: "Importacao concluida",
      total_recebido: linhas.length,
      total_unicos: produtos.length,
      inseridos,
      duplicados_no_lote: linhas.length - produtos.length,
      banco_limpo_antes: limparAntes,
    });
  } catch (error) {
    try {
      await exec("ROLLBACK");
    } catch {
      // Ignora erro de rollback para preservar erro principal.
    }
    console.error(error);
    return res.status(500).json({ erro: "Falha ao importar lista para o SQLite" });
  }
});

/* ================= SERVIDOR ================= */
const PORT = Number(process.env.PORT) || 3000;
inicializarBanco()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Servidor rodando em http://localhost:${PORT}`);
      console.log(`SQLite em: ${DB_PATH}`);
    });
  })
  .catch((error) => {
    console.error("Falha ao inicializar banco SQLite:", error);
    process.exit(1);
  });

/* EXTRAIR MEDIDAS, TAMANHOS E OUTRAS COISAS */
function extrairTamanho(texto) {
  texto = texto.toLowerCase();
  if (texto.match(/\b(p|pequena|infantil)\b/)) return "p";
  if (texto.match(/\b(m|media|média)\b/)) return "m";
  if (texto.match(/\b(g|grande|adulto)\b/)) return "g";
  return null;
}

function extrairMedida(texto) {
  const regex = /\d+\s?(ml|mg|g|kg|cm|mm)/i;
  const match = texto.match(regex);
  return match ? match[0].replace(" ", "").toLowerCase() : null;
}

function extrairTipo(texto) {
  texto = texto.toLowerCase();
  if (texto.includes("adulto")) return "adulto";
  if (texto.includes("infantil")) return "infantil";
  return null;
}

function extrairQuantidade(texto) {
  texto = texto.toLowerCase();
  if (texto.includes("caixa")) return "caixa";
  if (texto.includes("pacote")) return "pacote";
  if (texto.includes("unidade") || texto.includes("unitario")) return "unidade";
  return null;
}

/* FUNCAO PARA SIMULAR A SIMILARIDADE */
function levenshtein(a, b) {
  const matrix = [];

  for (let i = 0; i <= b.length; i++) matrix[i] = [i];
  for (let j = 0; j <= a.length; j++) matrix[0][j] = j;

  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }

  return matrix[b.length][a.length];
}

function palavraParecida(palavraBusca, textoItem) {
  const palavrasItem = textoItem.split(/\s+/);

  for (const p of palavrasItem) {
    const distancia = levenshtein(palavraBusca, p);

    // Tolerancia de erro: ate 2 letras diferentes.
    if (distancia <= 2) return true;
  }
  return false;
}

/* FUNCAO DE PARECER TEXTO */
function pareceCodigo(texto) {
  return /^[a-zA-Z0-9-]+$/.test(texto) && texto.length >= 4;
}
