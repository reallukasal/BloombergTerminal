import { Firestore } from "@google-cloud/firestore";

const db = new Firestore({ projectId: process.env.FIRESTORE_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT });
const allowed = /^(?:[A-Z][A-Z0-9.-]{0,9}|(?:BTC|ETH)\/USD|NDX)$/;
export function normalizeSymbols(input: unknown): string[] {
  if (!Array.isArray(input) || input.length > 100) throw new Error("symbols must be an array of at most 100 symbols");
  const symbols = [...new Set(input.map(s => {
    if (typeof s !== "string") throw new Error("Each symbol must be a string");
    return s.trim().toUpperCase();
  }))];
  if (!symbols.every(s => allowed.test(s))) throw new Error("One or more symbols are invalid");
  return symbols;
}
export async function getWatchlist(userId: string): Promise<string[]> {
  const snapshot = await db.collection("users").doc(userId).collection("private").doc("watchlist").get();
  return Array.isArray(snapshot.data()?.symbols) ? snapshot.data()!.symbols as string[] : ["AAPL", "NVDA", "BTC/USD", "ETH/USD", "NDX"];
}
export async function putWatchlist(userId: string, symbols: string[]) {
  await db.collection("users").doc(userId).collection("private").doc("watchlist").set({ symbols, updatedAt: new Date() });
}
export async function saveGithubCredential(userId: string, token: string) {
  await db.collection("users").doc(userId).collection("private").doc("github").set({ token, updatedAt: new Date() });
}
export async function getGithubCredential(userId: string): Promise<string | null> {
  const snapshot = await db.collection("users").doc(userId).collection("private").doc("github").get();
  const token = snapshot.data()?.token;
  return typeof token === "string" ? token : null;
}
