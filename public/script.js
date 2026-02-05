async function buscar() {
      const termo = document.getElementById("busca").value;
      const resultadoDiv = document.getElementById("resultado");
      const loading = document.getElementById("loading");

      resultadoDiv.innerHTML = "";
      loading.style.display = "block";

      const resposta = await fetch(`http://localhost:3000/buscar?q=${encodeURIComponent(termo)}`);
      const dados = await resposta.json();

      loading.style.display = "none";

      if (dados.melhor_resultado) {
        const melhor = document.createElement("div");
        melhor.className = "card melhor";
        melhor.innerHTML = `<strong>Melhor resultado:</strong><br>${dados.melhor_resultado.join(" | ")}`;
        resultadoDiv.appendChild(melhor);

        dados.outras_opcoes.forEach(item => {
          const div = document.createElement("div");
          div.className = "card";
          div.innerText = item.join(" | ");
          resultadoDiv.appendChild(div);
        });

      } else if (dados.opcoes) {
        dados.opcoes.forEach(item => {
          const div = document.createElement("div");
          div.className = "card";
          div.innerText = item.join(" | ");
          resultadoDiv.appendChild(div);
        });

      } else {
        resultadoDiv.innerHTML = `<div class="card">${dados.mensagem}</div>`;
      }
    }