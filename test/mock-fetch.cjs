const originalFetch = global.fetch;
global.fetch = async (input, init = {}) => {
  const url = String(input);
  if (url.includes(":countTokens")) {
    return new Response(JSON.stringify({ totalTokens: 50 }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }
  if (url.includes(":generateContent")) {
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: "Testni odgovor iz lažnog pružatelja." }] } }],
    }), { status: 200, headers: { "content-type": "application/json" } });
  }
  return originalFetch(input, init);
};
