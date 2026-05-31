const http    = require('http');
const { exec, spawn } = require('child_process');
const path    = require('path');
const fs      = require('fs');
const url     = require('url');

const PORT    = 3000;
const TMP_DIR = '/tmp/vidsnap';

// Make sure temp folder exists
if (!fs.existsSync(TMP_DIR)) fs.mkdirSync(TMP_DIR, { recursive: true });

// Map quality labels to yt-dlp format strings
const QUALITY_MAP = {
  '8K':    'bestvideo[height<=4320]+bestaudio/best[height<=4320]',
  '4K':    'bestvideo[height<=2160]+bestaudio/best[height<=2160]',
  '2K':    'bestvideo[height<=1440]+bestaudio/best[height<=1440]',
  '1080p': 'bestvideo[height<=1080]+bestaudio/best[height<=1080]',
  '720p':  'bestvideo[height<=720]+bestaudio/best[height<=720]',
  '480p':  'bestvideo[height<=480]+bestaudio/best[height<=480]',
  '360p':  'bestvideo[height<=360]+bestaudio/best[height<=360]',
  'MP3':   'bestaudio',
};

const server = http.createServer((req, res) => {
  const parsed = url.parse(req.url, true);

  // ── CORS headers (allow your webpage to talk to this server) ──
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');

  if (req.method === 'OPTIONS') { res.writeHead(200); res.end(); return; }

  // ── Serve static files (your index.html) ──────────────────────
  if (parsed.pathname === '/' || parsed.pathname === '/index.html') {
    const filePath = path.join('/var/www/vidsnap', 'index.html');
    if (fs.existsSync(filePath)) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      fs.createReadStream(filePath).pipe(res);
    } else {
      res.writeHead(404); res.end('index.html not found');
    }
    return;
  }

  // ── Download API endpoint ──────────────────────────────────────
  if (parsed.pathname === '/api/download') {
    const ytUrl   = parsed.query.url;
    const quality = parsed.query.quality || '1080p';

    if (!ytUrl || !ytUrl.includes('youtube.com')) {
      res.writeHead(400); res.end('Invalid URL'); return;
    }

    const fmt      = QUALITY_MAP[quality] || QUALITY_MAP['1080p'];
    const isAudio  = quality === 'MP3';
    const ext      = isAudio ? 'mp3' : 'mp4';
    const filename = 'video_' + Date.now() + '.' + ext;
    const outPath  = path.join(TMP_DIR, filename);

    // Build yt-dlp command
    let args = [
      '--no-playlist',
      '-f', fmt,
      '--merge-output-format', ext,
      '-o', outPath,
    ];
    if (isAudio) {
      args = ['--no-playlist', '-f', 'bestaudio', '-x', '--audio-format', 'mp3', '-o', outPath];
    }
    args.push(ytUrl);

    console.log('Downloading:', ytUrl, '| Quality:', quality);

    const ytdlp = spawn('yt-dlp', args);

    ytdlp.on('close', (code) => {
      if (code !== 0 || !fs.existsSync(outPath)) {
        res.writeHead(500); res.end('Download failed. Try a different quality.'); return;
      }

      const stat = fs.statSync(outPath);
      const dlName = 'VidSnap_' + quality + '.' + ext;

      res.writeHead(200, {
        'Content-Type':        isAudio ? 'audio/mpeg' : 'video/mp4',
        'Content-Disposition': 'attachment; filename="' + dlName + '"',
        'Content-Length':      stat.size,
      });

      const stream = fs.createReadStream(outPath);
      stream.pipe(res);
      stream.on('close', () => {
        // Clean up temp file after sending
        fs.unlink(outPath, () => {});
      });
    });

    ytdlp.stderr.on('data', d => console.error(d.toString()));
    return;
  }

  res.writeHead(404); res.end('Not found');
});

server.listen(PORT, () => {
  console.log('VidSnap server running on port ' + PORT);
});
SERVEREOF