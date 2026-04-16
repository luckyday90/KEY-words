import { GoogleGenAI, Type } from "@google/genai";

// Ensure AI client is lazily loaded or appropriately initialized. 
// It relies on process.env.GEMINI_API_KEY being set.
let aiClient: GoogleGenAI | null = null;

function getAiClient() {
  if (!aiClient) {
    aiClient = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  }
  return aiClient;
}

export async function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => {
      const result = reader.result as string;
      let encoded = result.replace(/^data:(.*,)?/, '');
      if ((encoded.length % 4) > 0) {
        encoded += '='.repeat(4 - (encoded.length % 4));
      }
      resolve(encoded);
    };
    reader.onerror = (error) => reject(error);
  });
}

const PLATFORM_GUIDELINES: Record<string, string> = {
  "Adobe Stock": `
    ALGORITHM SECRETS: Adobe Stock heavily weights the FIRST 10 KEYWORDS. Order is absolute priority.
    TITLE: Write a conversational, natural, yet highly descriptive title (max 200 chars). Think like a buyer typing a natural sentence.
    KEYWORDS: Place the 10 most critical, commercially viable, and defining keywords at the VERY BEGINNING. Mix specific objects and broader abstract concepts accurately.`,
    
  "Shutterstock": `
    ALGORITHM SECRETS: Shutterstock search engine relies on exact visual matches and penalizes keyword spamming. STRICTLY NO trademarked/brand names or UI elements (e.g., no "iPhone", use "smartphone").
    TITLE: Use a direct, factual, and rigid structure: [Main Subject] + [Action/State] + [Setting/Context]. No fluffy or poetic words. Action-oriented.
    KEYWORDS: Strict literal visual descriptions. Only use conceptual keywords if explicitly and obviously represented visually. Prioritize nouns, visible actions, and visual attributes over overarching abstract ideas.`,
    
  "Getty Images": `
    ALGORITHM SECRETS: Getty buyers search heavily by mood, sophisticated concepts, and precise demographic specifics. Needs high commercial production value descriptors.
    TITLE: Evoke the narrative and emotional tone of the image, while describing the literal subjects cleanly.
    KEYWORDS: Include deep emotional/conceptual tags (e.g., 'Togetherness', 'Solitude', 'Innovation', 'Vitality'). Detail specific ages, ethnicities, and business/lifestyle relationships if people are present.`,
    
  "Pond5": `
    ALGORITHM SECRETS: Originally a media/video-centric platform, Pond5 search strongly favors technical, highly literal, and compositional metadata over abstract concepts.
    TITLE: Extremely factual, highlighting the focal point, action, setting, and time. Act like it is technical metadata.
    KEYWORDS: Must include technical metadata as keywords: lighting (e.g., natural light, backlit, cinematic), camera angles (e.g., low angle, flat lay, copy space), time of day, and exact factual physical descriptors.`,
    
  "123RF": `
    ALGORITHM SECRETS: Appeals to broad, budget-conscious commercial designers, marketers, and bloggers. Favors highly versatile, commercial application keywords.
    TITLE: Clear, commercial, and broad utility description. Focus on what the image can be used FOR.
    KEYWORDS: Mix broad category terms with specific details. Think exactly about how a marketer would search for this image for a web ad, banner, or blog post. Include both generic and niche terms.`
};

export async function generateStockMetadata(file: File, platform: string = "Adobe Stock"): Promise<{ title: string; keywords: string }> {
  try {
    const ai = getAiClient();
    const base64Data = await fileToBase64(file);
    
    const specificInstructions = PLATFORM_GUIDELINES[platform] || PLATFORM_GUIDELINES["Adobe Stock"];
    
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: [
        {
          inlineData: {
            data: base64Data,
            mimeType: file.type
          }
        },
        `As a Master Stock Photography SEO Expert, your goal is to push this image to the FIRST PAGE of search results specifically on ${platform}.

PLATFORM ALGORITHM RULES FOR ${platform.toUpperCase()}:
${specificInstructions}

1. TITLE: Create the ultimate optimized title following the platform's specific algorithm rules above (up to 200 characters). 
2. KEYWORDS: Generate EXACTLY 40-50 highly searchable keywords. Order them strictly according to the platform's algorithm rules (extremely important for platforms like Adobe Stock).
- The keywords MUST be a single, continuous, comma-separated string without any newlines, bullet points, or numbering. Do not include extra whitespace around commas.
- Do NOT hallucinate content not present in the image, but DO infer associated commercial concepts where the algorithm rules demand it.`
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING, description: "The highly SEO-optimized title." },
            keywords: { type: Type.STRING, description: "The precisely ordered comma-separated keywords string." }
          },
          required: ["title", "keywords"]
        }
      }
    });

    const text = response.text;
    if (!text) throw new Error("No response generated from the model.");
    
    const parsed = JSON.parse(text);
    return {
      title: parsed.title || "",
      keywords: parsed.keywords || ""
    };
  } catch (err) {
    console.error("Gemini Error:", err);
    throw new Error(err instanceof Error ? err.message : "Failed to generate metadata.");
  }
}
