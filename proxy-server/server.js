const express = require("express");
const cors = require("cors");

require("dotenv").config();

const app = express();

app.use(cors());
app.use(express.json());

// ⚠️ NEVER hardcode API keys in code
// create .env file instead
const GROQ_API_KEY = process.env.GROQ_API_KEY;

if (!GROQ_API_KEY) {
  console.error("❌ GROQ_API_KEY not found in environment variables");
  process.exit(1);
}

app.post("/api/chat", async (req, res) => {
  try {

    const { messages } = req.body;

    if (!messages) {
      return res.status(400).json({ error: "messages field required" });
    }

    const response = await fetch(
      "https://api.groq.com/openai/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${GROQ_API_KEY}`
        },
        body: JSON.stringify({
         "model": "llama-3.1-8b-instant",
          messages: messages,
          max_tokens: 1000
        })
      }
    );

    const data = await response.json();

    if (!response.ok) {
      return res.status(response.status).json(data);
    }

    res.json({
      reply: data.choices?.[0]?.message?.content || "No response from model"
    });

  } catch (err) {
    console.error("Groq proxy error:", err);
    res.status(500).json({
      error: "Proxy server error",
      details: err.message
    });
  }
});

app.get("/", (req, res) => {
  res.send("✅ Groq Proxy running!");
});

const PORT = 3001;

app.listen(PORT, () => {
  console.log(`✅ Groq proxy server running at http://localhost:${PORT}`);
});