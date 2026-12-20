import { GoogleGenAI } from '@google/genai';

let textClient: GoogleGenAI | null = null;
let audioClient: GoogleGenAI | null = null;

export function hasGeminiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

export function getGeminiClient(): GoogleGenAI | null {
  if (!hasGeminiKey()) return null;
  if (!textClient) {
    textClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return textClient;
}

// Gemini 3.8 TTS & speech_metadata require v1beta on @google/genai >= 3.0.0.
export function getGeminiAudioClient(): GoogleGenAI | null {
  if (!hasGeminiKey()) return null;
  if (!audioClient) {
    audioClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return audioClient;
}
