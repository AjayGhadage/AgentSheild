// Tolerant JSON action parser for LLMs (especially local models like Llama 3 / Gemma 3)
// that sometimes emit literal newlines inside JSON string values or multiple tool blocks.

function repairJsonStringNewlines(raw) {
  let out = '';
  let inString = false;
  let escaped = false;

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (inString) {
      if (escaped) {
        out += ch;
        escaped = false;
      } else if (ch === '\\') {
        out += ch;
        escaped = true;
      } else if (ch === '"') {
        // Peek ahead: if next non-whitespace char is a valid JSON string terminator context
        // (`,`, `}`, `]`, `:`), close the string. Otherwise it may be an unescaped inner quote.
        out += ch;
        inString = false;
      } else if (ch === '\n') {
        out += '\\n';
      } else if (ch === '\r') {
        // skip CR
      } else if (ch === '\t') {
        out += '\\t';
      } else {
        out += ch;
      }
    } else {
      out += ch;
      if (ch === '"') {
        inString = true;
      }
    }
  }
  return out;
}

function tryParseAction(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('{')) return null;

  const attempts = [trimmed, repairJsonStringNewlines(trimmed)];
  for (const candidate of attempts) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object' && (parsed.action || parsed.final)) {
        return parsed;
      }
    } catch {
      // try next repair
    }
  }

  // Fallback for local LLMs that emit unescaped HTML/JS quotes inside write_file "content": "..."
  const wfMatch = trimmed.match(/"action"\s*:\s*"write_file"[\s\S]*?"path"\s*:\s*"([^"]+)"[\s\S]*?"content"\s*:\s*"([\s\S]*?)"\s*\}\s*(?:,\s*"thought"\s*:\s*"([^"]*)")?\s*\}/);
  if (wfMatch) {
    return {
      action: 'write_file',
      args: {
        path: wfMatch[1],
        content: wfMatch[2].replace(/\\n/g, '\n').replace(/\\t/g, '\t').replace(/\\"/g, '"'),
      },
      thought: wfMatch[3] || `Write ${wfMatch[1]}`,
    };
  }

  return null;
}

function extractJsonActions(text) {
  if (!text || typeof text !== 'string') return [];
  const actions = [];

  // 1. Collect all fenced code blocks (```json ... ``` or ``` ... ```)
  const fenceRegex = /```(?:json)?\s*([\s\S]*?)```/gi;
  let match;
  while ((match = fenceRegex.exec(text)) !== null) {
    const parsed = tryParseAction(match[1]);
    if (parsed) actions.push(parsed);
  }
  if (actions.length > 0) return actions;

  // 2. Fallback: whole response is a JSON object
  const whole = tryParseAction(text);
  if (whole) return [whole];

  // 3. Fallback: scan balanced `{ ... }` objects containing "action"
  const idx = text.indexOf('{');
  if (idx !== -1) {
    let depth = 0;
    let start = -1;
    for (let i = idx; i < text.length; i++) {
      if (text[i] === '{') {
        if (depth === 0) start = i;
        depth++;
      } else if (text[i] === '}') {
        depth--;
        if (depth === 0 && start !== -1) {
          const slice = text.slice(start, i + 1);
          if (slice.includes('"action"')) {
            const parsed = tryParseAction(slice);
            if (parsed) actions.push(parsed);
          }
          start = -1;
        }
      }
    }
  }

  return actions;
}

function hasTruncationPlaceholder(content) {
  return /\/\/\s*\.\.\.\s*\(?\s*rest of/i.test(String(content || ''))
    || /\/\*\s*\.\.\.\s*(existing|rest|unchanged)/i.test(String(content || ''))
    || /#\s*\.\.\.\s*rest of/i.test(String(content || ''));
}

module.exports = { extractJsonActions, repairJsonStringNewlines, hasTruncationPlaceholder };
