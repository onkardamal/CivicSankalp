import OpenAI from "openai";

const client = new OpenAI({
  apiKey: process.env.AZURE_OPENAI_API_KEY,
  baseURL: `https://${process.env.AZURE_RESOURCE_NAME}.openai.azure.com/openai/v1/`,
  defaultHeaders: { "api-key": process.env.AZURE_OPENAI_API_KEY || "" },
});

async function test() {
  try {
    const response = await client.chat.completions.create({
      model: process.env.AZURE_OPENAI_DEPLOYMENT || "gpt-4o-deployment",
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
