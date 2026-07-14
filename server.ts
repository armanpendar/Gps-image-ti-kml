import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let aiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  if (!aiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY is required. Please set it in the Secrets panel.");
    }
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return aiClient;
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Middleware for parsing JSON payloads
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));

  // API Route for running OCR via Gemini on the server side
  app.post("/api/ocr", async (req, res) => {
    try {
      const { imageBase64, mimeType } = req.body;
      if (!imageBase64) {
        return res.status(400).json({ error: "Missing imageBase64 data in request body." });
      }

      const client = getGeminiClient();
      
      const imagePart = {
        inlineData: {
          mimeType: mimeType || "image/jpeg",
          data: imageBase64,
        },
      };

      const textPart = {
        text: `Analyze the provided land survey map or image. Extract all references to coordinates, specifically UTM coordinates such as Easting (X) and Northing (Y) values, as well as any point labels or station names (e.g., PT-1, STN-3). 
Return ONLY the raw extracted coordinates and points text. For example:
Point 1: X= 272327 . 200, Y= 3410525 . 500
Station 2: X=272450.120, Y=3410650.880
PT-3: X =   272580 .150   Y  = 3410780. 900
Keep any typographical layouts, brackets, and spaces intact so that the robust regex pattern can be demonstrated. Do not write full conversational text, explanations, or formatting other than the extracted coordinate entries.`,
      };

      // Helper function to check for transient errors like 503 UNAVAILABLE or 429 RESOURCE_EXHAUSTED
      const isTransientError = (err: any): boolean => {
        const status = String(err.status || err.statusCode || err.code || "");
        const msg = String(err.message || "").toLowerCase();
        return (
          status === "UNAVAILABLE" ||
          status === "RESOURCE_EXHAUSTED" ||
          status === "503" ||
          status === "429" ||
          msg.includes("503") ||
          msg.includes("429") ||
          msg.includes("unavailable") ||
          msg.includes("resource_exhausted") ||
          msg.includes("high demand") ||
          msg.includes("rate limit") ||
          msg.includes("quota") ||
          msg.includes("temporary") ||
          msg.includes("spikes in demand")
        );
      };

      // Helper to generate content with exponential backoff and model fallback
      const generateWithRobustFallback = async (): Promise<any> => {
        const modelsToTry = ["gemini-3.5-flash", "gemini-3.1-flash-lite"];
        let lastError: any = null;

        for (const modelName of modelsToTry) {
          const retries = modelName === "gemini-3.5-flash" ? 3 : 2;
          let delay = 1000;

          for (let attempt = 1; attempt <= retries; attempt++) {
            try {
              console.log(`[OCR Engine] Attempting model ${modelName} (Attempt ${attempt}/${retries})...`);
              const response = await client.models.generateContent({
                model: modelName,
                contents: { parts: [imagePart, textPart] },
              });
              console.log(`[OCR Engine] Successfully received response from ${modelName}`);
              return response;
            } catch (err: any) {
              lastError = err;
              console.error(`[OCR Engine] Failed attempt ${attempt} on model ${modelName}:`, err.message || err);

              if (isTransientError(err) && attempt < retries) {
                console.warn(`[OCR Engine] Transient error detected. Retrying in ${delay}ms...`);
                await new Promise((resolve) => setTimeout(resolve, delay));
                delay *= 2; // exponential backoff
              } else {
                // If it is not a transient error, or we ran out of retries for this model, break/propagate
                break;
              }
            }
          }
        }
        throw lastError;
      };

      const response = await generateWithRobustFallback();
      const extractedText = response.text || "";
      res.json({ text: extractedText });
    } catch (error: any) {
      console.error("Error performing Gemini OCR after all robust fallback attempts:", error);
      
      const isTransient = 
        error.status === "UNAVAILABLE" || 
        error.statusCode === 503 ||
        error.code === 503 ||
        String(error.message).includes("503") ||
        String(error.message).includes("UNAVAILABLE") ||
        String(error.message).toLowerCase().includes("high demand");

      res.status(isTransient ? 503 : 500).json({ 
        error: error.message || "An unexpected error occurred during OCR processing.",
        isConfigError: error.message?.includes("GEMINI_API_KEY") || error.message?.includes("Secrets"),
        isTransient: isTransient
      });
    }
  });

  // Mock endpoint to simulate OCR text extraction if API key isn't provided or for local preview
  app.get("/api/mock-ocr/:sampleId", (req, res) => {
    const { sampleId } = req.params;
    let mockText = "";
    
    switch (sampleId) {
      case "map_alpha":
        mockText = `LAND BOUNDARY SURVEY REPORT
============================
Project: Sector 41A Development
Date: 2026-06-24
Zone: 41N (WGS84)

Extracted Boundary Marks:
- PT-1: X= 272327 . 200, Y= 3410525 . 500 (ELEV: 242m)
- PT-2: X= 272450 . 120, Y= 3410650 . 880 (Boundary Gate)
- PT-3: X= 272580 . 150, Y= 3410780 . 900
- PT-4: X= 272610 . 000, Y= 3410310 . 000
- PT-5: X= 272200 . 500, Y= 3410190 . 250 (Water Well)`;
        break;
      case "map_beta":
        mockText = `CADASTRE RECTIFICATION - ZONE 41 NORTH
---------------------------------------
Coordinates extracted from aerial overlay:
[STN-A] EASTING: 272800.000m, NORTHING: 3411200.000m
[STN-B] EASTING: 272950.450m, NORTHING: 3411350.250m
[STN-C] EASTING: 273100.120m, NORTHING: 3411000.800m
[STN-D] EASTING: 272750.900m, NORTHING: 3410850.150m`;
        break;
      case "map_gamma_typos":
        mockText = `SURVEY FIELD BOOK SCRATCHPAD (TYPO PREVALENT)
---------------------------------------------
T1 | X  = 272300 .000 ,  Y =3410400 .000
T2 | X=272400. 100 , Y = 3410500. 200
T3 | East: 272500 . 300 / North: 3410600 . 400
T4 | x: 272600.500 ; y: 3410700.600
T5 | X= 272300.000, Y= 3410400.000 (DUPLICATE OF T1 FOR TESTING)`;
        break;
      default:
        mockText = "No coordinates found in this map selection.";
    }
    
    res.json({ text: mockText });
  });

  // Serve static assets or use Vite dev middleware
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
