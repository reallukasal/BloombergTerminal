import { Firestore } from "@google-cloud/firestore";
import { TableClient } from "@azure/data-tables";
import { DefaultAzureCredential, ManagedIdentityCredential } from "@azure/identity";

const TABLE_NAME = process.env.AZURE_STORAGE_TABLE_NAME || "userstate";
let db: Firestore | undefined;
let tableClient: TableClient | undefined;
const allowed = /^(?:[A-Z][A-Z0-9.-]{0,9}|(?:BTC|ETH)\/USD|NDX)$/;

function getStoreMode(): "tables" | "firestore" {
  if (process.env.AZURE_STORAGE_ACCOUNT_URL) return "tables";
  if (process.env.NODE_ENV === "production") throw new Error("AZURE_STORAGE_ACCOUNT_URL is required in production");
  return "firestore";
}

function firestore(): Firestore {
  db ??= new Firestore({ projectId: process.env.FIRESTORE_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT });
  return db;
}

function table(): TableClient {
  if (!tableClient) {
    const endpoint = process.env.AZURE_STORAGE_ACCOUNT_URL;
    if (!endpoint) throw new Error("AZURE_STORAGE_ACCOUNT_URL is required for Azure Table Storage");
    const credential = process.env.AZURE_MANAGED_IDENTITY === "true"
      ? new ManagedIdentityCredential()
      : new DefaultAzureCredential();
    tableClient = new TableClient(endpoint, TABLE_NAME, credential);
  }
  return tableClient;
}

function storageError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "statusCode" in error && (error as { statusCode?: number }).statusCode === 404;
}

export function encodeSymbols(symbols: string[]): string { return JSON.stringify(symbols); }
export function decodeSymbols(value: unknown): string[] | undefined {
  if (Array.isArray(value)) return value.filter((s): s is string => typeof s === "string");
  if (typeof value !== "string") return undefined;
  try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed.filter((s): s is string => typeof s === "string") : undefined; }
  catch { return undefined; }
}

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
  if (getStoreMode() === "tables") {
    try {
      const entity = await table().getEntity<{ symbols?: string }>(userId, "watchlist");
      return decodeSymbols(entity.symbols) ?? ["AAPL", "NVDA", "BTC/USD", "ETH/USD", "NDX"];
    } catch (error) {
      if (storageError(error)) return ["AAPL", "NVDA", "BTC/USD", "ETH/USD", "NDX"];
      throw error;
    }
  }
  const snapshot = await firestore().collection("users").doc(userId).collection("private").doc("watchlist").get();
  return decodeSymbols(snapshot.data()?.symbols) ?? ["AAPL", "NVDA", "BTC/USD", "ETH/USD", "NDX"];
}
export async function putWatchlist(userId: string, symbols: string[]) {
  if (getStoreMode() === "tables") {
    await table().upsertEntity({ partitionKey: userId, rowKey: "watchlist", symbols: encodeSymbols(symbols), updatedAt: new Date().toISOString() }, "Replace");
    return;
  }
  await firestore().collection("users").doc(userId).collection("private").doc("watchlist").set({ symbols, updatedAt: new Date() });
}
export async function saveGithubCredential(userId: string, token: string) {
  if (getStoreMode() === "tables") {
    await table().upsertEntity({ partitionKey: userId, rowKey: "github", token, updatedAt: new Date().toISOString() }, "Replace");
    return;
  }
  await firestore().collection("users").doc(userId).collection("private").doc("github").set({ token, updatedAt: new Date() });
}
export async function getGithubCredential(userId: string): Promise<string | null> {
  if (getStoreMode() === "tables") {
    try {
      const entity = await table().getEntity<{ token?: string }>(userId, "github");
      return typeof entity.token === "string" ? entity.token : null;
    } catch (error) {
      if (storageError(error)) return null;
      throw error;
    }
  }
  const snapshot = await firestore().collection("users").doc(userId).collection("private").doc("github").get();
  const token = snapshot.data()?.token;
  return typeof token === "string" ? token : null;
}
