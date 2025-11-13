const dotenv = require("dotenv");
dotenv.config();
// bridge.js  (Node.js)
// Run with: node bridge.js
const express = require('express');
const bodyParser = require('body-parser');
const fetch = require('node-fetch'); // v2
const { exec } = require('child_process');
const path = require('path');
const app = express();
app.use(bodyParser.json());

// Serve the static frontend (so frontend and bridge share origin)
app.use(express.static(path.join(__dirname, '.')));

// Load keys from env
const GEMINI_KEY = process.env.GEMINI_KEY || '';
const DEEPSEEK_KEY = process.env.DEEPSEEK_KEY || '';
const SEARCH_KEY = process.env.SEARCH_KEY || '';

// --- allowlist for local commands (safe) ---
const allowlist = {
  open_terminal: { cmd: process.platform === 'darwin' ? 'open -a Terminal' : (process.platform === 'win32' ? 'start cmd' : 'gnome-terminal'), platforms: ['darwin','linux','win32'] },
  open_browser: { cmd: process.platform === 'darwin' ? 'open -a "Google Chrome"' : (process.platform === 'win32' ? 'start "" "https://www.google.com"' : 'xdg-open https://www.google.com'), platforms: ['darwin','linux','win32'] },
  open_vscode: { cmd: process.platform === 'darwin' ? 'open -a "Visual Studio Code"' : (process.platform === 'win32' ? 'start code' : 'code'), platforms: ['darwin','linux','win32'] }
};

// POST /api/command -> run an allowlisted native command
app.post('/api/command', async (req,res) => {
  const { action } = req.body;
  if (!allowlist[action]) return res.status(400).json({ message: 'Action not allowed' });
  const entry = allowlist[action];
  if (!entry.platforms.includes(process.platform)) return res.status(400).json({ message:'Not supported on this OS' });

  exec(entry.cmd, (err) => {
    if (err) return res.status(500).json({ message: 'Failed to execute' });
    return res.json({ message: `Executed ${action}`});
  });
});

// Utility: Gemini call (Generative Language API)
// NOTE: You must enable the correct Gemini/Generative API and set GEMINI_KEY env var.
async function callGemini(prompt, contextText = '') {
  if (!GEMINI_KEY) return null;
  try {
    const full = contextText ? `${prompt}\n\nContext:\n${contextText}` : prompt;
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-pro:generateContent?key=${GEMINI_KEY}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: full }] }]
      })
    });
    const j = await res.json();
    return j?.candidates?.[0]?.content?.parts?.[0]?.text || null;
  } catch(e){
    console.error('Gemini error', e);
    return null;
  }
}

// DeepSeek call (if available)
async function callDeepSeek(prompt){
  if (!DEEPSEEK_KEY) return null;
  try {
    const res = await fetch('https://api.deepseek.com/v1/chat/completions', {
      method:'POST',
      headers:{ 'Content-Type':'application/json', 'Authorization': `Bearer ${DEEPSEEK_KEY}` },
      body: JSON.stringify({ model:'deepseek-chat', messages:[{role:'user', content:prompt}] })
    });
    const j = await res.json();
    return j?.choices?.[0]?.message?.content || null;
  } catch(e){
    console.error('DeepSeek error', e);
    return null;
  }
}

// Paid Search API (your limited tokens) -> placeholder (replace URL with your provider)
async function callSearchApi(q){
  if (!SEARCH_KEY) return null;
  try {
    // <--- Replace the URL and params with your actual search provider's endpoint --->
    const url = `https://api.example-search.com/search?q=${encodeURIComponent(q)}&key=${SEARCH_KEY}`;
    const r = await fetch(url);
    const j = await r.json();
    // combine top snippets
    if (j?.results) return j.results.slice(0,5).map(r=>r.snippet || r.title).join('\n');
    return null;
  } catch(e){
    console.error('Search API error', e);
    return null;
  }
}

// Free fallback: DuckDuckGo instant answer
async function callDuckDuckGo(q){
  try {
    const r = await fetch(`https://api.duckduckgo.com/?q=${encodeURIComponent(q)}&format=json`);
    const j = await r.json();
    return j?.AbstractText || j?.Heading || null;
  } catch(e){ return null; }
}

// Main AI router
app.post('/api/ask', async (req,res) => {
  const { message } = req.body;
  try {
    // 1. Try Gemini
    let out = await callGemini(message);
    // 2. If Gemini is unsure or empty -> run search and feed back to Gemini
    if (!out || /i don'?t know|no data|cannot/i.test(out)) {
      let search = await callSearchApi(message);
      if (!search) search = await callDuckDuckGo(message);
      if (search) {
        out = await callGemini(message, search);
      }
    }
    // 3. fallback to DeepSeek
    if (!out) out = await callDeepSeek(message);

    if (!out) out = "I'm sorry — I couldn't find an answer right now.";
    res.json({ reply: out });
  } catch(e){
    console.error(e);
    res.status(500).json({ reply: 'AI bridge error' });
  }
});

// Start server
const PORT = process.env.PORT || 3000;
app.listen(PORT, ()=> console.log('Bridge + static server running on port', PORT));
