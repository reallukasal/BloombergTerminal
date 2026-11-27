#!/usr/bin/env node
import { readdir, readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const [sourceDir = 'briefings', outputFile = 'web/dist/briefings.json'] = process.argv.slice(2);
const requiredFields = ['id', 'title', 'date', 'symbols', 'text', 'sources'];
const sourceRoot = path.resolve(sourceDir);
const outputPath = path.resolve(outputFile);

function fail(file, message) {
  throw new Error(`${file}: ${message}`);
}

function validateBriefing(item, file) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) fail(file, 'briefing must be an object');
  for (const key of requiredFields) {
    if (!(key in item)) fail(file, `missing required field "${key}"`);
  }
  if (typeof item.id !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/.test(item.id)) fail(file, 'id must be a 1–100 character slug');
  if (typeof item.title !== 'string' || !item.title.trim()) fail(file, 'title must be a non-empty string');
  const parsedDate = typeof item.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.date) ? new Date(`${item.date}T00:00:00Z`) : null;
  if (!parsedDate || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== item.date) fail(file, 'date must be a real calendar date in YYYY-MM-DD format');
  if (!Array.isArray(item.symbols) || item.symbols.some((symbol) => typeof symbol !== 'string' || !symbol.trim())) fail(file, 'symbols must be an array of non-empty strings');
  if (typeof item.text !== 'string' || !item.text.trim()) fail(file, 'text must be a non-empty string');
  if (!Array.isArray(item.sources) || item.sources.length === 0 || item.sources.some((source) => !source || typeof source.title !== 'string' || !source.title.trim() || typeof source.url !== 'string' || !/^https:\/\//.test(source.url))) fail(file, 'sources must contain at least one {title, url} entry with an HTTPS URL');
  return {
    id: item.id,
    title: item.title.trim(),
    date: item.date,
    symbols: item.symbols,
    text: item.text.trim(),
    sources: item.sources.map(({ title, url }) => ({ title: title.trim(), url })),
  };
}

try {
  let names = [];
  try {
    names = (await readdir(sourceRoot, { withFileTypes: true }))
      .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
      .map((entry) => entry.name)
      .sort();
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  const briefings = [];
  const ids = new Set();
  for (const name of names) {
    const file = path.join(sourceRoot, name);
    const parsed = JSON.parse(await readFile(file, 'utf8'));
    const entries = Array.isArray(parsed) ? parsed : [parsed];
    for (const entry of entries) {
      const briefing = validateBriefing(entry, name);
      if (ids.has(briefing.id)) fail(name, `duplicate briefing id "${briefing.id}"`);
      ids.add(briefing.id);
      briefings.push(briefing);
    }
  }

  briefings.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(briefings, null, 2)}\n`, 'utf8');
  console.log(`Compiled ${briefings.length} published briefing(s) to ${outputPath}`);
} catch (error) {
  console.error(`Briefing build failed: ${error.message}`);
  process.exitCode = 1;
}
