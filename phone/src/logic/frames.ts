// A stream of server-sent events, cut into whole events as it arrives. Pure: no network here.

/** Splits what has arrived into whole events; the rest waits for more. */
export function takeFrames(buffer: string): { frames: Array<{ event: string; data: string }>; rest: string } {
  const frames: Array<{ event: string; data: string }> = [];
  let rest = buffer.replace(/\r\n/g, '\n');
  let cut = rest.indexOf('\n\n');
  while (cut !== -1) {
    const frame = rest.slice(0, cut);
    rest = rest.slice(cut + 2);
    let event = 'message';
    let data = '';
    for (const line of frame.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) data += line.slice(5).replace(/^ /, '');
    }
    if (data) frames.push({ event, data });
    cut = rest.indexOf('\n\n');
  }
  return { frames, rest };
}
