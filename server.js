const express = require("express");
const cors = require("cors");
const { google } = require("googleapis");
const { escolherMelhorItem } = require("./ia");
require("dotenv").config();


console.log("IA carregada:", escolherMelhorItem);

const app = express();
app.use(cors());
app.use(express.json());

// Autenticação 
const auth = new google.auth.GoogleAuth({
  keyFile: process.env.GOOGLE_KEY_FILE,
  scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"],
});

const sheets = google.sheets({ version: "v4", auth });

// ID 
const SPREADSHEET_ID = process.env.SPREADSHEET_ID;

//Nome da aba
const RANGE = "estoque!A2:C";

app.use(express.static("public"));
app.get("/", (req, res) => {
  res.sendFile(__dirname + "/public/PaginaInicial.html");
});



/* ================= ROTA LISTAR ITENS ================= */
app.get("/itens", async (req, res) => {
  try {
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_ID,
      range: RANGE,
    });

    res.json(response.data.values);
  } catch (error) {
    console.error(error);
    res.status(500).json({ erro: "Erro ao acessar a planilha" });
  }
});

/*EXTRAIR MEDIDAAS, TAMANHSO E QUALQUER COUTRA COISA*/ 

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


/* ================= ROTA BUSCA ================= */
app.get("/buscar", async (req, res) => {
  const pergunta = req.query.q;

  if (!pergunta) {
    return res.status(400).json({ erro: "Informe algo para buscar usando ?q=" });
  }

  try {
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_ID,
      range: RANGE,
    });

    const itens = response.data.values;

    if (!itens || itens.length === 0) {
      return res.json({ mensagem: "Planilha vazia" });
    }

    const termo = pergunta.toLowerCase();
    const palavras = termo.split(" ");
    const tamanhoBuscado = extrairTamanho(termo);
    const medidaBuscada = extrairMedida(termo);
    const tipoBuscado = extrairTipo(termo);
    const quantidadeBuscada = extrairQuantidade(termo);


    //Filtro por palavras parecidas
    const filtrados = itens
  .map(item => {
    const textoItem = item.join(" ").toLowerCase();
    let pontos = 0;

    //codigo
    palavras.forEach(p => {
      if (pareceCodigo(p) && textoItem.includes(p)) {
        pontos += 100;
      }
    });

    // Palavras normais
    palavras.forEach(p => {
      if (textoItem.includes(p)) {
        pontos += 2;
      } else if (palavraParecida(p, textoItem)) {
        pontos += 1; 
      }
    });

    //Tamanho
    if (tamanhoBuscado && textoItem.includes(tamanhoBuscado)) pontos += 3;

    //medida
    if (medidaBuscada && textoItem.includes(medidaBuscada)) pontos += 4;

    //Tipo
    if (tipoBuscado && textoItem.includes(tipoBuscado)) pontos += 2;

    //Quantidade
    if (quantidadeBuscada && textoItem.includes(quantidadeBuscada)) pontos += 2;

    return { item, pontos };
  })
  .filter(obj => obj.pontos > 0)
  .sort((a, b) => b.pontos - a.pontos)
  .map(obj => obj.item)
  .slice(0, 15);



    //usa a IA
    let melhorItem = null;

    try {
      const numero = await escolherMelhorItem(pergunta, filtrados);
      const index = parseInt(numero) - 1;

      if (index >= 0 && filtrados[index]) {
        melhorItem = filtrados[index];
      }
    } catch (erroIA) {
      console.log("IA indisponível, usando busca normal");
    }

    if (melhorItem) {
      return res.json({
        melhor_resultado: melhorItem,
        outras_opcoes: filtrados
      });
    } else {
      return res.json({
        mensagem: "Mostrando resultados sem IA",
        opcoes: filtrados
      });
    }

  } catch (erro) {
    console.error("Erro geral:", erro);
    res.status(500).json({ erro: "Erro ao buscar itens" });
  }
});

/* ================= SERVIDOR ================= */
app.listen(3000, () => console.log("🚀 Servidor rodando em http://localhost:3000"));

/*FUNÇÃO PARA SIMULAR A SIMILARIDADE */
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

  for (let p of palavrasItem) {
    const distancia = levenshtein(palavraBusca, p);

    // tolerância de erro: até 2 letras diferentes
    if (distancia <= 2) return true;
  }
  return false;
}

/* FUNÃO DE PARECER TEXTO * */
function pareceCodigo(texto) {
  return /^[a-zA-Z0-9\-]+$/.test(texto) && texto.length >= 4;
}
