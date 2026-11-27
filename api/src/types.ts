export type Bar = { time: string; open: number; high: number; low: number; close: number; volume: number };
export type Interval = "1m" | "5m" | "15m" | "1h" | "1d" | "1w";
export type User = { id: string; login: string; name?: string; avatarUrl?: string };
