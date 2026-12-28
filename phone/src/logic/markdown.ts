// The small part of Markdown that Kaaga's replies use, read into blocks and runs. Pure: no React, no device.

export type Block =
  | { kind: 'p'; text: string }
  | { kind: 'h'; text: string }
  | { kind: 'li'; text: string; mark: string; depth: number }
  | { kind: 'quote'; text: string }
  | { kind: 'code'; text: string }
  | { kind: 'rule' };

/** Lines into blocks. Pure, so it is tested without a screen. */
export function parseBlocks(source: string): Block[] {
  const blocks: Block[] = [];
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ kind: 'p', text: para.join('\n') });
    para = [];
  };
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    if (/^\s*```/.test(line)) {
      flush();
      const code: string[] = [];
      i += 1;
      while (i < lines.length && !/^\s*```/.test(lines[i]!)) {
        code.push(lines[i]!);
        i += 1;
      }
      blocks.push({ kind: 'code', text: code.join('\n') });
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    const head = /^\s{0,3}#{1,6}\s+(.*)$/.exec(line);
    if (head) {
      flush();
      blocks.push({ kind: 'h', text: head[1]!.replace(/\s+#+\s*$/, '') });
      continue;
    }
    if (/^\s{0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      flush();
      blocks.push({ kind: 'rule' });
      continue;
    }
    const item = /^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/.exec(line);
    if (item) {
      flush();
      const task = /^\[( |x|X)\]\s+(.*)$/.exec(item[3]!);
      blocks.push({ kind: 'li', depth: Math.min(2, Math.floor(item[1]!.length / 2)), mark: task ? (task[1] === ' ' ? '☐' : '☑') : /\d/.test(item[2]!) ? item[2]!.replace(')', '.') : '•', text: task ? task[2]! : item[3]! });
      continue;
    }
    const quote = /^\s{0,3}>\s?(.*)$/.exec(line);
    if (quote) {
      flush();
      const last = blocks[blocks.length - 1];
      if (last?.kind === 'quote') last.text += `\n${quote[1]}`;
      else blocks.push({ kind: 'quote', text: quote[1]! });
      continue;
    }
    para.push(line);
  }
  flush();
  return blocks;
}

export type Span = { text: string; bold?: boolean; italic?: boolean; code?: boolean; href?: string };

// No look-behind here: not every phone's engine has it. Underscore italics are left as typed.
const INLINE = /(\*\*([^*]+?)\*\*|__([^_]+?)__|`([^`]+?)`|\[([^\]]+?)\]\((https?:\/\/[^\s)]+|\/[^\s)]*)\)|\*([^*\s][^*]*?)\*|(https?:\/\/[^\s<>)]+))/g;

/** One line's words into runs. */
export function parseInline(text: string): Span[] {
  const spans: Span[] = [];
  let at = 0;
  for (const m of text.matchAll(INLINE)) {
    const start = m.index ?? 0;
    if (start > at) spans.push({ text: text.slice(at, start) });
    if (m[2] ?? m[3]) spans.push({ text: (m[2] ?? m[3])!, bold: true });
    else if (m[4]) spans.push({ text: m[4], code: true });
    else if (m[5] && m[6]) spans.push({ text: m[5], href: m[6] });
    else if (m[7]) spans.push({ text: m[7], italic: true });
    else if (m[8]) spans.push({ text: m[8], href: m[8] });
    at = start + m[0].length;
  }
  if (at < text.length) spans.push({ text: text.slice(at) });
  return spans;
}
