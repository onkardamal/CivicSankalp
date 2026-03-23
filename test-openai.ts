import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "http://localhost:1106/modelfarm/openai",
  apiKey: "_DUMMY_API_KEY_",
});

async function test() {
  try {
    const response = await client.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [{ role: "user", content: "Hello" }],
      max_tokens: 10,
    });
    console.log("Success:", response.choices[0].message.content);
  } catch (e: any) {
    console.error("Error calling OpenAI:", e.message);
    if (e.response) {
      console.error("Response data:", e.response.data);
    }
  }
}

test();
