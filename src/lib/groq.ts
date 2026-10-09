import type { TrackedDevice } from './identity';
import { identitySummary } from './identity';
import type { Observation } from './data';

const ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';
const MODEL = 'llama-3.3-70b-versatile';

export interface AiFinding {
  heading: string;
  body: string;
}

function compact(devices: TrackedDevice[], records: Observation[]) {
  const summary = identitySummary(devices);
  return {
    observations: records.length,
    uniqueIdentities: summary.unique,
    repeatedIdentities: summary.repeats,
    mergedAliases: summary.merged,
    highConfidenceIds: summary.highConfidence,
    closestMeters: devices.reduce((min, d) => d.estimatedDistance !== null && d.estimatedDistance < min ? d.estimatedDistance : min, 999),
    devices: devices.slice(0, 40).map((d) => ({
      name: d.name,
      aliases: d.aliases,
      kind: d.kind,
      appearances: d.appearances,
      rssi: d.averageRssi,
      estimatedM: d.estimatedDistance,
      bearing: d.estimatedBearing,
      identity: d.identitySources,
      confidence: d.identityConfidence,
      format: d.latest.beacon?.format,
    })),
  };
}

export async function analyzeWithGroq(apiKey: string, devices: TrackedDevice[], records: Observation[], onDelta: (text: string) => void, signal?: AbortSignal): Promise<string> {
  const key = apiKey.trim();
  if (!key) throw new Error('Add a Groq API key in Settings to run live analysis.');
  const payload = compact(devices, records);
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: MODEL,
      stream: true,
      temperature: 0.15,
      max_tokens: 900,
      messages: [
        {
          role: 'system',
          content: 'You are a Bluetooth Low Energy signal analyst. Write concise, operational findings. Never identify people. Person- labels are software names, not humans. RSSI distance is an estimate. BLE RSSI cannot measure bearing without AoA hardware. Do not invent MAC addresses, owners, or locations. Use short markdown headings.',
        },
        {
          role: 'user',
          content: `Analyze this ProxiCore POINT session. Call out repeated device identities (same fingerprint/UUID/payload across names), ranging confidence, and anything that looks like a rotating identifier.\n\n${JSON.stringify(payload)}`,
        },
      ],
    }),
  });
  if (!response.ok) {
    const error = await response.text();
    if (response.status === 401) throw new Error('Groq rejected the API key. Check it in Settings.');
    if (response.status === 429) throw new Error('Groq rate-limited this request. Wait a moment and try again.');
    throw new Error(error.slice(0, 180) || `Groq request failed (${response.status}).`);
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Streaming is not available in this browser.');
  const decoder = new TextDecoder();
  let full = '';
  let buffer = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split('\n');
    buffer = chunks.pop() || '';
    for (const line of chunks) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const data = trimmed.slice(5).trim();
      if (data === '[DONE]') continue;
      try {
        const token = JSON.parse(data).choices?.[0]?.delta?.content;
        if (typeof token === 'string') { full += token; onDelta(full); }
      } catch { /* Ignore keep-alive lines. */ }
    }
  }
  return full.trim() || 'No analysis text was returned.';
}
