// Manages Server-Sent Events (SSE) subscriptions for real-time task & execution streaming.
class SSEHub {
  constructor() {
    this.channels = new Map(); // channelId -> Set<res>
  }

  subscribe(channelId, res) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') res.flushHeaders();

    if (!this.channels.has(channelId)) {
      this.channels.set(channelId, new Set());
    }
    this.channels.get(channelId).add(res);

    const heartbeat = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clearInterval(heartbeat);
      }
    }, 15000);

    const cleanup = () => {
      clearInterval(heartbeat);
      const set = this.channels.get(channelId);
      if (set) {
        set.delete(res);
        if (set.size === 0) this.channels.delete(channelId);
      }
    };

    res.on('close', cleanup);
    res.on('error', cleanup);
    return cleanup;
  }

  emit(channelId, event, data) {
    const set = this.channels.get(channelId);
    if (!set || set.size === 0) return;
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of set) {
      try {
        res.write(payload);
      } catch {
        set.delete(res);
      }
    }
  }

  close(channelId) {
    const set = this.channels.get(channelId);
    if (!set) return;
    for (const res of set) {
      try {
        res.end();
      } catch {
        // ignore
      }
    }
    this.channels.delete(channelId);
  }
}

module.exports = new SSEHub();
