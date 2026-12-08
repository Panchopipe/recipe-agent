export function extractVideoId(input) {
    const text = String(input || '').trim();
    const patterns = [
        /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([A-Za-z0-9_-]{11})/,
        /^([A-Za-z0-9_-]{11})$/,
    ];
    for (const pattern of patterns) {
        const match = text.match(pattern);
        if (match) return match[1];
    }
    return null;
}

export function parseSRT(srt) {
    const timestamp = /^\d{2}:\d{2}:\d{2},\d{3}\s*-->\s*\d{2}:\d{2}:\d{2},\d{3}$/;
    const lines = String(srt || '').split(/\r?\n/);
    const text = [];
    for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed === '' || /^\d+$/.test(trimmed) || timestamp.test(trimmed)) continue;
        text.push(trimmed);
    }
    return text.join(' ');
}

export async function fetchTranscript(videoId) {
  const host = 'youtube-captions-transcript-subtitles-video-combiner.p.rapidapi.com';
  const response = await fetch(
    `https://${host}/download-all/${videoId}?format_subtitle=srt&format_answer=json`,
    {
      headers: {
        'X-RapidAPI-Key': process.env.RAPIDAPI_KEY,
        'x-rapidapi-host': host,
      },
    }
  );

  if (!response.ok) {
    throw new Error(`Transcript service returned ${response.status}`);
  }

  const data = await response.json();
  let srt = '';
  if (Array.isArray(data) && data.length > 0) {
    srt = data[0].subtitle || data[0].text || '';
  } else if (data.subtitle) {
    srt = data.subtitle;
  } else if (typeof data === 'string') {
    srt = data;
  }

  const transcript = parseSRT(srt);
  if (!transcript) {
    throw new Error('No captions found for this video.');
  }
  return transcript;
}

export function limitLength(text, maxChars = 120000) {
    return text.length > maxChars ? text.slice(0, maxChars) : text;
}
