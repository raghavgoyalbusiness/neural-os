import { openaiConfig } from "@/lib/config";

export interface Extraction {
  kind: "pdf" | "image" | "text" | "file";
  extraction: "none" | "text" | "pdf" | "vision" | "failed";
  text: string;
}

const TEXT_TYPES = /^(text\/|application\/(json|xml|x-yaml|csv))/;
const TEXT_EXT = /\.(txt|md|markdown|csv|json|log|rtf|yml|yaml|html?)$/i;

/** Pull indexable text out of an upload. Never throws; a failure is recorded on the row. */
export async function extract(name: string, mime: string, data: Uint8Array): Promise<Extraction> {
  try {
    if (mime === "application/pdf" || /\.pdf$/i.test(name)) {
      const { extractText, getDocumentProxy } = await import("unpdf");
      const pdf = await getDocumentProxy(new Uint8Array(data));
      const { text } = await extractText(pdf, { mergePages: true });
      const clean = (Array.isArray(text) ? text.join("\n") : text).replace(/\u0000/g, "").trim();
      return { kind: "pdf", extraction: clean ? "pdf" : "none", text: clean.slice(0, 400_000) };
    }
    if (mime.startsWith("image/")) {
      const cfg = openaiConfig();
      if (!cfg) return { kind: "image", extraction: "none", text: "" };
      const res = await fetch(`${cfg.baseURL || "https://api.openai.com/v1"}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${cfg.apiKey}` },
        body: JSON.stringify({
          model: cfg.visionModel,
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: "Describe this image for a personal memory archive in 2-4 sentences. Include any visible text, places, objects and people (without guessing identities)." },
                { type: "image_url", image_url: { url: `data:${mime};base64,${Buffer.from(data).toString("base64")}` } },
              ],
            },
          ],
        }),
      });
      if (!res.ok) throw new Error(`vision ${res.status}`);
      const json = (await res.json()) as { choices: { message: { content: string | null } }[] };
      const text = json.choices[0]?.message.content?.trim() || "";
      return { kind: "image", extraction: text ? "vision" : "none", text };
    }
    if (TEXT_TYPES.test(mime) || TEXT_EXT.test(name)) {
      const text = new TextDecoder("utf-8", { fatal: false }).decode(data).replace(/\u0000/g, "").trim();
      return { kind: "text", extraction: "text", text: text.slice(0, 400_000) };
    }
    return { kind: "file", extraction: "none", text: "" };
  } catch (err) {
    console.error("[extract] failed for", name, err);
    const kind = mime === "application/pdf" ? "pdf" : mime.startsWith("image/") ? "image" : "file";
    return { kind, extraction: "failed", text: "" };
  }
}
