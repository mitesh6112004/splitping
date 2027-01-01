// Loaded only in the isolated API test server.
if (process.env.NODE_ENV !== "test") throw new Error("Test environment required");
globalThis.fetch = async (url, options) => {
  if (!String(url).startsWith("https://generativelanguage.googleapis.com/")) {
    throw new Error("Unexpected external request");
  }
  const [prompt, file] = JSON.parse(options.body).contents[0].parts;
  const instruction = prompt.text.split("Instruction: ").at(-1);
  const reply = data => Response.json({
    candidates: [{ content: { parts: [{ text: JSON.stringify(data) }] } }],
  });
  if (prompt.text.includes("Members:") || /@example.com|@upi|9876543210/.test(prompt.text)) return new Response(null, { status: 400 });
  if (file?.inlineData.mimeType.startsWith("audio/")) {
    return reply({ transcript: "Maine lunch ke liye 10 rupaye diye" });
  }
  if (file?.inlineData.mimeType.startsWith("image/")) {
    return reply({ title: "Cafe", amount: 20, date: "2025-02-30", items: [{ name: "Tea", amount: 20 }],
      paidBy: [{ name: "@me", amount: 20 }], splits: "ALL" });
  }
  const draft = {
    title: "Lunch", date: "2025-01-01", amount: 10, paidBy: [{ name: "@me", amount: 10 }],
    splitType: "EQUAL", splits: "ALL",
  };
  switch (JSON.parse(instruction)) {
    case "multiple": return reply({ ...draft,
      paidBy: [{ name: "rahul", amount: 7 }, { name: "@me", amount: 3 }],
      splitType: "PERCENTAGE",
      splits: [{ name: "Rahul", percentage: 45 }, { name: "@me", percentage: 55 }],
    });
    case "exact": return reply({ ...draft, splitType: "EXACT",
      splits: [{ name: "Rahul", amount: 5 }, { name: "@me", amount: 5 }],
    });
    case "ambiguous": return reply({ ...draft, paidBy: [{ name: "Test", amount: 10 }] });
    case "unknown": return reply({ ...draft, splits: [{ name: "Unknown" }] });
    case "invalid": return reply({ ...draft, amount: 12 });
    case "missing": return reply({ title: "Dinner" });
    case "bad-json": return Response.json({ candidates: [{ content: { parts: [{ text: "bad" }] } }] });
    case "bad-shape": return reply({ unrelated: "message" });
    case "malformed": return Response.json({ candidates: [] });
    case "limited": return new Response(null, { status: 429, headers: { "Retry-After": "25" } });
    case "offline": return new Response(null, { status: 503 });
    case "timeout": throw new DOMException("timeout", "TimeoutError");
    default: return reply(draft);
  }
};
